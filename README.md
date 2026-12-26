# Pterodactyl-self-serve

Pterodactyl Panel v2 向けの **セルフサービスサーバー作成拡張** です。
管理者が Egg ごとの固定プラン（名前・説明・メモリ・ディスク・CPU・スワップ・IO・環境変数初期値）を登録しておくと、ユーザーはサーバー名と公開中のプランを選ぶだけで、自分のサーバーを作成・削除できます。

Panel 本体のファイルは変更せず、公式の Extension SDK（`@pterodactyl/sdk` 2.0.0）の仕組みだけで動作します。

## 対応バージョン

- Pterodactyl Panel: `v2.0.0`
- `@pterodactyl/sdk`: `2.0.0`（`>=2.0.0 <3.0`）
- PHP: `^8.3`
- Node.js: `>=22.12`（ビルド・テスト用）

## v1.0.2 の変更点

- **ダッシュボード（サーバー一覧ページ）からセルフサーバー作成** ができるようになりました。サーバー一覧の上に「セルフサービス」バー（現在の台数表示 `1 / 2 台` ＋ **＋ サーバーを作成** ボタン ＋ 一覧・削除・使用枠／管理画面へのリンク）を表示し、ボタンから開くダイアログでサーバー名・プラン選択・配置先プレビュー・作成をそのまま実行できます。
  - 作成するとダッシュボードのサーバー一覧を使用枠とともに自動更新し、新規サーバーをすぐ開ける **サーバーを開く** ボタンを表示します。
  - 公開中のプランが 0 件のとき、および使用枠を読み込めないときはバーを表示しません。台数上限に達しているときは台数と「上限に達しています」を表示し、作成ボタンを無効化します。
  - バーは Panel v2 SDK の `dashboard.before` スロットに登録しており（`views.override` は使いません）、テーマが `compact` で配置する場合は小さいボタン表示に切り替わります。
- サーバー作成フォーム（名前・プラン選択・配置先プレビュー・作成実行）を共通コンポーネントに抽出し、`/account/self-serve` 画面とダッシュボードのダイアログで同じフォームを使います。既存の画面・API（台数上限のみ・`{node:uuid}`・`/default-limits`）は変更ありません。

## v1.0.1 の変更点

- ユーザーの上限を **サーバー台数（最大サーバー台数）のみ** に簡素化しました。メモリ・ディスク・CPU のユーザー上限判定と表示を廃止しています（プランのスペックと Node 自動選択は従来どおりです）。
- 管理画面 **Node 自動選択** のスイッチが 404 になる不具合を修正しました。Panel v2 は Node を `uuid` で解決するため、ルートを `PUT /nodes/{node:uuid}` にし、画面も Node の `uuid` を送るようにしました。
- 全体デフォルト上限の API パスを `/default-limits` に変更しました（Panel 本体が `/api/admin/extensions/<id>/settings` を予約しているため、`/settings` は到達できませんでした）。
- ルートパラメータを明示的なバインドに整理しました（`{plan:id}` / `{user:uuid}` / `{node:uuid}`）。

## 主な機能

### ユーザー向け（ダッシュボード／アカウント → サーバー作成）

- **ダッシュボードのバー（サーバー一覧の上）**: サーバー台数（例: `1 / 2 台`）と **＋ サーバーを作成** ボタンを表示
  - ボタンを押すとダイアログで作成フォーム（名前・プラン選択・配置先プレビュー・作成実行）が開く
  - 作成後はサーバー一覧と台数を自動で更新し、新しいサーバーをすぐ開ける「サーバーを開く」ボタンを表示
  - 公開中のプランが 0 件のときはバーを表示しない。台数上限に達しているときは作成ボタンを無効化
  - 「一覧・削除・使用枠」で `/account/self-serve` へ、root 管理者には「管理画面」リンクも表示
- **使用枠の表示**: サーバー台数の使用量と上限（例: `1 / 2 台`）をゲージで表示
- **サーバー作成**: サーバー名を入力し、公開中のプランを選択
  - 選択したプランのスペックと説明を表示
  - 自動配置先のプレビュー（配置予定の Node 名、割当後の空きメモリ、空きポート数）を表示
  - 上限を超える場合は理由を表示し、作成ボタンを無効化（最終判定はサーバー側でも実施）
- **作成したサーバーの一覧**: プラン・スペック・配置 Node・Allocation・状態・作成日時を表示
  - サーバー名リンクから通常のサーバー画面（`/server/{uuid}`）へ移動可能
- **自分のサーバーの削除**: 確認ダイアログでサーバー名を正確に入力した場合のみ削除可能
  - 自分が所有し、かつ `self_serve_servers` に「本人がセルフ作成した」と記録されているサーバーだけが対象
  - 管理者が割り当てたサーバーや、所有権が移ったサーバーは削除できない

### 管理者向け（Admin → セルフサービス）

タブで 3 つの設定を管理します。

1. **プラン設定**
   - Egg 一覧の取得（Egg が持つ環境変数・デフォルト値も取得）
   - プランの追加・編集・公開/非公開の切り替え・削除
   - 設定項目: プラン名、Egg、説明、メモリ (MB)、ディスク (MB)、CPU (%)、スワップ (MB)、IO ウェイト (10〜1000)、並び順、公開フラグ、環境変数初期値
   - 環境変数初期値は Egg の変数ごとに入力でき、Egg に存在しない変数名やルール違反の値は保存時に拒否
2. **ユーザー枠**
   - 全体のデフォルト上限（最大サーバー台数。`0` は無制限）の更新
   - ユーザー一覧（ユーザー名・メール・名前で検索、使用サーバー台数・実効上限・個別上限を表示）
   - ユーザーごとの個別上限（最大サーバー台数）の編集（空欄にするとデフォルトを使用）
   - 個別上限のリセット（「デフォルトに戻す」）
3. **Node 自動選択**
   - 全 Node の空きメモリ・空きディスク・空きポート数・メンテナンス状態を一覧表示
   - 自動選択の対象にする/外すをスイッチで切り替え

## 自動配置のルール

`self_serve_nodes` で自動選択を有効にした Node のうち、以下をすべて満たす Node だけを候補にします。

- メンテナンス中でない
- Egg のタグを受け入れる（Node に Egg タグが無い場合はすべての Egg を受け入れます）
- プランのメモリ・ディスクを割り当てても容量（`memory_overallocate` / `disk_overallocate` を含む）に収まる
- 割り当て可能な Allocation（空きポート）が 1 つ以上ある

候補の並び順（先頭が選ばれます）:

1. 割当後のメモリ余裕率 `((容量 - 使用中 - プラン) / 容量)` が大きい
2. 空きポート数が多い
3. 割当後の空きディスクが大きい
4. Node ID が小さい（安定したタイブレーカー）

Allocation は選ばれた Node の未割当の中から、ポート番号順（同じなら ID 順）で最初のものを使用します。

## 上限の考え方

- ユーザーの上限は **最大サーバー台数（`max_servers`）のみ** です。
- 値が `0` の上限は **無制限** です。
- 使用量は **そのユーザーが所有するすべてのサーバー**（セルフ作成したものと、管理者が割り当てたものを含む）の台数です。
- 個別上限が空欄（NULL）の場合、全体のデフォルト上限が使われます。個別上限を空欄にすると個別上限レコード自体が削除されます。
- 既定のデフォルト上限は 2 台です。
- プランのスペック（メモリ・ディスク・CPU）はユーザー上限ではなく、配置先 Node の空き容量と空きポートの判定にだけ使われます（「自動配置のルール」を参照）。
- v1.0.0 の DB にある `self_serve_settings.default_max_memory` / `default_max_disk` / `default_max_cpu` と `self_serve_user_limits.max_memory` / `max_disk` / `max_cpu` カラムは残していますが、v1.0.1 以降は読み書きしません。既存環境はマイグレーションなしでそのまま更新できます。

### 連打・同時実行への対策

サーバー作成は 1 つの DB トランザクションの中で次の順に行い、上限突破や同じ空き Allocation の二重取得を防ぎます。

1. ユーザーの行を `SELECT ... FOR UPDATE` でロック（同じユーザーの同時リクエストを直列化）
2. 自動選択対象の Node 行を Node ID の昇順で `FOR UPDATE` ロック（別ユーザーの同時リクエストとも直列化）
3. ロック取得後に使用量と上限を再計算して判定
4. 候補 Node を再評価し、選んだ Allocation 行を `FOR UPDATE` で確認
5. Panel の `Pterodactyl\Contracts\Servers\CreatesServers` 契約でサーバーを作成し、`self_serve_servers` に追跡レコードを保存
6. どこかで失敗した場合はトランザクションがロールバックされ、確保した Allocation は解放されます

削除も同様に、トランザクション内でサーバー行と追跡行をロックして検証したうえで、`Pterodactyl\Contracts\Servers\DeletesServers` 契約で削除します。

## インストール

### 1. パッケージを用意する

- GitHub Releases から `self-serve.pteroext` をダウンロードする
- または、下記「ビルドとテスト」の手順で自分でビルド・パッケージングする

### 2. インストールする

管理画面の **Admin → Extensions** からアップロードして有効化するか、パネルのディレクトリで CLI を実行します。

```sh
php artisan p:extension:install self-serve.pteroext --enable
```

初回の有効化時に拡張のマイグレーションが実行され、次の 5 テーブルが作成されます。

- `self_serve_plans` — プラン
- `self_serve_settings` — 全体デフォルト上限（1 行）
- `self_serve_user_limits` — ユーザー個別上限
- `self_serve_nodes` — 自動選択対象 Node
- `self_serve_servers` — セルフ作成サーバーの追跡

> テーブル名は Panel 本体のテーブルと衝突しません。外部キーは Panel の主キーに合わせて `INT UNSIGNED` で定義しています。

### 3. 初期設定する

1. **Admin → セルフサービス → プラン設定** でプランを 1 つ以上追加し、公開する
2. **Node 自動選択** で、配置先に使う Node を有効にする（空き Allocation があることを確認）
3. 必要に応じて **ユーザー枠** で全体のデフォルト上限とユーザー個別上限を調整する
4. ユーザーは **アカウント → サーバー作成**（`/account/self-serve`）から作成・削除できる

## 更新

同じ拡張 ID の新しいパッケージで置き換えます。CLI では `--replace` を付けます。

```sh
php artisan p:extension:install self-serve.pteroext --replace
```

すでに有効な拡張は更新後も有効状態を維持します。更新後はブラウザをリロードしてフロントエンドの新しいバンドルを読み込んでください。

## アンインストール

```sh
php artisan p:extension:disable self-serve
php artisan p:extension:remove self-serve
```

管理画面の **Admin → Extensions** から無効化・削除しても同じです。

- 拡張のファイル、公開アセット、拡張設定は削除されます。
- **拡張が作成した `self_serve_*` テーブルとデータは残ります**（Panel の拡張削除はマイグレーションをロールバックしません）。完全に削除したい場合は、バックアップを取ったうえで次のテーブルを手動で `DROP TABLE` し、`migrations` テーブルの該当マイグレーション行も削除してください。
  - `self_serve_servers`
  - `self_serve_user_limits`
  - `self_serve_plans`
  - `self_serve_nodes`
  - `self_serve_settings`

## ビルドとテスト

`@pterodactyl/sdk` は npm レジストリに公開されていない場合があるため、Panel v2.0.0 のチェックアウトから取得します。`package.json` にはレジストリ向けのバージョン `2.0.0` だけを書き、ローカルの `file:` パスはコミットしません。

```sh
# 1. 依存をインストール（Panel v2.0.0 のチェックアウトが ./pterodactyl-panel にある場合）
npm install --no-save --no-package-lock "@pterodactyl/sdk@file:./pterodactyl-panel/packages/sdk"

# 2. テスト・型チェック・ビルド
npm run check
# = npm run test && npm run typecheck && npm run build
```

- `npm test` — Node.js のテストランナーで、書式・入力検証・上限計算・状態バッジ・ダッシュボードバーの状態判定・マニフェスト/ルート/マイグレーション構成を検証
- `npm run typecheck` — TypeScript の型チェック
- `npm run build` — `@pterodactyl/sdk/vite` プリセットで `dist/client.js` と遅延読み込みチャンクを生成

`tsconfig.json` の `preserveSymlinks: true` は、Panel チェックアウトの SDK をシンボリックリンクで参照したときに peer 依存が二重解決されるのを防ぐための設定です。

### `.pteroext` の作り方

PHP と Composer が揃った Panel のチェックアウトでは、公式コマンドでビルド成果物をパッケージングできます。

```sh
npm run check
php artisan p:extension:pack /path/to/Pterodactyl-self-serve
```

PHP を使わずに Node.js だけで作る場合は、同梱のパッカーを使います（`PackCommand` と同じ構成の ZIP を生成します）。

```sh
npm run build
npm run pack
# 出力: release/self-serve.pteroext と release/self-serve-v1.0.2.pteroext
```

パッカーは `extension.json`・`composer.json`・`routes/`・`database/`・`dist/`・`src/`（`autoload.psr-4` のディレクトリ）を収録し、`node_modules`・テスト・`.map` ファイル・隠しファイルは除外します。

### GitHub Actions でのリリース

`.github/workflows/release.yml` は `v*` タグの push（または手動実行 `workflow_dispatch`）で次を実行します。

1. Panel `v2.0.0` の `packages/sdk` をチェックアウト（コミット `21303c33a5202a54a65ca01fdd13bbae56174805` を検証）
2. `@pterodactyl/sdk@file:./.panel/packages/sdk` を `--no-save --no-package-lock` で導入
3. `npm test` / `npm run typecheck` / `npm run build`
4. `scripts/pack-pteroext.mjs` で `self-serve.pteroext` と `self-serve-v<version>.pteroext` を生成し、`SHA256SUMS.txt` とともに GitHub Release に添付

タグと `extension.json` / `package.json` の `version` が一致しない場合は失敗します。

## 画面構成（スクリーンショット用）

| 画面 | URL | 内容 |
|---|---|---|
| ダッシュボード（サーバー一覧） | `/` | サーバー一覧の上に「セルフサービス」バー（台数表示・＋ サーバーを作成・一覧/管理リンク）。ダイアログでサーバー作成フォームを開く |
| サーバー作成（ユーザー） | `/account/self-serve` | サーバー台数の使用枠ゲージ、サーバー作成フォーム（名前・プラン選択・配置先プレビュー）、作成したサーバー一覧、削除確認ダイアログ |
| セルフサービス設定（管理者） | `/panel/self-serve` | タブ: プラン設定 / ユーザー枠 / Node 自動選択 |
| プラン設定タブ | 同上 | プラン一覧、プラン追加・編集ダイアログ（Egg 選択で環境変数初期値の入力欄が展開） |
| ユーザー枠タブ | 同上 | 全体デフォルト上限（最大サーバー台数）フォーム、ユーザー検索・一覧、個別上限編集ダイアログ |
| Node 自動選択タブ | 同上 | Node ごとの空きメモリ・空きディスク・空きポート数、自動選択スイッチ |

サイドバーのナビゲーションには、ユーザー向け **「サーバー作成」**（アカウント領域、アイコン `server`）と、管理者向け **「セルフサービス」**（管理者領域、アイコン `server-cog`）が追加されます。

## 権限とセキュリティ

- **管理者 API は root 管理者専用**
  - ルートは Panel の admin API ミドルウェア（root 管理者のみ）でマウントされ、各コントローラでも `root_admin` を再確認し、そうでなければ `403` を返します
  - 管理 API は `RequireSessionAuthentication` を必須にしており、API キーではなくログイン済みの Panel セッションからのみ呼び出せます
- **状態を変更するユーザー API は Panel セッション必須**
  - `POST /servers` と `DELETE /servers/{uuid}` は `RequireSessionAuthentication` を必須にしているため、セッションの CSRF 保護（Laravel / Sanctum の stateful リクエスト検証）が働き、API キーからは実行できません
  - ルートは Panel の client API ミドルウェアスタック（認証・2 要素認証要求・client レート制限）に載っています
- **削除の厳格な検証**
  - `auth()->user()` がサーバーの `owner_id` と一致すること
  - `self_serve_servers` に `server_id` と `user_id` の組が存在すること
  - `confirm: true` と、サーバー名と完全一致する `confirm_name` が送られていること
  - いずれかを満たさない場合は `403` / `422` を返し、管理者が割り当てたサーバーは削除できません
- **入力検証**
  - サーバー名: 1〜191 文字、前後の空白（全角スペース含む）を除去、制御文字を拒否
  - プランの数値項目は範囲チェック、環境変数は Egg に定義された変数名のみ許可
  - プラン保存時に、Egg の変数ルール（`VariableValidatorService`）で環境変数初期値を検証
- **サーバー作成の権限**
  - サーバーは常にログイン中のユーザー自身を所有者として作成します（所有者を任意指定する入力はありません）
  - プランは公開中（`enabled = true`）のものだけ選択可能
- **秘密情報**: この拡張は API キーやパスワードなどの秘密情報を保存しません。画面にも秘密情報を表示しません。

> 注意: 本拡張は Panel と同一プロセス内で動く信頼された PHP 拡張です。Panel 本体の権限モデル（root 管理者はすべての操作が可能）を前提としています。

## API 一覧

### クライアント API（`/api/client/extensions/self-serve`）

| メソッド | パス | 説明 |
|---|---|---|
| GET | `/overview` | 使用量・実効上限・公開プラン・自分が作成したサーバー一覧 |
| GET | `/preview?plan_id={id}` | プランの自動配置先プレビュー |
| POST | `/servers` | サーバー作成 `{ "name": "…", "plan_id": 1 }`（セッション必須） |
| DELETE | `/servers/{serverUuid}` | サーバー削除 `{ "confirm": true, "confirm_name": "サーバー名" }`（セッション必須） |

### 管理者 API（`/api/admin/extensions/self-serve`）

| メソッド | パス | 説明 |
|---|---|---|
| GET | `/eggs` | Egg 一覧（環境変数付き） |
| GET | `/plans` | プラン一覧 |
| POST | `/plans` | プラン作成 |
| PATCH | `/plans/{plan:id}` | プラン更新（部分更新可） |
| POST | `/plans/{plan:id}/toggle` | プランの公開/非公開切り替え |
| DELETE | `/plans/{plan:id}` | プラン削除 |
| GET | `/default-limits` | 全体デフォルト上限（最大サーバー台数） |
| PATCH | `/default-limits` | 全体デフォルト上限の更新 `{ "default_max_servers": 2 }` |
| GET | `/users?search=…` | ユーザー一覧（使用サーバー台数・個別上限・実効上限、最大 200 件） |
| PATCH | `/users/{user:uuid}/limits` | 個別上限の更新 `{ "max_servers": 3 \| null }`（`null` でデフォルトに戻す） |
| DELETE | `/users/{user:uuid}/limits` | 個別上限のリセット |
| GET | `/nodes` | Node 一覧（`uuid` 付き、空きメモリ・空きディスク・空きポート数付き） |
| PUT | `/nodes/{node:uuid}` | 自動選択の対象 ON/OFF `{ "enabled": true }` |

> パスの `{plan:id}` はこの拡張のプラン ID（整数）、`{user:uuid}` / `{node:uuid}` は Panel のユーザー・Node の UUID です。Panel v2 のモデルはルートキーに `uuid` を使う（`#[RouteKey('uuid')]`）ため、ルートパラメータのバインド先を明示しています。
>
> 全体デフォルト上限は `/settings` ではなく `/default-limits` です。Panel 本体が `/api/admin/extensions/<id>/settings` を拡張設定用に予約しており、拡張のルートより先にマッチするためです。

エラーは JSON `{ "error": "…" }`（業務エラー）または Panel 標準の検証エラー形式で返します。

## ディレクトリ構成

```
extension.json                 SDK マニフェスト（画面・プロバイダー・PSR-4）
composer.json                  PSR-4 マップと autoloader-suffix
database/migrations/           self_serve_* テーブル 5 件
routes/client.php              ユーザー向け API
routes/admin.php               管理者向け API
src/SelfServeServiceProvider.php
src/Models/                    SelfServePlan / SelfServeSetting / SelfServeUserLimit / SelfServeNode / SelfServeServer
src/Services/                  UsageCalculator / LimitResolver / NodeSelector / ServerProvisioner / ServerRemover
src/Support/                   Payloads / Names
src/Exceptions/                SelfServeException
src/Http/Controllers/Client/   Overview / PlacementPreview / CreateServer / DeleteServer
src/Http/Controllers/Admin/    Egg / Plan / Settings / UserLimit / Node
src/client/                    React + @pterodactyl/sdk 標準 UI の画面（ユーザー向け・管理者向け）
src/client/components/         CreateServerForm（画面とダッシュボードで共通の作成フォーム）/ DashboardSelfServe（dashboard.before スロットのバー）/ 使用枠メーター / 管理タブ
scripts/pack-pteroext.mjs      PHP なしで .pteroext を作るパッカー
test/                          node:test によるユニットテスト
.github/workflows/release.yml  タグ push でビルド・テスト・Release 作成
```

## 既知の制約

- サーバーの作成は Panel の `CreatesServers` 契約に従うため、作成直後は `installing` 状態になり、Wings によるインストール完了後に利用可能になります。Wings に接続できない場合はトランザクションがロールバックされ、サーバーは作成されません。
- サーバーの削除は `DeletesServers` 契約（強制削除フラグなし）を使います。Wings に接続できない場合は削除が失敗します（Panel 標準の削除と同じ挙動です）。
- 使用量はユーザーが所有する全サーバーの台数です。管理者が後から上限を下げても既存サーバーは削除されず、新規作成のみがブロックされます。
- プランを削除すると、そのプランで作成済みのサーバーは残りますが、一覧上のプラン名は「削除済み」と表示されます（`self_serve_servers.plan_id` は `NULL` になります）。
- ユーザー一覧 API は最大 200 件まで返します。それ以上は検索で絞り込んでください。
- 拡張のアンインストール後も `self_serve_*` テーブルは残ります（上記「アンインストール」を参照）。

## ライセンス

[MIT](LICENSE)
