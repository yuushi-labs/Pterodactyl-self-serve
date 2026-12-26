import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
    Alert,
    Badge,
    Button,
    Card,
    Dialog,
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyTitle,
    httpErrorToHuman,
    Input,
    Label,
    PageContentBlock,
    PageHeading,
    PanelLink,
    Spinner,
    Table,
    toast,
    type TableColumn,
} from '@pterodactyl/sdk';
import { deleteSelfServeServer, fetchOverview } from '../api';
import { CreateServerForm } from '../components/CreateServerForm';
import { UsageMeters } from '../components/UsageMeters';
import { formatDateTime, formatSpecs } from '../lib/format';
import { serverStatusBadge } from '../lib/serverStatus';
import { confirmationMatches, normalizeName } from '../lib/validation';
import type { ClientOverview, OwnedServer } from '../types';

export default function SelfServeScreen() {
    const [overview, setOverview] = useState<ClientOverview | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [serverToDelete, setServerToDelete] = useState<OwnedServer | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const data = await fetchOverview();
            setOverview(data);
        } catch (cause) {
            setLoadError(httpErrorToHuman(cause));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const columns: readonly TableColumn<OwnedServer>[] = useMemo(
        () => [
            {
                id: 'name',
                label: 'サーバー名',
                cell: (server) =>
                    server.uuid ? (
                        <PanelLink destination={{ to: '/server/$id', params: { id: server.uuid } }}>
                            {server.name}
                        </PanelLink>
                    ) : (
                        server.name ?? '—'
                    ),
            },
            {
                id: 'plan',
                label: 'プラン',
                cell: (server) =>
                    server.plan_name !== null && server.plan_name !== '' ? (
                        server.plan_name
                    ) : (
                        <Badge tone="neutral" variant="soft">
                            不明
                        </Badge>
                    ),
            },
            { id: 'specs', label: 'スペック', cell: (server) => formatSpecs(server) },
            {
                id: 'placement',
                label: '配置',
                cell: (server) => (
                    <div className="ss-stack-sm">
                        <span>{server.node_name ?? '—'}</span>
                        <span className="ss-mono ss-muted ss-small">{server.allocation ?? '—'}</span>
                    </div>
                ),
            },
            {
                id: 'status',
                label: '状態',
                cell: (server) => {
                    const badge = serverStatusBadge(server.status);
                    return (
                        <Badge tone={badge.tone} variant="soft">
                            {badge.label}
                        </Badge>
                    );
                },
            },
            { id: 'created', label: '作成日時', cell: (server) => formatDateTime(server.created_at) },
            {
                id: 'actions',
                label: '操作',
                cell: (server) => (
                    <Button color="red" size="small" onClick={() => setServerToDelete(server)} disabled={!server.uuid}>
                        削除
                    </Button>
                ),
            },
        ],
        [],
    );

    return (
        <PageContentBlock title="サーバー作成">
            <PageHeading
                title="サーバー作成"
                description="用意されたプランを選んでサーバーを作成できます。所有しているサーバーはすべて一覧に表示され、削除できます。"
                actions={
                    <Button isSecondary size="small" onClick={() => void load()} isLoading={loading}>
                        更新
                    </Button>
                }
            />

            {loading && !overview ? (
                <Spinner size="large" centered />
            ) : loadError && !overview ? (
                <Alert type="danger" title="読み込みに失敗しました">
                    <p>{loadError}</p>
                    <div className="ss-row ss-mt">
                        <Button size="small" onClick={() => void load()}>
                            再試行
                        </Button>
                    </div>
                </Alert>
            ) : overview ? (
                <div className="ss-stack">
                    {loadError && (
                        <Alert type="warning" title="最新の情報を取得できませんでした">
                            {loadError}
                        </Alert>
                    )}

                    <Card title="使用枠">
                        <UsageMeters usage={overview.usage} limits={overview.limits} />
                        <p className="ss-muted ss-small ss-mt">
                            上限は管理者が設定します。0 は無制限です。
                            {overview.limits.overridden ? ' あなた専用の上限が設定されています。' : ''}
                        </p>
                    </Card>

                    <Card title="サーバーを作成">
                        <CreateServerForm overview={overview} onCreated={() => load()} />
                    </Card>

                    <Card title={`所有サーバー一覧（${overview.servers.length}台）`}>
                        <Table
                            rows={overview.servers}
                            columns={columns}
                            keyOf={(server) => server.uuid ?? String(server.name)}
                            emptyState={
                                <Empty size="compact">
                                    <EmptyHeader>
                                        <EmptyTitle>まだサーバーはありません</EmptyTitle>
                                        <EmptyDescription>
                                            上のフォームから最初のサーバーを作成できます。
                                        </EmptyDescription>
                                    </EmptyHeader>
                                </Empty>
                            }
                        />
                        <p className="ss-muted ss-small ss-mt">
                            使用枠の台数（{overview.usage.servers} 台）は、この一覧の件数と同じです。管理画面で作成されたサーバーも削除できます。プラン名が分からないサーバーは「不明」と表示します。
                        </p>
                    </Card>

                    <DeleteServerDialog
                        server={serverToDelete}
                        onClose={() => setServerToDelete(null)}
                        onDeleted={async () => {
                            setServerToDelete(null);
                            await load();
                        }}
                    />
                </div>
            ) : null}
        </PageContentBlock>
    );
}

function DeleteServerDialog({
    server,
    onClose,
    onDeleted,
}: {
    server: OwnedServer | null;
    onClose: () => void;
    onDeleted: () => void | Promise<void>;
}) {
    const [typed, setTyped] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setTyped('');
        setError(null);
        setBusy(false);
    }, [server?.uuid]);

    const serverName = server?.name ?? '';
    const matches = confirmationMatches(serverName, typed);

    const handleDelete = async () => {
        if (!server?.uuid || !matches) {
            return;
        }

        setBusy(true);
        setError(null);
        try {
            await deleteSelfServeServer(server.uuid, normalizeName(typed));
            toast.success('サーバーを削除しました。');
            await onDeleted();
        } catch (cause) {
            setError(httpErrorToHuman(cause));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog
            open={server !== null}
            onClose={() => {
                if (!busy) {
                    onClose();
                }
            }}
            preventExternalClose={busy}
            title="サーバーを削除"
            description="この操作は取り消せません。サーバーのデータ、バックアップ、割り当てられているポートが削除されます。"
        >
            {server && (
                <div className="ss-stack">
                    <Alert type="danger" title={serverName}>
                        削除を確定するには、確認のためサーバー名を下に入力してください。
                    </Alert>
                    <div className="ss-field">
                        <Label htmlFor="ss-confirm-name">サーバー名</Label>
                        <Input
                            id="ss-confirm-name"
                            value={typed}
                            onChange={(event: ChangeEvent<HTMLInputElement>) => setTyped(event.target.value)}
                            placeholder={serverName}
                            autoComplete="off"
                        />
                    </div>
                    {error && (
                        <Alert type="danger" title="削除できませんでした">
                            {error}
                        </Alert>
                    )}
                </div>
            )}
            {server && (
                <Dialog.Footer>
                    <Button isSecondary onClick={onClose} disabled={busy}>
                        キャンセル
                    </Button>
                    <Button color="red" isLoading={busy} disabled={!matches} onClick={() => void handleDelete()}>
                        削除する
                    </Button>
                </Dialog.Footer>
            )}
        </Dialog>
    );
}
