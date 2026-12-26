import type { ClientOverview } from '../types.ts';
import { canCreateWithPlan } from './limits.ts';

/**
 * What the dashboard bar shows, derived from the overview the client API returns
 * (usage, effective limits, public plans).
 *
 * The bar is hidden while the overview is loading or failed, and when the admin
 * has not published any plan yet, so it never clutters a dashboard that cannot
 * use it.
 */
export interface DashboardBarState {
    visible: boolean;
    canCreate: boolean;
    limitReached: boolean;
    /** e.g. "1 / 2 台" or "3 台（無制限）" */
    countLabel: string;
    reasons: string[];
}

const HIDDEN: DashboardBarState = {
    visible: false,
    canCreate: false,
    limitReached: false,
    countLabel: '',
    reasons: [],
};

export function dashboardBarState(overview: ClientOverview | null): DashboardBarState {
    if (!overview || overview.plans.length === 0) {
        return HIDDEN;
    }

    const check = canCreateWithPlan(overview.limits, overview.usage);
    const max = overview.limits.max_servers;
    const countLabel = max > 0 ? `${overview.usage.servers} / ${max} 台` : `${overview.usage.servers} 台（無制限）`;

    return {
        visible: true,
        canCreate: check.allowed,
        limitReached: !check.allowed,
        countLabel,
        reasons: check.reasons,
    };
}

/**
 * Matches the panel's dashboard server-list query (the generated
 * `clientListClientServers` operation, keyed by its `_id` root), so creating a
 * server from the dashboard refreshes the list without refetching anything else.
 */
export function isClientServersQueryKey(queryKey: readonly unknown[]): boolean {
    const [root] = queryKey;

    return (
        typeof root === 'object' &&
        root !== null &&
        '_id' in root &&
        (root as { _id?: unknown })._id === 'clientListClientServers'
    );
}
