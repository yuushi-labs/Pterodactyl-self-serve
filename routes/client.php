<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Route;
use Pterodactyl\Http\Middleware\Api\Admin\RequireSessionAuthentication;
use YuushiLabs\SelfServe\Http\Controllers\Client\CreateServerController;
use YuushiLabs\SelfServe\Http\Controllers\Client\DeleteServerController;
use YuushiLabs\SelfServe\Http\Controllers\Client\OverviewController;
use YuushiLabs\SelfServe\Http\Controllers\Client\PlacementPreviewController;

/*
|--------------------------------------------------------------------------
| Self-serve client API routes (prefix: /api/client/extensions/self-serve)
|--------------------------------------------------------------------------
|
| Mounted by SelfServeServiceProvider::registerApiRoutes() with the client API
| middleware stack: session (or API key) authentication, two-factor check and the
| client API rate limiter. State-changing routes also require a panel session
| (RequireSessionAuthentication), so they are CSRF-protected and cannot be driven
| by an API key.
|
*/

Route::get('/overview', OverviewController::class)->name('overview');
Route::get('/preview', PlacementPreviewController::class)->name('preview');

Route::middleware(RequireSessionAuthentication::class)->group(function (): void {
    Route::post('/servers', CreateServerController::class)->name('servers.store');
    Route::delete('/servers/{serverUuid}', DeleteServerController::class)
        ->where('serverUuid', '[0-9a-fA-F-]{36}')
        ->name('servers.destroy');
});
