<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Support;

/**
 * Strict three-part SemVer comparison (major.minor.patch) for release versions.
 *
 * Pre-release and build suffixes are not accepted: the updater only considers
 * official, non-prerelease GitHub releases with numeric tags.
 */
final class SemVer
{
    /**
     * @return array{int, int, int}|null
     */
    public static function parse(string $version): ?array
    {
        $trimmed = trim($version);
        if (preg_match('/^v?(\d+)\.(\d+)\.(\d+)$/', $trimmed, $matches) !== 1) {
            return null;
        }

        return [(int) $matches[1], (int) $matches[2], (int) $matches[3]];
    }

    public static function isValid(string $version): bool
    {
        return self::parse($version) !== null;
    }

    public static function compare(string $left, string $right): ?int
    {
        $a = self::parse($left);
        $b = self::parse($right);
        if ($a === null || $b === null) {
            return null;
        }

        foreach ([0, 1, 2] as $index) {
            if ($a[$index] !== $b[$index]) {
                return $a[$index] <=> $b[$index];
            }
        }

        return 0;
    }

    public static function isNewer(string $candidate, string $current): bool
    {
        $result = self::compare($candidate, $current);

        return $result !== null && $result > 0;
    }
}
