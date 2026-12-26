import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardBarState, isClientServersQueryKey } from '../src/client/lib/dashboard.ts';
import type { ClientOverview } from '../src/client/types.ts';

const plan = {
    id: 1,
    name: 'スターター',
    description: null,
    memory: 1024,
    disk: 2048,
    cpu: 100,
    swap: 0,
    io: 500,
    egg_name: 'Paper',
};

const overview = (overrides: Partial<ClientOverview> = {}): ClientOverview => ({
    usage: { servers: 1 },
    limits: { max_servers: 2 },
    plans: [plan],
    servers: [],
    ...overrides,
});

test('dashboard bar is hidden until the overview has a public plan', () => {
    assert.equal(dashboardBarState(null).visible, false);
    assert.equal(dashboardBarState(overview({ plans: [] })).visible, false);
    assert.equal(dashboardBarState(overview()).visible, true);
});

test('dashboard bar shows the server count and stays clickable below the limit', () => {
    const state = dashboardBarState(overview());
    assert.equal(state.canCreate, true);
    assert.equal(state.limitReached, false);
    assert.equal(state.countLabel, '1 / 2 台');
    assert.deepEqual(state.reasons, []);
});

test('dashboard bar disables creation when the server count limit is reached', () => {
    const state = dashboardBarState(overview({ usage: { servers: 2 } }));
    assert.equal(state.visible, true);
    assert.equal(state.canCreate, false);
    assert.equal(state.limitReached, true);
    assert.equal(state.countLabel, '2 / 2 台');
    assert.match(state.reasons[0], /サーバー台数の上限は 2 台です/);
});

test('dashboard bar labels the count as unlimited when max_servers is 0', () => {
    const state = dashboardBarState(overview({ limits: { max_servers: 0 }, usage: { servers: 5 } }));
    assert.equal(state.visible, true);
    assert.equal(state.canCreate, true);
    assert.equal(state.limitReached, false);
    assert.equal(state.countLabel, '5 台（無制限）');
});

test('isClientServersQueryKey matches only the panel dashboard server-list query root', () => {
    assert.equal(isClientServersQueryKey([{ _id: 'clientListClientServers', query: { page: 1 } }]), true);
    assert.equal(isClientServersQueryKey([{ _id: 'clientGetServerResources', path: { server_uuid: 'x' } }]), false);
    assert.equal(isClientServersQueryKey(['clientListClientServers']), false);
    assert.equal(isClientServersQueryKey([]), false);
    assert.equal(isClientServersQueryKey([null]), false);
});
