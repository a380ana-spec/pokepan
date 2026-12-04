# Poke Pan 通知サーバー（Cloudflare Workers 無料プラン）

アプリを閉じていても届くプッシュ通知を送る係です。公開先：`https://pokepan-push.pokepan.workers.dev`
（アプリ側は `source/site.json` の `pushBase` にこの URL を入れて `publish.py` で組み込む）

## しくみ
- アプリが呼ぶ `/api/push/...` は `source/server/index.js`（以前の版）と同じ。
- 全部のデータ（通知を受ける端末の登録・予約した通知・送信用の鍵）は Durable Object 1つ（SQLite、無料プラン）に入る。
  - 送信用の鍵（VAPID）は最初に1回だけ作られて、Cloudflare の中から出ない。**作り直すと全員の通知登録がやり直し**になるので、Durable Object は消さないこと。
- 予約した通知は Durable Object の「アラーム」で、その時刻ちょうどに送る（タイマー終了・出欠の締め切り前・活動の前・毎日のリマインダーなど）。
- 運営の「お知らせ」などはその場ですぐ送る。無料プランでは1回の処理で外に出せる通信が50件までなので、40台ずつに分けて送る。
- だれが呼んでいるかは、アプリが送る Firebase のログインの証明（ID トークン）で確かめる。確かめ方は Firestore にその証明で問い合わせる方法なので、
  **Firestore のルールがそのまま判定になる**（`data/users/{uid}/push-check` が読める＝本人、`emails/push-admin-check` が読める＝運営）。
  - 運営は管理者キーなしで全員に送れる。メンバーは自分の端末の登録・予約・取り消しだけ。

## 更新のしかた
```
cd source/push-worker
npm install
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=83ef0b3e873617cec7888d4fd61db2fe npx wrangler deploy
```
- Cloudflare の鍵（API トークン）は「Edit Cloudflare Workers」のひな形で作る。使い終わったら Cloudflare の画面で消してよい（消しても通知は動き続ける）。
- 無料プランの上限：1日10万リクエスト。50人なら十分。

## テスト
- `test/push-worker.test.js`：`wrangler dev` で手元で動かし、偽の通知サービスで受け取って暗号を解いて確かめる（時刻どおりに届くか、種類ごとのオン/オフ、運営だけが送れる、97台に分けて送る、など）
- `test/emu.push.test.js`：Firebase のエミュレーターの本物のルールで、本人・運営の判定と、アプリから管理者キーなしで送れることを確かめる
