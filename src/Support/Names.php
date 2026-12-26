<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Support;

/**
 * Server name helpers shared by creation and the delete confirmation step.
 */
final class Names
{
    public const int MAX_LENGTH = 191;

    public static function trim(string $value): string
    {
        $trimmed = preg_replace('/^[\s\x{3000}]+|[\s\x{3000}]+$/u', '', $value);

        return is_string($trimmed) ? $trimmed : trim($value);
    }

    public static function isValid(string $value): bool
    {
        $name = self::trim($value);

        return $name !== ''
            && mb_strlen($name) <= self::MAX_LENGTH
            && preg_match('/[\x00-\x1F\x7F]/', $name) !== 1;
    }
}
