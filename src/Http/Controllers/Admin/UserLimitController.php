<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Admin;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use YuushiLabs\SelfServe\Models\SelfServeSetting;
use YuushiLabs\SelfServe\Models\SelfServeUserLimit;
use YuushiLabs\SelfServe\Services\LimitResolver;
use YuushiLabs\SelfServe\Services\UsageCalculator;
use YuushiLabs\SelfServe\Support\Payloads;

/**
 * /api/admin/extensions/self-serve/users
 *
 *   GET    /users?search=…            users with usage, overrides and effective limits
 *   PATCH  /users/{user}/limits       set per-user overrides (null = use the default)
 *   DELETE /users/{user}/limits       reset the user to the defaults
 */
final class UserLimitController extends AdminController
{
    private const int RESULT_LIMIT = 200;

    public function __construct(
        private readonly UsageCalculator $usage,
        private readonly LimitResolver $limits,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $search = trim((string) $request->query('search', ''));
        $query = User::query()->select(['id', 'uuid', 'username', 'email', 'name_first', 'name_last', 'root_admin']);

        if ($search !== '') {
            $like = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $search).'%';
            $query->where(function (Builder $builder) use ($like): void {
                $builder->where('username', 'like', $like)
                    ->orWhere('email', 'like', $like)
                    ->orWhere('name_first', 'like', $like)
                    ->orWhere('name_last', 'like', $like);
            });
        }

        $total = (clone $query)->toBase()->count();
        $users = $query->orderBy('username')->limit(self::RESULT_LIMIT)->get();
        $ids = $users->pluck('id')->all();

        $usageRows = Server::query()
            ->whereIn('owner_id', $ids)
            ->selectRaw('owner_id')
            ->selectRaw('COUNT(*) AS server_count')
            ->selectRaw('COALESCE(SUM(memory), 0) AS memory_total')
            ->selectRaw('COALESCE(SUM(disk), 0) AS disk_total')
            ->selectRaw('COALESCE(SUM(cpu), 0) AS cpu_total')
            ->groupBy('owner_id')
            ->toBase()
            ->get()
            ->keyBy('owner_id');

        $overrides = SelfServeUserLimit::query()->whereIn('user_id', $ids)->get()->keyBy('user_id');
        $defaults = SelfServeSetting::current();

        $payload = $users->map(function (User $user) use ($usageRows, $overrides, $defaults): array {
            $usageRow = $usageRows->get($user->id);
            $overrideRow = $overrides->get($user->id);
            $override = $overrideRow instanceof SelfServeUserLimit ? [
                'max_servers' => $overrideRow->max_servers,
                'max_memory' => $overrideRow->max_memory,
                'max_disk' => $overrideRow->max_disk,
                'max_cpu' => $overrideRow->max_cpu,
            ] : [
                'max_servers' => null,
                'max_memory' => null,
                'max_disk' => null,
                'max_cpu' => null,
            ];

            return [
                'id' => $user->id,
                'uuid' => $user->uuid,
                'username' => $user->username,
                'email' => $user->email,
                'name' => trim($user->name_first.' '.$user->name_last),
                'root_admin' => (bool) $user->root_admin,
                'usage' => [
                    'servers' => (int) ($usageRow->server_count ?? 0),
                    'memory' => (int) ($usageRow->memory_total ?? 0),
                    'disk' => (int) ($usageRow->disk_total ?? 0),
                    'cpu' => (int) ($usageRow->cpu_total ?? 0),
                ],
                'override' => $override,
                'limits' => [
                    'max_servers' => $override['max_servers'] ?? $defaults->default_max_servers,
                    'max_memory' => $override['max_memory'] ?? $defaults->default_max_memory,
                    'max_disk' => $override['max_disk'] ?? $defaults->default_max_disk,
                    'max_cpu' => $override['max_cpu'] ?? $defaults->default_max_cpu,
                ],
                'overridden' => $overrideRow instanceof SelfServeUserLimit,
            ];
        })->values()->all();

        return new JsonResponse([
            'users' => $payload,
            'total' => $total,
            'limit' => self::RESULT_LIMIT,
            'defaults' => Payloads::settings($defaults),
        ]);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $validated = $request->validate([
            'max_servers' => ['present', 'nullable', 'integer', 'min:0', 'max:1000000'],
            'max_memory' => ['present', 'nullable', 'integer', 'min:0', 'max:104857600'],
            'max_disk' => ['present', 'nullable', 'integer', 'min:0', 'max:1048576000'],
            'max_cpu' => ['present', 'nullable', 'integer', 'min:0', 'max:100000000'],
        ]);

        $values = [
            'max_servers' => $validated['max_servers'] === null ? null : (int) $validated['max_servers'],
            'max_memory' => $validated['max_memory'] === null ? null : (int) $validated['max_memory'],
            'max_disk' => $validated['max_disk'] === null ? null : (int) $validated['max_disk'],
            'max_cpu' => $validated['max_cpu'] === null ? null : (int) $validated['max_cpu'],
        ];

        if ($values['max_servers'] === null && $values['max_memory'] === null && $values['max_disk'] === null && $values['max_cpu'] === null) {
            SelfServeUserLimit::query()->where('user_id', $user->id)->delete();
        } else {
            SelfServeUserLimit::query()->updateOrCreate(['user_id' => $user->id], $values);
        }

        return new JsonResponse($this->stateFor($user));
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $this->ensureRootAdmin($request);

        SelfServeUserLimit::query()->where('user_id', $user->id)->delete();

        return new JsonResponse($this->stateFor($user));
    }

    /**
     * @return array<string, mixed>
     */
    private function stateFor(User $user): array
    {
        $row = SelfServeUserLimit::query()->where('user_id', $user->id)->first();

        return [
            'user_id' => $user->id,
            'usage' => $this->usage->forUser($user),
            'override' => $row instanceof SelfServeUserLimit ? [
                'max_servers' => $row->max_servers,
                'max_memory' => $row->max_memory,
                'max_disk' => $row->max_disk,
                'max_cpu' => $row->max_cpu,
            ] : [
                'max_servers' => null,
                'max_memory' => null,
                'max_disk' => null,
                'max_cpu' => null,
            ],
            'limits' => $this->limits->effectiveFor($user),
        ];
    }
}
