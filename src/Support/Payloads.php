<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Support;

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
     * @return array<string, mixed>
     */
    public static function ownedServer(SelfServeServer $tracked): array
    {
        $server = $tracked->server;
        $allocation = $server?->allocation;

        return [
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
            'created_at' => $tracked->created_at?->toIso8601String(),
        ];
    }

    /**
     * @return array{default_max_servers: int, default_max_memory: int, default_max_disk: int, default_max_cpu: int}
     */
    public static function settings(SelfServeSetting $settings): array
    {
        return [
            'default_max_servers' => $settings->default_max_servers,
            'default_max_memory' => $settings->default_max_memory,
            'default_max_disk' => $settings->default_max_disk,
            'default_max_cpu' => $settings->default_max_cpu,
        ];
    }
}
