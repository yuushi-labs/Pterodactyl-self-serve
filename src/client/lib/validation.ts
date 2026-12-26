export const SERVER_NAME_MAX_LENGTH = 191;

/** Trims ASCII and ideographic spaces at both ends, matching the PHP Names::trim(). */
export function normalizeName(value: string): string {
    return value.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
}

export function validateServerName(value: string): string | null {
    const name = normalizeName(value);
    if (name.length === 0) {
        return 'サーバー名を入力してください。';
    }
    if ([...name].length > SERVER_NAME_MAX_LENGTH) {
        return `サーバー名は${SERVER_NAME_MAX_LENGTH}文字以内で入力してください。`;
    }
    if (/[\u0000-\u001f\u007f]/.test(name)) {
        return 'サーバー名に制御文字は使用できません。';
    }
    return null;
}

export function confirmationMatches(serverName: string, typed: string): boolean {
    const expected = normalizeName(serverName);
    return expected.length > 0 && normalizeName(typed) === expected;
}

export interface ParsedInteger {
    value: number | null;
    error: string | null;
}

export function parseInteger(raw: string, options: { allowEmpty?: boolean } = {}): ParsedInteger {
    const trimmed = raw.trim();
    if (trimmed === '') {
        return options.allowEmpty === false
            ? { value: null, error: '値を入力してください。' }
            : { value: null, error: null };
    }
    if (!/^-?\d+$/.test(trimmed)) {
        return { value: null, error: '整数で入力してください。' };
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed)) {
        return { value: null, error: '値が大きすぎます。' };
    }
    return { value: parsed, error: null };
}

export function parseNonNegativeInteger(raw: string, options: { allowEmpty?: boolean } = {}): ParsedInteger {
    const parsed = parseInteger(raw, options);
    if (parsed.error !== null || parsed.value === null) {
        return parsed;
    }
    if (parsed.value < 0) {
        return { value: null, error: '0 以上の整数で入力してください。' };
    }
    return parsed;
}

export function parsePositiveInteger(raw: string): ParsedInteger {
    const parsed = parseNonNegativeInteger(raw, { allowEmpty: false });
    if (parsed.error !== null || parsed.value === null) {
        return parsed;
    }
    if (parsed.value < 1) {
        return { value: null, error: '1 以上の整数で入力してください。' };
    }
    return parsed;
}
