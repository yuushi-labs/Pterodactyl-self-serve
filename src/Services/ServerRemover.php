<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Services;

use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\Cache;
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
 *
 * DeletesServers::delete() talks to Wings and then commits its own DB::transaction to
 * remove the Panel row, so it is called outside any database transaction (an outer
 * transaction would turn that inner transaction into an uncommitted savepoint). A
 * cache lock per server keeps two simultaneous delete requests from both passing the
 * ownership check.
 */
final class ServerRemover
{
    public const string LOCK_KEY_PREFIX = 'self-serve:delete:';

    public const int LOCK_SECONDS = 30;

    public const int LOCK_WAIT_SECONDS = 5;

    public function __construct(
        private readonly DeletesServers $deletes,
    ) {}

    public function delete(User $user, string $serverUuid, bool $confirmed, ?string $confirmName): void
    {
        if (! $confirmed) {
            throw new SelfServeException('サーバーを削除するには確認が必要です。', 422);
        }

        try {
            Cache::lock(self::LOCK_KEY_PREFIX.$serverUuid, self::LOCK_SECONDS)
                ->block(self::LOCK_WAIT_SECONDS, function () use ($user, $serverUuid, $confirmName): void {
                    $this->remove($user, $serverUuid, $confirmName);
                });
        } catch (LockTimeoutException) {
            throw new SelfServeException('サーバーの削除処理が実行中です。少し待ってから再度お試しください。', 409);
        }
    }

    /**
     * Runs with no open database transaction: validation reads first, then Panel deletes
     * the server on Wings and commits the row removal itself.
     */
    private function remove(User $user, string $serverUuid, ?string $confirmName): void
    {
        $server = Server::query()->where('uuid', $serverUuid)->first();
        if (! $server instanceof Server) {
            throw new SelfServeException('サーバーが見つかりません。すでに削除された可能性があります。', 404);
        }

        $tracked = SelfServeServer::query()->where('server_id', $server->id)->first();
        if (! $tracked instanceof SelfServeServer || $tracked->user_id !== $user->id || $server->owner_id !== $user->id) {
            throw new SelfServeException('このサーバーは削除できません。自分で作成したサーバーだけ削除できます。', 403);
        }

        if ($confirmName === null || Names::trim($confirmName) !== $server->name) {
            throw new SelfServeException('確認のため、サーバー名を正確に入力してください。', 422);
        }

        // Outside DB::transaction on purpose: Panel calls Wings and removes its own row in
        // a transaction it commits itself. The tracking row also cascades with the server.
        $this->deletes->delete($server);

        SelfServeServer::query()->where('server_id', $server->id)->delete();
    }
}
