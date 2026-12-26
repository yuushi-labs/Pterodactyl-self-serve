<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Admin;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\EggVariable;

/**
 * GET /api/admin/extensions/self-serve/eggs
 *
 * Lists eggs with the variables a plan can pre-fill.
 */
final class EggController extends AdminController
{
    public function index(Request $request): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $eggs = Egg::query()
            ->with('variables')
            ->orderBy('name')
            ->get()
            ->map(static function (Egg $egg): array {
                $image = null;
                foreach (($egg->docker_images ?? []) as $candidate) {
                    if (is_string($candidate) && $candidate !== '') {
                        $image = $candidate;
                        break;
                    }
                }

                return [
                    'id' => $egg->id,
                    'name' => $egg->name,
                    'description' => $egg->description,
                    'startup' => $egg->startup,
                    'docker_image' => $image,
                    'variables' => $egg->variables->map(static fn (EggVariable $variable): array => [
                        'name' => $variable->name,
                        'env_variable' => $variable->env_variable,
                        'default_value' => (string) ($variable->default_value ?? ''),
                        'rules' => $variable->rules,
                        'description' => $variable->description,
                        'user_editable' => (bool) $variable->user_editable,
                        'user_viewable' => (bool) $variable->user_viewable,
                    ])->values()->all(),
                ];
            })
            ->values()
            ->all();

        return new JsonResponse(['eggs' => $eggs]);
    }
}
