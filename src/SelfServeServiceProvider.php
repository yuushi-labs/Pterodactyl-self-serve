<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe;

use Pterodactyl\Extensions\ExtensionProvider;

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

        // database/migrations is registered for every enabled extension by the panel.
    }
}
