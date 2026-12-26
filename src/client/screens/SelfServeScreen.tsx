import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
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
    Select,
    Spinner,
    Table,
    toast,
    type TableColumn,
} from '@pterodactyl/sdk';
import { createSelfServeServer, deleteSelfServeServer, fetchOverview, fetchPlacementPreview } from '../api';
import { UsageMeters } from '../components/UsageMeters';
import { formatDateTime, formatMegabytes, formatSpecs } from '../lib/format';
import { canCreateWithPlan } from '../lib/limits';
import { serverStatusBadge } from '../lib/serverStatus';
import { confirmationMatches, normalizeName, validateServerName } from '../lib/validation';
import type { ClientOverview, OwnedServer, PlacementPreview } from '../types';

export default function SelfServeScreen() {
    const [overview, setOverview] = useState<ClientOverview | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [name, setName] = useState('');
    const [planId, setPlanId] = useState<number | null>(null);
    const [formError, setFormError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const [preview, setPreview] = useState<PlacementPreview | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewError, setPreviewError] = useState<string | null>(null);

    const [serverToDelete, setServerToDelete] = useState<OwnedServer | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const data = await fetchOverview();
            setOverview(data);
            setPlanId((current) => {
                if (current !== null && data.plans.some((plan) => plan.id === current)) {
                    return current;
                }
                return data.plans.length === 1 ? data.plans[0].id : null;
            });
        } catch (cause) {
            setLoadError(httpErrorToHuman(cause));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const selectedPlan = useMemo(
        () => overview?.plans.find((plan) => plan.id === planId) ?? null,
        [overview, planId],
    );

    useEffect(() => {
        if (planId === null) {
            setPreview(null);
            setPreviewError(null);
            setPreviewLoading(false);
            return;
        }

        const controller = new AbortController();
        setPreview(null);
        setPreviewError(null);
        setPreviewLoading(true);
        fetchPlacementPreview(planId, controller.signal)
            .then((result) => {
                if (!controller.signal.aborted) {
                    setPreview(result);
                }
            })
            .catch((cause: unknown) => {
                if (!controller.signal.aborted) {
                    setPreviewError(httpErrorToHuman(cause));
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setPreviewLoading(false);
                }
            });

        return () => controller.abort();
    }, [planId]);

    const limitCheck = useMemo(() => {
        if (!overview || !selectedPlan) {
            return null;
        }
        return canCreateWithPlan(overview.limits, overview.usage, selectedPlan);
    }, [overview, selectedPlan]);

    const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const nameError = validateServerName(name);
        if (nameError) {
            setFormError(nameError);
            return;
        }
        if (planId === null) {
            setFormError('プランを選択してください。');
            return;
        }

        setSubmitting(true);
        setFormError(null);
        try {
            await createSelfServeServer({ name: normalizeName(name), plan_id: planId });
            toast.success('サーバーを作成しました。インストールの完了後に利用できます。');
            setName('');
            await load();
        } catch (cause) {
            setFormError(httpErrorToHuman(cause));
        } finally {
            setSubmitting(false);
        }
    };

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
            { id: 'plan', label: 'プラン', cell: (server) => server.plan_name ?? '削除済み' },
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

    const submitDisabled =
        submitting ||
        previewLoading ||
        (limitCheck !== null && !limitCheck.allowed) ||
        (preview !== null && !preview.available);

    return (
        <PageContentBlock title="サーバー作成">
            <PageHeading
                title="サーバー作成"
                description="用意されたプランを選んで、自分のサーバーを作成・削除できます。"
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
                        {overview.plans.length === 0 ? (
                            <Empty size="compact">
                                <EmptyHeader>
                                    <EmptyTitle>作成できるプランがありません</EmptyTitle>
                                    <EmptyDescription>
                                        管理者がプランを公開すると、ここからサーバーを作成できます。
                                    </EmptyDescription>
                                </EmptyHeader>
                            </Empty>
                        ) : (
                            <form className="ss-stack" onSubmit={handleCreate} noValidate>
                                <div className="ss-form-grid">
                                    <div className="ss-field">
                                        <Label htmlFor="ss-server-name">サーバー名</Label>
                                        <Input
                                            id="ss-server-name"
                                            value={name}
                                            onChange={(event: ChangeEvent<HTMLInputElement>) => {
                                                setName(event.target.value);
                                                setFormError(null);
                                            }}
                                            placeholder="例: マイクラ鯖"
                                            maxLength={191}
                                            autoComplete="off"
                                        />
                                    </div>
                                    <div className="ss-field">
                                        <Label htmlFor="ss-plan">プラン</Label>
                                        <Select
                                            id="ss-plan"
                                            value={planId}
                                            options={overview.plans.map((plan) => ({
                                                value: plan.id,
                                                label: plan.name,
                                                textLabel: `${plan.name}（${formatSpecs(plan)}）`,
                                            }))}
                                            placeholder="プランを選択"
                                            searchPlaceholder="プランを検索"
                                            emptyMessage="一致するプランがありません"
                                            onChange={(value) => {
                                                setPlanId(Number(value));
                                                setFormError(null);
                                            }}
                                        />
                                    </div>
                                </div>

                                {selectedPlan && (
                                    <div className="ss-stack-sm">
                                        <p className="ss-muted ss-small">{formatSpecs(selectedPlan)}</p>
                                        {selectedPlan.description && (
                                            <p className="ss-muted ss-small ss-pre">{selectedPlan.description}</p>
                                        )}
                                    </div>
                                )}

                                <div aria-live="polite" className="ss-stack-sm">
                                    {planId !== null && previewLoading && (
                                        <p className="ss-muted ss-small">配置先を確認中…</p>
                                    )}
                                    {planId !== null && !previewLoading && previewError && (
                                        <Alert type="warning" title="配置先を取得できませんでした">
                                            {previewError}
                                        </Alert>
                                    )}
                                    {planId !== null && !previewLoading && preview && preview.available && preview.node && (
                                        <Alert type="info" title="配置先のプレビュー">
                                            配置先は <strong>{preview.node.name}</strong> になる予定です（割当後の空きメモリ{' '}
                                            {formatMegabytes(preview.node.free_memory_after)}・空きポート{' '}
                                            {preview.node.free_ports}）。
                                        </Alert>
                                    )}
                                    {planId !== null && !previewLoading && preview && !preview.available && (
                                        <Alert type="warning" title="空きがありません">
                                            {preview.message ?? 'このプランを配置できるノードがありません。'}
                                        </Alert>
                                    )}
                                </div>

                                {limitCheck && !limitCheck.allowed && (
                                    <Alert type="warning" title="上限に達しているため作成できません">
                                        {limitCheck.reasons.join(' ')}
                                    </Alert>
                                )}

                                {formError && (
                                    <Alert type="danger" title="サーバーを作成できませんでした">
                                        {formError}
                                    </Alert>
                                )}

                                <div className="ss-row ss-end">
                                    <Button type="submit" color="primary" isLoading={submitting} disabled={submitDisabled}>
                                        作成する
                                    </Button>
                                </div>
                            </form>
                        )}
                    </Card>

                    <Card title={`作成したサーバー（${overview.servers.length}台）`}>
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
