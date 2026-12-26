import type { EffectiveLimits, Usage } from '../types.ts';
import { formatMegabytes } from './format.ts';

export interface PlanSize {
    memory: number;
    disk: number;
    cpu: number;
}

export function remaining(limit: number, used: number): number | null {
    if (limit <= 0) {
        return null;
    }
    return Math.max(0, limit - used);
}

/**
 * Mirrors the server-side LimitResolver::exceededReasons() so the form can warn
 * before submitting. The backend remains the source of truth.
 */
export function canCreateWithPlan(
    limits: EffectiveLimits,
    usage: Usage,
    plan: PlanSize,
): { allowed: boolean; reasons: string[] } {
    const reasons: string[] = [];

    if (limits.max_servers > 0 && usage.servers + 1 > limits.max_servers) {
        reasons.push(`サーバー台数の上限は ${limits.max_servers} 台です（現在 ${usage.servers} 台）。`);
    }
    if (limits.max_memory > 0 && usage.memory + plan.memory > limits.max_memory) {
        reasons.push(
            `メモリの上限は ${formatMegabytes(limits.max_memory)} です（現在 ${formatMegabytes(usage.memory)}、このプランは ${formatMegabytes(plan.memory)}）。`,
        );
    }
    if (limits.max_disk > 0 && usage.disk + plan.disk > limits.max_disk) {
        reasons.push(
            `ディスクの上限は ${formatMegabytes(limits.max_disk)} です（現在 ${formatMegabytes(usage.disk)}、このプランは ${formatMegabytes(plan.disk)}）。`,
        );
    }
    if (limits.max_cpu > 0 && usage.cpu + plan.cpu > limits.max_cpu) {
        reasons.push(`CPU の上限は ${limits.max_cpu}% です（現在 ${usage.cpu}%、このプランは ${plan.cpu}%）。`);
    }

    return { allowed: reasons.length === 0, reasons };
}
