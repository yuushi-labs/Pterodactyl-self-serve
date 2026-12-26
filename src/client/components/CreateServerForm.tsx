import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
    Alert,
    Button,
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyTitle,
    httpErrorToHuman,
    Input,
    Label,
    Select,
    toast,
} from '@pterodactyl/sdk';
import { createSelfServeServer } from '../api';
import { formatSpecs } from '../lib/format';
import { canCreateWithPlan } from '../lib/limits';
import { normalizeName, validateServerName } from '../lib/validation';
import type { ClientOverview, OwnedServer } from '../types';

export interface CreateServerFormProps {
    overview: ClientOverview;
    /** Called after a server was created so the parent can refresh its data. */
    onCreated?: (server: OwnedServer | null) => void | Promise<void>;
    /** Tells the parent that a submit is in flight (a dialog stays open meanwhile). */
    onBusyChange?: (busy: boolean) => void;
    /** Focus the server name field when the form opens (used inside the dashboard dialog). */
    autoFocusName?: boolean;
}

/**
 * The self-serve creation form: server name, public plan and submit. The node
 * and allocation are selected automatically on the server when the form is
 * submitted. Shared by the account screen and the dashboard dialog.
 */
export function CreateServerForm({ overview, onCreated, onBusyChange, autoFocusName = false }: CreateServerFormProps) {
    const [name, setName] = useState('');
    const [planId, setPlanId] = useState<number | null>(() => (overview.plans.length === 1 ? overview.plans[0].id : null));
    const [formError, setFormError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    // Keep the selection valid when plans change (e.g. after a reload).
    useEffect(() => {
        setPlanId((current) => {
            if (current !== null && overview.plans.some((plan) => plan.id === current)) {
                return current;
            }
            return overview.plans.length === 1 ? overview.plans[0].id : null;
        });
    }, [overview.plans]);

    const selectedPlan = useMemo(
        () => overview.plans.find((plan) => plan.id === planId) ?? null,
        [overview.plans, planId],
    );

    const limitCheck = useMemo(() => {
        if (!selectedPlan) {
            return null;
        }
        return canCreateWithPlan(overview.limits, overview.usage);
    }, [overview.limits, overview.usage, selectedPlan]);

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
        onBusyChange?.(true);
        setFormError(null);
        try {
            const result = await createSelfServeServer({ name: normalizeName(name), plan_id: planId });
            toast.success('サーバーを作成しました。インストールの完了後に利用できます。');
            setName('');
            await onCreated?.(result.server ?? null);
        } catch (cause) {
            setFormError(httpErrorToHuman(cause));
        } finally {
            setSubmitting(false);
            onBusyChange?.(false);
        }
    };

    if (overview.plans.length === 0) {
        return (
            <Empty size="compact">
                <EmptyHeader>
                    <EmptyTitle>作成できるプランがありません</EmptyTitle>
                    <EmptyDescription>管理者がプランを公開すると、ここからサーバーを作成できます。</EmptyDescription>
                </EmptyHeader>
            </Empty>
        );
    }

    const submitDisabled = submitting || (limitCheck !== null && !limitCheck.allowed);

    return (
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
                        autoFocus={autoFocusName}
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
                    {selectedPlan.description && <p className="ss-muted ss-small ss-pre">{selectedPlan.description}</p>}
                </div>
            )}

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
    );
}
