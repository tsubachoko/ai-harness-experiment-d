# JSON 管理 CMS

JSON データを登録・編集し、設定に応じて HTTP で配信する小規模な CMS。

- 仕様: `instructions/cms-spec.md` と、それを変更する `instructions/cms-spec-change-1.md`
- 開発の進め方: `instructions/run-procedure.md`
- 設計と仕様の解釈: [docs/design.md](docs/design.md)
- 記録: [reports/worklog.md](reports/worklog.md)、[reports/final-report.md](reports/final-report.md)、[reports/final-report-change-1.md](reports/final-report-change-1.md)

## 起動

Node.js 22.22 以上が必要（`.nvmrc`）。

```sh
npm ci
npm run build
npm start          # http://localhost:3000
```

最初の起動で `data/` を作り、次のユーザーを登録する。

| ユーザー名 | パスワード   | ロール | できること                                                                       |
| ---------- | ------------ | ------ | -------------------------------------------------------------------------------- |
| `admin`    | `admin1234`  | admin  | すべて。エントリの担当者の変更とユーザー管理を含む                               |
| `editor`   | `editor1234` | editor | エントリの作成、自分が担当するエントリの更新・公開・削除・復元、全エントリの閲覧 |
| `viewer`   | `viewer1234` | viewer | エントリと履歴の閲覧                                                             |

エントリの担当者は、最初は作成した人になる。

保存した内容は、編集画面の「公開」を押すまで配信されない。公開したエントリは、認証なしで `GET /api/public/{slug}` から取得できる。
slug・出力形式・エンベロープの変更は、公開し直さなくてもすぐに反映される。応答の `ETag` を `If-None-Match` で送ると、変わっていなければ 304 を返す。
`GET /healthz` は起動完了後に 200 を返す。

| 環境変数         | 既定     | 内容                                                                                                       |
| ---------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `PORT`           | `3000`   | 待ち受けるポート（`0` なら空いているポート）                                                               |
| `DATA_DIR`       | `./data` | データの保存先。`cms.sqlite` とその作業ファイルを置く。初期化するにはこのディレクトリを消す                |
| `ERROR_SINK_URL` | なし     | ローカルのエラー収集サーバー。指定したときだけ Sentry SDK を有効にする（通常は検証用スクリプトが設定する） |

保存先は 1 プロセスだけで使う。バックアップは停止してから `DATA_DIR` ごと複製する（`cms.sqlite` だけでは、直前の変更が欠けることがある）。

### 旧版のデータからの移行

仕様変更 1 より前の版で使っていた `DATA_DIR` は、そのまま新しい版で起動すれば自動で移行される。旧版には戻せないので、先に複製しておく。

- 公開していたエントリは、移行した時点の内容が公開版になる。公開エンドポイントの応答は変わらない。
- 既存のエントリの担当者は `admin` になる。editor が編集を続けるには、admin が編集画面で担当者を付け替える。
- エントリごとに、履歴へ操作「移行」（操作者 `system`）が 1 件加わる。それより前の履歴は書き換えない。

手元で確かめる手順（旧版は `claude/json-cms` ブランチ）:

```sh
git worktree add --detach ../json-cms-old origin/claude/json-cms
(cd ../json-cms-old && npm ci && npm run build)
export DATA_DIR=/tmp/cms-legacy                            # 空の場所を指定する

# 1. 旧版を起動し、別の端末でデータを作って応答を保存する。終わったら旧版を Ctrl+C で止める
(cd ../json-cms-old && PORT=3001 npm start)
node scripts/create-legacy-data.ts http://localhost:3001 /tmp/legacy-public.json

# 2. 同じ DATA_DIR で新版を起動し、別の端末で応答が同じことを確かめる
npm run build && npm start
node scripts/create-legacy-data.ts --check http://localhost:3000 /tmp/legacy-public.json

git worktree remove ../json-cms-old
```

同じ手順で作ったデータを `e2e/legacy-data/` に固定してあり、E2E（`e2e/migration.spec.ts`）が毎回移行を確かめる。

## 開発

```sh
npm run dev        # http://localhost:3000。変更を自動で反映する
npm run check      # 型・Lint・アーキテクチャ・単体テスト（約 10 秒）。コミット前に必ず通す
npx biome check --write .   # 整形と自動修正
```

### 層と依存方向

`app/` の中は次の層に分かれ、右の列の層にだけ依存できる。違反は `npm run arch` が検出する（ルールは `.dependency-cruiser.cjs`）。

| 層         | 場所             | 責務                                                               | 依存してよい層            | 対応するルール                                             |
| ---------- | ---------------- | ------------------------------------------------------------------ | ------------------------- | ---------------------------------------------------------- |
| domain     | `app/domain`     | 制約値、入力検証、認可表（ロールと担当）、状態遷移、履歴、出力整形 | なし                      | `domain-depends-only-on-nothing`、`domain-is-pure`         |
| storage    | `app/storage`    | SQLite への読み書き、旧版のデータの移行                            | domain                    | `storage-depends-only-on-domain`、`sqlite-only-in-storage` |
| services   | `app/services`   | 認可とトランザクションを含むユースケース                           | domain, storage           | `services-depends-only-on-domain-storage`                  |
| web        | `app/web`        | Cookie、フォーム解析、条件付き取得、HTTP 応答への対応              | domain, services          | `web-depends-only-on-domain-services`                      |
| ui         | `app/ui`         | 画面部品                                                           | domain                    | `ui-depends-only-on-domain`                                |
| routes     | `app/routes`     | loader / action と画面の組み立て                                   | domain, services, web, ui | `routes-depends-only-on-domain-services-web-ui`            |
| monitoring | `app/monitoring` | エラー収集 SDK の初期化                                            | なし                      | `monitoring-depends-only-on-nothing`                       |

全体に対するルール: `no-circular`（循環依存）、`no-unresolvable`、`no-production-import-of-tests`。
`server/` は本番サーバー（待ち受け、セキュリティヘッダー、本文の上限、終了処理）。

### 変更するときに触る場所

| 変更                 | 場所                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 制約の数値や正規表現 | `app/domain/constraints.ts`                                                                                                                 |
| ロールと担当の権限   | `app/domain/authorization.ts` の `PERMISSIONS` と `canOperateEntry`                                                                         |
| 固定ユーザー         | `app/services/bootstrap.ts`                                                                                                                 |
| 出力形式の追加       | `app/domain/entry.ts` の `OUTPUT_FORMATS`、`app/domain/output.ts`、`app/ui/labels.ts`                                                       |
| エントリの属性の追加 | `app/domain/entry.ts`、`app/storage/{schema,entries}.ts`（既存のデータの移行を含む）、`app/ui/{entry-form,labels}`、`app/web/entry-form.ts` |
| 表の構造の変更       | `app/storage/schema.ts` の `SCHEMA_VERSION` と移行。旧データは `e2e/legacy-data/` に固定する                                                |
| 画面の追加           | `app/routes.ts` と `app/routes/`、操作は `app/services/`                                                                                    |

## 検証

| コマンド               | 層         | 内容                                                                                | 目安  |
| ---------------------- | ---------- | ----------------------------------------------------------------------------------- | ----- |
| `npm run check`        | L1・L2・L3 | `typecheck`、`lint`、`arch`、`test` を並列に実行                                    | 10 秒 |
| `npm run verify:spec`  | L4         | Quint モデル（`spec/`）の型検査・テスト・シミュレーション                           | 30 秒 |
| `npm run test:e2e`     | L5・L6     | Playwright（`e2e/`）。テストごとに独立したアプリを起動する                          | 60 秒 |
| `npm run test:explore` | L7・L6     | Bombadil（`bombadil/spec.ts`）で 3 ロールを並列に探索。`EXPLORE_TIME=3m` で延ばせる | 65 秒 |
| `npm run verify:all`   | L1〜L7     | 上のすべてを順に実行                                                                | 3 分  |

- ブラウザは環境変数 `CHROME_PATH` の Chrome を使う。なければ `npx playwright install chromium` で入れる。
  探索テストは、Playwright が一緒に入れる `chrome-headless-shell` を使う（理由は [improvements/004](reports/improvements/004-exploration-validity.md)）。
- E2E と探索の実行中に起きたブラウザとサーバーのエラーは、ローカルの `scripts/error-sink.mjs` に集まる。
  1 件でもあれば失敗し、発生した画面と操作を要約して表示する。元の記録は `.tmp/errors/` に残る。外部には送信しない。
- 1 件だけ実行する例: `npx vitest run app/domain/entry.test.ts`、`npm run test:e2e -- e2e/list.spec.ts`
- 探索で失敗したときは、`npx bombadil trace bombadil/runs/<ロール>.bin` で操作の順序を追える。
