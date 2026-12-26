<?php

declare(strict_types=1);

namespace YuushiLabs\SelfServe\Services;

use Closure;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Pterodactyl\Contracts\Extensions\InstallsExtensions;
use Pterodactyl\Exceptions\Extensions\ExtensionAlreadyInstalledException;
use Pterodactyl\Exceptions\Extensions\InvalidExtensionException;
use Pterodactyl\Services\Extensions\ExtensionManifest;
use Pterodactyl\Services\Extensions\ExtensionRepository;
use Psr\Http\Message\ResponseInterface;
use Throwable;
use YuushiLabs\SelfServe\Exceptions\SelfServeException;
use YuushiLabs\SelfServe\Models\SelfServeSetting;
use YuushiLabs\SelfServe\Support\SemVer;
use ZipArchive;

/**
 * Checks GitHub Releases for a newer self-serve package and installs it through
 * Panel's InstallsExtensions contract after verifying its SHA-256 checksum.
 *
 * Security and reliability properties:
 *  - release metadata comes only from the fixed GitHub API endpoint of this
 *    repository, and redirects for that request are refused;
 *  - download URLs are built from the fixed GitHub release download prefix and
 *    validated asset names; every redirect hop must stay on HTTPS and on an
 *    allowed GitHub download host, which blocks SSRF through redirects;
 *  - nothing is handed to InstallsExtensions until the downloaded archive matches
 *    SHA256SUMS.txt using hash_equals, and its extension.json matches the release
 *    id and version;
 *  - downloads enforce connect and total timeouts plus a byte limit, temporary
 *    files live in one directory deleted in finally, and Cache::lock keeps manual
 *    checks, manual applies and the daily scheduled run from overlapping.
 */
final class UpdateManager
{
    public const string EXTENSION_ID = 'self-serve';

    public const string REPOSITORY = 'yuushi-labs/Pterodactyl-self-serve';

    public const string RELEASES_API_URL = 'https://api.github.com/repos/yuushi-labs/Pterodactyl-self-serve/releases/latest';

    public const string DOWNLOAD_PREFIX = 'https://github.com/yuushi-labs/Pterodactyl-self-serve/releases/download/';

    public const string RELEASE_PAGE_PREFIX = 'https://github.com/yuushi-labs/Pterodactyl-self-serve/releases/tag/';

    /**
     * The initial download host (github.com) and GitHub-hosted asset delivery
     * hosts a release download may redirect to.
     */
    public const array ALLOWED_DOWNLOAD_HOSTS = [
        'github.com',
        'release-assets.githubusercontent.com',
        'objects.githubusercontent.com',
    ];

    public const string USER_AGENT = 'Pterodactyl-self-serve-updater';

    public const string LOCK_KEY = 'self-serve:update';

    public const int LOCK_SECONDS = 300;

    public const int CONNECT_TIMEOUT = 5;

    public const int API_TIMEOUT = 10;

    public const int CHECKSUM_TIMEOUT = 15;

    public const int PACKAGE_TIMEOUT = 60;

    public const int MAX_REDIRECTS = 3;

    public const int MAX_API_BYTES = 1048576;

    public const int MAX_CHECKSUM_BYTES = 131072;

    public const int MAX_PACKAGE_BYTES = 52428800;

    public const string CHECKSUMS_ASSET = 'SHA256SUMS.txt';

    public function __construct(
        private readonly InstallsExtensions $installer,
        private readonly ExtensionRepository $extensions,
    ) {}

    /**
     * Stored update state (no network request).
     *
     * @return array<string, mixed>
     */
    public function status(): array
    {
        return $this->payload(SelfServeSetting::current());
    }

    /**
     * Ask GitHub Releases for the latest official release and store the result.
     *
     * @return array<string, mixed>
     */
    public function check(): array
    {
        return $this->withLock(function (): array {
            $settings = SelfServeSetting::current();
            $this->refreshLatestRelease($settings);

            return $this->payload($settings);
        });
    }

    /**
     * Download, verify and install the latest release when it is newer than the
     * installed version. Returns updated=false when the installation is already
     * on the latest version.
     *
     * @return array<string, mixed>
     */
    public function apply(): array
    {
        return $this->withLock(function (): array {
            $settings = SelfServeSetting::current();
            $release = $this->refreshLatestRelease($settings);
            $current = $this->currentVersion();

            if (! SemVer::isNewer($release['version'], $current)) {
                return [
                    'update' => $this->payload($settings),
                    'installed_version' => null,
                    'updated' => false,
                    'message' => 'すでに最新バージョン（v'.$current.'）です。',
                ];
            }

            return $this->installRelease($settings, $release);
        });
    }

    /**
     * Daily scheduled run: always checks for the latest release (so the admin
     * screen can notify about it), and only installs it when the administrator
     * turned automatic updates ON. Never throws into the scheduler; failures are
     * stored in last_update_error.
     */
    public function scheduled(): void
    {
        $lock = Cache::lock(self::LOCK_KEY, self::LOCK_SECONDS);
        if (! $lock->get()) {
            return;
        }

        try {
            $settings = SelfServeSetting::current();

            try {
                $release = $this->refreshLatestRelease($settings);
            } catch (SelfServeException) {
                return;
            }

            if (! (bool) $settings->auto_update) {
                return;
            }

            if (! SemVer::isNewer($release['version'], $this->currentVersion())) {
                return;
            }

            try {
                $this->installRelease($settings, $release);
            } catch (Throwable) {
                // installRelease already stored the error in last_update_error.
            }
        } catch (Throwable $throwable) {
            report($throwable);
            rescue(fn () => $this->recordError(SelfServeSetting::current(), '自動アップデートの定期実行でエラーが発生しました。'), report: false);
        } finally {
            rescue(static fn () => $lock->release(), report: false);
        }
    }

    /**
     * Turn automatic updates ON or OFF. Changing this never starts an update by
     * itself.
     *
     * @return array<string, mixed>
     */
    public function setAutoUpdate(bool $enabled): array
    {
        $settings = SelfServeSetting::current();
        $settings->auto_update = $enabled;
        $settings->save();

        return $this->payload($settings);
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(SelfServeSetting $settings): array
    {
        $current = $this->currentVersion();
        $latest = is_string($settings->latest_known_version) ? ltrim($settings->latest_known_version, 'v') : null;
        $validLatest = $latest !== null && SemVer::isValid($latest);

        return [
            'current_version' => $current,
            'latest_version' => $validLatest ? $latest : null,
            'update_available' => $validLatest && SemVer::isNewer($latest, $current),
            'auto_update' => (bool) $settings->auto_update,
            'last_update_check_at' => $settings->last_update_check_at?->toIso8601String(),
            'last_update_error' => $settings->last_update_error,
            'release_url' => $validLatest ? self::RELEASE_PAGE_PREFIX.'v'.$latest : null,
        ];
    }

    private function currentVersion(): string
    {
        $manifest = $this->extensions->discovered()->get(self::EXTENSION_ID);
        if ($manifest instanceof ExtensionManifest && SemVer::isValid($manifest->version)) {
            return ltrim($manifest->version, 'v');
        }

        $fallback = rescue(static fn (): mixed => File::json(dirname(__DIR__, 2).DIRECTORY_SEPARATOR.'extension.json'), report: false);
        if (is_array($fallback) && is_string($fallback['version'] ?? null) && SemVer::isValid($fallback['version'])) {
            return ltrim($fallback['version'], 'v');
        }

        return '0.0.0';
    }

    /**
     * Fetch the latest release (no redirects) and persist its version on success.
     * A failure is stored in last_update_error and rethrown.
     *
     * @return array{tag: string, version: string, package_name: string}
     */
    private function refreshLatestRelease(SelfServeSetting $settings): array
    {
        try {
            $release = $this->fetchLatestRelease();
        } catch (SelfServeException $exception) {
            $this->recordError($settings, $exception->getMessage(), touchCheckTime: true);
            throw $exception;
        }

        $settings->fill([
            'latest_known_version' => $release['version'],
            'last_update_check_at' => now(),
            'last_update_error' => null,
        ]);
        $settings->save();

        return $release;
    }

    /**
     * @return array{tag: string, version: string, package_name: string}
     */
    private function fetchLatestRelease(): array
    {
        try {
            $response = Http::withHeaders([
                'Accept' => 'application/vnd.github+json',
                'User-Agent' => self::USER_AGENT,
                'X-GitHub-Api-Version' => '2022-11-28',
            ])
                ->connectTimeout(self::CONNECT_TIMEOUT)
                ->timeout(self::API_TIMEOUT)
                ->withOptions([
                    'allow_redirects' => false,
                    'on_headers' => $this->assertResponseWithinLimit(self::MAX_API_BYTES),
                ])
                ->get(self::RELEASES_API_URL);
        } catch (Throwable $throwable) {
            $known = $this->knownSelfServeException($throwable);
            if ($known instanceof SelfServeException) {
                throw $known;
            }
            throw new SelfServeException('GitHub Releases に接続できませんでした。時間をおいて再度お試しください。', 502);
        }

        $status = $response->status();
        if ($status === 404) {
            throw new SelfServeException('公開済みの GitHub Release が見つかりませんでした。', 502);
        }
        if ($status === 429 || ($status === 403 && $response->header('X-RateLimit-Remaining') === '0')) {
            throw new SelfServeException('GitHub API の利用制限に達しました。時間をおいて再度お試しください。', 429);
        }
        if (! $response->successful()) {
            throw new SelfServeException('GitHub Releases の取得に失敗しました（HTTP '.$status.'）。', 502);
        }

        $data = $response->json();
        if (! is_array($data)) {
            throw new SelfServeException('GitHub Releases の応答を解釈できませんでした。', 502);
        }
        if (($data['draft'] ?? true) !== false || ($data['prerelease'] ?? true) !== false) {
            throw new SelfServeException('正式な最新リリースが見つかりませんでした（下書き・プレリリースは対象外です）。', 502);
        }

        $tag = $data['tag_name'] ?? null;
        if (! is_string($tag) || preg_match('/^v(\d+)\.(\d+)\.(\d+)$/', $tag, $matches) !== 1) {
            throw new SelfServeException('リリースのバージョン形式を確認できませんでした。', 502);
        }
        $version = $matches[1].'.'.$matches[2].'.'.$matches[3];

        $assets = [];
        if (is_array($data['assets'] ?? null)) {
            foreach ($data['assets'] as $asset) {
                if (is_array($asset) && is_string($asset['name'] ?? null)) {
                    $assets[$asset['name']] = $asset;
                }
            }
        }

        $versionedName = self::EXTENSION_ID.'-v'.$version.'.pteroext';
        $stableName = self::EXTENSION_ID.'.pteroext';
        if (isset($assets[$versionedName])) {
            $packageName = $versionedName;
        } elseif (isset($assets[$stableName])) {
            $packageName = $stableName;
        } else {
            $packageName = null;
        }

        if ($packageName === null || ! isset($assets[self::CHECKSUMS_ASSET])) {
            throw new SelfServeException('リリースに必要なファイル（パッケージまたは '.self::CHECKSUMS_ASSET.'）が見つかりませんでした。', 502);
        }

        $size = $assets[$packageName]['size'] ?? null;
        if (is_numeric($size) && (int) $size > self::MAX_PACKAGE_BYTES) {
            throw new SelfServeException('リリースのパッケージサイズが上限を超えています。', 422);
        }

        return [
            'tag' => $tag,
            'version' => $version,
            'package_name' => $packageName,
        ];
    }

    /**
     * Download a release asset to $destination, following only validated HTTPS
     * redirects on allowed GitHub hosts.
     */
    private function downloadAsset(string $tag, string $assetName, string $destination, int $maxBytes, int $timeout): void
    {
        $current = self::DOWNLOAD_PREFIX.rawurlencode($tag).'/'.rawurlencode($assetName);
        $this->assertReleaseDownloadUrl($current);

        for ($hop = 0; $hop <= self::MAX_REDIRECTS; $hop++) {
            try {
                $response = Http::withHeaders([
                    'User-Agent' => self::USER_AGENT,
                    'Accept' => 'application/octet-stream',
                ])
                    ->connectTimeout(self::CONNECT_TIMEOUT)
                    ->timeout($timeout)
                    ->sink($destination)
                    ->withOptions([
                        'allow_redirects' => false,
                        'on_headers' => $this->assertResponseWithinLimit($maxBytes),
                    ])
                    ->get($current);
            } catch (Throwable $throwable) {
                $known = $this->knownSelfServeException($throwable);
                if ($known instanceof SelfServeException) {
                    throw $known;
                }
                throw new SelfServeException('GitHub からファイルをダウンロードできませんでした。時間をおいて再度お試しください。', 502);
            }

            if (in_array($response->status(), [301, 302, 303, 307, 308], true)) {
                $location = $response->header('Location');
                if ($hop === self::MAX_REDIRECTS || $location === '') {
                    throw new SelfServeException('ダウンロードのリダイレクト先を確認できませんでした。', 502);
                }
                $current = $this->assertRedirectUrl($location);
                continue;
            }

            if (! $response->successful()) {
                throw new SelfServeException('ダウンロードに失敗しました（HTTP '.$response->status().'）。', 502);
            }

            $size = File::size($destination);
            if ($size === false || $size === 0) {
                throw new SelfServeException('ダウンロードしたファイルが空です。', 502);
            }
            if ($size > $maxBytes) {
                throw new SelfServeException('ダウンロードサイズが上限を超えています。', 422);
            }

            return;
        }

        throw new SelfServeException('ダウンロードに失敗しました。', 502);
    }

    private function assertReleaseDownloadUrl(string $url): void
    {
        $parts = parse_url($url);
        if (! is_array($parts)) {
            throw new SelfServeException('ダウンロード URL が正しくありません。', 502);
        }

        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower((string) ($parts['host'] ?? ''));
        $port = $parts['port'] ?? null;
        $path = (string) ($parts['path'] ?? '');
        $allowedPrefix = '/yuushi-labs/Pterodactyl-self-serve/releases/download/';

        if (
            $scheme !== 'https'
            || $host !== 'github.com'
            || ($port !== null && (int) $port !== 443)
            || isset($parts['user'])
            || isset($parts['pass'])
            || isset($parts['query'])
            || isset($parts['fragment'])
            || ! str_starts_with($path, $allowedPrefix)
        ) {
            throw new SelfServeException('許可されていないダウンロード URL です。', 502);
        }
    }

    private function assertRedirectUrl(string $url): string
    {
        $parts = parse_url($url);
        if (! is_array($parts)) {
            throw new SelfServeException('リダイレクト先の URL が正しくありません。', 502);
        }

        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower((string) ($parts['host'] ?? ''));
        $port = $parts['port'] ?? null;

        if (
            $scheme !== 'https'
            || ! in_array($host, self::ALLOWED_DOWNLOAD_HOSTS, true)
            || ($port !== null && (int) $port !== 443)
            || isset($parts['user'])
            || isset($parts['pass'])
        ) {
            throw new SelfServeException('リダイレクト先が許可されたダウンロードホストではありません。', 502);
        }

        return $url;
    }

    private function assertResponseWithinLimit(int $maxBytes): Closure
    {
        return static function (ResponseInterface $response) use ($maxBytes): void {
            $length = filter_var($response->getHeaderLine('Content-Length'), FILTER_VALIDATE_INT);
            if ($length !== false && $length > $maxBytes) {
                throw new SelfServeException('ダウンロードサイズが上限を超えています。', 422);
            }
        };
    }

    /**
     * Parse the SHA256SUMS.txt format written by sha256sum: "<64 hex>  <name>"
     * (a "*" binary-mode marker before the name is accepted too).
     *
     * @return array<string, string> file name => lowercase sha256 hex digest
     */
    public static function parseChecksums(string $contents): array
    {
        $sums = [];
        $lines = preg_split('/\r\n|\r|\n/', $contents);
        if ($lines === false) {
            $lines = [];
        }

        foreach ($lines as $line) {
            $line = trim($line);
            if ($line === '') {
                continue;
            }
            if (preg_match('/^([0-9a-fA-F]{64})\s+\*?(\S+)$/', $line, $matches) !== 1) {
                throw new SelfServeException(self::CHECKSUMS_ASSET.' の形式が正しくありません。', 422);
            }
            $name = $matches[2];
            if ($name !== basename($name) || str_contains($name, '..')) {
                throw new SelfServeException(self::CHECKSUMS_ASSET.' に不正なファイル名が含まれています。', 422);
            }
            $hash = strtolower($matches[1]);
            if (isset($sums[$name]) && ! hash_equals($sums[$name], $hash)) {
                throw new SelfServeException(self::CHECKSUMS_ASSET.' に矛盾するチェックサムが含まれています。', 422);
            }
            $sums[$name] = $hash;
        }

        if ($sums === []) {
            throw new SelfServeException(self::CHECKSUMS_ASSET.' が空です。', 422);
        }

        return $sums;
    }

    /**
     * @param  array<string, string>  $sums
     */
    private function assertChecksum(string $packagePath, array $sums, string $assetName, string $version): void
    {
        $expected = $sums[$assetName] ?? null;
        if ($expected === null) {
            throw new SelfServeException(self::CHECKSUMS_ASSET.' に '.$assetName.' のチェックサムがありません。', 422);
        }

        foreach ([self::EXTENSION_ID.'.pteroext', self::EXTENSION_ID.'-v'.$version.'.pteroext'] as $alias) {
            if (isset($sums[$alias]) && ! hash_equals($expected, $sums[$alias])) {
                throw new SelfServeException(self::CHECKSUMS_ASSET.' のチェックサムが一致しません。', 422);
            }
        }

        $actual = hash_file('sha256', $packagePath);
        if (! is_string($actual) || ! hash_equals($expected, strtolower($actual))) {
            throw new SelfServeException('ダウンロードしたパッケージの SHA-256 チェックサムが一致しませんでした。更新を中止しました。', 422);
        }
    }

    /**
     * The archive must be the self-serve package of exactly the release version,
     * so a mislabeled asset can never be installed as a different version.
     */
    private function assertPackageMatchesRelease(string $packagePath, string $version): void
    {
        $zip = new ZipArchive;
        if ($zip->open($packagePath) !== true) {
            throw new SelfServeException('ダウンロードしたパッケージを開けませんでした。', 422);
        }

        try {
            $stat = $zip->statName('extension.json');
            if (! is_array($stat) || (int) $stat['size'] > self::MAX_API_BYTES) {
                throw new SelfServeException('パッケージに extension.json が含まれていません。', 422);
            }
            $json = $zip->getFromName('extension.json');
        } finally {
            $zip->close();
        }

        $manifest = is_string($json) ? json_decode($json, true) : null;
        if (
            ! is_array($manifest)
            || ($manifest['id'] ?? null) !== self::EXTENSION_ID
            || ($manifest['version'] ?? null) !== $version
        ) {
            throw new SelfServeException('パッケージの識別子またはバージョンがリリースと一致しません。更新を中止しました。', 422);
        }
    }

    /**
     * @param  array{tag: string, version: string, package_name: string}  $release
     * @return array<string, mixed>
     */
    private function installRelease(SelfServeSetting $settings, array $release): array
    {
        $directory = null;

        try {
            $directory = storage_path('app'.DIRECTORY_SEPARATOR.'self-serve-updates'.DIRECTORY_SEPARATOR.Str::random(16));
            File::ensureDirectoryExists($directory);

            $sumsPath = $directory.DIRECTORY_SEPARATOR.self::CHECKSUMS_ASSET;
            $packagePath = $directory.DIRECTORY_SEPARATOR.$release['package_name'];

            $this->downloadAsset($release['tag'], self::CHECKSUMS_ASSET, $sumsPath, self::MAX_CHECKSUM_BYTES, self::CHECKSUM_TIMEOUT);
            $this->downloadAsset($release['tag'], $release['package_name'], $packagePath, self::MAX_PACKAGE_BYTES, self::PACKAGE_TIMEOUT);

            $sums = self::parseChecksums(File::get($sumsPath));
            $this->assertChecksum($packagePath, $sums, $release['package_name'], $release['version']);
            $this->assertPackageMatchesRelease($packagePath, $release['version']);

            // Panel's own installer replaces the files, publishes assets, keeps the
            // extension enabled and runs any new migrations shipped in the package.
            $manifest = $this->installer->install($packagePath, true, true);

            $settings->fill([
                'latest_known_version' => $release['version'],
                'last_update_error' => null,
            ]);
            $settings->save();

            return [
                'update' => $this->payload($settings),
                'installed_version' => $manifest->version,
                'updated' => true,
            ];
        } catch (SelfServeException $exception) {
            $this->recordError($settings, $exception->getMessage());
            throw $exception;
        } catch (InvalidExtensionException|ExtensionAlreadyInstalledException $exception) {
            $message = '拡張パッケージをインストールできませんでした: '.$exception->getMessage();
            $this->recordError($settings, $message);
            throw new SelfServeException($message, 422);
        } catch (Throwable $throwable) {
            report($throwable);
            $this->recordError($settings, 'アップデート中に予期しないエラーが発生しました。');
            throw new SelfServeException('アップデート中に予期しないエラーが発生しました。', 500);
        } finally {
            if ($directory !== null) {
                rescue(static fn () => File::deleteDirectory($directory), report: false);
            }
        }
    }

    private function recordError(SelfServeSetting $settings, string $message, bool $touchCheckTime = false): void
    {
        $settings->last_update_error = mb_substr($message, 0, 2000);
        if ($touchCheckTime) {
            $settings->last_update_check_at = now();
        }
        $settings->save();
    }

    /**
     * Run $callback while holding the update lock, so a manual check, a manual
     * apply and the scheduled run can never overlap.
     *
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    private function withLock(Closure $callback): mixed
    {
        $lock = Cache::lock(self::LOCK_KEY, self::LOCK_SECONDS);
        if (! $lock->get()) {
            throw new SelfServeException('別のアップデート処理が実行中です。少し待ってから再度お試しください。', 409);
        }

        try {
            return $callback();
        } finally {
            rescue(static fn () => $lock->release(), report: false);
        }
    }

    private function knownSelfServeException(Throwable $throwable): ?SelfServeException
    {
        $current = $throwable;
        while ($current !== null) {
            if ($current instanceof SelfServeException) {
                return $current;
            }
            $current = $current->getPrevious();
        }

        return null;
    }
}
