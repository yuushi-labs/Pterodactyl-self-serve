<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Admin;

use Illuminate\Http\Request;
use Pterodactyl\Models\User;

/**
 * Every admin controller repeats the root administrator check on top of the
 * admin-api middleware, so a misconfigured route can never expose admin actions.
 */
abstract class AdminController
{
    protected function ensureRootAdmin(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User && $user->root_admin, 403, 'この操作には管理者権限が必要です。');

        return $user;
    }
}
