# Pterodactyl-self-serve

Pterodactyl Panel v2 向けの **セルフサービスサーバー作成拡張** です。
管理者が Egg ごとの固定プラン（名前・説明・メモリ・ディスク・CPU・スワップ・IO・環境変数初期値）を登録しておくと、ユーザーはサーバー名と公開中のプランを選ぶだけで、自分のサーバーを作成・削除できます。

Panel 本体のファイルは変更せず、公式の Extension SDK（`@pterodactyl/sdk` 2.0.0）の仕組みだけで動作します。

## 対応バージョン

- Pterodactyl Panel: `v2.0.0`
- `@pterodactyl/sdk`: `2.0.0`（`>=2.0.0 <3.0`）
- PHP: `^8.3`
- Node.js: `>=22.12`（ビルド・テスト用）

## v1.1.3 の変更点

- **サーバー作成フォームから「配置先のプレビュー」表示を削除しました**。
  - `/account/self-serve` とダッシュボードのダイアログで共通の `CreateServerForm` から、`GET /preview?plan_id=…` の呼び出し、配置先の表示ボックス、読み込み中の表示、「空きがありません」の警告を削除し、**サーバー名 → プラン選択 → 作成ボタン** だけのシンプルなフォームにしました。
  - 配置先 Node と Allocation の自動選択（`NodeSelector`）と、作成失敗時のエラーメッセージ表示（空きのある Node がない場合など）はそのまま残しています。
  - `GET /preview` API は後方互換のため残しています（画面からは呼び出しません）。
- 回帰テストを更新し、`CreateServerForm` が配置先プレビューを描画せず `/preview` を呼ばないことを確認するようにしました。
- バージョンを `1.1.3` に更新（`extension.json` / `package.json`）。

## v1.1.2 の変更点

- **使用枠の台数カウントとサーバー一覧・削除対象を一致させました**。
  - `GET /overview` のサーバー一覧を、`self_serve_servers` の追跡行があるサーバーだけでなく、**そのユーザーが所有する全サーバー**（`servers.owner_id = ユーザー ID`。セルフ作成・管理画面で作成・管理者が割り当てたものを含む）を返すようにしました。使用枠の台数（`UsageCalculator`）と同じ条件で数えるため、**使用枠の台数と一覧の件数は常に一致**します。
  - 一覧の各サーバーには `source` を付け、`self_serve_servers` に追跡行があるものを `source: 'self_serve'`、無いものを `source: 'panel'` として区別します。
  - 一覧のプラン名（`plan_name`）は次の優先順位で決めます。
    1. `self_serve_servers` の追跡行がありプランが解決できる → **そのプラン名**
    2. 追跡行が無くても（または追跡プランが削除されていても）、サーバーの `egg_id` が既存プランの `egg_id` と一致する → **そのプラン名**（公開中のプランを優先し、無ければ同じ `egg_id` の先頭プラン。`sort_order` → `name` → `id` 順）。同じ Egg のプランがあるサーバーには、作成元を示すバッジなどは付けずプラン名だけを表示します
    3. どちらも当てはまらない → **「不明」**（`plan_name: null`。画面では「不明」バッジ）
  - `/account/self-serve` の一覧では、プラン名が解決できるサーバーはプラン名をそのまま表示し、分からないサーバーだけ「不明」と表示します（作成元を示すバッジや「削除済み」という表示は使いません）。
  - `DELETE /servers/{uuid}`（`ServerRemover`）は、追跡行の有無に関わらず **本人所有（`owner_id = ログイン中ユーザー`）＋ `confirm: true` ＋ サーバー名の完全一致** を満たせば削除できるようにしました。他人が所有するサーバーは従来どおり `403`、存在しないサーバーは `404`、確認不足・名前不一致は `422` です。
  - 追跡行があるサーバーは、`DeletesServers::delete()`（DB トランザクションの外・`Cache::lock` 内、v1.1.1 の修正を維持）が成功した後に `self_serve_servers` の追跡行も削除します。
  - `/account/self-serve` のセクション見出し・説明を **「所有サーバー一覧（N台）」** に合わせ、使用枠の台数と一覧件数が同じであることを画面にも明記しました。削除確認ダイアログは全サーバー共通でサーバー名の完全一致が必要です。
- 回帰テスト `test/overview.test.ts` を追加（一覧と使用枠が同じ `owner_id` 条件であること、`source` の出し分けと Egg 一致によるプラン名フォールバック、「不明」フォールバック、削除が追跡行の有無に依存せず所有者・確認・名前一致を検証すること、`DB::transaction` 不使用と `Cache::lock` 維持を検証）。
- バージョンを `1.1.2` に更新（`extension.json` / `package.json`）。

## v1.1.1 の変更点

- **サーバー作成が HTTP 500 になる不具合を修正しました**（作成失敗後に `DeleteServer` が Wings から 404 を受ける連鎖も解消）。
  - 原因: Panel 本体の `CreateServer` は「DB トランザクションをコミットしてから Wings にサーバー作成を依頼する」設計ですが、拡張側の `ServerProvisioner` がその呼び出しを外側の `DB::transaction` で囲んでいました。内側のトランザクションがセーブポイント扱いになりコミットされないため、Wings から Panel のサーバー行が見えずに 500 を返し、後片付けの `DeleteServer` が Wings から 404 を受けていました。
  - 修正: `CreatesServers::create()` を DB トランザクションの外で呼ぶようにしました。万一トランザクション内で呼ばれた場合は実行を拒否して警告ログを残します。連打による上限突破と Allocation の二重取得は `Cache::lock`（`self-serve:provision`、30 秒）で直列化して防ぎます。
  - 追跡レコード（`self_serve_servers`）の保存に失敗しても、作成済みのサーバーはエラーにせず警告ログだけ残します。
- **サーバー削除も同じ問題を避けるよう修正**: `ServerRemover` が `DeletesServers::delete()`（Wings 通信と Panel 自身のトランザクション）を外側の `DB::transaction` で囲まないようにし、サーバーごとの `Cache::lock`（`self-serve:delete:<uuid>`）で同時削除を直列化します。
- 回帰テスト `test/provisioning.test.ts` を追加（`CreatesServers::create()` が `DB::transaction` の外にあり `Cache::lock` で排他されていること、削除も同様であることを検証）。
- バージョンを `1.1.1` に更新（`extension.json` / `package.json`）。

## v1.1.0 の変更点

- **GitHub Releases 連携の自動アップデート（案A）** を追加しました。管理画面 **Admin → セルフサービス → アップデート** タブから確認・実行できます。
  - **既定は OFF（安全側）**: 毎日の定期チェックと手動の **今すぐ確認** で GitHub Releases の最新バージョンを確認し、新しければ管理画面に通知と **今すぐ更新** ボタンを表示します。自動では更新しません。
  - **自動アップデートを有効にする** を ON にすると、毎日 1 回の定期チェックで新バージョンが見つかったときに、取得・SHA-256 検証・上書き更新まで自動で行います。
  - 更新は Panel 公式の `InstallsExtensions::install()` 契約（`replace = true`）を使い、コア予約パスを避けて `/updates/status`・`/updates/check`・`/updates/apply`・`/updates/auto` の管理 API を追加しています。
  - 更新状態は新しい追加マイグレーションで既存の `self_serve_settings` に `auto_update` / `last_update_check_at` / `latest_known_version` / `last_update_error` カラムを追加して保存します（既存のマイグレーションは変更しません）。
- **全ページのフッター著作権表記**: Pterodactyl の著作権表記（`© 2015 - <年>`）の下に `Yuushi-Labs 2026`（サーバー年が 2027 年以降なら `Yuushi-Labs 2026-<年>`）を表示します。ログイン前後どちらのページにも表示します。
  - 他の Yuushi-Labs 拡張（Pterodactyl-ja / 認証拡張）と同時に入っている場合でも、`window.__yuushiLabsFooterOwner` と `data-yuushi-labs-footer="1"` の共通ルールで担当を 1 つに決め、二重表示しません。担当を譲る側は何もしません。
- **ライセンスをカスタム非商用ライセンスに変更**: 個人・非商用での利用・閲覧・学習・改変は許可し、商用利用・売買/有償譲渡/再配布・自作発言を禁止します（無保証）。英語正文と日本語参考訳は `LICENSE` を参照してください。
- バージョンを `1.1.0` に更新（`extension.json` / `package.json`）。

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
  - ボタンを押すとダイアログで作成フォーム（名前・プラン選択・作成実行）が開く
  - 作成後はサーバー一覧と台数を自動で更新し、新しいサーバーをすぐ開ける「サーバーを開く」ボタンを表示
  - 公開中のプランが 0 件のときはバーを表示しない。台数上限に達しているときは作成ボタンを無効化
  - 「一覧・削除・使用枠」で `/account/self-serve` へ、root 管理者には「管理画面」リンクも表示
- **使用枠の表示**: サーバー台数の使用量と上限（例: `1 / 2 台`）をゲージで表示
- **サーバー作成**: サーバー名を入力し、公開中のプランを選択して作成
  - 選択したプランのスペックと説明を表示
  - 配置先 Node と空き Allocation は作成時にサーバー側で自動選択（空きのある Node がない場合など、作成に失敗したときはエラーメッセージを表示）
  - 上限を超える場合は理由を表示し、作成ボタンを無効化（最終判定はサーバー側でも実施）
- **所有サーバー一覧**: プラン名（追跡プラン、または同じ Egg の既存プラン名。どちらも解決できない場合だけ「不明」）・スペック・配置 Node・Allocation・状態・作成日時を表示
  - サーバー名リンクから通常のサーバー画面（`/server/{uuid}`）へ移動可能
  - 一覧にはユーザーが所有する全サーバーを表示し、**使用枠の台数と一覧の件数は常に一致**（台数カウントと同じ `owner_id` 条件）
- **自分のサーバーの削除**: 確認ダイアログでサーバー名を正確に入力した場合のみ削除可能
  - 自分が所有するサーバー（セルフ作成・管理画面で作成・管理者が割り当てたもの）がすべて対象。`self_serve_servers` の追跡行の有無は問わない
  - 他人が所有するサーバーや、存在しないサーバーは削除できない（`403` / `404`）

### 管理者向け（Admin → セルフサービス）

タブで 4 つの設定を管理します。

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
4. **アップデート**
   - 現在のバージョン・最新バージョン（GitHub Releases）・最終確認日時・エラーを表示
   - **今すぐ確認**: GitHub Releases の最新バージョンを確認（ネットワークアクセス）
   - 新バージョンがあるときは通知と **今すぐ更新** ボタンを表示し、確認ダイアログのあとダウンロード・SHA-256 検証・上書き更新を実行（更新後はページを再読み込み）
   - **自動アップデートを有効にする** スイッチ（既定 OFF）。ON のときは毎日 1 回の定期チェックで自動更新。OFF でも定期チェックと通知は行う
   - 最終確認日時・確認結果・エラーは `self_serve_settings` に保存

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

サーバー作成は `Cache::lock`（`self-serve:provision`、30 秒。最大 10 秒待機）で 1 件ずつ直列化し、ロックの中で次の順に行います。上限突破や同じ空き Allocation の二重取得を防ぎます。

1. ロック取得後にユーザー・プラン・Egg を確認し、使用量と上限を再計算して判定
2. 候補 Node を再評価し、未割当の Allocation を 1 つ選ぶ
3. Panel の `Pterodactyl\Contracts\Servers\CreatesServers` 契約でサーバーを作成（**DB トランザクションの外**で呼びます。Panel 自身がトランザクションをコミットしてから Wings に依頼するため、外側でトランザクションを張ると Wings からサーバーが見えなくなります）
4. `self_serve_servers` に追跡レコードを保存（保存に失敗しても作成済みのサーバーはエラーにせず警告ログを残します）
5. 作成に失敗した場合は Panel の `CreateServer` が確保した Allocation と行を片付けます

削除も DB トランザクションの外で検証してから `Pterodactyl\Contracts\Servers\DeletesServers` 契約で削除します。同じサーバーに対する同時削除は `Cache::lock`（`self-serve:delete:<uuid>`）で直列化します。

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
- `self_serve_settings` — 全体デフォルト上限（1 行）と更新状態カラム（v1.1.0 の追加マイグレーションで追加）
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

### 管理画面から（v1.1.0 以降）

**Admin → セルフサービス → アップデート** タブで更新できます。

- **今すぐ確認**: GitHub Releases の最新バージョンを確認します。
- 新しいバージョンがある場合は通知と **今すぐ更新** ボタンが表示され、押すとパッケージをダウンロードし、`SHA256SUMS.txt` と照合（SHA-256 完全一致）してから Panel の `InstallsExtensions::install(..., true, true)` 契約で置き換えます。
- **自動アップデートを有効にする** を ON にすると、拡張のサービスプロバイダーが登録する毎日 1 回のスケジュール（`self-serve:auto-update`）で、確認と自動更新を行います。OFF のときも毎日 1 回の確認と通知は行いますが、自動ではインストールしません。
- 定期実行には Panel のスケジューラ（cron で `php artisan schedule:run` を毎分実行する標準構成）が必要です。
- 更新は root 管理者のログインセッション（`RequireSessionAuthentication` + `root_admin` 再確認）からのみ実行できます。

### 手動で置き換える場合

同じ拡張 ID の新しいパッケージで置き換えます。CLI では `--replace` を付けます。

```sh
php artisan p:extension:install self-serve.pteroext --replace
```

すでに有効な拡張は更新後も有効状態を維持します。更新後はブラウザをリロードしてフロントエンドの新しいバンドルを読み込んでください。
v1.0.2 以前から v1.1.0 へ上げる場合は、追加マイグレーション（`2026_12_26_000006_add_update_state_to_self_serve_settings_table.php`）が `self_serve_settings` に更新状態カラムを追加します。

### アップデートの安全設計

- **取得元の固定**: 確認は `https://api.github.com/repos/yuushi-labs/Pterodactyl-self-serve/releases/latest` のみ、ダウンロードは `https://github.com/yuushi-labs/Pterodactyl-self-serve/releases/download/<tag>/<asset>` から。
- **SSRF・リダイレクト対策**: API リクエストはリダイレクトを拒否し、ダウンロードはリダイレクトを手動で追跡して、HTTPS・許可ホスト（`github.com` / `release-assets.githubusercontent.com` / `objects.githubusercontent.com`）・ポート 443・認証情報なしを検証します。リダイレクトは最大 3 回です。
- **SHA-256 検証**: パッケージと `SHA256SUMS.txt` の両方を取得し、`hash_equals()` で完全一致した場合のみ `InstallsExtensions::install()` を呼びます。あわせてアーカイブ内の `extension.json` の `id`（`self-serve`）と `version` がリリースと一致することを確認します。
- **リリース検証**: 下書き（draft）・プレリリース（prerelease）は除外し、タグ `vX.Y.Z` のうち現在のバージョンより新しい場合のみ適用します（SemVer 比較）。
- **サイズ・タイムアウト**: API 1 MiB、`SHA256SUMS.txt` 128 KiB、パッケージ 50 MiB の上限と、接続 5 秒・API 10 秒・チェックサム 15 秒・パッケージ 60 秒のタイムアウト。
- **二重実行防止**: `Cache::lock`（`self-serve:update`）で、手動確認・手動更新・定期実行の同時実行を防ぎます。パッケージの置き換え自体も Panel の拡張ロックで直列化されます。
- **一時ファイル**: `storage/app/self-serve-updates/<ランダム>` にまとめ、成功・失敗にかかわらず `finally` でディレクトリごと削除します。
- **既定 OFF**: 自動アップデートは既定で無効です。有効化は root 管理者の明示操作でのみ行えます。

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

- `npm test` — Node.js のテストランナーで、書式・入力検証・上限計算・状態バッジ・ダッシュボードバーの状態判定・アップデートの SemVer/API 検証・フッター表記の3拡張連携・ライセンス・マニフェスト/ルート/マイグレーション構成を検証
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
# 出力: release/self-serve.pteroext と release/self-serve-v1.1.3.pteroext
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
| サーバー作成（ユーザー） | `/account/self-serve` | サーバー台数の使用枠ゲージ、サーバー作成フォーム（名前・プラン選択）、所有サーバー一覧（プラン名・不明バッジ付き）、削除確認ダイアログ |
| セルフサービス設定（管理者） | `/panel/self-serve` | タブ: プラン設定 / ユーザー枠 / Node 自動選択 / アップデート |
| プラン設定タブ | 同上 | プラン一覧、プラン追加・編集ダイアログ（Egg 選択で環境変数初期値の入力欄が展開） |
| ユーザー枠タブ | 同上 | 全体デフォルト上限（最大サーバー台数）フォーム、ユーザー検索・一覧、個別上限編集ダイアログ |
| Node 自動選択タブ | 同上 | Node ごとの空きメモリ・空きディスク・空きポート数、自動選択スイッチ |
| アップデートタブ | 同上 | 現在/最新バージョン、最終確認日時、今すぐ確認、今すぐ更新（ワンクリック＋確認ダイアログ）、自動アップデートスイッチ（既定 OFF）、安全設計の説明 |

すべてのページで、Pterodactyl の著作権表記の下に `Yuushi-Labs 2026`（2027 年以降は `Yuushi-Labs 2026-<年>`）が表示されます。

サイドバーのナビゲーションには、ユーザー向け **「サーバー作成」**（アカウント領域、アイコン `server`）と、管理者向け **「セルフサービス」**（管理者領域、アイコン `server-cog`）が追加されます。

## 権限とセキュリティ

- **管理者 API は root 管理者専用**
  - ルートは Panel の admin API ミドルウェア（root 管理者のみ）でマウントされ、各コントローラでも `root_admin` を再確認し、そうでなければ `403` を返します
  - 管理 API は `RequireSessionAuthentication` を必須にしており、API キーではなくログイン済みの Panel セッションからのみ呼び出せます
- **状態を変更するユーザー API は Panel セッション必須**
  - `POST /servers` と `DELETE /servers/{uuid}` は `RequireSessionAuthentication` を必須にしているため、セッションの CSRF 保護（Laravel / Sanctum の stateful リクエスト検証）が働き、API キーからは実行できません
  - ルートは Panel の client API ミドルウェアスタック（認証・2 要素認証要求・client レート制限）に載っています
- **削除の厳格な検証**
  - `auth()->user()->id` がサーバーの `owner_id` と一致すること（`self_serve_servers` の追跡行の有無は問わない）
  - `confirm: true` と、サーバー名と完全一致する `confirm_name` が送られていること
  - いずれかを満たさない場合は `403` / `422`（存在しないサーバーは `404`）を返し、他人が所有するサーバーは削除できません
  - 追跡行があるセルフ作成サーバーは、削除成功後に追跡行も削除します
- **入力検証**
  - サーバー名: 1〜191 文字、前後の空白（全角スペース含む）を除去、制御文字を拒否
  - プランの数値項目は範囲チェック、環境変数は Egg に定義された変数名のみ許可
  - プラン保存時に、Egg の変数ルール（`VariableValidatorService`）で環境変数初期値を検証
- **サーバー作成の権限**
  - サーバーは常にログイン中のユーザー自身を所有者として作成します（所有者を任意指定する入力はありません）
  - プランは公開中（`enabled = true`）のものだけ選択可能
- **アップデート API も root 管理者専用**
  - `/updates/*` は `RequireSessionAuthentication` と admin API の root 管理者ミドルウェアに載り、コントローラでも `root_admin` を再確認します（403）
  - ダウンロード・検証・インストールの安全設計は上記「アップデートの安全設計」を参照
- **秘密情報**: この拡張は API キーやパスワードなどの秘密情報を保存しません。画面にも秘密情報を表示しません。

> 注意: 本拡張は Panel と同一プロセス内で動く信頼された PHP 拡張です。Panel 本体の権限モデル（root 管理者はすべての操作が可能）を前提としています。

## API 一覧

### クライアント API（`/api/client/extensions/self-serve`）

| メソッド | パス | 説明 |
|---|---|---|
| GET | `/overview` | 使用量・実効上限・公開プラン・所有サーバー一覧（`source: 'self_serve' \| 'panel'` 付き） |
| GET | `/preview?plan_id={id}` | プランの自動配置先プレビュー（v1.1.3 以降は画面から未使用。後方互換のため残置） |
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
| GET | `/updates/status` | 保存済みの更新状態（現在/最新バージョン・更新有無・自動アップデート設定・最終確認日時・エラー。ネットワークアクセスなし） |
| POST | `/updates/check` | GitHub Releases の最新バージョンを確認 |
| POST | `/updates/apply` | 最新リリースをダウンロード・SHA-256 検証のうえ置き換え（新しくなければ `updated: false`） |
| PATCH | `/updates/auto` | 自動アップデート設定 `{ "auto_update": true \| false }`（既定 `false`） |

> パスの `{plan:id}` はこの拡張のプラン ID（整数）、`{user:uuid}` / `{node:uuid}` は Panel のユーザー・Node の UUID です。Panel v2 のモデルはルートキーに `uuid` を使う（`#[RouteKey('uuid')]`）ため、ルートパラメータのバインド先を明示しています。
>
> 全体デフォルト上限は `/settings` ではなく `/default-limits` です。Panel 本体が `/api/admin/extensions/<id>/settings` を拡張設定用に予約しており、拡張のルートより先にマッチするためです。

エラーは JSON `{ "error": "…" }`（業務エラー）または Panel 標準の検証エラー形式で返します。

## ディレクトリ構成

```
extension.json                 SDK マニフェスト（画面・プロバイダー・PSR-4）
composer.json                  PSR-4 マップと autoloader-suffix
database/migrations/           self_serve_* テーブル 5 件 + 更新状態カラム追加 1 件
routes/client.php              ユーザー向け API
routes/admin.php               管理者向け API
src/SelfServeServiceProvider.php
src/Models/                    SelfServePlan / SelfServeSetting / SelfServeUserLimit / SelfServeNode / SelfServeServer
src/Services/                  UsageCalculator / LimitResolver / NodeSelector / ServerProvisioner / ServerRemover / UpdateManager
src/Support/                   Payloads / Names / SemVer
src/Exceptions/                SelfServeException
src/Http/Controllers/Client/   Overview / PlacementPreview / CreateServer / DeleteServer
src/Http/Controllers/Admin/    Egg / Plan / Settings / UserLimit / Node / Update
src/client/                    React + @pterodactyl/sdk 標準 UI の画面（ユーザー向け・管理者向け）
src/client/lib/                dashboard / footer（Yuushi-Labs フッター表記の3拡張連携）/ update / format / limits / validation / serverStatus
src/client/components/         CreateServerForm（画面とダッシュボードで共通の作成フォーム）/ DashboardSelfServe（dashboard.before スロットのバー）/ 使用枠メーター / 管理タブ（admin/ に PlansTab / UsersTab / NodesTab / UpdatesTab）
scripts/pack-pteroext.mjs      PHP なしで .pteroext を作るパッカー
test/                          node:test によるユニットテスト
.github/workflows/release.yml  タグ push でビルド・テスト・Release 作成
```

## 既知の制約

- サーバーの作成は Panel の `CreatesServers` 契約に従うため、作成直後は `installing` 状態になり、Wings によるインストール完了後に利用可能になります。Wings に接続できない場合は Panel の `CreateServer` が作成途中のレコードを削除するため、サーバーは作成されません。
- サーバーの削除は `DeletesServers` 契約（強制削除フラグなし）を使います。Wings に接続できない場合は削除が失敗します（Panel 標準の削除と同じ挙動です）。
- 使用量はユーザーが所有する全サーバーの台数です。管理者が後から上限を下げても既存サーバーは削除されず、新規作成のみがブロックされます。
- プランを削除すると、そのプランで作成済みのサーバーは残ります（`self_serve_servers.plan_id` は `NULL` になります）。一覧のプラン名は、同じ `egg_id` の既存プランがあればそのプラン名、無ければ「不明」と表示されます（画面には「削除済み」とは表示しません）。
- ユーザー一覧 API は最大 200 件まで返します。それ以上は検索で絞り込んでください。
- 拡張のアンインストール後も `self_serve_*` テーブルは残ります（上記「アンインストール」を参照）。
- アップデート確認は GitHub API（未認証）を利用するため、同じ IP からの利用回数が GitHub のレート制限（通常 60 回/時）を超えると失敗します。その場合は時間をおいて再度お試しください（定期チェックは 1 日 1 回です）。

## ライセンス

[LICENSE](LICENSE) の **Yuushi-Labs 非商用ライセンス**（英語正文＋日本語参考訳）が適用されます。

- **許可**: 個人・非商用目的での利用、閲覧、学習、改変（著作権表示・作者名 `yuushi-labs`・本ライセンス文の維持と、改変した旨の明示が条件）
- **禁止**: 商用利用（営利目的の利用・収益化・有料サービスやホスティングへの組み込みを含む）、売買・取引・有償での譲渡／再配布、自作発言（著作権表示・作者名の削除／改変、自作と偽る行為）
- **無保証・免責**（AS IS）
- `Copyright (c) 2026 yuushi-labs`
