export function formatMegabytes(megabytes: number): string {
    if (!Number.isFinite(megabytes) || megabytes < 0) {
        return '0 MB';
    }

    if (megabytes >= 1024) {
        const gigabytes = megabytes / 1024;
        return `${Number.isInteger(gigabytes) ? gigabytes : gigabytes.toFixed(1)} GB`;
    }

    return `${Math.round(megabytes)} MB`;
}

export function usagePercent(used: number, limit: number): number | null {
    if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) {
        return null;
    }

    const percent = (used / limit) * 100;
    return Math.min(100, Math.max(0, Math.round(percent)));
}

export function limitText(limit: number): string {
    return limit <= 0 ? '無制限' : String(limit);
}

export function formatDateTime(value: string | null | undefined): string {
    if (!value) {
        return '—';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return '—';
    }

    const pad = (part: number) => String(part).padStart(2, '0');
    return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatSpecs(item: { memory: number; disk: number; cpu: number; swap?: number }): string {
    const parts = [`メモリ ${formatMegabytes(item.memory)}`, `ディスク ${formatMegabytes(item.disk)}`, `CPU ${item.cpu}%`];
    if (item.swap !== undefined && item.swap > 0) {
        parts.push(`スワップ ${formatMegabytes(item.swap)}`);
    }
    return parts.join(' / ');
}
