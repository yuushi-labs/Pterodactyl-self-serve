<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable([
    'default_max_servers',
    'default_max_memory',
    'default_max_disk',
    'default_max_cpu',
])]
class SelfServeSetting extends Model
{
    protected $table = 'self_serve_settings';

    public const int DEFAULT_MAX_SERVERS = 2;

    public const int DEFAULT_MAX_MEMORY = 8192;

    public const int DEFAULT_MAX_DISK = 20480;

    public const int DEFAULT_MAX_CPU = 400;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'default_max_servers' => 'integer',
            'default_max_memory' => 'integer',
            'default_max_disk' => 'integer',
            'default_max_cpu' => 'integer',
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
            'default_max_memory' => self::DEFAULT_MAX_MEMORY,
            'default_max_disk' => self::DEFAULT_MAX_DISK,
            'default_max_cpu' => self::DEFAULT_MAX_CPU,
        ]);
    }
}
