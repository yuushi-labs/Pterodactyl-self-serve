<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Services;

use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Pterodactyl\Contracts\Servers\CreatesServers;
use Pterodactyl\Models\Allocation;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use Throwable;
use YuushiLabs\SelfServe\Exceptions\SelfServeException;
use YuushiLabs\SelfServe\Models\SelfServePlan;
use YuushiLabs\SelfServe\Models\SelfServeServer;
use YuushiLabs\SelfServe\Support\Names;

/**
 * Creates a self-serve server while serialising every creation with a cache lock:
 *
 *   - Cache::lock('self-serve:provision') lets only one self-serve creation run at a
 *     time, so two rapid requests cannot both pass the limit check or pick the same
 *     last allocation;
 *   - inside the lock it re-reads the user, plan, egg, usage, limits, the best node and
 *     an unassigned allocation on it;
 *   - Panel's CreatesServers::create() is called OUTSIDE any database transaction on
 *     purpose. Panel's CreateServer commits its own DB::transaction and only then asks
 *     Wings to create the server (Wings must be able to see the committed server row).
 *     An outer transaction would turn that inner transaction into an uncommitted
 *     savepoint, so Wings would answer HTTP 500 and Panel's cleanup would then get 404
 *     from Wings. The guard below refuses to run inside an open transaction;
 *   - the self_serve_servers tracking row is saved only after the server was created. A
 *     failure to save it is logged but never fails a server that already exists.
 */
final class ServerProvisioner
{
    public const string LOCK_KEY = 'self-serve:provision';

    public const int LOCK_SECONDS = 30;

    public const int LOCK_WAIT_SECONDS = 10;

    public function __construct(
        private readonly CreatesServers $creates,
        private readonly UsageCalculator $usage,
        private readonly LimitResolver $limits,
        private readonly NodeSelector $nodes,
    ) {}

    /**
     * @return array{server: Server, plan: SelfServePlan, node: Node, allocation: Allocation}
     */
    public function create(User $user, string $name, int $planId): array
    {
        if (! Names::isValid($name)) {
            throw new SelfServeException('サーバー名は1〜191文字で入力してください。', 422);
        }
        $name = Names::trim($name);

        try {
            return Cache::lock(self::LOCK_KEY, self::LOCK_SECONDS)
                ->block(self::LOCK_WAIT_SECONDS, fn (): array => $this->provision($user, $name, $planId));
        } catch (LockTimeoutException) {
            throw new SelfServeException('サーバー作成が混み合っています。少し待ってから再度お試しください。', 409);
        }
    }

    /**
     * Runs inside the provision lock. Must be called with DB::transactionLevel() === 0:
     * CreatesServers::create() commits its own transaction and then talks to Wings.
     *
     * @return array{server: Server, plan: SelfServePlan, node: Node, allocation: Allocation}
     */
    private function provision(User $user, string $name, int $planId): array
    {
        if (DB::transactionLevel() !== 0) {
            // Calling Panel's CreateServer inside an outer transaction is what caused the
            // HTTP 500 from Wings followed by a 404 on cleanup. Never do it.
            Log::warning('self-serve: refusing to create a server inside an open database transaction.', [
                'user_id' => $user->id,
                'plan_id' => $planId,
                'transaction_level' => DB::transactionLevel(),
            ]);

            throw new SelfServeException('サーバー作成を開始できませんでした。時間をおいて再度お試しください。', 500);
        }

        $owner = User::query()->find($user->id);
        if (! $owner instanceof User) {
            throw new SelfServeException('ユーザーが見つかりません。', 404);
        }

        $plan = SelfServePlan::query()->whereKey($planId)->where('enabled', true)->first();
        if (! $plan instanceof SelfServePlan) {
            throw new SelfServeException('選択したプランは現在利用できません。プランを選び直してください。', 422);
        }

        $egg = Egg::query()->with('variables')->find($plan->egg_id);
        if (! $egg instanceof Egg) {
            throw new SelfServeException('プランの Egg が見つかりません。管理者にお問い合わせください。', 422);
        }

        $usage = $this->usage->forUser($owner);
        $limits = $this->limits->effectiveFor($owner);
        $reasons = $this->limits->exceededReasons($limits, $usage);
        if ($reasons !== []) {
            throw new SelfServeException(implode(' ', $reasons), 422);
        }

        $candidate = $this->nodes->best($plan, $egg);
        if ($candidate === null) {
            throw new SelfServeException('このプランを配置できる空きのあるノードがありません。時間をおいて再度お試しいただくか、管理者にお問い合わせください。', 409);
        }

        $node = $candidate['node'];
        // No row lock here: without a transaction a FOR UPDATE lock would be released at
        // once. The cache lock held by create() is what keeps other self-serve creations
        // from choosing the same allocation.
        $allocation = $this->nodes->nextAllocation($node, false);
        if (! $allocation instanceof Allocation) {
            throw new SelfServeException('空きポートを確保できませんでした。時間をおいて再度お試しください。', 409);
        }

        // Outside DB::transaction on purpose (see the class docblock): Panel commits the
        // server row in its own transaction before calling Wings.
        $server = $this->creates->create([
            'name' => $name,
            'description' => 'セルフサービス: '.$plan->name,
            'owner_id' => $owner->id,
            'egg_id' => $egg->id,
            'image' => $this->resolveImage($egg),
            'startup' => (string) $egg->startup,
            'environment' => $this->resolveEnvironment($egg, $plan),
            'skip_scripts' => false,
            'memory' => $plan->memory,
            'swap' => $plan->swap,
            'disk' => $plan->disk,
            'io' => $plan->io,
            'cpu' => $plan->cpu,
            'database_limit' => 0,
            'allocation_limit' => 0,
            'backup_limit' => 0,
            'allocation_id' => $allocation->id,
            'start_on_completion' => false,
        ]);

        try {
            SelfServeServer::query()->create([
                'server_id' => $server->id,
                'user_id' => $owner->id,
                'plan_id' => $plan->id,
            ]);
        } catch (Throwable $throwable) {
            // The server already exists in Panel and Wings. Do not turn that success into
            // an error response; leave a warning so an administrator can clean it up.
            Log::warning('self-serve: the server was created but saving its self-serve tracking row failed.', [
                'server_id' => $server->id,
                'user_id' => $owner->id,
                'plan_id' => $plan->id,
                'exception' => $throwable,
            ]);
        }

        return [
            'server' => $server,
            'plan' => $plan,
            'node' => $node,
            'allocation' => $allocation,
        ];
    }

    private function resolveImage(Egg $egg): string
    {
        foreach (($egg->docker_images ?? []) as $image) {
            if (is_string($image) && $image !== '') {
                return $image;
            }
        }

        throw new SelfServeException('このプランの Egg には Docker イメージが設定されていません。', 422);
    }

    /**
     * Starts from the egg's default values so required variables validate, then applies
     * the plan's configured initial values on top.
     *
     * @return array<string, string>
     */
    private function resolveEnvironment(Egg $egg, SelfServePlan $plan): array
    {
        $environment = [];
        foreach ($egg->variables as $variable) {
            $environment[$variable->env_variable] = (string) ($variable->default_value ?? '');
        }

        foreach (($plan->environment ?? []) as $key => $value) {
            if (! is_string($key) || ! is_scalar($value)) {
                continue;
            }
            $environment[$key] = is_bool($value) ? ($value ? '1' : '0') : (string) $value;
        }

        return $environment;
    }
}
