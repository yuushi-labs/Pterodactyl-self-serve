<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Services;

use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;

/**
 * Counts every server a user owns (whether self-created or assigned by an admin)
 * toward that user's self-serve limits.
 */
final class UsageCalculator
{
    /**
     * @return array{servers: int, memory: int, disk: int, cpu: int}
     */
    public function forUser(User $user): array
    {
        return $this->forUserId($user->id);
    }

    /**
     * @return array{servers: int, memory: int, disk: int, cpu: int}
     */
    public function forUserId(int $userId): array
    {
        $row = Server::query()
            ->where('owner_id', $userId)
            ->selectRaw('COUNT(*) AS server_count')
            ->selectRaw('COALESCE(SUM(memory), 0) AS memory_total')
            ->selectRaw('COALESCE(SUM(disk), 0) AS disk_total')
            ->selectRaw('COALESCE(SUM(cpu), 0) AS cpu_total')
            ->toBase()
            ->first();

        return [
            'servers' => (int) ($row->server_count ?? 0),
            'memory' => (int) ($row->memory_total ?? 0),
            'disk' => (int) ($row->disk_total ?? 0),
            'cpu' => (int) ($row->cpu_total ?? 0),
        ];
    }
}
