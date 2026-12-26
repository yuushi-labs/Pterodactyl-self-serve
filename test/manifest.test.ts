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
    const files = readdirSync(directory).filter((file) => file.endsWith('.php')).sort();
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

test('admin routes expose eggs, plans, settings, users and nodes', () => {
    const routes = read('routes/admin.php');
    for (const fragment of [
        "Route::get('/eggs'",
        "Route::get('/plans'",
        "Route::post('/plans'",
        "Route::patch('/plans/{plan}'",
        "Route::post('/plans/{plan}/toggle'",
        "Route::delete('/plans/{plan}'",
        "Route::get('/settings'",
        "Route::patch('/settings'",
        "Route::get('/users'",
        "Route::patch('/users/{user}/limits'",
        "Route::delete('/users/{user}/limits'",
        "Route::get('/nodes'",
        "Route::put('/nodes/{node}'",
        'RequireSessionAuthentication::class',
    ]) {
        assert.ok(routes.includes(fragment), `routes/admin.php must contain ${fragment}`);
    }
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
