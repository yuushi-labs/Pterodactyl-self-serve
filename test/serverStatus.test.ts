import test from 'node:test';
import assert from 'node:assert/strict';
import { serverStatusBadge } from '../src/client/lib/serverStatus.ts';

test('serverStatusBadge maps Pterodactyl server states to Japanese labels', () => {
    assert.deepEqual(serverStatusBadge(null), { label: '利用可能', tone: 'success' });
    assert.deepEqual(serverStatusBadge(''), { label: '利用可能', tone: 'success' });
    assert.deepEqual(serverStatusBadge('installing'), { label: 'インストール中', tone: 'warning' });
    assert.deepEqual(serverStatusBadge('install_failed'), { label: 'インストール失敗', tone: 'danger' });
    assert.deepEqual(serverStatusBadge('reinstall_failed'), { label: '再インストール失敗', tone: 'danger' });
    assert.deepEqual(serverStatusBadge('suspended'), { label: '一時停止中', tone: 'warning' });
    assert.deepEqual(serverStatusBadge('restoring_backup'), { label: 'バックアップ復元中', tone: 'info' });
    assert.deepEqual(serverStatusBadge('something_new'), { label: 'something_new', tone: 'neutral' });
});
