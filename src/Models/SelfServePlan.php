<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Pterodactyl\Models\Egg;

#[Fillable([
    'name',
    'egg_id',
    'description',
    'memory',
    'disk',
    'cpu',
    'swap',
    'io',
    'environment',
    'enabled',
    'sort_order',
])]
class SelfServePlan extends Model
{
    protected $table = 'self_serve_plans';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'egg_id' => 'integer',
            'memory' => 'integer',
            'disk' => 'integer',
            'cpu' => 'integer',
            'swap' => 'integer',
            'io' => 'integer',
            'environment' => 'array',
            'enabled' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<Egg, $this>
     */
    public function egg(): BelongsTo
    {
        return $this->belongsTo(Egg::class, 'egg_id');
    }

    /**
     * @return HasMany<SelfServeServer, $this>
     */
    public function servers(): HasMany
    {
        return $this->hasMany(SelfServeServer::class, 'plan_id');
    }
}
