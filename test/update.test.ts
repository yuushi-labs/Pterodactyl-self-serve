import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    compareSemver,
    formatUpdateTimestamp,
    formatVersion,
    isNewerVersion,
    parseSemver,
    updateSummary,
    type UpdateStatusLike,
} from '../src/client/lib/update.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (relative: string) => readFileSync(join(root, relative), 'utf8');

const baseStatus: UpdateStatusLike = {
    current_version: '1.1.0',
    latest_version: '1.2.0',
    update_available: true,
    auto_update: false,
    last_update_check_at: '2026-12-26T02:51:05+00:00',
    last_update_error: null,
    release_url: 'https://github.com/yuushi-labs/Pterodactyl-self-serve/releases/tag/v1.2.0',
};

test('SemVer helper accepts strict X.Y.Z versions and compares them numerically', () => {
    assert.deepEqual(parseSemver('1.1.0'), [1, 1, 0]);
    assert.deepEqual(parseSemver('v1.10.2'), [1, 10, 2]);
    assert.equal(parseSemver('1.1'), null);
    assert.equal(parseSemver('1.1.0-rc.1'), null);
    assert.equal(parseSemver(null), null);

    assert.equal(compareSemver('1.10.0', '1.9.0'), 1);
    assert.equal(compareSemver('1.1.0', '1.1.0'), 0);
    assert.equal(compareSemver('1.0.9', '1.1.0'), -1);
    assert.equal(compareSemver('bad', '1.1.0'), null);
});

test('only a newer version is treated as an installable update', () => {
    assert.equal(isNewerVersion('1.2.0', '1.1.0'), true);
    assert.equal(isNewerVersion('v1.2.0', '1.1.0'), true);
    assert.equal(isNewerVersion('1.1.0', '1.1.0'), false);
    assert.equal(isNewerVersion('1.0.2', '1.1.0'), false);
    assert.equal(isNewerVersion('1.1.0-rc.1', '1.1.0'), false);
    assert.equal(isNewerVersion(null, '1.1.0'), false);
});

test('version labels and update summaries are human readable', () => {
    assert.equal(formatVersion('1.1.0'), 'v1.1.0');
    assert.equal(formatVersion('v1.1.0'), 'v1.1.0');
    assert.equal(formatVersion(null), '—');
    assert.equal(formatUpdateTimestamp(null), '未確認');
    assert.equal(formatUpdateTimestamp('not-a-date'), '未確認');
    assert.match(formatUpdateTimestamp('2026-12-26T02:51:05+00:00'), /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);

    assert.match(updateSummary(baseStatus), /新しいバージョン v1\.2\.0 が利用可能です/);
    assert.match(updateSummary({ ...baseStatus, update_available: false, latest_version: '1.1.0' }), /最新バージョン v1\.1\.0 を確認済み/);
    assert.match(updateSummary({ ...baseStatus, update_available: false, latest_version: null }), /まだ更新を確認していません/);
});

test('the updater uses Panel\'s InstallsExtensions contract and only after SHA-256 verification', () => {
    const manager = read('src/Services/UpdateManager.php');

    assert.ok(manager.includes('Pterodactyl\\Contracts\\Extensions\\InstallsExtensions'), 'must use the official InstallsExtensions contract');
    assert.ok(manager.includes('->install($packagePath, true, true)'), 'install() must keep the extension enabled and replace the installed copy');

    const checksumAt = manager.indexOf('$this->assertChecksum($packagePath, $sums, $release[\'package_name\'], $release[\'version\']);');
    const manifestAt = manager.indexOf('$this->assertPackageMatchesRelease($packagePath, $release[\'version\']);');
    const installAt = manager.indexOf('$this->installer->install($packagePath, true, true)');
    assert.ok(checksumAt > 0 && manifestAt > 0 && installAt > 0, 'verification and install calls must exist');
    assert.ok(checksumAt < installAt, 'checksum verification must run before install()');
    assert.ok(manifestAt < installAt, 'package identity verification must run before install()');

    assert.ok(manager.includes("hash_equals($expected, strtolower($actual))"), 'SHA-256 must be compared with hash_equals');
    assert.ok(manager.includes("hash_file('sha256', $packagePath)"), 'the downloaded file SHA-256 must be computed');
    assert.ok(manager.includes('SHA256SUMS.txt'), 'SHA256SUMS.txt must be fetched');
});

test('the updater only talks to the fixed GitHub Releases source and validates redirects', () => {
    const manager = read('src/Services/UpdateManager.php');

    assert.ok(manager.includes("'https://api.github.com/repos/yuushi-labs/Pterodactyl-self-serve/releases/latest'"));
    assert.ok(manager.includes("'https://github.com/yuushi-labs/Pterodactyl-self-serve/releases/download/'"));
    assert.ok(manager.includes("'release-assets.githubusercontent.com'"));
    assert.ok(manager.includes("'objects.githubusercontent.com'"));
    assert.ok(manager.includes("'allow_redirects' => false"), 'redirects must be handled manually');
    assert.ok(manager.includes('assertReleaseDownloadUrl($current)'), 'the initial download URL must be validated');
    assert.ok(manager.includes('assertRedirectUrl($location)'), 'every redirect target must be validated');
    assert.ok(manager.includes("$scheme !== 'https'"), 'non-HTTPS URLs must be refused');
    assert.ok(manager.includes('isset($parts[\'user\'])'), 'URLs with credentials must be refused');
    assert.ok(manager.includes('MAX_REDIRECTS'), 'redirects must be bounded');
});

test('the updater rejects drafts and prereleases and only installs strictly newer versions', () => {
    const manager = read('src/Services/UpdateManager.php');

    assert.ok(manager.includes("($data['draft'] ?? true) !== false"));
    assert.ok(manager.includes("($data['prerelease'] ?? true) !== false"));
    assert.ok(manager.includes('SemVer::isNewer($release[\'version\'], $current)'), 'SemVer comparison gates install');
    assert.ok(manager.includes("preg_match('/^v(\\d+)\\.(\\d+)\\.(\\d+)$/', $tag"));
});

test('downloads are bounded, locked against overlap and temporary files are always cleaned up', () => {
    const manager = read('src/Services/UpdateManager.php');

    assert.ok(manager.includes('->connectTimeout(self::CONNECT_TIMEOUT)'));
    assert.ok(manager.includes('->timeout($timeout)'));
    assert.ok(manager.includes('MAX_PACKAGE_BYTES'));
    assert.ok(manager.includes('on_headers'));
    assert.ok(manager.includes('Cache::lock(self::LOCK_KEY, self::LOCK_SECONDS)'));
    assert.ok(manager.includes('$lock->get()'), 'the lock must be acquired non-blockingly');
    assert.ok(manager.includes('File::deleteDirectory($directory)'), 'temp directory must be deleted');
    assert.ok(manager.includes('} finally {'), 'cleanup must run in finally');
    assert.ok(manager.includes('self-serve-updates'), 'temp files live under storage/app/self-serve-updates');
});

test('the daily schedule and admin endpoints are wired with root-admin session auth only', () => {
    const provider = read('src/SelfServeServiceProvider.php');
    assert.ok(provider.includes('$this->registerSchedule(function (Schedule $schedule): void {'));
    assert.ok(provider.includes('app(UpdateManager::class)->scheduled()'));
    assert.ok(provider.includes('->daily()'));

    const manager = read('src/Services/UpdateManager.php');
    assert.ok(manager.includes('if (! (bool) $settings->auto_update) {'), 'the scheduled run installs only when auto update is ON');
    assert.ok(read('database/migrations/2026_12_26_000006_add_update_state_to_self_serve_settings_table.php').includes("->default(false)"), 'auto_update defaults to OFF');
    assert.ok(manager.includes("'auto_update' => (bool) $settings->auto_update"));

    // Laravel requires ->name() before ->withoutOverlapping() on a scheduled callback.
    const nameAt = provider.indexOf("->name('self-serve:auto-update')");
    const overlapAt = provider.indexOf('->withoutOverlapping(');
    assert.ok(nameAt > 0 && overlapAt > 0, 'the schedule must be named and use withoutOverlapping');
    assert.ok(nameAt < overlapAt, '->name() must come before ->withoutOverlapping()');

    const routes = read('routes/admin.php');
    for (const fragment of [
        "Route::get('/updates/status'",
        "Route::post('/updates/check'",
        "Route::post('/updates/apply'",
        "Route::patch('/updates/auto'",
    ]) {
        assert.ok(routes.includes(fragment), `routes/admin.php must contain ${fragment}`);
    }
    // Updates routes sit inside the RequireSessionAuthentication group (same as all admin routes).
    const sessionGroup = routes.slice(routes.indexOf('Route::middleware(RequireSessionAuthentication::class)'));
    assert.ok(sessionGroup.includes("'/updates/apply'"));

    const controller = read('src/Http/Controllers/Admin/UpdateController.php');
    const rootChecks = controller.match(/\$this->ensureRootAdmin\(\$request\);/g) ?? [];
    assert.equal(rootChecks.length, 4, 'every update endpoint must re-check root_admin (403)');
    assert.ok(controller.includes('extends AdminController'));
});

test('update state uses a new additive migration and leaves the v1.0.0 migrations untouched', () => {
    const directory = join(root, 'database', 'migrations');
    const files = readdirSync(directory).filter((file) => file.endsWith('.php')).sort();
    const updateMigration = files.find((file) => file.includes('add_update_state_to_self_serve_settings_table'));
    assert.ok(updateMigration, 'an additive update-state migration must exist');

    const migration = read(`database/migrations/${updateMigration}`);
    assert.ok(migration.includes("Schema::table('self_serve_settings'"));
    assert.ok(!migration.includes("Schema::create('self_serve_settings'"), 'existing tables must not be recreated');
    for (const column of ['auto_update', 'last_update_check_at', 'latest_known_version', 'last_update_error']) {
        assert.ok(migration.includes(`'${column}'`), `the migration must add ${column}`);
    }
    assert.ok(migration.includes("->default(false)"), 'auto_update must default to OFF');

    const original = files.filter((file) => file.startsWith('2026_12_26_00000') && file !== updateMigration);
    assert.equal(original.length, 5, 'the five v1.0.0 migrations must remain');
    const settings = read('database/migrations/2026_12_26_000002_create_self_serve_settings_table.php');
    assert.ok(settings.includes("Schema::create('self_serve_settings'"));
    assert.ok(!settings.includes('auto_update'), 'the v1.0.0 migration must not be rewritten');

    const model = read('src/Models/SelfServeSetting.php');
    for (const column of ['auto_update', 'last_update_check_at', 'latest_known_version', 'last_update_error']) {
        assert.ok(model.includes(`'${column}'`), `SelfServeSetting must allow ${column}`);
    }
});

test('the admin screen adds an update tab with check and one-click apply, default OFF', () => {
    const screen = read('src/client/screens/AdminSelfServeScreen.tsx');
    assert.ok(screen.includes("{ id: 'updates', label: 'アップデート' }"));
    assert.ok(screen.includes('<UpdatesTab'));
    assert.ok(screen.includes('更新画面を開く'), 'the admin screen notifies when an update is available');

    const tab = read('src/client/components/admin/UpdatesTab.tsx');
    for (const fragment of ['今すぐ確認', '今すぐ更新', '自動アップデートを有効にする', 'fetchUpdateStatus', 'checkForUpdates', 'applyUpdate', 'setAutoUpdate']) {
        assert.ok(tab.includes(fragment), `UpdatesTab must contain ${fragment}`);
    }

    const api = read('src/client/api.ts');
    for (const path of ['/updates/status', '/updates/check', '/updates/apply', '/updates/auto']) {
        assert.ok(api.includes(path), `api.ts must call ${path}`);
    }
    for (const reserved of ['`${ADMIN_BASE}/settings`', '/updates/enable', '/updates/disable']) {
        assert.ok(!api.includes(reserved), `api.ts must not use ${reserved}`);
    }
});

test('the extension is released as v1.1.1 or newer', () => {
    const manifest = JSON.parse(read('extension.json'));
    const pkg = JSON.parse(read('package.json'));
    assert.equal(manifest.version, pkg.version);
    const againstCurrent = compareSemver(manifest.version, '1.1.1');
    assert.ok(againstCurrent !== null && againstCurrent >= 0, `expected >= 1.1.1, got ${manifest.version}`);
    assert.ok(read('README.md').includes(`v${manifest.version}`));
});
