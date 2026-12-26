import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (relative: string) => readFileSync(join(root, relative), 'utf8');

test('LICENSE is the custom non-commercial license in English with a Japanese reference translation', () => {
    const license = read('LICENSE');

    assert.ok(!/^MIT License/m.test(license), 'the old MIT license must be gone');
    assert.ok(license.includes('Copyright (c) 2026 yuushi-labs'));
    assert.ok(license.includes('non-commercial purposes only'));
    assert.ok(license.includes('Commercial use'), 'commercial use must be prohibited');
    assert.ok(license.includes('Sale, trade, or paid transfer'), 'resale and paid transfer must be prohibited');
    assert.ok(license.includes('Misrepresentation of authorship'), 'claiming authorship must be prohibited');
    assert.ok(license.includes('AS IS'), 'the no-warranty clause is required');
    assert.ok(license.includes('日本語での参考訳'), 'a Japanese reference translation is included');
    assert.ok(license.includes('商用利用'));
    assert.ok(license.includes('売買・取引・有償譲渡'));
    assert.ok(license.includes('自作発言'));
});

test('package manifests point at the new license and no MIT reference remains', () => {
    const pkg = JSON.parse(read('package.json'));
    const composer = JSON.parse(read('composer.json'));
    const readme = read('README.md');

    assert.equal(pkg.license, 'SEE LICENSE IN LICENSE');
    assert.notEqual(composer.license, 'MIT');
    assert.ok(composer.license === 'proprietary' || composer.license === 'SEE LICENSE IN LICENSE');

    for (const [file, contents] of [
        ['package.json', read('package.json')],
        ['composer.json', read('composer.json')],
        ['README.md', readme],
    ] as const) {
        assert.ok(!/\bMIT\b/.test(contents), `${file} must not mention MIT anymore`);
    }
    assert.ok(readme.includes('LICENSE'), 'README must link the license');
    assert.ok(readme.includes('yuushi-labs'));
});
