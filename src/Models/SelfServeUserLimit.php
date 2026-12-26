<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Pterodactyl\Models\User;

/**
 * A per-user override of the server count limit (max_servers). NULL falls back to the
 * global default. The v1.0.0 max_memory / max_disk / max_cpu columns stay in the table
 * for compatibility with existing installations but are no longer read or written.
 */
#[Fillable([
    'user_id',
    'max_servers',
])]
class SelfServeUserLimit extends Model
{
    protected $table = 'self_serve_user_limits';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'user_id' => 'integer',
            'max_servers' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
