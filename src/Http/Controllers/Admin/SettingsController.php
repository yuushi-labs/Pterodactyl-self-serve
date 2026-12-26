<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Admin;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use YuushiLabs\SelfServe\Models\SelfServeSetting;
use YuushiLabs\SelfServe\Support\Payloads;

/**
 * /api/admin/extensions/self-serve/default-limits
 *
 * GET and PATCH the global default limit. The only limit is the maximum number of
 * servers (default_max_servers); 0 means unlimited.
 *
 * The path is /default-limits rather than /settings because the panel reserves
 * /api/admin/extensions/<id>/settings for extension settings definitions.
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
        ]);

        $settings = SelfServeSetting::current();
        $settings->fill($validated);
        $settings->save();

        return new JsonResponse(['settings' => Payloads::settings($settings)]);
    }
}
