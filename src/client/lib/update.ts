/**
 * Helpers for the update tab: SemVer comparison mirrors the server-side rules
 * (only strict X.Y.Z versions, a newer version is installable).
 */

export type SemVerTuple = [number, number, number];

export function parseSemver(version: string | null | undefined): SemVerTuple | null {
    if (typeof version !== 'string') {
        return null;
    }
    const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
    if (!match) {
        return null;
    }
    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareSemver(left: string | null | undefined, right: string | null | undefined): number | null {
    const a = parseSemver(left);
    const b = parseSemver(right);
    if (a === null || b === null) {
        return null;
    }
    for (let index = 0; index < 3; index += 1) {
        if (a[index] !== b[index]) {
            return a[index] > b[index] ? 1 : -1;
        }
    }
    return 0;
}

export function isNewerVersion(candidate: string | null | undefined, current: string | null | undefined): boolean {
    const result = compareSemver(candidate, current);
    return result !== null && result > 0;
}

export function formatVersion(version: string | null | undefined): string {
    if (typeof version !== 'string' || version.trim() === '') {
        return '—';
    }
    const trimmed = version.trim();
    return /^v/i.test(trimmed) ? trimmed : `v${trimmed}`;
}

export function formatUpdateTimestamp(value: string | null | undefined): string {
    if (typeof value !== 'string' || value.trim() === '') {
        return '未確認';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return '未確認';
    }
    const pad = (part: number) => String(part).padStart(2, '0');
    return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface UpdateStatusLike {
    current_version: string;
    latest_version: string | null;
    update_available: boolean;
    auto_update: boolean;
    last_update_check_at: string | null;
    last_update_error: string | null;
    release_url: string | null;
}

export function updateSummary(status: UpdateStatusLike): string {
    if (status.update_available && status.latest_version) {
        return `新しいバージョン ${formatVersion(status.latest_version)} が利用可能です（現在 ${formatVersion(status.current_version)}）。`;
    }
    if (status.latest_version) {
        return `最新バージョン ${formatVersion(status.latest_version)} を確認済みです（現在 ${formatVersion(status.current_version)}）。`;
    }
    return 'まだ更新を確認していません。「今すぐ確認」を押すと GitHub Releases の最新バージョンを確認します。';
}
