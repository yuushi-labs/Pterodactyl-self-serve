<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Services;

use Illuminate\Support\Facades\DB;
use Pterodactyl\Contracts\Servers\DeletesServers;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use YuushiLabs\SelfServe\Exceptions\SelfServeException;
use YuushiLabs\SelfServe\Models\SelfServeServer;
use YuushiLabs\SelfServe\Support\Names;

/**
 * Deletes a server only when the signed-in user owns it AND it is recorded as
 * self-created in `self_serve_servers`, so a server an admin assigned to the user
 * can never be removed through the self-serve screen.
 */
final class ServerRemover
{
    public function __construct(
        private readonly DeletesServers $deletes,
    ) {}

    public function delete(User $user, string $serverUuid, bool $confirmed, ?string $confirmName): void
    {
        if (! $confirmed) {
            throw new SelfServeException('サーバーを削除するには確認が必要です。', 422);
        }

        DB::transaction(function () use ($user, $serverUuid, $confirmName): void {
            $server = Server::query()->where('uuid', $serverUuid)->lockForUpdate()->first();
            if (! $server instanceof Server) {
                throw new SelfServeException('サーバーが見つかりません。すでに削除された可能性があります。', 404);
            }

            $tracked = SelfServeServer::query()->where('server_id', $server->id)->lockForUpdate()->first();
            if (! $tracked instanceof SelfServeServer || $tracked->user_id !== $user->id || $server->owner_id !== $user->id) {
                throw new SelfServeException('このサーバーは削除できません。自分で作成したサーバーだけ削除できます。', 403);
            }

            if ($confirmName === null || Names::trim($confirmName) !== $server->name) {
                throw new SelfServeException('確認のため、サーバー名を正確に入力してください。', 422);
            }

            $this->deletes->delete($server);
            SelfServeServer::query()->where('server_id', $server->id)->delete();
        }, 3);
    }
}
