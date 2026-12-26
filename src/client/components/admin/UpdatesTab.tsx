import { useCallback, useEffect, useState } from 'react';
import {
    Alert,
    Badge,
    Button,
    Card,
    Dialog,
    httpErrorToHuman,
    Spinner,
    Switch,
    toast,
} from '@pterodactyl/sdk';
import { applyUpdate, checkForUpdates, fetchUpdateStatus, setAutoUpdate } from '../../api';
import { formatUpdateTimestamp, formatVersion, updateSummary } from '../../lib/update';
import type { UpdateStatus } from '../../types';

export default function UpdatesTab({ onStatusChange }: { onStatusChange?: (status: UpdateStatus) => void }) {
    const [status, setStatus] = useState<UpdateStatus | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [checking, setChecking] = useState(false);
    const [applying, setApplying] = useState(false);
    const [savingAuto, setSavingAuto] = useState(false);

    const publish = useCallback(
        (next: UpdateStatus) => {
            setStatus(next);
            onStatusChange?.(next);
        },
        [onStatusChange],
    );

    const load = useCallback(async () => {
        try {
            publish(await fetchUpdateStatus());
            setError(null);
        } catch (cause) {
            setError(httpErrorToHuman(cause));
        } finally {
            setLoading(false);
        }
    }, [publish]);

    useEffect(() => {
        void load();
    }, [load]);

    const handleCheck = async () => {
        setChecking(true);
        try {
            const updated = await checkForUpdates();
            publish(updated);
            setError(null);
            if (updated.update_available && updated.latest_version) {
                toast.success(`新しいバージョン ${formatVersion(updated.latest_version)} が見つかりました。`);
            } else {
                toast.success('すでに最新バージョンです。');
            }
        } catch (cause) {
            const message = httpErrorToHuman(cause);
            setError(message);
            toast.error(message);
            await load();
        } finally {
            setChecking(false);
        }
    };

    const handleApply = async () => {
        setApplying(true);
        try {
            const result = await applyUpdate();
            publish(result.update);
            setError(null);
            if (result.updated && result.installed_version) {
                toast.success(`v${result.installed_version} に更新しました。ページを再読み込みします。`);
                window.setTimeout(() => window.location.reload(), 1200);
            } else {
                toast.success(result.message ?? 'すでに最新バージョンです。');
            }
        } catch (cause) {
            const message = httpErrorToHuman(cause);
            setError(message);
            toast.error(message);
            await load();
        } finally {
            setApplying(false);
        }
    };

    const handleAutoToggle = async (enabled: boolean) => {
        setSavingAuto(true);
        try {
            publish(await setAutoUpdate(enabled));
            setError(null);
            toast.success(enabled ? '自動アップデートを有効にしました。' : '自動アップデートを無効にしました。');
        } catch (cause) {
            const message = httpErrorToHuman(cause);
            setError(message);
            toast.error(message);
        } finally {
            setSavingAuto(false);
        }
    };

    if (loading && status === null) {
        return <Spinner size="base" centered />;
    }

    if (error && status === null) {
        return (
            <Alert type="danger" title="アップデート情報を取得できませんでした">
                {error}
            </Alert>
        );
    }

    const busy = checking || applying || savingAuto;

    return (
        <div className="ss-stack">
            {status?.update_available && status.latest_version && (
                <Alert type="info" title={`新しいバージョン ${formatVersion(status.latest_version)} が利用可能です`}>
                    <div className="ss-stack-sm">
                        <span>
                            現在のバージョンは {formatVersion(status.current_version)} です。GitHub Releases の最新版をダウンロードし、SHA-256 チェックサムを検証してから置き換えます。
                        </span>
                        <div className="ss-row ss-mt">
                            <Dialog.ConfirmTrigger
                                title="今すぐアップデートしますか？"
                                confirm="今すぐ更新"
                                trigger={({ onClick }) => (
                                    <Button size="small" color="primary" onClick={onClick} isLoading={applying} disabled={busy}>
                                        今すぐ更新
                                    </Button>
                                )}
                                onConfirmed={async (_event, close) => {
                                    try {
                                        await handleApply();
                                    } finally {
                                        close();
                                    }
                                }}
                            >
                                {formatVersion(status.current_version)} から {formatVersion(status.latest_version)}{' '}
                                に更新します。更新後はページを再読み込みします。
                            </Dialog.ConfirmTrigger>
                            {status.release_url && (
                                <a className="ss-link ss-small" href={status.release_url} target="_blank" rel="noopener noreferrer">
                                    リリースノートを見る
                                </a>
                            )}
                        </div>
                    </div>
                </Alert>
            )}

            {error && status && (
                <Alert type="danger" title="アップデート処理でエラーが発生しました">
                    {error}
                </Alert>
            )}

            {status?.last_update_error && (
                <Alert type="warning" title="前回のアップデート確認・更新でエラーが発生しました">
                    {status.last_update_error}
                </Alert>
            )}

            <Card
                title="バージョン情報"
                actions={
                    <Button size="small" isSecondary onClick={() => void handleCheck()} isLoading={checking} disabled={busy}>
                        今すぐ確認
                    </Button>
                }
            >
                {status ? (
                    <div className="ss-stack">
                        <div className="ss-grid">
                            <div className="ss-stack-sm">
                                <span className="ss-muted ss-small">現在のバージョン</span>
                                <span className="ss-numeric">{formatVersion(status.current_version)}</span>
                            </div>
                            <div className="ss-stack-sm">
                                <span className="ss-muted ss-small">最新バージョン（GitHub Releases）</span>
                                <span className="ss-row">
                                    <span className="ss-numeric">
                                        {status.latest_version ? formatVersion(status.latest_version) : '未確認'}
                                    </span>
                                    {status.update_available && (
                                        <Badge tone="info" variant="soft">
                                            更新あり
                                        </Badge>
                                    )}
                                </span>
                            </div>
                            <div className="ss-stack-sm">
                                <span className="ss-muted ss-small">最終確認日時</span>
                                <span className="ss-numeric">{formatUpdateTimestamp(status.last_update_check_at)}</span>
                            </div>
                        </div>
                        <p className="ss-muted ss-small">{updateSummary(status)}</p>
                    </div>
                ) : null}
            </Card>

            <Card title="自動アップデート">
                <div className="ss-stack">
                    <div className="ss-row">
                        <Switch
                            checked={status?.auto_update ?? false}
                            onChange={(checked) => void handleAutoToggle(checked)}
                            disabled={!status || busy}
                            aria-label="自動アップデートを有効にする"
                        />
                        <span>自動アップデートを有効にする</span>
                        {status && (
                            <Badge tone={status.auto_update ? 'success' : 'neutral'} variant="soft">
                                {status.auto_update ? 'ON' : 'OFF（既定）'}
                            </Badge>
                        )}
                    </div>
                    <p className="ss-muted ss-small">
                        既定は OFF です。OFF でも毎日 1 回の定期チェックと管理画面への通知は行われますが、自動では更新しません。ON にすると、定期チェックで新しいバージョンが見つかったときに、ダウンロード・SHA-256 検証のうえ自動で置き換えます（毎日 1 回）。
                    </p>
                    <p className="ss-muted ss-small">
                        定期チェックは Panel のスケジューラ（<span className="ss-mono">php artisan schedule:run</span> の cron 実行）で動きます。
                    </p>
                </div>
            </Card>

            <Card title="安全設計">
                <ul className="ss-update-notes">
                    <li>取得元は <span className="ss-mono">github.com/yuushi-labs/Pterodactyl-self-serve</span> の GitHub Releases のみ（リダイレクト先も許可した GitHub ホストに限定）</li>
                    <li>パッケージと <span className="ss-mono">SHA256SUMS.txt</span> を取得し、SHA-256 が完全一致した場合のみインストール</li>
                    <li>下書き・プレリリースは対象外。現在より新しいバージョンのみ適用</li>
                    <li>確認・更新・自動アップデート設定の変更は root 管理者のログインセッションからのみ実行可能</li>
                    <li>ダウンロードにはサイズ上限とタイムアウトを設定し、一時ファイルは処理後に削除</li>
                </ul>
            </Card>
        </div>
    );
}
