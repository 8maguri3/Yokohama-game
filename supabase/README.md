# オンライン対戦の設定

オンライン対戦はSupabaseの匿名認証とPostgresを使います。ローカル対戦はSupabaseに接続せず、これまでどおり利用できます。

## セットアップ

1. Supabaseでプロジェクトを作成します。
2. AuthenticationのProvidersでAnonymous Sign-Insを有効にします。
3. SQL Editorで [`schema.sql`](./schema.sql) の内容を実行します。
4. Project SettingsのAPIからProject URLとpublishable key（旧anon key）を取得し、`js/supabase-config.js` の `url` と `anonKey` に設定します。`service_role` keyは絶対に設定・公開しないでください。
5. GitHub Pagesへ設定ファイルを含めて公開します。URLとpublishable keyはブラウザーに公開される値です。テーブルのRLSと関数権限を無効にしないでください。

## 遊び方

- ホストが「部屋を作成」し、勢力を選びます。画面に出る6文字の部屋コードを友人に共有します。
- 参加側はコードを入力し、別の勢力を選びます。
- 毎月、両者が内政・外交・侵攻または静観を1つ選びます。両方の行動がそろうとホストのブラウザーがCPU勢力と月次処理を実行し、結果を同期します。
- ホストは対戦中、ページを開いたままにしてください。オンライン対戦は招待制のカジュアル対戦向けで、ゲームルールの検証をサーバー側では行わないため、改ざん防止やランキング用途には対応していません。
- オンライン対戦の初期配置は「全区独立」です。

Supabaseの無料枠には利用量・保持期間などの制限があります。不要になった部屋のデータはSupabaseのTable Editorから削除できます。
