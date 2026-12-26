import type { ChangeEvent, ReactNode } from 'react';
import { Input, Label } from '@pterodactyl/sdk';

export function Field({
    label,
    htmlFor,
    hint,
    error,
    children,
}: {
    label: ReactNode;
    htmlFor?: string;
    hint?: ReactNode;
    error?: string | null;
    children: ReactNode;
}) {
    return (
        <div className="ss-field">
            <Label htmlFor={htmlFor}>{label}</Label>
            {children}
            {hint && <span className="ss-muted ss-small">{hint}</span>}
            {error && (
                <span className="ss-error ss-small" role="alert">
                    {error}
                </span>
            )}
        </div>
    );
}

export function TextField({
    id,
    label,
    value,
    onChange,
    placeholder,
    hint,
    error,
    required,
    maxLength,
    autoFocus,
    type = 'text',
    min,
    max,
    disabled,
}: {
    id: string;
    label: ReactNode;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    hint?: ReactNode;
    error?: string | null;
    required?: boolean;
    maxLength?: number;
    autoFocus?: boolean;
    type?: 'text' | 'number';
    min?: number;
    max?: number;
    disabled?: boolean;
}) {
    return (
        <Field label={label} htmlFor={id} hint={hint} error={error}>
            <Input
                id={id}
                type={type}
                value={value}
                onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
                placeholder={placeholder}
                required={required}
                maxLength={maxLength}
                autoFocus={autoFocus}
                min={min}
                max={max}
                disabled={disabled}
                aria-invalid={error ? true : undefined}
            />
        </Field>
    );
}
