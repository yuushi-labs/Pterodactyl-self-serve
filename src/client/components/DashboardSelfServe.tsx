import { useCallback, useEffect, useState } from 'react';
import {
    Alert,
    Button,
    Dialog,
    PanelLink,
    queryClient,
    useCurrentUser,
    usePanelNavigate,
} from '@pterodactyl/sdk';
import { fetchOverview } from '../api';
import { dashboardBarState, isClientServersQueryKey } from '../lib/dashboard';
import type { ClientOverview, OwnedServer } from '../types';
import { CreateServerForm } from './CreateServerForm';

export interface DashboardSelfServeProps {
    data?: undefined;
    /** Themes place this slot somewhere narrow (an icon rail, etc.): render a smaller version. */
    compact?: boolean;
}

/**
 * Dashboard bar mounted at the `dashboard.before` slot: shows the server count
 * and opens the shared self-serve creation form in a dialog. Hidden while the
 * overview is loading or failed, and when no public plan exists.
 */
export default function DashboardSelfServe({ compact = false }: DashboardSelfServeProps) {
    const [overview, setOverview] = useState<ClientOverview | null>(null);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [created, setCreated] = useState<OwnedServer | null>(null);
    const user = useCurrentUser();
    const navigate = usePanelNavigate();

    const load = useCallback(async () => {
        try {
            setOverview(await fetchOverview());
        } catch {
            // Keep the dashboard clean: the bar stays hidden when the overview cannot be loaded.
            setOverview(null);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const bar = dashboardBarState(overview);

    if (!overview || !bar.visible) {
        return null;
    }

    const openDialog = () => {
        setCreated(null);
        setBusy(false);
        setOpen(true);
    };

    const closeDialog = () => {
        if (busy) {
            return;
        }
        setOpen(false);
        setCreated(null);
    };

    const handleCreated = async (server: OwnedServer | null) => {
        setCreated(server);
        // The dashboard lists servers through the panel's clientListClientServers query;
        // refresh it, plus this bar's own usage count.
        await queryClient.invalidateQueries({
            predicate: (query: { queryKey: readonly unknown[] }) => isClientServersQueryKey(query.queryKey),
        });
        await load();
    };

    return (
        <>
            <div className="ss-dash-bar" data-compact={compact ? 'true' : undefined}>
                <div className="ss-row">
                    {!compact && <span className="ss-dash-title">セルフサービス</span>}
                    <span className="ss-muted ss-small ss-numeric">
                        サーバー <strong>{bar.countLabel}</strong>
                    </span>
                    {bar.limitReached && <span className="ss-muted ss-small">・上限に達しています</span>}
                </div>
                <div className="ss-row">
                    <Button
                        color="primary"
                        size="small"
                        onClick={openDialog}
                        disabled={!bar.canCreate}
                        title={bar.canCreate ? undefined : bar.reasons.join(' ')}
                    >
                        {compact ? '＋ 作成' : '＋ サーバーを作成'}
                    </Button>
                    {!compact && (
                        <PanelLink
                            destination={{ extension: 'self-serve', screen: 'self-serve' }}
                            className="ss-link ss-small"
                        >
                            一覧・削除・使用枠
                        </PanelLink>
                    )}
                    {!compact && user.rootAdmin && (
                        <PanelLink
                            destination={{ extension: 'self-serve', screen: 'admin-self-serve' }}
                            className="ss-link ss-small"
                        >
                            管理画面
                        </PanelLink>
                    )}
                </div>
            </div>

            <Dialog
                open={open}
                onClose={closeDialog}
                preventExternalClose={busy}
                title="サーバーを作成"
                description={created ? undefined : 'プランを選んで新しいサーバーを作成します。'}
            >
                {open && created && (
                    <>
                        <div className="ss-stack">
                            <Alert type="success" title={created.name ?? '作成完了'}>
                                サーバーを作成しました。インストールの完了後に利用できます。
                            </Alert>
                        </div>
                        <Dialog.Footer>
                            <Button isSecondary onClick={closeDialog} disabled={busy}>
                                閉じる
                            </Button>
                            {created.uuid && (
                                <Button
                                    color="primary"
                                    onClick={() => {
                                        if (created.uuid) {
                                            void navigate({ to: '/server/$id', params: { id: created.uuid } });
                                        }
                                    }}
                                >
                                    サーバーを開く
                                </Button>
                            )}
                        </Dialog.Footer>
                    </>
                )}
                {open && !created && (
                    <div className="ss-dialog-scroll">
                        <CreateServerForm
                            overview={overview}
                            autoFocusName
                            onBusyChange={setBusy}
                            onCreated={handleCreated}
                        />
                    </div>
                )}
            </Dialog>
        </>
    );
}
