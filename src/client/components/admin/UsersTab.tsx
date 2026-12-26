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
    Spinner,
    Table,
    toast,
    type TableColumn,
} from '@pterodactyl/sdk';
import {
    fetchAdminUsers,
    fetchSettings,
    resetUserLimits,
    updateSettings,
    updateUserLimits,
} from '../../api';
import { formatMegabytes } from '../../lib/format';
import { parseNonNegativeInteger } from '../../lib/validation';
import type { AdminSettings, AdminUserRow, AdminUsersResponse, LimitOverride } from '../../types';
import { TextField } from '../Fields';

function formatLimit(value: number, format: (value: number) => string): string {
    return value <= 0 ? '無制限' : format(value);
}

export default function UsersTab() {
    const [response, setResponse] = useState<AdminUsersResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [searchInput, setSearchInput] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');

    const [settings, setSettings] = useState<AdminSettings | null>(null);
    const [settingsError, setSettingsError] = useState<string | null>(null);
    const [defaultServers, setDefaultServers] = useState('');
    const [defaultMemory, setDefaultMemory] = useState('');
    const [defaultDisk, setDefaultDisk] = useState('');
    const [defaultCpu, setDefaultCpu] = useState('');
    const [defaultsError, setDefaultsError] = useState<string | null>(null);
    const [savingDefaults, setSavingDefaults] = useState(false);

    const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null);

    const loadUsers = useCallback(async (search: string) => {
        setLoading(true);
        setError(null);
        try {
            setResponse(await fetchAdminUsers(search));
        } catch (cause) {
            setError(httpErrorToHuman(cause));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadUsers(appliedSearch);
    }, [loadUsers, appliedSearch]);

    useEffect(() => {
        fetchSettings()
            .then((current) => {
                setSettings(current);
                setSettingsError(null);
            })
            .catch((cause: unknown) => {
                setSettingsError(httpErrorToHuman(cause));
            });
    }, []);

    useEffect(() => {
        if (!settings) {
            return;
        }
        setDefaultServers(String(settings.default_max_servers));
        setDefaultMemory(String(settings.default_max_memory));
        setDefaultDisk(String(settings.default_max_disk));
        setDefaultCpu(String(settings.default_max_cpu));
    }, [settings]);

    const handleSearch = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setAppliedSearch(searchInput.trim());
    };

    const handleSaveDefaults = async () => {
        setDefaultsError(null);
        const errors: string[] = [];
        const parse = (label: string, raw: string, max: number): number | null => {
            const result = parseNonNegativeInteger(raw, { allowEmpty: false });
            if (result.error !== null) {
                errors.push(`${label}: ${result.error}`);
                return null;
            }
            if (result.value === null || result.value > max) {
                errors.push(`${label}: 0〜${max} の整数で入力してください。`);
                return null;
            }
            return result.value;
        };

        const servers = parse('サーバー台数', defaultServers, 1000000);
        const memory = parse('メモリ (MB)', defaultMemory, 104857600);
        const disk = parse('ディスク (MB)', defaultDisk, 1048576000);
        const cpu = parse('CPU (%)', defaultCpu, 100000000);

        if (
            errors.length > 0 ||
            servers === null ||
            memory === null ||
            disk === null ||
            cpu === null
        ) {
            setDefaultsError(errors.join(' / '));
            return;
        }

        setSavingDefaults(true);
        try {
            const updated = await updateSettings({
                default_max_servers: servers,
                default_max_memory: memory,
                default_max_disk: disk,
                default_max_cpu: cpu,
            });
            setSettings(updated);
            toast.success('デフォルト上限を保存しました。');
            await loadUsers(appliedSearch);
        } catch (cause) {
            setDefaultsError(httpErrorToHuman(cause));
        } finally {
            setSavingDefaults(false);
        }
    };

    const columns: readonly TableColumn<AdminUserRow>[] = useMemo(
        () => [
            {
                id: 'user',
                label: 'ユーザー',
                cell: (user) => (
                    <div className="ss-stack-sm">
                        <div className="ss-row">
                            <span>{user.username}</span>
                            {user.root_admin && (
                                <Badge tone="accent" variant="soft">
                                    管理者
                                </Badge>
                            )}
                        </div>
                        <span className="ss-muted ss-small">
                            {user.name || '—'} <span className="ss-mono">{user.email}</span>
                        </span>
                    </div>
                ),
            },
            {
                id: 'usage',
                label: '使用状況 / 上限',
                cell: (user) => (
                    <div className="ss-stack-sm ss-small">
                        <span className="ss-numeric">
                            台数 {user.usage.servers} / {formatLimit(user.limits.max_servers, (value) => `${value} 台`)}
                        </span>
                        <span className="ss-muted ss-numeric">
                            メモリ {formatMegabytes(user.usage.memory)} / {formatLimit(user.limits.max_memory, formatMegabytes)}
                        </span>
                        <span className="ss-muted ss-numeric">
                            ディスク {formatMegabytes(user.usage.disk)} / {formatLimit(user.limits.max_disk, formatMegabytes)}
                        </span>
                        <span className="ss-muted ss-numeric">
                            CPU {user.usage.cpu}% / {formatLimit(user.limits.max_cpu, (value) => `${value}%`)}
                        </span>
                    </div>
                ),
            },
            {
                id: 'override',
                label: '個別上限',
                cell: (user) => {
                    if (!user.overridden) {
                        return <span className="ss-muted ss-small">デフォルト</span>;
                    }
                    const row = user.override;
                    const parts: string[] = [];
                    if (row.max_servers !== null) parts.push(`台数 ${row.max_servers <= 0 ? '無制限' : `${row.max_servers} 台`}`);
                    if (row.max_memory !== null) parts.push(`メモリ ${row.max_memory <= 0 ? '無制限' : formatMegabytes(row.max_memory)}`);
                    if (row.max_disk !== null) parts.push(`ディスク ${row.max_disk <= 0 ? '無制限' : formatMegabytes(row.max_disk)}`);
                    if (row.max_cpu !== null) parts.push(`CPU ${row.max_cpu <= 0 ? '無制限' : `${row.max_cpu}%`}`);
                    return (
                        <div className="ss-stack-sm">
                            <Badge tone="info" variant="soft">
                                個別設定
                            </Badge>
                            <span className="ss-muted ss-small">{parts.join(' / ')}</span>
                        </div>
                    );
                },
            },
            {
                id: 'actions',
                label: '操作',
                cell: (user) => (
                    <div className="ss-row">
                        <Button size="small" isSecondary onClick={() => setEditingUser(user)}>
                            編集
                        </Button>
                        {user.overridden && (
                            <Dialog.ConfirmTrigger
                                title="デフォルト上限に戻しますか？"
                                confirm="戻す"
                                trigger={({ onClick }) => (
                                    <Button size="small" isSecondary onClick={onClick}>
                                        デフォルトに戻す
                                    </Button>
                                )}
                                onConfirmed={async (_event, close) => {
                                    try {
                                        await resetUserLimits(user.uuid);
                                        toast.success(`${user.username} をデフォルト上限に戻しました。`);
                                        await loadUsers(appliedSearch);
                                    } catch (cause) {
                                        toast.error(httpErrorToHuman(cause));
                                    } finally {
                                        close();
                                    }
                                }}
                            >
                                {user.username} の個別上限を削除し、全体のデフォルト上限を使うようにします。
                            </Dialog.ConfirmTrigger>
                        )}
                    </div>
                ),
            },
        ],
        [appliedSearch, loadUsers],
    );

    return (
        <div className="ss-stack">
            <Card title="全体のデフォルト上限">
                {settingsError && (
                    <Alert type="warning" title="設定を取得できませんでした">
                        {settingsError}
                    </Alert>
                )}
                <form
                    className="ss-stack"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void handleSaveDefaults();
                    }}
                    noValidate
                >
                    <p className="ss-muted ss-small">
                        個別上限が設定されていないユーザーに適用されます。0 は無制限です。ユーザーが所有するすべてのサーバー（管理者が割り当てたサーバーを含む）が使用枠に数えられます。
                    </p>
                    <div className="ss-form-grid">
                        <TextField
                            id="ss-default-servers"
                            label="サーバー台数"
                            type="number"
                            min={0}
                            value={defaultServers}
                            onChange={setDefaultServers}
                        />
                        <TextField
                            id="ss-default-memory"
                            label="メモリ (MB)"
                            type="number"
                            min={0}
                            value={defaultMemory}
                            onChange={setDefaultMemory}
                        />
                        <TextField
                            id="ss-default-disk"
                            label="ディスク (MB)"
                            type="number"
                            min={0}
                            value={defaultDisk}
                            onChange={setDefaultDisk}
                        />
                        <TextField
                            id="ss-default-cpu"
                            label="CPU (%)"
                            type="number"
                            min={0}
                            value={defaultCpu}
                            onChange={setDefaultCpu}
                        />
                    </div>
                    {defaultsError && (
                        <Alert type="danger" title="保存できませんでした">
                            {defaultsError}
                        </Alert>
                    )}
                    <div className="ss-row ss-end">
                        <Button type="submit" color="primary" isLoading={savingDefaults} disabled={settings === null}>
                            デフォルト上限を保存
                        </Button>
                    </div>
                </form>
            </Card>

            <Card
                title={`ユーザー一覧（${response?.users.length ?? 0}件${response && response.total > response.users.length ? ` / 全${response.total}件中` : ''}）`}
                actions={
                    <form className="ss-row" onSubmit={handleSearch}>
                        <Input
                            value={searchInput}
                            onChange={(event: ChangeEvent<HTMLInputElement>) => setSearchInput(event.target.value)}
                            placeholder="ユーザー名・メール・名前で検索"
                            aria-label="ユーザーを検索"
                        />
                        <Button type="submit" size="small" isSecondary>
                            検索
                        </Button>
                        {appliedSearch !== '' && (
                            <Button
                                size="small"
                                isSecondary
                                onClick={() => {
                                    setSearchInput('');
                                    setAppliedSearch('');
                                }}
                            >
                                クリア
                            </Button>
                        )}
                    </form>
                }
            >
                {loading && !response ? (
                    <Spinner size="base" centered />
                ) : error && !response ? (
                    <Alert type="danger" title="ユーザー一覧を取得できませんでした">
                        {error}
                    </Alert>
                ) : response ? (
                    <>
                        <Table
                            rows={response.users}
                            columns={columns}
                            keyOf={(user) => user.uuid}
                            isFetching={loading}
                            emptyState={
                                <Empty size="compact">
                                    <EmptyHeader>
                                        <EmptyTitle>ユーザーが見つかりません</EmptyTitle>
                                        <EmptyDescription>検索条件を変えてお試しください。</EmptyDescription>
                                    </EmptyHeader>
                                </Empty>
                            }
                        />
                        {error && <p className="ss-error ss-small ss-mt">{error}</p>}
                    </>
                ) : null}
            </Card>

            <UserLimitDialog
                user={editingUser}
                defaults={settings}
                onClose={() => setEditingUser(null)}
                onSaved={async () => {
                    await loadUsers(appliedSearch);
                }}
            />
        </div>
    );
}

function UserLimitDialog({
    user,
    defaults,
    onClose,
    onSaved,
}: {
    user: AdminUserRow | null;
    defaults: AdminSettings | null;
    onClose: () => void;
    onSaved: () => void | Promise<void>;
}) {
    const [servers, setServers] = useState('');
    const [memory, setMemory] = useState('');
    const [disk, setDisk] = useState('');
    const [cpu, setCpu] = useState('');
    const [busy, setBusy] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    useEffect(() => {
        if (!user) {
            return;
        }
        setServers(user.override.max_servers === null ? '' : String(user.override.max_servers));
        setMemory(user.override.max_memory === null ? '' : String(user.override.max_memory));
        setDisk(user.override.max_disk === null ? '' : String(user.override.max_disk));
        setCpu(user.override.max_cpu === null ? '' : String(user.override.max_cpu));
        setFormError(null);
        setBusy(false);
        setResetting(false);
    }, [user]);

    const handleSave = async () => {
        if (!user) {
            return;
        }

        setFormError(null);
        const errors: string[] = [];
        const parseNullable = (label: string, raw: string, max: number): number | null => {
            const result = parseNonNegativeInteger(raw, { allowEmpty: true });
            if (result.error !== null) {
                errors.push(`${label}: ${result.error}`);
                return null;
            }
            if (result.value !== null && result.value > max) {
                errors.push(`${label}: 0〜${max} の整数で入力してください。`);
                return null;
            }
            return result.value;
        };

        const override: LimitOverride = {
            max_servers: parseNullable('サーバー台数', servers, 1000000),
            max_memory: parseNullable('メモリ (MB)', memory, 104857600),
            max_disk: parseNullable('ディスク (MB)', disk, 1048576000),
            max_cpu: parseNullable('CPU (%)', cpu, 100000000),
        };

        if (errors.length > 0) {
            setFormError(errors.join(' / '));
            return;
        }

        setBusy(true);
        try {
            await updateUserLimits(user.uuid, override);
            toast.success(`${user.username} の個別上限を保存しました。`);
            await onSaved();
            onClose();
        } catch (cause) {
            setFormError(httpErrorToHuman(cause));
        } finally {
            setBusy(false);
        }
    };

    const handleReset = async () => {
        if (!user) {
            return;
        }
        setResetting(true);
        setFormError(null);
        try {
            await resetUserLimits(user.uuid);
            toast.success(`${user.username} をデフォルト上限に戻しました。`);
            await onSaved();
            onClose();
        } catch (cause) {
            setFormError(httpErrorToHuman(cause));
        } finally {
            setResetting(false);
        }
    };

    const pending = busy || resetting;
    const defaultHint = (value: string) => `空欄ならデフォルト（${value}）`;

    return (
        <Dialog
            open={user !== null}
            onClose={() => {
                if (!pending) {
                    onClose();
                }
            }}
            preventExternalClose={pending}
            title={user ? `${user.username} の個別上限` : '個別上限'}
            description="空欄にした項目は全体のデフォルト上限が使われます。0 は無制限です。"
        >
            {user && (
                <div className="ss-stack">
                    <div className="ss-form-grid">
                        <TextField
                            id="ss-user-max-servers"
                            label="サーバー台数"
                            type="number"
                            min={0}
                            value={servers}
                            onChange={setServers}
                            placeholder={defaults ? String(defaults.default_max_servers) : undefined}
                            hint={defaultHint(
                                defaults
                                    ? defaults.default_max_servers <= 0
                                        ? '無制限'
                                        : `${defaults.default_max_servers} 台`
                                    : '—',
                            )}
                        />
                        <TextField
                            id="ss-user-max-memory"
                            label="メモリ (MB)"
                            type="number"
                            min={0}
                            value={memory}
                            onChange={setMemory}
                            placeholder={defaults ? String(defaults.default_max_memory) : undefined}
                            hint={defaultHint(
                                defaults
                                    ? defaults.default_max_memory <= 0
                                        ? '無制限'
                                        : formatMegabytes(defaults.default_max_memory)
                                    : '—',
                            )}
                        />
                        <TextField
                            id="ss-user-max-disk"
                            label="ディスク (MB)"
                            type="number"
                            min={0}
                            value={disk}
                            onChange={setDisk}
                            placeholder={defaults ? String(defaults.default_max_disk) : undefined}
                            hint={defaultHint(
                                defaults
                                    ? defaults.default_max_disk <= 0
                                        ? '無制限'
                                        : formatMegabytes(defaults.default_max_disk)
                                    : '—',
                            )}
                        />
                        <TextField
                            id="ss-user-max-cpu"
                            label="CPU (%)"
                            type="number"
                            min={0}
                            value={cpu}
                            onChange={setCpu}
                            placeholder={defaults ? String(defaults.default_max_cpu) : undefined}
                            hint={defaultHint(
                                defaults
                                    ? defaults.default_max_cpu <= 0
                                        ? '無制限'
                                        : `${defaults.default_max_cpu}%`
                                    : '—',
                            )}
                        />
                    </div>
                    {formError && (
                        <Alert type="danger" title="保存できませんでした">
                            {formError}
                        </Alert>
                    )}
                </div>
            )}
            {user && (
                <Dialog.Footer>
                    {user.overridden && (
                        <Button isSecondary isLoading={resetting} disabled={busy} onClick={() => void handleReset()}>
                            デフォルトに戻す
                        </Button>
                    )}
                    <Button isSecondary onClick={onClose} disabled={pending}>
                        キャンセル
                    </Button>
                    <Button color="primary" isLoading={busy} disabled={resetting} onClick={() => void handleSave()}>
                        保存する
                    </Button>
                </Dialog.Footer>
            )}
        </Dialog>
    );
}
