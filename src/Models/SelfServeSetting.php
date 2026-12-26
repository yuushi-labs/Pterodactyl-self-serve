<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * The single settings row holding the global default server count limit and the
 * update state (automatic updates OFF by default, last check, known version, error).
 *
 * The v1.0.0 table also has default_max_memory / default_max_disk / default_max_cpu
 * columns. They are kept (NOT NULL with defaults) for compatibility with existing
 * installations but are no longer read or written: the only user limit is the server
 * count (default_max_servers), and 0 means unlimited.
 */
#[Fillable([
    'default_max_servers',
    'auto_update',
    'last_update_check_at',
    'latest_known_version',
    'last_update_error',
])]
class SelfServeSetting extends Model
{
    protected $table = 'self_serve_settings';

    public const int DEFAULT_MAX_SERVERS = 2;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'default_max_servers' => 'integer',
            'auto_update' => 'boolean',
            'last_update_check_at' => 'datetime',
        ];
    }

    /**
     * The single settings row, created with the documented defaults on first use.
     */
    public static function current(): self
    {
        $settings = self::query()->orderBy('id')->first();
        if ($settings instanceof self) {
            return $settings;
        }

        return self::query()->create([
            'default_max_servers' => self::DEFAULT_MAX_SERVERS,
            'auto_update' => false,
        ]);
    }
}
