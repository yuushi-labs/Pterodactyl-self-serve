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
    Select,
    Spinner,
    Switch,
    Table,
    TextArea,
    toast,
    type TableColumn,
} from '@pterodactyl/sdk';
import { createPlan, deletePlan, fetchEggs, fetchPlans, togglePlan, updatePlan } from '../../api';
import { formatSpecs } from '../../lib/format';
import {
    normalizeName,
    parseInteger,
    parseNonNegativeInteger,
    parsePositiveInteger,
    type ParsedInteger,
} from '../../lib/validation';
import type { AdminPlan, EggInfo, PlanInput } from '../../types';
import { Field, TextField } from '../Fields';

export default function PlansTab() {
    const [eggs, setEggs] = useState<EggInfo[] | null>(null);
    const [plans, setPlans] = useState<AdminPlan[] | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [togglingId, setTogglingId] = useState<number | null>(null);

    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<AdminPlan | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [eggList, planList] = await Promise.all([fetchEggs(), fetchPlans()]);
            setEggs(eggList);
            setPlans(planList);
        } catch (cause) {
            setError(httpErrorToHuman(cause));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const openCreate = () => {
        setEditing(null);
        setFormOpen(true);
    };

    const openEdit = (plan: AdminPlan) => {
        setEditing(plan);
        setFormOpen(true);
    };

    const handleToggle = async (plan: AdminPlan) => {
        setTogglingId(plan.id);
        try {
            const updated = await togglePlan(plan.id);
            toast.success(updated.enabled ? 'プランを公開しました。' : 'プランを非公開にしました。');
            await load();
        } catch (cause) {
            toast.error(httpErrorToHuman(cause));
        } finally {
            setTogglingId(null);
        }
    };

    const columns: readonly TableColumn<AdminPlan>[] = useMemo(
        () => [
            { id: 'sort', label: '並び順', cell: (plan) => plan.sort_order },
            {
                id: 'name',
                label: 'プラン名',
                cell: (plan) => (
                    <div className="ss-stack-sm">
                        <span>{plan.name}</span>
                        {plan.description && <span className="ss-muted ss-small ss-pre">{plan.description}</span>}
                    </div>
                ),
            },
            { id: 'egg', label: 'Egg', cell: (plan) => plan.egg_name ?? '削除済み' },
            { id: 'specs', label: 'スペック', cell: (plan) => formatSpecs(plan) },
            {
                id: 'environment',
                label: '環境変数',
                cell: (plan) => (
                    <span className="ss-muted ss-small">{Object.keys(plan.environment ?? {}).length} 項目</span>
                ),
            },
            {
                id: 'enabled',
                label: '状態',
                cell: (plan) => (
                    <Badge tone={plan.enabled ? 'success' : 'neutral'} variant="soft">
                        {plan.enabled ? '公開中' : '非公開'}
                    </Badge>
                ),
            },
            {
                id: 'actions',
                label: '操作',
                cell: (plan) => (
                    <div className="ss-row">
                        <Button size="small" isSecondary onClick={() => openEdit(plan)}>
                            編集
                        </Button>
                        <Button
                            size="small"
                            isSecondary
                            isLoading={togglingId === plan.id}
                            onClick={() => void handleToggle(plan)}
                        >
                            {plan.enabled ? '非公開にする' : '公開する'}
                        </Button>
                        <Dialog.ConfirmTrigger
                            title="プランを削除しますか？"
                            confirm="削除する"
                            trigger={({ onClick }) => (
                                <Button size="small" color="red" onClick={onClick}>
                                    削除
                                </Button>
                            )}
                            onConfirmed={async (_event, close) => {
                                try {
                                    await deletePlan(plan.id);
                                    toast.success('プランを削除しました。');
                                    await load();
                                } catch (cause) {
                                    toast.error(httpErrorToHuman(cause));
                                } finally {
                                    close();
                                }
                            }}
                        >
                            プラン「{plan.name}」を削除します。このプランで作成済みのサーバーはそのまま残ります。
                        </Dialog.ConfirmTrigger>
                    </div>
                ),
            },
        ],
        [togglingId],
    );

    return (
        <div className="ss-stack">
            <Card
                title="プラン一覧"
                actions={
                    <div className="ss-row">
                        <Button isSecondary size="small" onClick={() => void load()} isLoading={loading}>
                            更新
                        </Button>
                        <Button color="primary" size="small" onClick={openCreate} disabled={!eggs || eggs.length === 0}>
                            プランを追加
                        </Button>
                    </div>
                }
            >
                {loading && !plans ? (
                    <Spinner size="base" centered />
                ) : error && !plans ? (
                    <Alert type="danger" title="プラン一覧を取得できませんでした">
                        {error}
                    </Alert>
                ) : plans ? (
                    <>
                        {eggs && eggs.length === 0 && (
                            <Alert type="warning" title="Egg がありません">
                                プランを作成するには、先に Panel の Admin → Eggs から Egg を登録してください。
                            </Alert>
                        )}
                        <Table
                            rows={plans}
                            columns={columns}
                            keyOf={(plan) => String(plan.id)}
                            isFetching={loading}
                            emptyState={
                                <Empty size="compact">
                                    <EmptyHeader>
                                        <EmptyTitle>プランがまだありません</EmptyTitle>
                                        <EmptyDescription>
                                            「プランを追加」から、ユーザーが選べるサーバープランを登録してください。
                                        </EmptyDescription>
                                    </EmptyHeader>
                                </Empty>
                            }
                        />
                        {error && <p className="ss-error ss-small ss-mt">{error}</p>}
                    </>
                ) : null}
            </Card>

            <PlanFormDialog
                open={formOpen}
                plan={editing}
                eggs={eggs ?? []}
                onClose={() => setFormOpen(false)}
                onSaved={async () => {
                    await load();
                }}
            />
        </div>
    );
}

function PlanFormDialog({
    open,
    plan,
    eggs,
    onClose,
    onSaved,
}: {
    open: boolean;
    plan: AdminPlan | null;
    eggs: EggInfo[];
    onClose: () => void;
    onSaved: () => void | Promise<void>;
}) {
    const [name, setName] = useState('');
    const [eggId, setEggId] = useState<number | null>(null);
    const [description, setDescription] = useState('');
    const [memory, setMemory] = useState('1024');
    const [disk, setDisk] = useState('2048');
    const [cpu, setCpu] = useState('100');
    const [swap, setSwap] = useState('0');
    const [io, setIo] = useState('500');
    const [sortOrder, setSortOrder] = useState('0');
    const [enabled, setEnabled] = useState(true);
    const [environment, setEnvironment] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) {
            return;
        }

        setName(plan?.name ?? '');
        setEggId(plan?.egg_id ?? eggs[0]?.id ?? null);
        setDescription(plan?.description ?? '');
        setMemory(plan ? String(plan.memory) : '1024');
        setDisk(plan ? String(plan.disk) : '2048');
        setCpu(plan ? String(plan.cpu) : '100');
        setSwap(plan ? String(plan.swap) : '0');
        setIo(plan ? String(plan.io) : '500');
        setSortOrder(plan ? String(plan.sort_order) : '0');
        setEnabled(plan?.enabled ?? true);
        setEnvironment(plan ? { ...(plan.environment ?? {}) } : {});
        setFormError(null);
    }, [open, plan, eggs]);

    const selectedEgg = useMemo(() => eggs.find((egg) => egg.id === eggId) ?? null, [eggs, eggId]);

    const handleEggChange = (nextEggId: number) => {
        setEggId(nextEggId);
        // Initial values belong to the previous egg; reset to the new egg's defaults.
        setEnvironment({});
    };

    const handleSave = async () => {
        setFormError(null);

        const trimmedName = normalizeName(name);
        if (trimmedName === '') {
            setFormError('プラン名を入力してください。');
            return;
        }
        if (eggId === null || selectedEgg === null) {
            setFormError('Egg を選択してください。');
            return;
        }

        const errors: string[] = [];
        const requireInteger = (
            label: string,
            result: ParsedInteger,
            min: number,
            max: number,
        ): number | null => {
            if (result.error !== null) {
                errors.push(`${label}: ${result.error}`);
                return null;
            }
            if (result.value === null || result.value < min || result.value > max) {
                errors.push(`${label}: ${min}〜${max} の整数で入力してください。`);
                return null;
            }
            return result.value;
        };

        const memoryValue = requireInteger('メモリ (MB)', parsePositiveInteger(memory), 1, 1048576);
        const diskValue = requireInteger('ディスク (MB)', parsePositiveInteger(disk), 1, 10485760);
        const cpuValue = requireInteger('CPU (%)', parsePositiveInteger(cpu), 1, 100000);
        const swapValue = requireInteger('スワップ (MB)', parseNonNegativeInteger(swap, { allowEmpty: false }), 0, 1048576);
        const ioValue = requireInteger('IO ウェイト', parseNonNegativeInteger(io, { allowEmpty: false }), 10, 1000);
        const sortValue = requireInteger('並び順', parseInteger(sortOrder, { allowEmpty: false }), -10000, 10000);

        if (
            errors.length > 0 ||
            memoryValue === null ||
            diskValue === null ||
            cpuValue === null ||
            swapValue === null ||
            ioValue === null ||
            sortValue === null
        ) {
            setFormError(errors.join(' / '));
            return;
        }

        const env: Record<string, string> = {};
        for (const variable of selectedEgg.variables) {
            env[variable.env_variable] = environment[variable.env_variable] ?? variable.default_value;
        }

        const input: PlanInput = {
            name: trimmedName,
            egg_id: eggId,
            description: normalizeName(description) === '' ? null : description,
            memory: memoryValue,
            disk: diskValue,
            cpu: cpuValue,
            swap: swapValue,
            io: ioValue,
            environment: env,
            enabled,
            sort_order: sortValue,
        };

        setSaving(true);
        try {
            if (plan) {
                await updatePlan(plan.id, input);
                toast.success('プランを更新しました。');
            } else {
                await createPlan(input);
                toast.success('プランを追加しました。');
            }
            await onSaved();
            onClose();
        } catch (cause) {
            setFormError(httpErrorToHuman(cause));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog
            open={open}
            onClose={() => {
                if (!saving) {
                    onClose();
                }
            }}
            preventExternalClose={saving}
            title={plan ? 'プランを編集' : 'プランを追加'}
            description="ユーザーがサーバーを作成するときに選べるプランです。スペックと環境変数の初期値を決めます。"
        >
            <div className="ss-stack ss-dialog-scroll">
                <div className="ss-form-grid">
                    <TextField
                        id="ss-plan-name"
                        label="プラン名"
                        value={name}
                        onChange={setName}
                        placeholder="例: マイクラ ライト"
                        maxLength={100}
                        required
                    />
                    <Field label="Egg" htmlFor="ss-plan-egg">
                        <Select
                            id="ss-plan-egg"
                            value={eggId}
                            options={eggs.map((egg) => ({ value: egg.id, label: egg.name }))}
                            placeholder="Egg を選択"
                            searchPlaceholder="Egg を検索"
                            emptyMessage="一致する Egg がありません"
                            onChange={(value) => handleEggChange(Number(value))}
                        />
                    </Field>
                </div>

                <Field label="説明" htmlFor="ss-plan-description">
                    <TextArea
                        id="ss-plan-description"
                        value={description}
                        onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setDescription(event.target.value)}
                        rows={2}
                        maxLength={2000}
                        placeholder="ユーザー向けのプラン説明（任意）"
                    />
                </Field>

                <div className="ss-form-grid">
                    <TextField
                        id="ss-plan-memory"
                        label="メモリ (MB)"
                        type="number"
                        min={1}
                        value={memory}
                        onChange={setMemory}
                    />
                    <TextField
                        id="ss-plan-disk"
                        label="ディスク (MB)"
                        type="number"
                        min={1}
                        value={disk}
                        onChange={setDisk}
                    />
                    <TextField
                        id="ss-plan-cpu"
                        label="CPU (%)"
                        type="number"
                        min={1}
                        value={cpu}
                        onChange={setCpu}
                        hint="100% = 1 コア相当"
                    />
                    <TextField
                        id="ss-plan-swap"
                        label="スワップ (MB)"
                        type="number"
                        min={0}
                        value={swap}
                        onChange={setSwap}
                    />
                    <TextField
                        id="ss-plan-io"
                        label="IO ウェイト"
                        type="number"
                        min={10}
                        max={1000}
                        value={io}
                        onChange={setIo}
                        hint="10〜1000"
                    />
                    <TextField
                        id="ss-plan-sort"
                        label="並び順"
                        type="number"
                        value={sortOrder}
                        onChange={setSortOrder}
                        hint="小さいほど上に表示されます"
                    />
                </div>

                <Switch
                    checked={enabled}
                    onChange={setEnabled}
                    label="プランを公開する"
                    description="オフにするとユーザーのプラン一覧に表示されず、選択できません。"
                />

                {selectedEgg && (
                    <div className="ss-stack-sm">
                        <p className="ss-section-title">
                            環境変数の初期値{' '}
                            <span className="ss-muted ss-small">（{selectedEgg.name}）</span>
                        </p>
                        {selectedEgg.variables.length === 0 ? (
                            <p className="ss-muted ss-small">この Egg には環境変数がありません。</p>
                        ) : (
                            <div className="ss-form-grid">
                                {selectedEgg.variables.map((variable) => (
                                    <Field
                                        key={variable.env_variable}
                                        label={
                                            <>
                                                {variable.name}{' '}
                                                <span className="ss-mono ss-muted ss-small">{variable.env_variable}</span>
                                            </>
                                        }
                                        htmlFor={`ss-plan-env-${variable.env_variable}`}
                                        hint={variable.description ?? undefined}
                                    >
                                        <Input
                                            id={`ss-plan-env-${variable.env_variable}`}
                                            value={environment[variable.env_variable] ?? variable.default_value}
                                            onChange={(event: ChangeEvent<HTMLInputElement>) =>
                                                setEnvironment((current) => ({
                                                    ...current,
                                                    [variable.env_variable]: event.target.value,
                                                }))
                                            }
                                        />
                                    </Field>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {formError && (
                    <Alert type="danger" title="保存できませんでした">
                        {formError}
                    </Alert>
                )}
            </div>
            <Dialog.Footer>
                <Button isSecondary onClick={onClose} disabled={saving}>
                    キャンセル
                </Button>
                <Button color="primary" isLoading={saving} onClick={() => void handleSave()}>
                    {plan ? '変更を保存' : 'プランを追加'}
                </Button>
            </Dialog.Footer>
        </Dialog>
    );
}
