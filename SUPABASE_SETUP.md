# Supabase同期の設定

配布ユーザーごとにログインして、自分のデータだけをPC/iPhoneで同期するための設定です。新しいプロジェクトを作る場合は、先に「1. Supabaseプロジェクトを作る」から個人用の設定を進めてください。

## 研究室の部屋

個人の就活データは従来どおり本人のみが閲覧できます。研究室はログイン後、案内された入口から共通キーで申請し、管理者の承認後に参加できます。会員が発行した有効な招待QRを使う場合は、ログインして共通キーを入力すると承認なしで参加できます。参加状態は同じアカウントで維持されます。参加者と申請者のメールアドレスは管理者の画面に表示されます。本人が明示的に共有した内容だけをメンバーに公開します。投稿者名は研究室の管理画面にも表示されません。データベースの管理者は投稿者を確認できます。匿名名や投稿内容の組み合わせから本人が推測される場合があります。退出後も投稿は残り、本人は「自分の共有を管理」から削除できます。

個人用の設定を済ませた後、[supabase-lab-room.sql](supabase-lab-room.sql)、[supabase-lab-seniors.sql](supabase-lab-seniors.sql)、[supabase-lab-bulk.sql](supabase-lab-bulk.sql)、[supabase-lab-admin.sql](supabase-lab-admin.sql)、[supabase-lab-invites.sql](supabase-lab-invites.sql) の順に SQL Editor で適用します。以前のSQLを再実行したら、それ以降も順に再適用してください。管理機能の初回適用時は既存の非ブロック会員も再承認待ちになります。カレンダーの入口は表示上の仕掛けです。参加状態は `lab_access()`、閲覧権限は `lab_room()` で確認します。先輩検索では本人が掲載を選んだ投稿だけにランダムな共通コードが付きます。

招待QRはログイン済みの会員なら誰でも発行できます。発行から10分間は、同じQRで何人でも参加できます。各自がスマートフォンの標準カメラで読み取り、ログイン後に共通キーを入力します。参加による期限延長はありません。発行上限は1時間5件、24時間20件です。同じ人が発行し直すと前の招待は失効し、発行者は取り消しもできます。キー変更や発行者の退出・ブロックでも招待は失効します。発行履歴は24時間分を保持し、次回発行時にそれより古い履歴を破棄します。立体QRのプレビューは端末内で生成され、招待は発行されません。発行後の視点の変更や白黒表示への切り替えでも招待は再発行されません。

1人用の招待QRから更新する場合は [supabase-lab-invites.sql](supabase-lab-invites.sql) のみ再適用します。既存の使用済みQRは復活しません。発行者は `lab_invite_status` で自身の招待の状態と参加件数を確認できます。既存メンバーの再読み取りは加算されません。招待の履歴に参加者のIDは保存しません。

確認用SQLは [tests/lab-room-access.sql](tests/lab-room-access.sql)、[tests/lab-seniors-access.sql](tests/lab-seniors-access.sql)、[tests/lab-bulk-access.sql](tests/lab-bulk-access.sql)、[tests/lab-admin-access.sql](tests/lab-admin-access.sql)、[tests/lab-invites-access.sql](tests/lab-invites-access.sql) です。架空のアカウントを使い、変更をロールバックします。キー変更を含むテストは利用の少ない時間に実行してください。

一括共有では `lab_share_applications` が本人の参加状態、送信項目、件数、重複や更新前の状況を検証します。1回500件まで、24時間の新規投稿上限は一括共有500件、手動投稿30件です。競合時は一括処理全体を取り消します。既存の手動投稿と個人用の選考データは上書きしません。

初回の管理者設定では、先に Supabase Authentication で管理者用アカウントのメール確認を済ませ、その `auth.users.id` を確認します。管理者が非公開の環境で bcrypt の `$2a$`、コスト11のハッシュを生成してください。`supabase-lab-admin.sql` の末尾にある `commit;` の直前へ、下の例をプレースホルダーから置き換えて挿入し、ファイル全体を同じトランザクションで実行します。キーの平文やハッシュは公開リポジトリ、配信ファイル、共有チャットに掲載しないでください。

```sql
do $bootstrap$
declare admin_id uuid := '<VERIFIED_AUTH_USER_UUID>'::uuid;
begin
  if not exists (select 1 from auth.users where id = admin_id and email_confirmed_at is not null) then
    raise exception 'confirmed account required';
  end if;
  insert into lab_private.members (user_id, blocked, is_admin) values (admin_id, false, true)
    on conflict (user_id) do update set blocked = false, is_admin = true;
  delete from lab_private.join_requests where user_id = admin_id;
end
$bootstrap$;

insert into lab_private.settings (singleton, code_hash)
values (true, '<PRIVATE_BCRYPT_HASH>')
on conflict (singleton) do update set code_hash = excluded.code_hash;
```

上の初期登録例を再実行すると管理者権限とキーを上書きします。通常の再適用では例を挿入しないでください。`supabase-lab-room.sql` の再実行だけではキーは変わりません。共通キーだけで申請した場合は管理者の承認が必要です。漏えい時は管理画面でキーを変更し、安全な方法で必要な人に伝えてください。

管理画面では申請の承認・却下、強制退出とブロック、ブロック解除ができます。解除後は通常の申請と承認、または有効な招待QRと共通キーで再参加できます。キー変更は承認待ちの申請を取り消しますが、既存メンバーの参加と共有投稿は維持します。「自分の共有を管理」から投稿を削除したり、年度や選考段階・状況を伏せたり、先輩検索への掲載を解除したりできます。年度や選考段階・状況を伏せてもメモ本文は残ります。個人用データには影響しません。

## プライバシー設定

アプリの「⋯」から「プライバシー設定」を開けます。ブラウザーのAI送信は標準でオンです。オフにするとQwenのアイコン再検索、文章・画像のAI整理への送信を停止します。通常のアイコン検索などは引き続き外部サービスに通信します。

ログアウト時の端末データ消去は、利用者が明示的に選んだ場合だけ行います。自由メモも消去する場合は別途チェックが必要です。消去した自由メモは復元できません。同期できない場合は端末データを消去しません。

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
