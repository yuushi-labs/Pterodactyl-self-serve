import { ProgressBar } from '@pterodactyl/sdk';
import { formatMegabytes, usagePercent } from '../lib/format';
import type { EffectiveLimits, Usage } from '../types';

interface MeterItem {
    key: string;
    label: string;
    used: number;
    limit: number;
    format: (value: number) => string;
}

export function UsageMeters({ usage, limits }: { usage: Usage; limits: EffectiveLimits }) {
    const items: MeterItem[] = [
        { key: 'servers', label: 'サーバー台数', used: usage.servers, limit: limits.max_servers, format: (value) => `${value} 台` },
        { key: 'memory', label: 'メモリ', used: usage.memory, limit: limits.max_memory, format: formatMegabytes },
        { key: 'disk', label: 'ディスク', used: usage.disk, limit: limits.max_disk, format: formatMegabytes },
        { key: 'cpu', label: 'CPU', used: usage.cpu, limit: limits.max_cpu, format: (value) => `${value}%` },
    ];

    return (
        <div className="ss-grid">
            {items.map((item) => {
                const percent = usagePercent(item.used, item.limit);
                const tone = percent === null ? 'neutral' : percent >= 100 ? 'danger' : percent >= 80 ? 'warning' : 'accent';

                return (
                    <div className="ss-meter" key={item.key}>
                        <div className="ss-meter-header">
                            <span>{item.label}</span>
                            <span className="ss-meter-value ss-numeric">
                                {item.limit <= 0
                                    ? `無制限（${item.format(item.used)}）`
                                    : `${item.format(item.used)} / ${item.format(item.limit)}`}
                            </span>
                        </div>
                        <ProgressBar value={percent} tone={tone} label={`${item.label}の使用率`} />
                    </div>
                );
            })}
        </div>
    );
}
