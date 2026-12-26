<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Client;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Pterodactyl\Models\User;
use YuushiLabs\SelfServe\Exceptions\SelfServeException;
use YuushiLabs\SelfServe\Services\ServerRemover;

/**
 * DELETE /api/client/extensions/self-serve/servers/{serverUuid}
 *
 * Body: { "confirm": true, "confirm_name": "<the server's exact name>" }
 */
final class DeleteServerController
{
    public function __invoke(Request $request, ServerRemover $remover, string $serverUuid): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        $validated = $request->validate([
            'confirm' => ['required', 'boolean'],
            'confirm_name' => ['required', 'string', 'max:191'],
        ]);

        try {
            $remover->delete($user, $serverUuid, (bool) $validated['confirm'], (string) $validated['confirm_name']);
        } catch (SelfServeException $exception) {
            return new JsonResponse(['error' => $exception->getMessage()], $exception->status());
        }

        return new JsonResponse(['deleted' => true]);
    }
}
