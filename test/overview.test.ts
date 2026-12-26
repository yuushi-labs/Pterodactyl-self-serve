import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (relative: string) => readFileSync(join(root, relative), 'utf8');

// v1.1.2: the usage count (UsageCalculator) and the server list (GET /overview) must
// always agree, and any server the user owns must be listed and deletable, whether or
// not it has a self_serve_servers tracking row.
test('overview lists every server the user owns with the same owner_id query as UsageCalculator', () => {
    const overview = read('src/Http/Controllers/Client/OverviewController.php');
    const usage = read('src/Services/UsageCalculator.php');

    assert.match(
        usage,
        /Server::query\(\)->where\('owner_id', \$userId\)->count\(\)/,
        'UsageCalculator counts every Server row whose owner_id is the user',
    );
    assert.match(
        overview,
        /Server::query\(\)\s*->where\('owner_id', \$user->id\)/,
        'OverviewController must list every Server row whose owner_id is the signed-in user',
    );
    assert.ok(
        !overview.includes("->where('user_id', $user->id)\n            ->with(['server.allocation'"),
        'the server list must not be limited to self_serve_servers tracking rows',
    );
    assert.ok(overview.includes("->whereIn('server_id', \$owned->pluck('id')->all())"), 'tracking rows are looked up by server id');
    assert.ok(overview.includes("->keyBy('server_id')"), 'tracking rows are matched to servers by server_id');

    // A tracked server gets the self-serve payload; an untracked one gets the panel payload.
    assert.ok(overview.includes('Payloads::ownedServer($tracked, $server, $tracked->plan ?? $eggPlan)'), 'tracked servers use the self-serve payload with an egg fallback');
    assert.ok(overview.includes('Payloads::panelServer($server, $eggPlan)'), 'untracked owned servers use the panel payload with the egg-matched plan');

    const ownedAt = overview.indexOf('Payloads::ownedServer(');
    const panelAt = overview.indexOf('Payloads::panelServer(');
    assert.ok(ownedAt > 0 && panelAt > ownedAt, 'tracked servers use ownedServer, untracked ones use panelServer');

    // The response still exposes usage, limits, plans and the server array.
    for (const key of ["'usage' =>", "'limits' =>", "'plans' =>", "'servers' =>"]) {
        assert.ok(overview.includes(key), `overview response must include ${key}`);
    }
});

test('a server without a matching tracked plan falls back to a plan with the same egg_id', () => {
    const overview = read('src/Http/Controllers/Client/OverviewController.php');
    const payloads = read('src/Support/Payloads.php');

    // Plans are indexed by egg_id; enabled (public) plans come first, then the plan order.
    assert.ok(overview.includes('$plansByEgg = SelfServePlan::query()'), 'plans are loaded for the egg fallback');
    assert.match(
        overview,
        /SelfServePlan::query\(\)\s*->orderByDesc\('enabled'\)\s*->orderBy\('sort_order'\)\s*->orderBy\('name'\)\s*->orderBy\('id'\)/,
        'enabled plans must be preferred, then sort_order/name/id',
    );
    assert.ok(overview.includes("->groupBy('egg_id')"), 'plans must be grouped by egg_id');
    assert.ok(overview.includes('$plansByEgg->get($server->egg_id)?->first()'), 'the first matching plan for the server egg_id is used');

    // Priority: a resolvable tracked plan wins; otherwise the egg-matched plan; otherwise null.
    assert.ok(overview.includes('$tracked->plan ?? $eggPlan'), 'tracked plan first, then the egg-matched plan');

    const owned = payloads.slice(payloads.indexOf('public static function ownedServer'), payloads.indexOf('public static function panelServer'));
    assert.ok(owned.includes('$plan = $tracked->plan ?? $fallbackPlan;'), 'ownedServer falls back to the egg-matched plan');
    assert.ok(owned.includes("'source' => 'self_serve'"), 'self-serve servers must be marked source=self_serve');
    assert.ok(owned.includes("'plan_id' => \$tracked->plan_id"), 'self-serve servers carry their plan id');
    assert.ok(owned.includes("'plan_name' => \$plan?->name"), 'self-serve servers carry the resolved plan name (null when unknown)');

    const panel = payloads.slice(payloads.indexOf('public static function panelServer'), payloads.indexOf('public static function settings'));
    assert.ok(panel.includes('public static function panelServer(Server $server, ?SelfServePlan $matchedPlan = null)'), 'panelServer accepts the egg-matched plan');
    assert.ok(panel.includes("'source' => 'panel'"), 'panel-created servers must be marked source=panel');
    assert.ok(panel.includes("'plan_id' => null"), 'panel-created servers have no tracking plan id');
    assert.ok(panel.includes("'plan_name' => \$matchedPlan?->name"), 'panel-created servers show the egg-matched plan name, or null when unknown');
    for (const key of ["'uuid' => \$server->uuid", "'name' => \$server->name", "'status' => \$server->status", "'memory' =>", "'disk' =>", "'cpu' =>", "'node_name' =>", "'allocation' =>", "'created_at' =>"]) {
        assert.ok(panel.includes(key), `panelServer payload must include ${key}`);
    }

    // Both payload shapes share the same keys so the UI table renders either row.
    const keysOf = (source: string) => [...source.matchAll(/^\s+'([a-z_]+)' =>/gm)].map((match) => match[1]).sort();
    assert.deepEqual(keysOf(panel), keysOf(owned), 'ownedServer and panelServer must expose the same keys');

    // CreateServerController still returns an owned server payload after creating a server.
    const create = read('src/Http/Controllers/Client/CreateServerController.php');
    assert.ok(create.includes('Payloads::ownedServer($tracked)'), 'create response must use the owned-server payload');
});

test('ServerRemover deletes any server the user owns, without requiring a tracking row', () => {
    const remover = read('src/Services/ServerRemover.php');

    // Ownership comes from the Panel server row, not from self_serve_servers.
    assert.ok(remover.includes('if ($server->owner_id !== $user->id)'), 'the signed-in user must own the server');
    assert.ok(!remover.includes('$tracked->user_id !== $user->id'), 'the tracking row must no longer gate deletion');
    assert.ok(
        !remover.includes('if (! $tracked instanceof SelfServeServer ||'),
        'a server without a tracking row must still be deletable',
    );
    assert.ok(remover.includes('SelfServeException(\'このサーバーは削除できません。自分が所有するサーバーだけ削除できます。\', 403)'), 'non-owners get 403');

    // Confirmation and exact name match still apply to every server.
    assert.ok(remover.includes("if (! $confirmed)"), 'confirm: true is required');
    assert.ok(remover.includes('Names::trim($confirmName) !== $server->name'), 'the exact server name must be typed');
    assert.ok(remover.includes('throw new SelfServeException(\'サーバーが見つかりません。すでに削除された可能性があります。\', 404)'), 'unknown servers get 404');

    // v1.1.1 fix stays: Panel's delete runs outside DB::transaction, serialised by Cache::lock.
    assert.ok(!remover.includes('DB::transaction('), 'ServerRemover must not wrap deletes->delete() in DB::transaction');
    assert.ok(remover.includes("LOCK_KEY_PREFIX = 'self-serve:delete:'"));
    assert.match(
        remover,
        /Cache::lock\(self::LOCK_KEY_PREFIX\.\$serverUuid, self::LOCK_SECONDS\)\s*->block\(/,
        'deletes of one server must be serialised with a cache lock',
    );

    // The tracking row is removed only after Panel's delete succeeded.
    const deleteAt = remover.indexOf('$this->deletes->delete($server);');
    const trackingDeleteAt = remover.indexOf("SelfServeServer::query()->where('server_id', \$serverId)->delete();");
    const ownedCheckAt = remover.indexOf('if ($server->owner_id !== $user->id)');
    const nameCheckAt = remover.indexOf('Names::trim($confirmName) !== $server->name');
    assert.ok(ownedCheckAt > 0 && nameCheckAt > 0 && deleteAt > 0 && trackingDeleteAt > 0, 'all steps must exist');
    assert.ok(ownedCheckAt < deleteAt && nameCheckAt < deleteAt, 'ownership and name checks run before Panel delete');
    assert.ok(deleteAt < trackingDeleteAt, 'the tracking row is deleted only after Panel delete succeeds');
    assert.ok(remover.includes('if ($tracked instanceof SelfServeServer)'), 'the tracking row delete is conditional on a tracked row');
});

test('the account screen shows plan names and only marks unknown plans as 不明', () => {
    const screen = read('src/client/screens/SelfServeScreen.tsx');
    const types = read('src/client/types.ts');

    assert.match(types, /source: 'self_serve' \| 'panel';/, 'OwnedServer must type the source field');
    assert.ok(screen.includes('所有サーバー一覧（${overview.servers.length}台）'), 'the list title must say 所有サーバー一覧');
    // The plan cell shows plan_name whenever the server resolved to a plan (tracked or
    // egg-matched) and only falls back to 不明 when nothing matched.
    assert.ok(screen.includes("server.plan_name !== null && server.plan_name !== ''"), 'the plan cell branches on plan_name');
    assert.ok(screen.includes('server.plan_name'), 'the plan cell renders the resolved plan name');
    assert.ok(screen.includes('<Badge tone="neutral" variant="soft">\n                            不明\n                        </Badge>'), 'unknown plans show the 不明 badge');
    assert.ok(!screen.includes('管理画面作成'), 'the screen must not use the 管理画面作成 label');
    assert.ok(!screen.includes('パネル作成'), 'the screen must not use the パネル作成 label');
    assert.ok(!screen.includes('削除済み'), 'the plan cell must not use 削除済み; unresolved plans are 不明');
    assert.ok(screen.includes('overview.usage.servers'), 'the screen states the usage count matches the list');
    assert.ok(screen.includes('deleteSelfServeServer(server.uuid, normalizeName(typed))'), 'deletion uses the shared exact-name confirmation');
    assert.ok(screen.includes('confirmationMatches(serverName, typed)'), 'the delete button requires the exact server name');

    // No source file or README may bring back the old label wording.
    const files: string[] = [];
    const walk = (relative: string) => {
        const full = join(root, relative);
        if (statSync(full).isDirectory()) {
            for (const entry of readdirSync(full)) {
                if (['node_modules', 'dist', '.git', 'release', 'release-assets', 'test'].includes(entry)) continue;
                walk(join(relative, entry));
            }
        } else if (/\.(php|ts|tsx|css|json|md|mjs)$/.test(relative)) {
            files.push(relative);
        }
    };
    walk('.');
    for (const file of files) {
        const contents = read(file);
        assert.ok(!contents.includes('管理画面作成'), `${file} must not use 管理画面作成`);
        assert.ok(!contents.includes('パネル作成'), `${file} must not use パネル作成`);
    }
});
