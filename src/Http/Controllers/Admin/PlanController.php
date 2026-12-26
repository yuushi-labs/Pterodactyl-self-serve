<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Http\Controllers\Admin;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Servers\VariableValidatorService;
use YuushiLabs\SelfServe\Models\SelfServePlan;
use YuushiLabs\SelfServe\Support\Payloads;

/**
 * /api/admin/extensions/self-serve/plans
 *
 *   GET    /plans
 *   POST   /plans
 *   PATCH  /plans/{plan}
 *   POST   /plans/{plan}/toggle
 *   DELETE /plans/{plan}
 */
final class PlanController extends AdminController
{
    public function index(Request $request): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $plans = SelfServePlan::query()
            ->with('egg')
            ->orderBy('sort_order')
            ->orderBy('name')
            ->orderBy('id')
            ->get()
            ->map(static fn (SelfServePlan $plan): array => Payloads::adminPlan($plan))
            ->values()
            ->all();

        return new JsonResponse(['plans' => $plans]);
    }

    public function store(Request $request, VariableValidatorService $variables): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $data = $request->validate($this->rules(true));
        $egg = Egg::query()->with('variables')->find((int) $data['egg_id']);
        if (! $egg instanceof Egg) {
            throw ValidationException::withMessages(['egg_id' => '選択した Egg が見つかりません。']);
        }

        $environment = $this->normalizeEnvironment($egg, $data['environment'] ?? []);
        $this->validateEnvironment($variables, $egg, $environment);

        $data['environment'] = $environment;
        $data['enabled'] = isset($data['enabled']) ? (bool) $data['enabled'] : true;
        $data['sort_order'] = isset($data['sort_order']) ? (int) $data['sort_order'] : 0;

        $plan = SelfServePlan::query()->create($data);
        $plan->load('egg');

        return new JsonResponse(['plan' => Payloads::adminPlan($plan)], 201);
    }

    public function update(Request $request, SelfServePlan $plan, VariableValidatorService $variables): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $data = $request->validate($this->rules(false));

        $eggId = array_key_exists('egg_id', $data) ? (int) $data['egg_id'] : $plan->egg_id;
        $egg = Egg::query()->with('variables')->find($eggId);
        if (! $egg instanceof Egg) {
            throw ValidationException::withMessages(['egg_id' => '選択した Egg が見つかりません。']);
        }

        if (array_key_exists('environment', $data)) {
            $environment = $this->normalizeEnvironment($egg, $data['environment']);
            $this->validateEnvironment($variables, $egg, $environment);
            $data['environment'] = $environment;
        }

        if (array_key_exists('enabled', $data)) {
            $data['enabled'] = (bool) $data['enabled'];
        }

        $plan->fill($data);
        $plan->save();
        $plan->load('egg');

        return new JsonResponse(['plan' => Payloads::adminPlan($plan)]);
    }

    public function toggle(Request $request, SelfServePlan $plan): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $plan->enabled = ! $plan->enabled;
        $plan->save();
        $plan->load('egg');

        return new JsonResponse(['plan' => Payloads::adminPlan($plan)]);
    }

    public function destroy(Request $request, SelfServePlan $plan): JsonResponse
    {
        $this->ensureRootAdmin($request);

        $plan->delete();

        return new JsonResponse(['deleted' => true]);
    }

    /**
     * @return array<string, list<mixed>>
     */
    private function rules(bool $creating): array
    {
        $presence = $creating ? 'required' : 'sometimes';

        return [
            'name' => [$presence, 'string', 'min:1', 'max:100'],
            'egg_id' => [$presence, 'integer', 'exists:eggs,id'],
            'description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'memory' => [$presence, 'integer', 'min:1', 'max:1048576'],
            'disk' => [$presence, 'integer', 'min:1', 'max:10485760'],
            'cpu' => [$presence, 'integer', 'min:1', 'max:100000'],
            'swap' => [$presence, 'integer', 'min:0', 'max:1048576'],
            'io' => [$presence, 'integer', 'min:10', 'max:1000'],
            'environment' => ['sometimes', 'nullable', 'array'],
            'enabled' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:-10000', 'max:10000'],
        ];
    }

    /**
     * Keeps only variables the egg defines and stores them as strings.
     *
     * @return array<string, string>
     */
    private function normalizeEnvironment(Egg $egg, mixed $environment): array
    {
        if ($environment === null) {
            return [];
        }

        if (! is_array($environment)) {
            throw ValidationException::withMessages(['environment' => '環境変数の初期値はオブジェクト形式で指定してください。']);
        }

        $allowed = $egg->variables->pluck('env_variable')->all();
        $normalized = [];
        foreach ($environment as $key => $value) {
            if (! is_string($key) || ! in_array($key, $allowed, true)) {
                throw ValidationException::withMessages(['environment' => 'この Egg に存在しない環境変数です: '.(is_string($key) ? $key : '?')]);
            }
            if ($value === null) {
                $normalized[$key] = '';
                continue;
            }
            if (! is_scalar($value)) {
                throw ValidationException::withMessages(['environment' => '環境変数の値は文字列で指定してください: '.$key]);
            }
            $normalized[$key] = is_bool($value) ? ($value ? '1' : '0') : (string) $value;
        }

        return $normalized;
    }

    /**
     * Rejects a plan whose environment values (merged over the egg defaults) would fail
     * the egg's own rules when a user tries to create a server with it.
     *
     * @param  array<string, string>  $environment
     */
    private function validateEnvironment(VariableValidatorService $variables, Egg $egg, array $environment): void
    {
        $merged = [];
        foreach ($egg->variables as $variable) {
            $merged[$variable->env_variable] = (string) ($variable->default_value ?? '');
        }
        foreach ($environment as $key => $value) {
            $merged[$key] = $value;
        }

        $variables->validate($egg, $merged, User::USER_LEVEL_ADMIN);
    }
}
