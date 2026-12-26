<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Services;

use Pterodactyl\Models\User;
use YuushiLabs\SelfServe\Models\SelfServeSetting;
use YuushiLabs\SelfServe\Models\SelfServeUserLimit;

/**
 * Resolves a user's effective limits (per-user override, falling back to the global
 * defaults) and explains why creating another server would exceed them.
 *
 * The only user limit is the number of servers (max_servers); 0 is unlimited. A plan's
 * memory / disk / CPU specs are not user limits: they are only used to pick a node with
 * enough free capacity.
 */
final class LimitResolver
{
    /**
     * @return array{max_servers: int, overridden: bool}
     */
    public function effectiveFor(User $user): array
    {
        $defaults = SelfServeSetting::current();
        $override = SelfServeUserLimit::query()->where('user_id', $user->id)->first();

        return [
            'max_servers' => $override?->max_servers ?? $defaults->default_max_servers,
            'overridden' => $override instanceof SelfServeUserLimit,
        ];
    }

    /**
     * @param  array{max_servers: int}  $limits
     * @param  array{servers: int}  $usage
     * @return list<string>
     */
    public function exceededReasons(array $limits, array $usage): array
    {
        if ($limits['max_servers'] > 0 && $usage['servers'] + 1 > $limits['max_servers']) {
            return [sprintf('サーバー台数の上限は %d 台です（現在 %d 台）。', $limits['max_servers'], $usage['servers'])];
        }

        return [];
    }
}
