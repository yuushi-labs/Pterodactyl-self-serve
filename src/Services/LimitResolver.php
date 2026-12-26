<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Services;

use Pterodactyl\Models\User;
use YuushiLabs\SelfServe\Models\SelfServePlan;
use YuushiLabs\SelfServe\Models\SelfServeSetting;
use YuushiLabs\SelfServe\Models\SelfServeUserLimit;

/**
 * Resolves a user's effective limits (per-user override, falling back to the global
 * defaults) and explains why a plan would exceed them. A limit of 0 is unlimited.
 */
final class LimitResolver
{
    /**
     * @return array{max_servers: int, max_memory: int, max_disk: int, max_cpu: int, overridden: bool}
     */
    public function effectiveFor(User $user): array
    {
        $defaults = SelfServeSetting::current();
        $override = SelfServeUserLimit::query()->where('user_id', $user->id)->first();

        return [
            'max_servers' => $override?->max_servers ?? $defaults->default_max_servers,
            'max_memory' => $override?->max_memory ?? $defaults->default_max_memory,
            'max_disk' => $override?->max_disk ?? $defaults->default_max_disk,
            'max_cpu' => $override?->max_cpu ?? $defaults->default_max_cpu,
            'overridden' => $override instanceof SelfServeUserLimit,
        ];
    }

    /**
     * @param  array{max_servers: int, max_memory: int, max_disk: int, max_cpu: int}  $limits
     * @param  array{servers: int, memory: int, disk: int, cpu: int}  $usage
     * @return list<string>
     */
    public function exceededReasons(array $limits, array $usage, SelfServePlan $plan): array
    {
        $reasons = [];

        if ($limits['max_servers'] > 0 && $usage['servers'] + 1 > $limits['max_servers']) {
            $reasons[] = sprintf('サーバー台数の上限は %d 台です（現在 %d 台）。', $limits['max_servers'], $usage['servers']);
        }

        if ($limits['max_memory'] > 0 && $usage['memory'] + $plan->memory > $limits['max_memory']) {
            $reasons[] = sprintf(
                'メモリの上限は %s です（現在 %s、このプランは %s）。',
                self::formatMegabytes($limits['max_memory']),
                self::formatMegabytes($usage['memory']),
                self::formatMegabytes($plan->memory),
            );
        }

        if ($limits['max_disk'] > 0 && $usage['disk'] + $plan->disk > $limits['max_disk']) {
            $reasons[] = sprintf(
                'ディスクの上限は %s です（現在 %s、このプランは %s）。',
                self::formatMegabytes($limits['max_disk']),
                self::formatMegabytes($usage['disk']),
                self::formatMegabytes($plan->disk),
            );
        }

        if ($limits['max_cpu'] > 0 && $usage['cpu'] + $plan->cpu > $limits['max_cpu']) {
            $reasons[] = sprintf(
                'CPU の上限は %d%% です（現在 %d%%、このプランは %d%%）。',
                $limits['max_cpu'],
                $usage['cpu'],
                $plan->cpu,
            );
        }

        return $reasons;
    }

    public static function formatMegabytes(int $megabytes): string
    {
        if ($megabytes >= 1024) {
            $gigabytes = $megabytes / 1024;

            return (fmod($gigabytes, 1.0) === 0.0 ? (string) (int) $gigabytes : number_format($gigabytes, 1)).' GB';
        }

        return $megabytes.' MB';
    }
}
