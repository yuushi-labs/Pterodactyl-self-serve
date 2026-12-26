import { ProgressBar } from '@pterodactyl/sdk';
import { usagePercent } from '../lib/format';
import type { EffectiveLimits, Usage } from '../types';

/**
 * Shows the user's only limit: the number of servers (e.g. "1 / 2 台").
 */
export function UsageMeters({ usage, limits }: { usage: Usage; limits: EffectiveLimits }) {
    const percent = usagePercent(usage.servers, limits.max_servers);
    const tone = percent === null ? 'neutral' : percent >= 100 ? 'danger' : percent >= 80 ? 'warning' : 'accent';

    return (
        <div className="ss-grid">
            <div className="ss-meter">
                <div className="ss-meter-header">
                    <span>サーバー台数</span>
                    <span className="ss-meter-value ss-numeric">
                        {limits.max_servers <= 0
                            ? `無制限（${usage.servers} 台）`
                            : `${usage.servers} / ${limits.max_servers} 台`}
                    </span>
                </div>
                <ProgressBar value={percent} tone={tone} label="サーバー台数の使用率" />
            </div>
        </div>
    );
}
