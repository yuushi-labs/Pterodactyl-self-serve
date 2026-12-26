import test from 'node:test';
import assert from 'node:assert/strict';
import { canCreateWithPlan, remaining } from '../src/client/lib/limits.ts';
import type { EffectiveLimits, Usage } from '../src/client/types.ts';

const limits: EffectiveLimits = {
    max_servers: 2,
    max_memory: 8192,
    max_disk: 20480,
    max_cpu: 400,
};

const emptyUsage: Usage = { servers: 0, memory: 0, disk: 0, cpu: 0 };

test('remaining returns null for unlimited limits', () => {
    assert.equal(remaining(0, 5), null);
    assert.equal(remaining(3, 1), 2);
    assert.equal(remaining(3, 5), 0);
});

test('canCreateWithPlan allows a plan within every limit', () => {
    const result = canCreateWithPlan(limits, emptyUsage, { memory: 2048, disk: 4096, cpu: 100 });
    assert.equal(result.allowed, true);
    assert.deepEqual(result.reasons, []);
});

test('canCreateWithPlan reports every exceeded limit', () => {
    const usage: Usage = { servers: 2, memory: 8192, disk: 20480, cpu: 400 };
    const result = canCreateWithPlan(limits, usage, { memory: 1024, disk: 1024, cpu: 50 });
    assert.equal(result.allowed, false);
    assert.equal(result.reasons.length, 4);
    assert.match(result.reasons[0], /サーバー台数の上限は 2 台です/);
    assert.match(result.reasons[1], /メモリの上限は 8 GB です/);
    assert.match(result.reasons[2], /ディスクの上限は 20 GB です/);
    assert.match(result.reasons[3], /CPU の上限は 400% です/);
});

test('a limit of 0 means unlimited', () => {
    const unlimited: EffectiveLimits = { max_servers: 0, max_memory: 0, max_disk: 0, max_cpu: 0 };
    const hugeUsage: Usage = { servers: 99, memory: 1048576, disk: 1048576, cpu: 100000 };
    const result = canCreateWithPlan(unlimited, hugeUsage, { memory: 1024, disk: 1024, cpu: 100 });
    assert.equal(result.allowed, true);
});

test('the server count limit triggers before the plan fits', () => {
    const usage: Usage = { servers: 1, memory: 2048, disk: 4096, cpu: 100 };
    const fits = canCreateWithPlan(limits, usage, { memory: 2048, disk: 4096, cpu: 100 });
    assert.equal(fits.allowed, true);
    const tooBig = canCreateWithPlan(limits, usage, { memory: 8192, disk: 4096, cpu: 100 });
    assert.equal(tooBig.allowed, false);
    assert.equal(tooBig.reasons.length, 1);
});
