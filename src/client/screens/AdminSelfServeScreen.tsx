import { useState } from 'react';
import { Button, PageContentBlock, PageHeading } from '@pterodactyl/sdk';
import NodesTab from '../components/admin/NodesTab';
import PlansTab from '../components/admin/PlansTab';
import UsersTab from '../components/admin/UsersTab';

type TabId = 'plans' | 'users' | 'nodes';

const TABS: readonly { id: TabId; label: string }[] = [
    { id: 'plans', label: 'プラン設定' },
    { id: 'users', label: 'ユーザー枠' },
    { id: 'nodes', label: 'Node 自動選択' },
];

export default function AdminSelfServeScreen() {
    const [tab, setTab] = useState<TabId>('plans');

    return (
        <PageContentBlock title="セルフサービス設定">
            <PageHeading
                title="セルフサービス設定"
                description="ユーザーが作成できるサーバーのプラン、上限、配置先 Node を管理します。"
            />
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
                        </Button>
                    );
                })}
            </div>
            <div className="ss-tab-panel" role="tabpanel">
                {tab === 'plans' && <PlansTab />}
                {tab === 'users' && <UsersTab />}
                {tab === 'nodes' && <NodesTab />}
            </div>
        </PageContentBlock>
    );
}
