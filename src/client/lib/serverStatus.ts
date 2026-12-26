export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent';

export interface ServerStatusBadge {
    label: string;
    tone: BadgeTone;
}

/**
 * Pterodactyl stores `status = null` for an installed server; other values describe
 * an install/suspension state.
 */
export function serverStatusBadge(status: string | null | undefined): ServerStatusBadge {
    switch (status) {
        case null:
        case undefined:
        case '':
            return { label: '利用可能', tone: 'success' };
        case 'installing':
            return { label: 'インストール中', tone: 'warning' };
        case 'install_failed':
            return { label: 'インストール失敗', tone: 'danger' };
        case 'reinstall_failed':
            return { label: '再インストール失敗', tone: 'danger' };
        case 'suspended':
            return { label: '一時停止中', tone: 'warning' };
        case 'restoring_backup':
            return { label: 'バックアップ復元中', tone: 'info' };
        default:
            return { label: status, tone: 'neutral' };
    }
}
