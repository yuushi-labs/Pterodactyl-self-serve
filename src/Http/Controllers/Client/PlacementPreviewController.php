<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Client;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Pterodactyl\Models\User;
use YuushiLabs\SelfServe\Models\SelfServePlan;
use YuushiLabs\SelfServe\Services\NodeSelector;
use YuushiLabs\SelfServe\Support\Payloads;

/**
 * GET /api/client/extensions/self-serve/preview?plan_id=…
 *
 * Shows which node would receive a server for the plan, without creating anything.
 */
final class PlacementPreviewController
{
    public function __invoke(Request $request, NodeSelector $nodes): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        $validated = $request->validate([
            'plan_id' => ['required', 'integer', 'min:1'],
        ]);

        $plan = SelfServePlan::query()
            ->whereKey($validated['plan_id'])
            ->where('enabled', true)
            ->with('egg')
            ->first();

        if (! $plan instanceof SelfServePlan || $plan->egg === null) {
            return new JsonResponse(['available' => false, 'plan' => null, 'node' => null, 'message' => 'このプランは現在利用できません。'], 404);
        }

        $candidate = $nodes->best($plan, $plan->egg);
        if ($candidate === null) {
            return new JsonResponse([
                'available' => false,
                'plan' => Payloads::clientPlan($plan),
                'node' => null,
                'message' => 'このプランを配置できる空きのあるノードがありません。',
            ]);
        }

        return new JsonResponse([
            'available' => true,
            'plan' => Payloads::clientPlan($plan),
            'node' => [
                'id' => $candidate['node']->id,
                'name' => $candidate['node']->name,
                'free_memory_after' => $candidate['free_memory_after'],
                'free_disk_after' => $candidate['free_disk_after'],
                'free_ports' => $candidate['free_ports'],
            ],
            'message' => null,
        ]);
    }
}
