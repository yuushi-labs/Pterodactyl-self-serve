import type { EffectiveLimits, Usage } from '../types.ts';

/**
 * Mirrors the server-side LimitResolver::exceededReasons() so the form can warn
 * before submitting. The backend remains the source of truth.
 *
 * The only user limit is the number of servers (max_servers); 0 is unlimited.
 * Plan specs (memory / disk / CPU) are not user limits - they only affect which
 * node can host the server.
 */
export function canCreateWithPlan(
    limits: EffectiveLimits,
    usage: Usage,
): { allowed: boolean; reasons: string[] } {
    const reasons: string[] = [];

    if (limits.max_servers > 0 && usage.servers + 1 > limits.max_servers) {
        reasons.push(`サーバー台数の上限は ${limits.max_servers} 台です（現在 ${usage.servers} 台）。`);
    }

    return { allowed: reasons.length === 0, reasons };
}
