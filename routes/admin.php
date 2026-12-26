<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Route;
use Pterodactyl\Http\Middleware\Api\Admin\RequireSessionAuthentication;
use YuushiLabs\SelfServe\Http\Controllers\Admin\EggController;
use YuushiLabs\SelfServe\Http\Controllers\Admin\NodeController;
use YuushiLabs\SelfServe\Http\Controllers\Admin\PlanController;
use YuushiLabs\SelfServe\Http\Controllers\Admin\SettingsController;
use YuushiLabs\SelfServe\Http\Controllers\Admin\UpdateController;
use YuushiLabs\SelfServe\Http\Controllers\Admin\UserLimitController;

/*
|--------------------------------------------------------------------------
| Self-serve admin API routes (prefix: /api/admin/extensions/self-serve)
|--------------------------------------------------------------------------
|
| Mounted by SelfServeServiceProvider::registerApiRoutes() in the admin API stack
| (root administrators only, admin API rate limiter). Every route below also
| requires an authenticated panel session, not an API key, and each controller
| repeats the root-administrator check.
|
| Route keys: Panel v2 models (Pterodactyl\Models\Model) use `uuid` as their route key
| (#[RouteKey('uuid')]), so Panel models are bound explicitly by uuid here:
|   - {node:uuid}  -> Pterodactyl\Models\Node
|   - {user:uuid}  -> Pterodactyl\Models\User
| This extension's own SelfServePlan uses its integer id: {plan:id}.
|
| Paths under /api/admin/extensions/<id>/ that the panel reserves for itself:
|   /settings (GET, PATCH), /icon (GET), /enable (POST), /disable (POST) and /forms.
| The global default limit therefore lives at /default-limits, and the update
| endpoints live under /updates.
|
*/

Route::middleware(RequireSessionAuthentication::class)->group(function (): void {
    Route::get('/eggs', [EggController::class, 'index'])->name('eggs.index');

    Route::get('/plans', [PlanController::class, 'index'])->name('plans.index');
    Route::post('/plans', [PlanController::class, 'store'])->name('plans.store');
    Route::patch('/plans/{plan:id}', [PlanController::class, 'update'])->whereNumber('plan')->name('plans.update');
    Route::post('/plans/{plan:id}/toggle', [PlanController::class, 'toggle'])->whereNumber('plan')->name('plans.toggle');
    Route::delete('/plans/{plan:id}', [PlanController::class, 'destroy'])->whereNumber('plan')->name('plans.destroy');

    Route::get('/default-limits', [SettingsController::class, 'show'])->name('default-limits.show');
    Route::patch('/default-limits', [SettingsController::class, 'update'])->name('default-limits.update');

    Route::get('/users', [UserLimitController::class, 'index'])->name('users.index');
    Route::patch('/users/{user:uuid}/limits', [UserLimitController::class, 'update'])->name('users.limits.update');
    Route::delete('/users/{user:uuid}/limits', [UserLimitController::class, 'destroy'])->name('users.limits.destroy');

    Route::get('/nodes', [NodeController::class, 'index'])->name('nodes.index');
    Route::put('/nodes/{node:uuid}', [NodeController::class, 'update'])->name('nodes.update');

    Route::get('/updates/status', [UpdateController::class, 'status'])->name('updates.status');
    Route::post('/updates/check', [UpdateController::class, 'check'])->name('updates.check');
    Route::post('/updates/apply', [UpdateController::class, 'apply'])->name('updates.apply');
    Route::patch('/updates/auto', [UpdateController::class, 'autoUpdate'])->name('updates.auto');
});
