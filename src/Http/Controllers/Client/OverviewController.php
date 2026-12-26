<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Client;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Pterodactyl\Models\User;
use YuushiLabs\SelfServe\Models\SelfServePlan;
use YuushiLabs\SelfServe\Models\SelfServeServer;
use YuushiLabs\SelfServe\Services\LimitResolver;
use YuushiLabs\SelfServe\Services\UsageCalculator;
use YuushiLabs\SelfServe\Support\Payloads;

/**
 * GET /api/client/extensions/self-serve/overview
 *
 * The signed-in user's usage, effective limits, enabled plans and self-created servers.
 */
final class OverviewController
{
    public function __construct(
        private readonly UsageCalculator $usage,
        private readonly LimitResolver $limits,
    ) {}

    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        $plans = SelfServePlan::query()
            ->where('enabled', true)
            ->with('egg')
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get()
            ->map(static fn (SelfServePlan $plan): array => Payloads::clientPlan($plan))
            ->values()
            ->all();

        $servers = SelfServeServer::query()
            ->where('user_id', $user->id)
            ->with(['server.allocation', 'server.node', 'plan'])
            ->orderByDesc('id')
            ->get()
            ->filter(static fn (SelfServeServer $tracked): bool => $tracked->server !== null)
            ->map(static fn (SelfServeServer $tracked): array => Payloads::ownedServer($tracked))
            ->values()
            ->all();

        return new JsonResponse([
            'usage' => $this->usage->forUser($user),
            'limits' => $this->limits->effectiveFor($user),
            'plans' => $plans,
            'servers' => $servers,
        ]);
    }
}
