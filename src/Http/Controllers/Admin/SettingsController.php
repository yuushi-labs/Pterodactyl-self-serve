<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Admin;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use YuushiLabs\SelfServe\Models\SelfServeSetting;
use YuushiLabs\SelfServe\Support\Payloads;

/**
 * /api/admin/extensions/self-serve/settings
 *
 * GET and PATCH the global default limits. 0 means unlimited.
 */
final class SettingsController extends AdminController
{
    public function show(Request $request): JsonResponse
    {
        $this->ensureRootAdmin($request);

        return new JsonResponse(['settings' => Payloads::settings(SelfServeSetting::current())]);
    }

    public function update(Request $request): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $validated = $request->validate([
            'default_max_servers' => ['required', 'integer', 'min:0', 'max:1000000'],
            'default_max_memory' => ['required', 'integer', 'min:0', 'max:104857600'],
            'default_max_disk' => ['required', 'integer', 'min:0', 'max:1048576000'],
            'default_max_cpu' => ['required', 'integer', 'min:0', 'max:100000000'],
        ]);

        $settings = SelfServeSetting::current();
        $settings->fill($validated);
        $settings->save();

        return new JsonResponse(['settings' => Payloads::settings($settings)]);
    }
}
