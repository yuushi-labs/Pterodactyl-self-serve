<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Support;

use Pterodactyl\Models\Server;
use YuushiLabs\SelfServe\Models\SelfServePlan;
use YuushiLabs\SelfServe\Models\SelfServeServer;
use YuushiLabs\SelfServe\Models\SelfServeSetting;

/**
 * Shapes Eloquent models into the JSON the extension's screens consume.
 */
final class Payloads
{
    /**
     * @return array<string, mixed>
     */
    public static function clientPlan(SelfServePlan $plan): array
    {
        return [
            'id' => $plan->id,
            'name' => $plan->name,
            'description' => $plan->description,
            'memory' => $plan->memory,
            'disk' => $plan->disk,
            'cpu' => $plan->cpu,
            'swap' => $plan->swap,
            'io' => $plan->io,
            'egg_name' => $plan->egg?->name,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function adminPlan(SelfServePlan $plan): array
    {
        return [
            ...self::clientPlan($plan),
            'egg_id' => $plan->egg_id,
            'environment' => $plan->environment ?? [],
            'enabled' => $plan->enabled,
            'sort_order' => $plan->sort_order,
        ];
    }

    /**
     * A server the user owns that has a self_serve_servers tracking row (created through
     * the self-serve screen), including the plan it was created from.
     *
     * @return array<string, mixed>
     */
    public static function ownedServer(SelfServeServer $tracked, ?Server $server = null): array
    {
        $server ??= $tracked->server;
        $allocation = $server?->allocation;

        return [
            'source' => 'self_serve',
            'uuid' => $server?->uuid,
            'name' => $server?->name,
            'status' => $server?->status,
            'plan_id' => $tracked->plan_id,
            'plan_name' => $tracked->plan?->name,
            'memory' => $server?->memory ?? 0,
            'disk' => $server?->disk ?? 0,
            'cpu' => $server?->cpu ?? 0,
            'node_name' => $server?->node?->name,
            'allocation' => $allocation !== null ? $allocation->ip.':'.$allocation->port : null,
            'created_at' => ($tracked->created_at ?? $server?->created_at)?->toIso8601String(),
        ];
    }

    /**
     * A server the user owns that has no self_serve_servers tracking row (created from the
     * Panel admin area or assigned by an admin). It still counts toward the user's server
     * limit, so it is listed and deletable just like a self-serve server.
     *
     * @return array<string, mixed>
     */
    public static function panelServer(Server $server): array
    {
        $allocation = $server->allocation;

        return [
            'source' => 'panel',
            'uuid' => $server->uuid,
            'name' => $server->name,
            'status' => $server->status,
            'plan_id' => null,
            'plan_name' => null,
            'memory' => $server->memory ?? 0,
            'disk' => $server->disk ?? 0,
            'cpu' => $server->cpu ?? 0,
            'node_name' => $server->node?->name,
            'allocation' => $allocation !== null ? $allocation->ip.':'.$allocation->port : null,
            'created_at' => $server->created_at?->toIso8601String(),
        ];
    }

    /**
     * @return array{default_max_servers: int}
     */
    public static function settings(SelfServeSetting $settings): array
    {
        return [
            'default_max_servers' => $settings->default_max_servers,
        ];
    }
}
