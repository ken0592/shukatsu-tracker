# Supabase同期の設定

配布ユーザーごとにログインして、自分のデータだけをPC/iPhoneで同期するための設定です。

## 1. Supabaseプロジェクトを作る

1. https://supabase.com/ を開く
2. GitHubなどでログイン
3. New projectを作る
4. Project Settings → APIを開く
5. Project URLとPublishable keyまたはanon public keyを控える

`service_role` keyは絶対に使わないでください。
ブラウザに入れてよいのは `Publishable key` または `anon public` keyだけです。

## 2. データベースを作る

SupabaseのSQL Editorで `supabase-schema.sql` の中身を実行します。

すでに `entries` があるプロジェクトで予定の開始時刻と複数日程だけを追加する場合は、[supabase-schedule.sql](supabase-schedule.sql) を実行します。既存の予定日はそのまま残ります。

既存のプロジェクトで「最近触った企業」「お気に入り条件」「ES・メモの下書き」「よく使う企業の学習」の同期を追加するには、[supabase-personal-sync.sql](supabase-personal-sync.sql) を実行してください。最新版の `supabase-schema.sql` にも含まれています。既存の `personal_sync` にも利用頻度を保存できるよう、キーの制約に `usage` を追加します。本人だけが読み書きできるこのテーブルで、履歴・条件、選考ごとの下書き、利用頻度を別々に管理します。破棄された下書きは本文を空にして版番号を残し、他の端末が古い下書きを自動的に戻すのを防ぎます。

アーカイブを端末間で同期する場合は、続けて [supabase-company-archive.sql](supabase-company-archive.sql) を実行します。すでに `entries` があるプロジェクトでは、アーカイブの追加用SQLだけを実行できます。選考ごとの保管状態を、本人だけが読み書きできる `company_archives` に保存します。

同期テーブルの作成前でもアーカイブはブラウザー内にアカウント別で保存されます。作成後に使っていたブラウザーでアプリを再読み込みすると、まだ同期先にない選考の保管状態を移します。別の端末ですでに保存・解除した状態があれば、そちらを優先します。

このSQLには、ユーザー本人のデータだけ見えるようにするRLSルールも入っています。

すでに一度テーブルを作っている場合も、同じSQLをもう一度実行して大丈夫です。
業種、企業公式サイトURL、企業アイコン画像URL、マイページID、企業マイページURL、ES質問・回答、面接対策メモ、ES・ガクチカの型保存が追加されます。
企業一覧とES・ガクチカの型の並び替え順も保存するため、最新版では `sort_order` 列も追加されます。
ゴミ箱と復元を使うため、最新版では `deleted_at` 列も追加されます。削除した企業はこの日時だけを付けて非表示にするため、復元できます。
PCとiPhoneの同時編集を安全にまとめるため、最新版では `updated_at` 列と自動更新処理も使います。古い画面からの上書きを検知し、同じ項目が変わっている場合だけ確認画面を表示します。
企業カードのピン留めを同期する `company_pins` と、配置・選択した並び順を同期する `company_layouts` テーブルも作ります。配置はログイン中のアカウントごとに保存され、前面でアプリを開いている間は15秒ごとに、アプリや画面に戻ったときにも更新を確認します。端末間で同時に配置を変えて競合した場合は「この端末の配置を使う」または「クラウドの配置を使う」を選びます。カードサイズは端末ごとの設定です。端末保存モードの配置はそのブラウザーだけに保存されます。

既存の別のSupabaseプロジェクトを使う場合も、最新版の `supabase-schema.sql` 全体をそのプロジェクトのSQL Editorで再実行してください。既存の記録は削除されず、不足している `company_layouts` などのテーブルや設定が追加されます。SQLを更新後、同じアカウントで各端末へログインすると配置の同期が始まります。

## 3. ログイン設定を確認する

SupabaseのAuthentication → URL Configurationで、Vercelの公開URLを入れます。

- Site URL: Vercelの公開URL
- Redirect URLs: Vercelの公開URL

友達にも使わせる場合は、Authentication → Providers → Emailが有効になっていることを確認します。
メール確認をONにしている場合、ユーザーは届いたメールの確認リンクを押してからログインします。

Authenticationのパスワード設定で、新規登録の最低文字数を8文字にします。アプリ側でも新規登録は8文字以上を確認し、ログインは従来どおり6文字以上で受け付けます。この設定変更で既存ユーザーのパスワード自体は変更されず、Supabase Authは短い既存パスワードでもログインを続けられます。

## 4. アプリに接続情報を入れる

`config.js` を開いて、次の2つを入れます。

```js
window.SHUKATSU_CONFIG = {
  supabaseUrl: "https://xxxxx.supabase.co",
  supabaseAnonKey: "xxxxx"
};
```

Publishable keyまたはanon public keyはブラウザに入れて使う公開用キーです。
安全性は `supabase-schema.sql` のRLSルールで守ります。

## 5. GitHubへ送る

`outputs/push-simple.bat` を実行してGitHubへ送ります。
VercelはGitHubの更新を見て自動で再公開します。

## 6. 使い方

公開URLを開くとログイン画面が出ます。
ユーザーはメールアドレスとパスワードで登録・ログインします。

同じアカウントでiPhoneとPCにログインすると、同じデータ、企業のピン留め、カードの配置、選択した並び順を見られます。配置は前面でアプリを開いている間は15秒ごとに、画面に戻ったときにも更新を確認します。カードサイズは端末ごとに保持されます。

すでに端末保存で入力したデータがある場合は、ログイン後に「端末データを移す」を押すとクラウドへ移せます。
