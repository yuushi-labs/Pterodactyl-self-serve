import { useEffect, useState } from 'react';
import { Alert, Badge, Button, PageContentBlock, PageHeading } from '@pterodactyl/sdk';
import { fetchUpdateStatus } from '../api';
import { formatVersion } from '../lib/update';
import NodesTab from '../components/admin/NodesTab';
import PlansTab from '../components/admin/PlansTab';
import UpdatesTab from '../components/admin/UpdatesTab';
import UsersTab from '../components/admin/UsersTab';
import type { UpdateStatus } from '../types';

type TabId = 'plans' | 'users' | 'nodes' | 'updates';

const TABS: readonly { id: TabId; label: string }[] = [
    { id: 'plans', label: 'プラン設定' },
    { id: 'users', label: 'ユーザー枠' },
    { id: 'nodes', label: 'Node 自動選択' },
    { id: 'updates', label: 'アップデート' },
];

export default function AdminSelfServeScreen() {
    const [tab, setTab] = useState<TabId>('plans');
    const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);

    useEffect(() => {
        let active = true;
        fetchUpdateStatus()
            .then((current) => {
                if (active) {
                    setUpdateStatus(current);
                }
            })
            .catch(() => {
                // The update tab shows the detailed error.
            });
        return () => {
            active = false;
        };
    }, []);

    return (
        <PageContentBlock title="セルフサービス設定">
            <PageHeading
                title="セルフサービス設定"
                description="ユーザーが作成できるサーバーのプラン、上限、配置先 Node、アップデートを管理します。"
            />
            {updateStatus?.update_available && updateStatus.latest_version && (
                <div className="ss-banner">
                    <Alert type="info" title={`新しいバージョン ${formatVersion(updateStatus.latest_version)} が利用可能です`}>
                        <div className="ss-row">
                            <span>現在 {formatVersion(updateStatus.current_version)} です。アップデートタブから確認・更新できます。</span>
                            <Button size="small" color="primary" onClick={() => setTab('updates')}>
                                更新画面を開く
                            </Button>
                        </div>
                    </Alert>
                </div>
            )}
            <div className="ss-tabs" role="tablist" aria-label="セルフサービス設定のタブ">
                {TABS.map((item) => {
                    const active = tab === item.id;
                    return (
                        <Button
                            key={item.id}
                            role="tab"
                            aria-selected={active}
                            size="small"
                            color={active ? 'primary' : undefined}
                            isSecondary={!active}
                            onClick={() => setTab(item.id)}
                        >
                            {item.label}
                            {item.id === 'updates' && updateStatus?.update_available && (
                                <Badge tone="info" variant="soft">
                                    更新あり
                                </Badge>
                            )}
                        </Button>
                    );
                })}
            </div>
            <div className="ss-tab-panel" role="tabpanel">
                {tab === 'plans' && <PlansTab />}
                {tab === 'users' && <UsersTab />}
                {tab === 'nodes' && <NodesTab />}
                {tab === 'updates' && <UpdatesTab onStatusChange={setUpdateStatus} />}
            </div>
        </PageContentBlock>
    );
}
