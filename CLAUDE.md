# 作業の手引き

- 起動・検証・層の一覧は `README.md`、仕様の解釈は `docs/design.md`。仕様は `instructions/cms-spec.md` に `instructions/cms-spec-change-1.md` の変更を重ねたもの（`instructions/` は変更しない）。
- コミット前に `npm run check`。画面やサーバーを変えたら `npm run test:e2e`、履歴・認可・version の規則を変えたら `npm run verify:spec` も通す。
- 権限の確認は services の `authorize` で行う。ルートや画面の出し分けだけに頼らない。既存のエントリを変える操作は、担当者も確かめる `change`（`services/entries.ts`）を通す。
- 表の構造を変えるときは、旧データの移行も書く（`storage/schema.ts`）。履歴は書き換えず、移行も履歴に残す。
- エントリとユーザーの状態を変えるときは、同じトランザクションで履歴も書く（`services/entries.ts` の `commit`）。
- loader / action では `request.url` ではなく引数の `url` を使う（Lint が検出する）。
- 不具合を直すときは、先に再現するテストを書き、修正前に失敗することを確かめる。
- プロセスを止めるときは PID を指定する（`pkill -f` は自分のシェルも止めうる）。
