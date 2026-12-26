<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Pterodactyl\Models\User;

#[Fillable([
    'user_id',
    'max_servers',
    'max_memory',
    'max_disk',
    'max_cpu',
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
            'max_memory' => 'integer',
            'max_disk' => 'integer',
            'max_cpu' => 'integer',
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
