<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Client;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Pterodactyl\Models\User;
use YuushiLabs\SelfServe\Exceptions\SelfServeException;
use YuushiLabs\SelfServe\Models\SelfServeServer;
use YuushiLabs\SelfServe\Services\ServerProvisioner;
use YuushiLabs\SelfServe\Support\Names;
use YuushiLabs\SelfServe\Support\Payloads;

/**
 * POST /api/client/extensions/self-serve/servers
 *
 * Body: { "name": "…", "plan_id": 1 }
 */
final class CreateServerController
{
    public function __invoke(Request $request, ServerProvisioner $provisioner): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:191'],
            'plan_id' => ['required', 'integer', 'min:1'],
        ]);

        $name = Names::trim($validated['name']);
        if ($name === '') {
            throw ValidationException::withMessages(['name' => 'サーバー名を入力してください。']);
        }

        try {
            $result = $provisioner->create($user, $name, (int) $validated['plan_id']);
        } catch (SelfServeException $exception) {
            return new JsonResponse(['error' => $exception->getMessage()], $exception->status());
        }

        $tracked = SelfServeServer::query()
            ->where('server_id', $result['server']->id)
            ->with(['server.allocation', 'server.node', 'plan'])
            ->first();

        return new JsonResponse([
            'server' => $tracked instanceof SelfServeServer ? Payloads::ownedServer($tracked) : null,
        ], 201);
    }
}
