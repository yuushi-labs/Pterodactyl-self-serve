import { http } from '@pterodactyl/sdk';
import type {
    AdminNodeRow,
    AdminPlan,
    AdminSettings,
    AdminUsersResponse,
    ClientOverview,
    EggInfo,
    LimitOverride,
    OwnedServer,
    PlacementPreview,
    PlanInput,
    UpdateApplyResult,
    UpdateStatus,
} from './types';

const CLIENT_BASE = '/api/client/extensions/self-serve';
const ADMIN_BASE = '/api/admin/extensions/self-serve';

// ---------------------------------------------------------------------------
// User (account) endpoints
// ---------------------------------------------------------------------------

export async function fetchOverview(): Promise<ClientOverview> {
    const response = await http.get<ClientOverview>(`${CLIENT_BASE}/overview`);
    return response.data;
}

export async function fetchPlacementPreview(planId: number, signal?: AbortSignal): Promise<PlacementPreview> {
    const response = await http.get<PlacementPreview>(`${CLIENT_BASE}/preview`, {
        params: { plan_id: planId },
        signal,
    });
    return response.data;
}

export async function createSelfServeServer(input: { name: string; plan_id: number }): Promise<{ server: OwnedServer | null }> {
    const response = await http.post<{ server: OwnedServer | null }>(`${CLIENT_BASE}/servers`, input);
    return response.data;
}

export async function deleteSelfServeServer(uuid: string, confirmName: string): Promise<void> {
    await http.delete(`${CLIENT_BASE}/servers/${encodeURIComponent(uuid)}`, {
        data: { confirm: true, confirm_name: confirmName },
    });
}

// ---------------------------------------------------------------------------
// Admin endpoints
// ---------------------------------------------------------------------------

export async function fetchEggs(): Promise<EggInfo[]> {
    const response = await http.get<{ eggs: EggInfo[] }>(`${ADMIN_BASE}/eggs`);
    return response.data.eggs;
}

export async function fetchPlans(): Promise<AdminPlan[]> {
    const response = await http.get<{ plans: AdminPlan[] }>(`${ADMIN_BASE}/plans`);
    return response.data.plans;
}

export async function createPlan(input: PlanInput): Promise<AdminPlan> {
    const response = await http.post<{ plan: AdminPlan }>(`${ADMIN_BASE}/plans`, input);
    return response.data.plan;
}

export async function updatePlan(planId: number, input: PlanInput): Promise<AdminPlan> {
    const response = await http.patch<{ plan: AdminPlan }>(`${ADMIN_BASE}/plans/${planId}`, input);
    return response.data.plan;
}

export async function togglePlan(planId: number): Promise<AdminPlan> {
    const response = await http.post<{ plan: AdminPlan }>(`${ADMIN_BASE}/plans/${planId}/toggle`);
    return response.data.plan;
}

export async function deletePlan(planId: number): Promise<void> {
    await http.delete(`${ADMIN_BASE}/plans/${planId}`);
}

// The panel reserves /api/admin/extensions/<id>/settings for extension settings,
// so the global default limit lives at /default-limits.
export async function fetchSettings(): Promise<AdminSettings> {
    const response = await http.get<{ settings: AdminSettings }>(`${ADMIN_BASE}/default-limits`);
    return response.data.settings;
}

export async function updateSettings(input: AdminSettings): Promise<AdminSettings> {
    const response = await http.patch<{ settings: AdminSettings }>(`${ADMIN_BASE}/default-limits`, input);
    return response.data.settings;
}

export async function fetchAdminUsers(search: string): Promise<AdminUsersResponse> {
    const response = await http.get<AdminUsersResponse>(`${ADMIN_BASE}/users`, {
        params: search.trim() === '' ? {} : { search: search.trim() },
    });
    return response.data;
}

export async function updateUserLimits(userUuid: string, override: LimitOverride): Promise<void> {
    await http.patch(`${ADMIN_BASE}/users/${encodeURIComponent(userUuid)}/limits`, override);
}

export async function resetUserLimits(userUuid: string): Promise<void> {
    await http.delete(`${ADMIN_BASE}/users/${encodeURIComponent(userUuid)}/limits`);
}

export async function fetchAdminNodes(): Promise<AdminNodeRow[]> {
    const response = await http.get<{ nodes: AdminNodeRow[] }>(`${ADMIN_BASE}/nodes`);
    return response.data.nodes;
}

// Panel v2 binds Node route parameters by uuid, so send the node's uuid (not its id).
export async function setNodeEnabled(nodeUuid: string, enabled: boolean): Promise<void> {
    await http.put(`${ADMIN_BASE}/nodes/${encodeURIComponent(nodeUuid)}`, { enabled });
}

// ---------------------------------------------------------------------------
// Admin update endpoints (never under the panel-reserved /settings path)
// ---------------------------------------------------------------------------

export async function fetchUpdateStatus(): Promise<UpdateStatus> {
    const response = await http.get<{ update: UpdateStatus }>(`${ADMIN_BASE}/updates/status`);
    return response.data.update;
}

export async function checkForUpdates(): Promise<UpdateStatus> {
    // The panel's http client times out at 20s by default; a GitHub check can need a little more.
    const response = await http.post<{ update: UpdateStatus }>(`${ADMIN_BASE}/updates/check`, undefined, { timeout: 60000 });
    return response.data.update;
}

export async function applyUpdate(): Promise<UpdateApplyResult> {
    // Download, checksum verification and install can take longer than the default timeout.
    const response = await http.post<UpdateApplyResult>(`${ADMIN_BASE}/updates/apply`, undefined, { timeout: 180000 });
    return response.data;
}

export async function setAutoUpdate(enabled: boolean): Promise<UpdateStatus> {
    const response = await http.patch<{ update: UpdateStatus }>(`${ADMIN_BASE}/updates/auto`, { auto_update: enabled });
    return response.data.update;
}
