# 作業ログ

## 1 [setup] 作業開始
- 日時: 2026-12-22T15:30:24Z
- 実施内容: `instructions/` の全文書を読了。detached HEAD だったため作業ブランチ `claude/json-cms` を作成し、依存パッケージを導入した。
- 判断と根拠: React Router 8.5（最新安定版）が Node >=22.22 を要求するため `engines` は `>=22.22.0`、`.nvmrc` は 22。検証ツールは verification-harness.md の一覧をすべて採用する。
- 次にやること: 要件一覧と設計の確定、Quint モデル。

## 2 [design] 要件一覧・実装順序・設計判断
- 日時: 2026-12-22T15:30:24Z
- 実施内容: 要件は F-AUTH-1〜6、F-ENTRY-1〜7、F-LIST-1〜5、F-USER-1〜5、F-HIST-1〜6、N-1〜6 と 2 章の外部契約。実装順序は (1) 静的検査と Quint モデル (2) domain (3) storage/services (4) ログインと E2E・エラー収集の骨格 (5) エントリと一覧 (6) 履歴と復元 (7) ユーザー管理 (8) 永続性・性能・探索テスト。
- 判断と根拠: 詳細は [docs/design.md](../docs/design.md)。要点は次のとおり。永続化は Node 組み込みの `node:sqlite`（ネイティブ依存がなく `npm ci` が確実、更新と履歴を 1 トランザクションにできる）。body は原文を保存し、数値精度とキー順を保つ専用整形器で出力する。削除は version を消費せず、復元は「最後の version + 1」とする（version が飛ばないように）。
- 次にやること: Quint モデルと domain 層。

## 3 [design] Quint モデル 3 本
- 日時: 2026-12-22T15:38:43Z
- 実施内容: `spec/entries.qnt`・`users.qnt`・`sessions.qnt` を作成。不変条件の違反なし（各 1000 サンプル、30 ステップ）。
- 判断と根拠: モデル化の指針の「version は操作ごとに +1」は、削除を除く操作に適用した（仕様 4.1 と「復元後の version が飛ぶ」違反例を優先）。
- 検出した問題: `entries` のシミュレーションだけで 89 秒かかる → improvements/001
- 次にやること: 検証時間の短縮。

## 4 [improve] 変更: Quint シミュレーションの並列化
- 日時: 2026-12-22T15:38:43Z
- 実施内容: [improvements/001-parallel-spec-simulation.md](improvements/001-parallel-spec-simulation.md)。93 秒 → 47 秒。
- 次にやること: domain / storage / services の実装。

## 5 [implement] domain・storage・services 層
- 日時: 2026-12-22T15:38:43Z
- 実施内容: 検証、認可表、エントリとユーザーの状態遷移、履歴の適用、SQLite 永続化、認可込みのユースケースを実装。単体・プロパティテスト約 170 件。
- 検出した問題: services のテストが SQLite を直接操作しており、アーキテクチャ検査が検出した。テストを storage 層へ移した。既存のフローで検出できたので改善は不要と判断。
- 次にやること: 画面とサーバー、E2E とエラー収集の骨格。
