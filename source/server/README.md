# Poke Pan 通知サーバー（アプリを閉じていても届くプッシュ通知用）

GitHub Pages はファイルを配るだけなので、このサーバーは別の場所で動かす必要があります。
動かすまでは、アプリ内の通知（バナー・お知らせ・バッジ）だけが動きます。

## 動かし方（どこでも同じ）
```
cd source/server
npm install
ADMIN_TOKEN=好きな長い合言葉 node index.js
```
- `ADMIN_TOKEN`：アプリの「通知設定」→「管理者キー」に入れる合言葉。運営だけが知っておく
- `VAPID_PUBLIC` / `VAPID_PRIVATE`：再起動でディスクが消えるサービスでは必ず設定（初回に `npx web-push generate-vapid-keys` で作る）。変えると全員の通知登録がやり直しになる
- `data.json` には秘密鍵と全員の登録情報が入るので、公開しない（このリポジトリでは .gitignore 済み）

## アプリとつなぐ
サーバーのURL（例：`https://pokepan-push.onrender.com`）を `source/site.json` の `pushBase` に入れて、
`python3 source/publish.py` → commit → push。

## 動作確認済みのこと（source/test/server.test.js）
通知の種類ごとのオン/オフ、送り先の指定、予約通知（種類と開くページを保持）、取り消し、テスト通知、
管理者キーの確認、毎日のリマインダー（日本時間）、ブラウザ側で消えた登録の削除。
