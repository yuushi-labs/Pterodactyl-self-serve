<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;

#[Fillable([
    'server_id',
    'user_id',
    'plan_id',
])]
class SelfServeServer extends Model
{
    protected $table = 'self_serve_servers';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'server_id' => 'integer',
            'user_id' => 'integer',
            'plan_id' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<Server, $this>
     */
    public function server(): BelongsTo
    {
        return $this->belongsTo(Server::class, 'server_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /**
     * @return BelongsTo<SelfServePlan, $this>
     */
    public function plan(): BelongsTo
    {
        return $this->belongsTo(SelfServePlan::class, 'plan_id');
    }
}
