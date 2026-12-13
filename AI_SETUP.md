# 公開AI機能の運営者向け設定

この機能は、公開サイトのVercel FunctionからCloudflare Workers AIを呼び出します。利用者のPCにOllamaを入れる必要はなく、PC・スマホのどちらからでも利用できます。

標準モデルは [Qwen 3.8 27B](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/)（`@cf/qwen/qwen3.8-27b`）です。文章と画像の情報整理に使います。モデルや推論の深さを選ぶ操作はありません。

旧Qwen3より1回あたりの無料枠の消費量が大きくなります。[Cloudflareの料金表](https://developers.cloudflare.com/workers-ai/platform/pricing/)を確認し、課金を避ける場合はWorkers Freeプランを維持してください。

## 1. Cloudflareの無料AIを準備

1. Cloudflareアカウントを作り、ダッシュボードの「Workers AI」を開きます。
2. 「Use REST API」からWorkers AI用のAPIトークンを作ります。
3. 表示されたAccount IDとAPIトークンを控えます。
4. 課金を発生させたくない場合は、Workers Freeプランのまま利用します。無料枠を使い切ると、その日はAI機能だけが停止します。

APIトークンはGitHub、`config.js`、ブラウザ側のJavaScriptには絶対に書きません。

## 2. Supabaseに利用回数制限を追加

SupabaseのSQL Editorで、このリポジトリの `supabase-schema.sql` を実行します。既存の企業カードを消さず、AI利用回数を数える `ai_daily_usage` と `manage_ai_quota()`、同じ企業・選考区分の同時登録を防ぐ一意制約が追加されます。

すでに重複カードがある場合はデータを勝手に消さず、一意制約の作成だけを保留する通知がSQL Editorに出ます。重複を整理してから同じSQLを再実行してください。

既存環境では末尾の「AIの利用枠を一時確保」以降だけでも適用できます。先にデータベースを更新し、次にAPIを公開します。未適用時はAI送信を停止します。旧クライアントのため既存の `consume_ai_quota()` は残します。

利用者ID、日付、成功回数と、処理中だけランダムな予約IDと時刻を記録します。日本時間で1日30回です。予約・確定・解放時に対象行をロックします。AI側の失敗・混雑・出力形式エラーでは予約を解除し、異常終了時は2分後の確認で失効します。サーバーで回答を確定した後に利用者の通信が切れた場合は回数に含まれます。文章・画像・回答はこの表に保存しません。

## 3. Vercelに秘密情報を登録

Vercelのプロジェクト設定にあるEnvironment Variablesへ、次の2件を登録します。

- `CLOUDFLARE_ACCOUNT_ID`: CloudflareのAccount ID
- `CLOUDFLARE_AI_TOKEN`: Workers AI用のAPIトークン

Production、Preview、Developmentのうち、利用する環境を選びます。登録後は再デプロイが必要です。

モデルはサーバーで固定しています。`/api/ai-cards` のGET応答の `model` で公開環境の設定を確認できます。

## 整理結果とESの確認

企業カードのメモに、要点・予定の時刻・未提出書類・次にやることを記録します。面接対策は面接対策メモ、ESは設問と回答に分けます。マスコットの予定表示とチェックリスト、ESの字数や未記入のチェックは端末内で動作します。

## 安全対策

- ブラウザで氏名、メール、電話、住所、ユーザー名、ID、パスワード、合言葉、URL（ポート・IP形式を含む）、識別コードを伏せてから送ります。
- Vercel Functionでも同じ伏せ字処理をもう一度行います。
- 文章の整理先を指定したときだけ、指定した企業名と選考区分を文章の先頭に追加します。保存済みのESやメモは送信しません。自動検出には限界があるため、文章は送信前に確認します。
- スクリーンショットは画像のまま送ります。個人情報を手動で隠して同意した後に、描画し直した画像だけを送ります。自動の文字認識による伏せ字はありません。
- CSVはブラウザ内だけで解析し、本文・マイページID・URLをAI APIへ送りません。パスワード関連列は取り込みません。
- ログイン状態をサーバーで確認し、オンラインAI機能を合わせて1人1日30回に制限します。
- 既にSupabaseを設定済みの場合も、更新後の `supabase-schema.sql` をSQL Editorで再実行すると、既存データを消さずに上限を更新できます。
- 元のメモをlocalStorage、Supabase、Vercel Functionへ保存しません。
- AIの結果は項目と文字数を検査し、利用者が確認するまで企業カードとして保存しません。
