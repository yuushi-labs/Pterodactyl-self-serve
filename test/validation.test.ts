import test from 'node:test';
import assert from 'node:assert/strict';
import {
    confirmationMatches,
    normalizeName,
    parseInteger,
    parseNonNegativeInteger,
    parsePositiveInteger,
    validateServerName,
} from '../src/client/lib/validation.ts';

test('normalizeName trims ASCII and ideographic spaces', () => {
    assert.equal(normalizeName('  マイクラ鯖  '), 'マイクラ鯖');
    assert.equal(normalizeName('\u3000テスト\u3000'), 'テスト');
    assert.equal(normalizeName('\t a \n'), 'a');
});

test('validateServerName enforces required text, length and control characters', () => {
    assert.equal(validateServerName('マイクラ鯖'), null);
    assert.equal(validateServerName('   '), 'サーバー名を入力してください。');
    assert.equal(validateServerName('\u3000'), 'サーバー名を入力してください。');
    assert.equal(validateServerName('a'.repeat(191)), null);
    assert.equal(validateServerName('あ'.repeat(191)), null);
    assert.equal(validateServerName('a'.repeat(192)), 'サーバー名は191文字以内で入力してください。');
    assert.equal(validateServerName('あ'.repeat(192)), 'サーバー名は191文字以内で入力してください。');
    assert.equal(validateServerName('bad\u0007name'), 'サーバー名に制御文字は使用できません。');
});

test('confirmationMatches requires the exact server name', () => {
    assert.equal(confirmationMatches('マイクラ鯖', 'マイクラ鯖'), true);
    assert.equal(confirmationMatches('マイクラ鯖', ' マイクラ鯖 '), true);
    assert.equal(confirmationMatches('マイクラ鯖', 'マイクラ'), false);
    assert.equal(confirmationMatches('マイクラ鯖', 'マイクラさば'), false);
    assert.equal(confirmationMatches('', ''), false);
});

test('integer parsers validate sign, emptiness and bounds', () => {
    assert.deepEqual(parseInteger('42'), { value: 42, error: null });
    assert.deepEqual(parseInteger('-10'), { value: -10, error: null });
    assert.deepEqual(parseInteger(''), { value: null, error: null });
    assert.equal(parseInteger('', { allowEmpty: false }).error, '値を入力してください。');
    assert.equal(parseInteger('1.5').error, '整数で入力してください。');
    assert.equal(parseInteger('abc').error, '整数で入力してください。');
    assert.equal(parseInteger('99999999999999999999').error, '値が大きすぎます。');

    assert.deepEqual(parseNonNegativeInteger('0'), { value: 0, error: null });
    assert.equal(parseNonNegativeInteger('-1').error, '0 以上の整数で入力してください。');

    assert.deepEqual(parsePositiveInteger('1'), { value: 1, error: null });
    assert.equal(parsePositiveInteger('0').error, '1 以上の整数で入力してください。');
    assert.equal(parsePositiveInteger('').error, '値を入力してください。');
});
