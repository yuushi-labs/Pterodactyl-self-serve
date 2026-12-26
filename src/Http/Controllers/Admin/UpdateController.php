<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Admin;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use YuushiLabs\SelfServe\Exceptions\SelfServeException;
use YuushiLabs\SelfServe\Services\UpdateManager;

/**
 * /api/admin/extensions/self-serve/updates
 *
 *   GET   /updates/status  stored update state (no network request)
 *   POST  /updates/check   check GitHub Releases for the latest version
 *   POST  /updates/apply   download, verify and install the latest release
 *   PATCH /updates/auto    body { "auto_update": true|false }
 *
 * None of these paths are reserved by Panel v2, which owns /settings, /icon,
 * /enable, /disable and /forms under /api/admin/extensions/<id>.
 */
final class UpdateController extends AdminController
{
    public function __construct(
        private readonly UpdateManager $updates,
    ) {}

    public function status(Request $request): JsonResponse
    {
        $this->ensureRootAdmin($request);

        return new JsonResponse(['update' => $this->updates->status()]);
    }

    public function check(Request $request): JsonResponse
    {
        $this->ensureRootAdmin($request);

        try {
            $update = $this->updates->check();
        } catch (SelfServeException $exception) {
            return $this->failure($exception);
        }

        return new JsonResponse(['update' => $update]);
    }

    public function apply(Request $request): JsonResponse
    {
        $this->ensureRootAdmin($request);

        try {
            $result = $this->updates->apply();
        } catch (SelfServeException $exception) {
            return $this->failure($exception);
        }

        return new JsonResponse($result);
    }

    public function autoUpdate(Request $request): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $validated = $request->validate([
            'auto_update' => ['required', 'boolean'],
        ]);

        return new JsonResponse(['update' => $this->updates->setAutoUpdate((bool) $validated['auto_update'])]);
    }

    private function failure(SelfServeException $exception): JsonResponse
    {
        return new JsonResponse([
            'error' => $exception->getMessage(),
            'update' => $this->updates->status(),
        ], $exception->status());
    }
}
