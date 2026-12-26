import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Alert,
    Badge,
    Button,
    Card,
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyTitle,
    httpErrorToHuman,
    Spinner,
    Switch,
    Table,
    toast,
    type TableColumn,
} from '@pterodactyl/sdk';
import { fetchAdminNodes, setNodeEnabled } from '../../api';
import { formatMegabytes, usagePercent } from '../../lib/format';
import type { AdminNodeRow } from '../../types';

export default function NodesTab() {
    const [nodes, setNodes] = useState<AdminNodeRow[] | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [togglingUuid, setTogglingUuid] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setNodes(await fetchAdminNodes());
        } catch (cause) {
            setError(httpErrorToHuman(cause));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleToggle = async (node: AdminNodeRow, enabled: boolean) => {
        setTogglingUuid(node.uuid);
        try {
            // Panel v2 nodes are addressed by uuid on the admin API.
            await setNodeEnabled(node.uuid, enabled);
            setNodes((current) =>
                current ? current.map((item) => (item.uuid === node.uuid ? { ...item, enabled } : item)) : current,
            );
            toast.success(enabled ? `${node.name} を自動選択の対象にしました。` : `${node.name} を自動選択の対象から外しました。`);
        } catch (cause) {
            toast.error(httpErrorToHuman(cause));
        } finally {
            setTogglingUuid(null);
        }
    };

    const columns: readonly TableColumn<AdminNodeRow>[] = useMemo(
        () => [
            {
                id: 'node',
                label: 'Node',
                cell: (node) => (
                    <div className="ss-stack-sm">
                        <span>{node.name}</span>
                        <span className="ss-mono ss-muted ss-small">{node.fqdn}</span>
                    </div>
                ),
            },
            {
                id: 'state',
                label: '状態',
                cell: (node) => (
                    <div className="ss-row">
                        <Badge tone={node.enabled ? 'success' : 'neutral'} variant="soft">
                            {node.enabled ? '自動選択に含む' : '対象外'}
                        </Badge>
                        {node.maintenance && (
                            <Badge tone="warning" variant="soft">
                                メンテナンス中
                            </Badge>
                        )}
                    </div>
                ),
            },
            {
                id: 'memory',
                label: '空きメモリ',
                cell: (node) => {
                    const percent = usagePercent(node.used_memory, node.capacity_memory);
                    return (
                        <div className="ss-stack-sm">
                            <span className="ss-numeric">
                                {formatMegabytes(node.free_memory)} / {formatMegabytes(node.capacity_memory)}
                            </span>
                            <span className="ss-muted ss-small ss-numeric">
                                使用率 {percent === null ? '—' : `${percent}%`}（割当上限 {formatMegabytes(node.capacity_memory)}）
                            </span>
                        </div>
                    );
                },
            },
            {
                id: 'disk',
                label: '空きディスク',
                cell: (node) => (
                    <span className="ss-numeric">
                        {formatMegabytes(node.free_disk)} / {formatMegabytes(node.capacity_disk)}
                    </span>
                ),
            },
            {
                id: 'ports',
                label: '空きポート',
                cell: (node) => (
                    <span className="ss-numeric">
                        {node.free_allocations} / {node.total_allocations}
                    </span>
                ),
            },
            {
                id: 'toggle',
                label: '自動選択の対象',
                cell: (node) => (
                    <Switch
                        checked={node.enabled}
                        onChange={(checked) => void handleToggle(node, checked)}
                        disabled={togglingUuid === node.uuid}
                        aria-label={`${node.name} を自動選択の対象にする`}
                    />
                ),
            },
        ],
        [togglingUuid],
    );

    return (
        <div className="ss-stack">
            <Alert type="info" title="自動配置のルール">
                自動選択を有効にした Node の中から、メンテナンス中でなく、プランの Egg を受け入れ、メモリ・ディスク・空きポートに余裕のある
                Node を選びます。割当後のメモリ余裕率が最も高い Node が優先され、次に空きポート数、空きディスクで順位を決めます。
            </Alert>

            <Card
                title="Node 一覧"
                actions={
                    <Button isSecondary size="small" onClick={() => void load()} isLoading={loading}>
                        更新
                    </Button>
                }
            >
                {loading && !nodes ? (
                    <Spinner size="base" centered />
                ) : error && !nodes ? (
                    <Alert type="danger" title="Node 一覧を取得できませんでした">
                        {error}
                    </Alert>
                ) : nodes ? (
                    <Table
                        rows={nodes}
                        columns={columns}
                        keyOf={(node) => node.uuid}
                        isFetching={loading}
                        emptyState={
                            <Empty size="compact">
                                <EmptyHeader>
                                    <EmptyTitle>Node がありません</EmptyTitle>
                                    <EmptyDescription>Panel に Node を追加すると、ここに表示されます。</EmptyDescription>
                                </EmptyHeader>
                            </Empty>
                        }
                    />
                ) : null}
                {error && nodes && <p className="ss-error ss-small ss-mt">{error}</p>}
            </Card>
        </div>
    );
}
