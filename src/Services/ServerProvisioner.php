<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Services;

use Illuminate\Support\Facades\DB;
use Pterodactyl\Contracts\Servers\CreatesServers;
use Pterodactyl\Models\Allocation;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use YuushiLabs\SelfServe\Exceptions\SelfServeException;
use YuushiLabs\SelfServe\Models\SelfServeNode;
use YuushiLabs\SelfServe\Models\SelfServePlan;
use YuushiLabs\SelfServe\Models\SelfServeServer;
use YuushiLabs\SelfServe\Support\Names;

/**
 * Creates a self-serve server inside one database transaction:
 *
 *   - locks the user's row, so two rapid requests from the same user cannot both pass
 *     the limit check and create a server each;
 *   - locks the enabled node rows in ascending id order, so requests from different
 *     users are placed one at a time and cannot pick the same last allocation;
 *   - re-reads usage and limits after the locks are held, then picks the node and an
 *     unassigned allocation on it and asks Panel's CreatesServers contract to build it;
 *   - records the tracking row only after the server was created.
 *
 * Any exception rolls the whole transaction back, releasing the chosen allocation.
 */
final class ServerProvisioner
{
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

        return DB::transaction(function () use ($user, $name, $planId): array {
            /** @var User $lockedUser */
            $lockedUser = User::query()->whereKey($user->id)->lockForUpdate()->first();
            if (! $lockedUser instanceof User) {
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

            // Lock every enabled placement node in a fixed order. All self-serve creations
            // go through this point, so node usage and free allocations stay consistent.
            $nodeIds = SelfServeNode::query()
                ->where('enabled', true)
                ->orderBy('node_id')
                ->pluck('node_id')
                ->map(static fn (mixed $id): int => (int) $id)
                ->all();
            if ($nodeIds !== []) {
                Node::query()->whereIn('id', $nodeIds)->orderBy('id')->lockForUpdate()->get();
            }

            $usage = $this->usage->forUser($lockedUser);
            $limits = $this->limits->effectiveFor($lockedUser);
            $reasons = $this->limits->exceededReasons($limits, $usage, $plan);
            if ($reasons !== []) {
                throw new SelfServeException(implode(' ', $reasons), 422);
            }

            $candidate = $this->nodes->best($plan, $egg);
            if ($candidate === null) {
                throw new SelfServeException('このプランを配置できる空きのあるノードがありません。時間をおいて再度お試しいただくか、管理者にお問い合わせください。', 409);
            }

            $node = $candidate['node'];
            $allocation = $this->nodes->nextAllocation($node, true);
            if (! $allocation instanceof Allocation) {
                throw new SelfServeException('空きポートを確保できませんでした。時間をおいて再度お試しください。', 409);
            }

            $server = $this->creates->create([
                'name' => $name,
                'description' => 'セルフサービス: '.$plan->name,
                'owner_id' => $lockedUser->id,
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

            SelfServeServer::query()->create([
                'server_id' => $server->id,
                'user_id' => $lockedUser->id,
                'plan_id' => $plan->id,
            ]);

            return [
                'server' => $server,
                'plan' => $plan,
                'node' => $node,
                'allocation' => $allocation,
            ];
        }, 3);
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
