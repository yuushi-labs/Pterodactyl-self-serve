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
import { parseNonNegativeInteger } from '../../lib/validation';
import type { AdminSettings, AdminUserRow, AdminUsersResponse, LimitOverride } from '../../types';
import { TextField } from '../Fields';

function formatLimit(value: number): string {
    return value <= 0 ? '無制限' : `${value} 台`;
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
    }, [settings]);

    const handleSearch = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setAppliedSearch(searchInput.trim());
    };

    const handleSaveDefaults = async () => {
        setDefaultsError(null);
        const result = parseNonNegativeInteger(defaultServers, { allowEmpty: false });
        if (result.error !== null) {
            setDefaultsError(`サーバー台数: ${result.error}`);
            return;
        }
        if (result.value === null || result.value > 1000000) {
            setDefaultsError('サーバー台数: 0〜1000000 の整数で入力してください。');
            return;
        }

        setSavingDefaults(true);
        try {
            const updated = await updateSettings({ default_max_servers: result.value });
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
                    <span className="ss-numeric">
                        {user.usage.servers} / {formatLimit(user.limits.max_servers)}
                    </span>
                ),
            },
            {
                id: 'override',
                label: '個別上限',
                cell: (user) => {
                    if (!user.overridden) {
                        return <span className="ss-muted ss-small">デフォルト</span>;
                    }
                    return (
                        <div className="ss-stack-sm">
                            <Badge tone="info" variant="soft">
                                個別設定
                            </Badge>
                            <span className="ss-muted ss-small">
                                台数 {user.override.max_servers === null ? 'デフォルト' : formatLimit(user.override.max_servers)}
                            </span>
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
                        個別上限が設定されていないユーザーに適用されます。上限はサーバー台数のみで、0 は無制限です。ユーザーが所有するすべてのサーバー（管理者が割り当てたサーバーを含む）が台数に数えられます。
                    </p>
                    <div className="ss-form-grid">
                        <TextField
                            id="ss-default-servers"
                            label="最大サーバー台数"
                            type="number"
                            min={0}
                            value={defaultServers}
                            onChange={setDefaultServers}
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
    const [busy, setBusy] = useState(false);
    const [resetting, setResetting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    useEffect(() => {
        if (!user) {
            return;
        }
        setServers(user.override.max_servers === null ? '' : String(user.override.max_servers));
        setFormError(null);
        setBusy(false);
        setResetting(false);
    }, [user]);

    const handleSave = async () => {
        if (!user) {
            return;
        }

        setFormError(null);
        const result = parseNonNegativeInteger(servers, { allowEmpty: true });
        if (result.error !== null) {
            setFormError(`サーバー台数: ${result.error}`);
            return;
        }
        if (result.value !== null && result.value > 1000000) {
            setFormError('サーバー台数: 0〜1000000 の整数で入力してください。');
            return;
        }

        const override: LimitOverride = { max_servers: result.value };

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
            description="空欄にした場合は全体のデフォルト上限が使われます。0 は無制限です。"
        >
            {user && (
                <div className="ss-stack">
                    <div className="ss-form-grid">
                        <TextField
                            id="ss-user-max-servers"
                            label="最大サーバー台数"
                            type="number"
                            min={0}
                            value={servers}
                            onChange={setServers}
                            placeholder={defaults ? String(defaults.default_max_servers) : undefined}
                            hint={`空欄ならデフォルト（${
                                defaults ? formatLimit(defaults.default_max_servers) : '—'
                            }）`}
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
