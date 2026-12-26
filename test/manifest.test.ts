import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (relative: string) => readFileSync(join(root, relative), 'utf8');

test('extension.json declares both screens and the provider', () => {
    const manifest = JSON.parse(read('extension.json'));

    assert.equal(manifest.id, 'self-serve');
    assert.equal(manifest.provider, 'YuushiLabs\\SelfServe\\SelfServeServiceProvider');
    assert.deepEqual(manifest.autoload, { 'YuushiLabs\\SelfServe\\': 'src/' });
    assert.equal(manifest.ui.entry, 'dist/client.js');
    assert.equal(manifest.ui.mode, 'native');

    const screens = manifest.ui.screens as { id: string; area: string; path: string }[];
    assert.deepEqual(
        screens.map((screen) => [screen.id, screen.area, screen.path]),
        [
            ['self-serve', 'account', 'self-serve'],
            ['admin-self-serve', 'admin', 'self-serve'],
        ],
    );

    const entry = read('src/client/index.tsx');
    for (const screen of screens) {
        assert.match(entry, new RegExp(`screens\\.register\\('${screen.id}'`), `${screen.id} must be registered`);
    }
});

test('the provider class file exists at the manifest namespace', () => {
    const manifest = JSON.parse(read('extension.json'));
    const className = manifest.provider.split('\\').pop() as string;
    const providerFile = join(root, 'src', `${className}.php`);
    assert.equal(existsSync(providerFile), true);
    const php = readFileSync(providerFile, 'utf8');
    assert.match(php, /namespace YuushiLabs\\SelfServe;/);
    assert.match(php, /class SelfServeServiceProvider extends ExtensionProvider/);
    assert.match(php, /\$this->registerApiRoutes\(\);/);
});

test('five migrations create the documented tables', () => {
    const directory = join(root, 'database', 'migrations');
    // The additive update-state migration (v1.1.0) is checked in test/update.test.ts.
    const files = readdirSync(directory)
        .filter((file) => file.endsWith('.php') && !file.includes('add_update_state_to_self_serve_settings'))
        .sort();
    assert.equal(files.length, 5);

    const expected = ['self_serve_plans', 'self_serve_settings', 'self_serve_user_limits', 'self_serve_nodes', 'self_serve_servers'];
    const sql = files.map((file) => readFileSync(join(directory, file), 'utf8')).join('\n');
    for (const table of expected) {
        assert.match(sql, new RegExp(`Schema::create\\('${table}'`), `${table} must be created`);
    }
    assert.match(sql, /\$table->unsignedInteger\('user_id'\)->unique\(\)/);
    assert.match(sql, /\$table->unsignedInteger\('node_id'\)->unique\(\)/);
    assert.match(sql, /\$table->unsignedInteger\('server_id'\)->unique\(\)/);
    assert.match(sql, /foreign\('plan_id'\)->references\('id'\)->on\('self_serve_plans'\)->nullOnDelete\(\)/);
});

// The /preview route stays available for backward compatibility; v1.1.3 removed its UI.
test('client routes expose overview, preview, create and delete', () => {
    const routes = read('routes/client.php');
    for (const fragment of [
        "Route::get('/overview'",
        "Route::get('/preview'",
        "Route::post('/servers'",
        "Route::delete('/servers/{serverUuid}'",
        'RequireSessionAuthentication::class',
    ]) {
        assert.ok(routes.includes(fragment), `routes/client.php must contain ${fragment}`);
    }
});

test('admin routes expose eggs, plans, default limits, users and nodes with explicit route keys', () => {
    const routes = read('routes/admin.php');
    for (const fragment of [
        "Route::get('/eggs'",
        "Route::get('/plans'",
        "Route::post('/plans'",
        "Route::patch('/plans/{plan:id}'",
        "Route::post('/plans/{plan:id}/toggle'",
        "Route::delete('/plans/{plan:id}'",
        "Route::get('/default-limits'",
        "Route::patch('/default-limits'",
        "Route::get('/users'",
        "Route::patch('/users/{user:uuid}/limits'",
        "Route::delete('/users/{user:uuid}/limits'",
        "Route::get('/nodes'",
        "Route::put('/nodes/{node:uuid}'",
        'RequireSessionAuthentication::class',
    ]) {
        assert.ok(routes.includes(fragment), `routes/admin.php must contain ${fragment}`);
    }
});

test('admin routes never claim paths the panel reserves under /api/admin/extensions/<id>', () => {
    // Panel v2 core registers /api/admin/extensions/{extension}/settings (GET, PATCH),
    // /icon, /enable, /disable, /forms before extension routes are loaded, so an
    // extension route at one of those paths would be shadowed and never reached.
    const routes = read('routes/admin.php');
    const reserved = ['settings', 'icon', 'enable', 'disable', 'forms'];
    const paths = [...routes.matchAll(/Route::(?:get|post|patch|put|delete)\('([^']+)'/g)].map((match) => match[1]);
    assert.ok(paths.length >= 10, 'expected the admin routes to be listed');
    for (const path of paths) {
        const firstSegment = path.split('/').filter(Boolean)[0] ?? '';
        assert.ok(!reserved.includes(firstSegment), `admin route path ${path} collides with the panel's reserved extension path`);
    }
});

test('node and user route parameters bind by uuid, matching what the admin screen sends', () => {
    const routes = read('routes/admin.php');
    // Pterodactyl\Models\Model has #[RouteKey('uuid')]; numeric ids would 404 on binding.
    assert.ok(routes.includes("/nodes/{node:uuid}"), 'node updates must bind by uuid');
    assert.ok(routes.includes("/users/{user:uuid}/limits"), 'user limits must bind by uuid');
    assert.ok(!routes.includes('whereNumber(\'node\')'), 'node route must not require a numeric id');

    const nodesController = read('src/Http/Controllers/Admin/NodeController.php');
    assert.ok(nodesController.includes("'uuid' => $node->uuid"), 'GET /nodes must return each node uuid');

    const api = read('src/client/api.ts');
    assert.ok(api.includes('setNodeEnabled(nodeUuid: string, enabled: boolean)'), 'setNodeEnabled must take the node uuid');
    assert.ok(api.includes('/nodes/${encodeURIComponent(nodeUuid)}'), 'node toggle must PUT /nodes/<uuid>');
    assert.ok(api.includes('/default-limits'), 'settings API must use the non-reserved /default-limits path');
    assert.ok(!api.includes('`${ADMIN_BASE}/settings`'), 'settings API must not use the reserved /settings path');

    const nodesTab = read('src/client/components/admin/NodesTab.tsx');
    assert.ok(nodesTab.includes('setNodeEnabled(node.uuid, enabled)'), 'NodesTab must send node.uuid');
    assert.ok(!nodesTab.includes('setNodeEnabled(node.id'), 'NodesTab must not send the numeric node id');

    const types = read('src/client/types.ts');
    assert.match(types, /interface AdminNodeRow[\s\S]*?uuid: string;/);
});

test('user limits are the server count only (max_servers)', () => {
    const resolver = read('src/Services/LimitResolver.php');
    assert.ok(resolver.includes('max_servers'), 'LimitResolver must check max_servers');
    for (const forbidden of ['max_memory', 'max_disk', 'max_cpu']) {
        assert.ok(!resolver.includes(forbidden), `LimitResolver must not reference ${forbidden}`);
    }

    const usage = read('src/Services/UsageCalculator.php');
    for (const forbidden of ['memory', 'disk', 'cpu']) {
        assert.ok(!usage.includes(forbidden), `UsageCalculator must not total ${forbidden}`);
    }

    const settingsController = read('src/Http/Controllers/Admin/SettingsController.php');
    assert.ok(settingsController.includes("'default_max_servers'"));
    for (const forbidden of ['default_max_memory', 'default_max_disk', 'default_max_cpu']) {
        assert.ok(!settingsController.includes(forbidden), `SettingsController must not validate ${forbidden}`);
    }

    const payloads = read('src/Support/Payloads.php');
    const settingsPayload = payloads.slice(payloads.indexOf('public static function settings'));
    for (const forbidden of ['default_max_memory', 'default_max_disk', 'default_max_cpu']) {
        assert.ok(!settingsPayload.includes(forbidden), `Payloads::settings must not return ${forbidden}`);
    }

    const limitsLib = read('src/client/lib/limits.ts');
    for (const forbidden of ['max_memory', 'max_disk', 'max_cpu']) {
        assert.ok(!limitsLib.includes(forbidden), `limits.ts must not reference ${forbidden}`);
    }

    const usageMeters = read('src/client/components/UsageMeters.tsx');
    for (const forbidden of ['max_memory', 'max_disk', 'max_cpu']) {
        assert.ok(!usageMeters.includes(forbidden), `UsageMeters must not render ${forbidden}`);
    }
});

test('the v1.0.0 migrations stay intact for existing installations', () => {
    const settings = read('database/migrations/2026_12_26_000002_create_self_serve_settings_table.php');
    for (const column of ['default_max_servers', 'default_max_memory', 'default_max_disk', 'default_max_cpu']) {
        assert.ok(settings.includes(`'${column}'`), `settings migration must keep the ${column} column`);
    }
    const userLimits = read('database/migrations/2026_12_26_000003_create_self_serve_user_limits_table.php');
    for (const column of ['max_servers', 'max_memory', 'max_disk', 'max_cpu']) {
        assert.ok(userLimits.includes(`'${column}'`), `user limits migration must keep the ${column} column`);
    }
});

test('extension.json and package.json share the same version', () => {
    const manifest = JSON.parse(read('extension.json'));
    const pkg = JSON.parse(read('package.json'));
    assert.equal(manifest.version, pkg.version);
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
});

test('every PHP source file is strict and balanced enough to load', () => {
    const files: string[] = [];
    const walk = (directory: string) => {
        for (const entry of readdirSync(directory)) {
            const full = join(directory, entry);
            if (statSync(full).isDirectory()) {
                walk(full);
            } else if (entry.endsWith('.php')) {
                files.push(full);
            }
        }
    };
    walk(join(root, 'src'));
    walk(join(root, 'routes'));
    walk(join(root, 'database'));

    assert.ok(files.length >= 20, `expected the PHP sources, found ${files.length}`);

    for (const file of files) {
        const php = readFileSync(file, 'utf8');
        assert.ok(php.startsWith('<?php\n'), `${file} must start with <?php`);
        assert.match(php, /declare\(strict_types=1\);/, `${file} must declare strict types`);
        const openBraces = (php.match(/\{/g) ?? []).length;
        const closeBraces = (php.match(/\}/g) ?? []).length;
        assert.equal(openBraces, closeBraces, `${file} has unbalanced braces`);
        const openParens = (php.match(/\(/g) ?? []).length;
        const closeParens = (php.match(/\)/g) ?? []).length;
        assert.equal(openParens, closeParens, `${file} has unbalanced parentheses`);
        assert.ok(!php.includes('?>'), `${file} must not contain a PHP closing tag`);
    }
});

test('public repo files contain no local workspace paths or personal addresses', () => {
    const scan: string[] = [];
    const walk = (relative: string) => {
        const full = join(root, relative);
        if (statSync(full).isDirectory()) {
            for (const entry of readdirSync(full)) {
                if (['node_modules', 'dist', '.git', 'release', 'release-assets', 'test'].includes(entry)) {
                    continue;
                }
                walk(join(relative, entry));
            }
        } else if (/\.(php|ts|tsx|css|json|md|mjs|yml|yaml)$/.test(relative)) {
            scan.push(relative);
        }
    };
    walk('.');

    assert.ok(scan.includes('extension.json'));
    assert.ok(!scan.some((file) => file.endsWith('node_modules')));

    for (const file of scan) {
        const contents = read(file);
        assert.ok(!contents.includes('/workspace/'), `${file} must not reference a local workspace path`);
        // The release workflow and README document the CI checkout path for the SDK.
        if (!file.startsWith('.github/') && file !== 'README.md') {
            assert.ok(!/file:\.{0,2}\//.test(contents), `${file} must not contain a local file: dependency`);
        }
        assert.ok(!/@gmail\.com|@yahoo\.co\.jp|@icloud\.com/.test(contents), `${file} must not contain a personal email address`);
    }

    const manifest = read('extension.json');
    assert.ok(!manifest.includes('file:'));
});

test('package.json keeps the SDK on the registry version and has check scripts', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.equal(pkg.devDependencies['@pterodactyl/sdk'], '2.0.0');
    assert.equal(pkg.scripts.check, 'npm run test && npm run typecheck && npm run build');
    assert.equal(pkg.scripts.pack, 'node scripts/pack-pteroext.mjs');
    assert.equal(existsSync(join(root, 'package-lock.json')), false);
});

test('release workflow builds, tests and packs a .pteroext on v* tags', (t) => {
    const workflowPath = join(root, '.github', 'workflows', 'release.yml');
    if (!existsSync(workflowPath)) {
        t.diagnostic('release.yml is not present in this checkout; add it from the Release task.');
        return;
    }
    const workflow = readFileSync(workflowPath, 'utf8');
    assert.ok(workflow.includes("tags: ['v*']"));
    assert.ok(workflow.includes('workflow_dispatch'));
    assert.ok(workflow.includes('packages/sdk'));
    assert.ok(workflow.includes('npm test'));
    assert.ok(workflow.includes('npm run typecheck'));
    assert.ok(workflow.includes('npm run build'));
    assert.ok(workflow.includes('pack-pteroext.mjs'));
    assert.ok(workflow.includes('.pteroext'));
});

test('README covers install, update, uninstall and build instructions', () => {
    const readme = read('README.md');
    for (const keyword of ['p:extension:pack', '--replace', 'アンインストール', 'セルフサービス', '.pteroext']) {
        assert.ok(readme.includes(keyword), `README.md must mention ${keyword}`);
    }
});

test('extension.json and package.json versions stay in sync with the README', () => {
    const manifest = JSON.parse(read('extension.json'));
    const pkg = JSON.parse(read('package.json'));
    assert.equal(manifest.version, pkg.version);
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
    assert.ok(read('README.md').includes(`v${manifest.version}`), 'README.md must document the current version');
});

test('dashboard bar is mounted on the dashboard.before slot and reuses the shared creation form', () => {
    // The dashboard.serverList view renders dashboard.before in the classic theme and in
    // the SDK catalogue (views.json); slots.register keeps it theme-safe without views.override.
    const entry = read('src/client/index.tsx');
    assert.match(entry, /slots\.register\('dashboard\.before'/);
    assert.ok(!entry.includes('views.override'), 'dashboard UI must use slots.register, not views.override');
    assert.ok(!entry.includes('server.console'), 'the dashboard bar must not hook a server console slot');

    const bar = read('src/client/components/DashboardSelfServe.tsx');
    assert.ok(bar.includes("from './CreateServerForm'"), 'the dashboard dialog must reuse CreateServerForm');
    assert.ok(bar.includes('compact'), 'the slot component must honour SlotPlacement.compact');
    assert.ok(
        bar.includes("destination={{ extension: 'self-serve', screen: 'self-serve' }}"),
        'link to the account self-serve screen (list, delete, usage)',
    );
    assert.ok(
        bar.includes("destination={{ extension: 'self-serve', screen: 'admin-self-serve' }}"),
        'link to the admin self-serve screen',
    );
    assert.ok(bar.includes('queryClient.invalidateQueries'), 'creating must refresh the dashboard server list');
    assert.ok(bar.includes('isClientServersQueryKey'), 'invalidation must target the clientListClientServers query');
    assert.match(read('src/client/lib/dashboard.ts'), /clientListClientServers/);
    assert.ok(bar.includes('navigate({ to: \'/server/$id\', params: { id: created.uuid } })'), 'link to the new server');

    const screen = read('src/client/screens/SelfServeScreen.tsx');
    assert.ok(screen.includes("from '../components/CreateServerForm'"), 'the account screen must use the shared form');
    assert.ok(!screen.includes('fetchPlacementPreview'), 'the account screen must not call the placement preview API');

    const form = read('src/client/components/CreateServerForm.tsx');
    for (const fragment of ['validateServerName', 'createSelfServeServer', '作成する']) {
        assert.ok(form.includes(fragment), `CreateServerForm must contain ${fragment}`);
    }
});

test('CreateServerForm renders no placement preview and never calls /preview', () => {
    const form = read('src/client/components/CreateServerForm.tsx');
    // The placement preview box, its loading state and its warnings are gone (v1.1.3).
    for (const forbidden of [
        'fetchPlacementPreview',
        'PlacementPreview',
        '/preview',
        'preview',
        '配置先',
        '空きがありません',
        'formatMegabytes',
    ]) {
        assert.ok(!form.toLowerCase().includes(forbidden.toLowerCase()), `CreateServerForm must not contain ${forbidden}`);
    }

    // The simple form (name -> plan -> create) stays, and a failed creation (e.g. no free node) still shows the error.
    for (const fragment of [
        'サーバー名',
        'プラン',
        'validateServerName',
        'createSelfServeServer',
        'httpErrorToHuman',
        'サーバーを作成できませんでした',
        '作成する',
    ]) {
        assert.ok(form.includes(fragment), `CreateServerForm must contain ${fragment}`);
    }
});
