export interface ClientPlan {
    id: number;
    name: string;
    description: string | null;
    memory: number;
    disk: number;
    cpu: number;
    swap: number;
    io: number;
    egg_name: string | null;
}

/** A user's server count. The only self-serve user limit is the number of servers. */
export interface Usage {
    servers: number;
}

export interface EffectiveLimits {
    max_servers: number;
    overridden?: boolean;
}

export interface OwnedServer {
    /**
     * 'self_serve' when a self_serve_servers tracking row exists, otherwise 'panel'.
     * plan_name is the tracked plan's name, or the name of a plan whose egg_id matches the
     * server's egg_id (enabled plans first); null when neither resolves, shown as 不明.
     */
    source: 'self_serve' | 'panel';
    uuid: string | null;
    name: string | null;
    status: string | null;
    plan_id: number | null;
    plan_name: string | null;
    memory: number;
    disk: number;
    cpu: number;
    node_name: string | null;
    allocation: string | null;
    created_at: string | null;
}

export interface ClientOverview {
    usage: Usage;
    limits: EffectiveLimits;
    plans: ClientPlan[];
    servers: OwnedServer[];
}

export interface PlacementPreview {
    available: boolean;
    plan: ClientPlan | null;
    node: {
        id: number;
        name: string;
        free_memory_after: number;
        free_disk_after: number;
        free_ports: number;
    } | null;
    message: string | null;
}

export interface EggVariableInfo {
    name: string;
    env_variable: string;
    default_value: string;
    rules: string | null;
    description: string | null;
    user_editable: boolean;
    user_viewable: boolean;
}

export interface EggInfo {
    id: number;
    name: string;
    description: string | null;
    startup: string | null;
    docker_image: string | null;
    variables: EggVariableInfo[];
}

export interface AdminPlan extends ClientPlan {
    egg_id: number;
    environment: Record<string, string>;
    enabled: boolean;
    sort_order: number;
}

export interface AdminSettings {
    default_max_servers: number;
}

export interface LimitOverride {
    max_servers: number | null;
}

export interface AdminUserRow {
    id: number;
    uuid: string;
    username: string;
    email: string;
    name: string;
    root_admin: boolean;
    usage: Usage;
    override: LimitOverride;
    limits: {
        max_servers: number;
    };
    overridden: boolean;
}

export interface AdminUsersResponse {
    users: AdminUserRow[];
    total: number;
    limit: number;
    defaults: AdminSettings;
}

export interface AdminNodeRow {
    id: number;
    /** Panel v2 nodes are addressed by uuid on the admin API (PUT /nodes/{node:uuid}). */
    uuid: string;
    name: string;
    fqdn: string;
    public: boolean;
    maintenance: boolean;
    memory: number;
    disk: number;
    memory_overallocate: number;
    disk_overallocate: number;
    capacity_memory: number;
    capacity_disk: number;
    used_memory: number;
    used_disk: number;
    free_memory: number;
    free_disk: number;
    total_allocations: number;
    free_allocations: number;
    enabled: boolean;
}

export interface UpdateStatus {
    current_version: string;
    latest_version: string | null;
    update_available: boolean;
    auto_update: boolean;
    last_update_check_at: string | null;
    last_update_error: string | null;
    release_url: string | null;
}

export interface UpdateApplyResult {
    update: UpdateStatus;
    installed_version: string | null;
    updated: boolean;
    message?: string;
}

export interface PlanInput {
    name: string;
    egg_id: number;
    description: string | null;
    memory: number;
    disk: number;
    cpu: number;
    swap: number;
    io: number;
    environment: Record<string, string>;
    enabled: boolean;
    sort_order: number;
}
