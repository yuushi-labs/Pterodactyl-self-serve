import test from 'node:test';
import assert from 'node:assert/strict';
import { canCreateWithPlan } from '../src/client/lib/limits.ts';
import type { EffectiveLimits, Usage } from '../src/client/types.ts';

const limits: EffectiveLimits = { max_servers: 2 };

const emptyUsage: Usage = { servers: 0 };

test('canCreateWithPlan allows creating a server below the server count limit', () => {
    const result = canCreateWithPlan(limits, emptyUsage);
    assert.equal(result.allowed, true);
    assert.deepEqual(result.reasons, []);
});

test('canCreateWithPlan blocks creating when the server count limit is reached', () => {
    const usage: Usage = { servers: 2 };
    const result = canCreateWithPlan(limits, usage);
    assert.equal(result.allowed, false);
    assert.equal(result.reasons.length, 1);
    assert.match(result.reasons[0], /サーバー台数の上限は 2 台です/);
});

test('the last allowed slot can still be used', () => {
    const usage: Usage = { servers: 1 };
    const result = canCreateWithPlan(limits, usage);
    assert.equal(result.allowed, true);
    assert.deepEqual(result.reasons, []);
});

test('a limit of 0 means unlimited', () => {
    const unlimited: EffectiveLimits = { max_servers: 0 };
    const hugeUsage: Usage = { servers: 99 };
    const result = canCreateWithPlan(unlimited, hugeUsage);
    assert.equal(result.allowed, true);
});
