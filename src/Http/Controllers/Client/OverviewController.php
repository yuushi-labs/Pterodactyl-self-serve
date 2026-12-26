<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Client;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use YuushiLabs\SelfServe\Models\SelfServePlan;
use YuushiLabs\SelfServe\Models\SelfServeServer;
use YuushiLabs\SelfServe\Services\LimitResolver;
use YuushiLabs\SelfServe\Services\UsageCalculator;
use YuushiLabs\SelfServe\Support\Payloads;

/**
 * GET /api/client/extensions/self-serve/overview
 *
 * The signed-in user's usage, effective limits, enabled plans and owned servers.
 *
 * The server list and UsageCalculator use the same query (every Server with
 * owner_id = the signed-in user), so the usage count and the list length always
 * match: self-created servers, admin-created servers and admin-assigned servers
 * are all listed and can all be deleted (with the exact-name confirmation).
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

        // Same query as UsageCalculator::forUserId(): every server this user owns.
        $owned = Server::query()
            ->where('owner_id', $user->id)
            ->with(['allocation', 'node'])
            ->orderByDesc('id')
            ->get();

        $trackedByServerId = SelfServeServer::query()
            ->whereIn('server_id', $owned->pluck('id')->all())
            ->with('plan')
            ->get()
            ->keyBy('server_id');

        // Egg-based plan-name fallback for servers whose tracking row is missing or whose
        // tracked plan was deleted: a server whose egg_id matches a plan shows that plan's
        // name. Enabled (public) plans take priority; otherwise the first plan with the
        // same egg_id is used (sort_order, name, id). When nothing matches, plan_name is
        // null and the UI shows 不明.
        $plansByEgg = SelfServePlan::query()
            ->orderByDesc('enabled')
            ->orderBy('sort_order')
            ->orderBy('name')
            ->orderBy('id')
            ->get()
            ->groupBy('egg_id');

        $servers = $owned
            ->map(static function (Server $server) use ($trackedByServerId, $plansByEgg): array {
                $tracked = $trackedByServerId->get($server->id);
                $eggPlan = $plansByEgg->get($server->egg_id)?->first();

                if ($tracked instanceof SelfServeServer) {
                    return Payloads::ownedServer($tracked, $server, $tracked->plan ?? $eggPlan);
                }

                return Payloads::panelServer($server, $eggPlan);
            })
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
