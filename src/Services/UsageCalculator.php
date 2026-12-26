<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Services;

use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;

/**
 * Counts every server a user owns (whether self-created or assigned by an admin)
 * toward that user's self-serve server count limit.
 */
final class UsageCalculator
{
    /**
     * @return array{servers: int}
     */
    public function forUser(User $user): array
    {
        return $this->forUserId($user->id);
    }

    /**
     * @return array{servers: int}
     */
    public function forUserId(int $userId): array
    {
        return [
            'servers' => Server::query()->where('owner_id', $userId)->count(),
        ];
    }
}
