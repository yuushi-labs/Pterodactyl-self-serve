import test from 'node:test';
import assert from 'node:assert/strict';
import {
    formatDateTime,
    formatMegabytes,
    formatSpecs,
    limitText,
    usagePercent,
} from '../src/client/lib/format.ts';

test('formatMegabytes switches to GB at 1024 MB', () => {
    assert.equal(formatMegabytes(512), '512 MB');
    assert.equal(formatMegabytes(1024), '1 GB');
    assert.equal(formatMegabytes(2048), '2 GB');
    assert.equal(formatMegabytes(1536), '1.5 GB');
    assert.equal(formatMegabytes(0), '0 MB');
    assert.equal(formatMegabytes(-5), '0 MB');
    assert.equal(formatMegabytes(Number.NaN), '0 MB');
});

test('usagePercent returns null for unlimited limits and clamps to 0..100', () => {
    assert.equal(usagePercent(4096, 8192), 50);
    assert.equal(usagePercent(9000, 8192), 100);
    assert.equal(usagePercent(0, 8192), 0);
    assert.equal(usagePercent(3, 0), null);
    assert.equal(usagePercent(3, -1), null);
});

test('limitText labels 0 as unlimited', () => {
    assert.equal(limitText(0), '無制限');
    assert.equal(limitText(3), '3');
});

test('formatSpecs lists memory, disk and CPU', () => {
    assert.equal(formatSpecs({ memory: 1024, disk: 2048, cpu: 100 }), 'メモリ 1 GB / ディスク 2 GB / CPU 100%');
    assert.equal(
        formatSpecs({ memory: 512, disk: 1024, cpu: 50, swap: 256 }),
        'メモリ 512 MB / ディスク 1 GB / CPU 50% / スワップ 256 MB',
    );
});

test('formatDateTime handles empty and invalid values', () => {
    assert.equal(formatDateTime(null), '—');
    assert.equal(formatDateTime('not a date'), '—');
    assert.match(formatDateTime('2026-12-26T10:00:00+09:00'), /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);
});
