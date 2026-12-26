<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Route;
use Pterodactyl\Http\Middleware\Api\Admin\RequireSessionAuthentication;
use YuushiLabs\SelfServe\Http\Controllers\Admin\EggController;
use YuushiLabs\SelfServe\Http\Controllers\Admin\NodeController;
use YuushiLabs\SelfServe\Http\Controllers\Admin\PlanController;
use YuushiLabs\SelfServe\Http\Controllers\Admin\SettingsController;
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
*/

Route::middleware(RequireSessionAuthentication::class)->group(function (): void {
    Route::get('/eggs', [EggController::class, 'index'])->name('eggs.index');

    Route::get('/plans', [PlanController::class, 'index'])->name('plans.index');
    Route::post('/plans', [PlanController::class, 'store'])->name('plans.store');
    Route::patch('/plans/{plan}', [PlanController::class, 'update'])->whereNumber('plan')->name('plans.update');
    Route::post('/plans/{plan}/toggle', [PlanController::class, 'toggle'])->whereNumber('plan')->name('plans.toggle');
    Route::delete('/plans/{plan}', [PlanController::class, 'destroy'])->whereNumber('plan')->name('plans.destroy');

    Route::get('/settings', [SettingsController::class, 'show'])->name('settings.show');
    Route::patch('/settings', [SettingsController::class, 'update'])->name('settings.update');

    Route::get('/users', [UserLimitController::class, 'index'])->name('users.index');
    Route::patch('/users/{user}/limits', [UserLimitController::class, 'update'])->name('users.limits.update');
    Route::delete('/users/{user}/limits', [UserLimitController::class, 'destroy'])->name('users.limits.destroy');

    Route::get('/nodes', [NodeController::class, 'index'])->name('nodes.index');
    Route::put('/nodes/{node}', [NodeController::class, 'update'])->whereNumber('node')->name('nodes.update');
});
