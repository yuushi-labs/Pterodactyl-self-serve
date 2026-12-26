<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe;

use Illuminate\Console\Scheduling\Schedule;
use Pterodactyl\Extensions\ExtensionProvider;
use YuushiLabs\SelfServe\Services\UpdateManager;

class SelfServeServiceProvider extends ExtensionProvider
{
    public function register(): void
    {
        // No container bindings are needed; services are resolved by the container.
    }

    public function boot(): void
    {
        // Mounts routes/client.php at /api/client/extensions/self-serve and
        // routes/admin.php at /api/admin/extensions/self-serve.
        $this->registerApiRoutes();

        // Once a day: check GitHub Releases for a newer version and, only when the
        // administrator enabled automatic updates, download, verify and install it.
        $this->registerSchedule(function (Schedule $schedule): void {
            $schedule->call(static function (): void {
                app(UpdateManager::class)->scheduled();
            })->daily()->name('self-serve:auto-update')->withoutOverlapping(30);
        });

        // database/migrations is registered for every enabled extension by the panel.
    }
}
