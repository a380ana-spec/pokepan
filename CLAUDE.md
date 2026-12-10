# Poke Pan — 作業メモ（Claude Code 向け）

英会話サークル向けの学習・出欠・チーム管理アプリ。単体HTMLのPWA。
このリポジトリの `main` のいちばん上のファイルが、そのまま GitHub Pages で公開されている（https://a380ana-spec.github.io/pokepan/ 、Settings > Pages = main / root）。
**`main` に push すると1〜2分で実際のメンバーの画面が変わる。**

## 依頼者について
- 日本語で、専門用語や英語を避けて、短く手順を書く（英語の画面は「英語のボタン名（日本語の意味）」で案内する）。
- GitHub・Firebase の操作に慣れていない。スマホから操作することが多い。

## 構成
| 場所 | 中身 |
|---|---|
| `index.html` ほか（いちばん上） | **公開中の完成品。直接編集しない**（`source/publish.py` が上書きする） |
| `source/src/index.src.html` | 画面・状態管理・記録・チャット・運営画面・通知設定など本体 |
| `source/src/teams.js` | チーム分け（純粋関数・決定的）：`genTeams`（新規）, `rebalance`（動かす人数を最小にする再調整） |
| `source/src/ext.js` | 予定タブ（独自カレンダー）・出欠・チーム表・週の目標・目標スコア・メニュー |
| `staffMeetings`（ext.js の末尾） | 運営ミーティング（運営だけが読める。ルール `allow read, write: if admin()`） |
| `source/src/notify.js` | 通知（アプリ内／自分の端末への予約プッシュ／運営端末からの自動送信） |
| `source/src/trial.js` | お試しモード（Firebase 設定がないとき。サンプルデータ） |
| `source/src/staff.js` | 運営者パネルの「運営メンバー」タブ、運営の赤い枠（`isStaff`）、`saveAdmins`（settings/admins の emails＝権限、uids＝表示用） |
| `source/src/split.js` | チーム分け（ホームの「チーム分け」。メンバーを選んでその場で作る。運営は `settings/teamsplit` に公開でき、みんなのホームに表示＋通知） |
| `source/src/phrase.js` | 日本語の改行を文節の切れ目だけにする（BudouX。モデルは `source/tools/budoux-ja.json`、Apache-2.0）。画面の文字に見えない区切り（\u200B）が入るので、文字を比べる・コピーするときは `stripZW()` を通す。枠からはみ出す文字は自動で小さくする（`fitEl`。対象外にしたい要素には class `nofit`） |
| `source/src/words.js` | 英単語（レベル D・C・B・A・S。`WORD_LV`、全部まとめた `WORDS`）、レベルの選び方（`myWordLv`／`setWordLv`／`lvChips`）。`/*@@WORDS@@*/` に入る |
| `source/src/grammar.js` | TOEIC 文法（Part 5 形式）の問題 `GRAM_SETS`（400・600・800・900・990、各30問：[空所___のある文, 4択, 正解の番号, 解説, 型]）。`gramDeckNext` で全問出るまで重複なし |
| `source/push-worker/` | プッシュ通知を送る係（Cloudflare Workers 無料プラン、`https://pokepan-push.pokepan.workers.dev`）。アプリの `/api/push/...` を受ける。予約は Durable Object のアラームで時刻ちょうど。呼び出し元は Firebase の ID トークンを Firestore に問い合わせて確かめる（運営かどうかもルールで判定）。更新は README.md の手順（wrangler deploy） |
| `source/server/` | 以前の通知サーバー（Node 版、同じ API）。今は使っていない |
| `source/public/` | sw.js・manifest.json・アイコン。アイコンは元画像 `icon-source.png` から `python3 source/tools/make_icons.py` で作る（角の白を緑で埋めた正方形、Android の丸い切り抜き用、タブ・ブックマーク用の favicon、リンクを送ったときのプレビュー画像 `og-image.png`）。アイコンを変えたら `sw.js` の `VERSION` も上げる |
| `source/build.py` | 上の src を1つの index.html にまとめて `source/dist/` に出力。`dist/firestore.rules` も生成 |
| `source/publish.py` | `site-config.json`（Firebase 設定）を組み込んで組み立て、いちばん上へコピー |
| `source/site-config.json` | Firebase プロジェクト `pokepan-91ae3` の Web 設定（公開して問題ない値） |
| `source/site.json` | 公開URL（リンクのプレビュー画像 `og:image` などを絶対URLにするため。公開先を変えたらここも変える） |
| `source/test/` | 自動テスト。`run_all.sh` で全部実行 |
| `source/RELEASE.md` | 設計・仕様の決定事項・通知一覧・変更履歴・確認結果 |

## 更新のしかた
1. `source/src/` などを編集する（いちばん上の `index.html` は触らない）
2. `bash source/test/run_all.sh` で全テスト（約10分）。少なくとも変更に関係するテストは必ず通す
3. `python3 source/publish.py` で公開用ファイルを更新
4. `git add -A && git commit && git push origin main` → 1〜2分で公開
5. **Firestore のルールを変えた場合**（`FIRESTORE_RULES`、`source/dist/firestore.rules`）は Claude からは反映できない。
   新しいルール全文を依頼者に渡し、Firebase の「Database と Storage」→「Firestore」→「ルール」に貼って「公開」してもらう。
   アプリを公開するのは、ルールを貼ってもらったあと（古いルールのままだと保存が拒否される）。

## 気をつけること
- 実データは Firebase（Firestore）にある。データの形を変えるときは、既存データを壊さない・読めるようにする（移行が必要なら RELEASE.md に書き、依頼者に説明する）。
- 運営の初期メンバーはコード中の `FOUNDERS`（ルールにも同じ一覧が入る）。運営はメール確認済みであることが条件。
- 日付はすべて日本時間（`jd()`, `today()`, `addDays()`, `jstMs()`）。`new Date().getDate()` などは使わない。
- 文字と背景のコントラストは 4.5:1 以上、文字は13px以上、タップできる所は48px以上（`ui.test.js` が自動で測る）。
- 未回答は欠席扱い（チーム設定で変更可）。締め切りは開始の3時間前が標準。
- プッシュ通知サーバーは `source/server/`（Node + web-push。GitHub Pages では動かないので別のサービスに置く）。公開URLを `source/site.json` の `pushBase` に入れると publish.py が `PUSH_BASE` に組み込む。空のあいだはアプリ内の通知・お知らせのみ。手順は `source/server/README.md`。
- デザインは v2（深緑 `--deep:#1E3932`・クリーム色）。深緑のカード（`.hero` `.wcard`）は `--g-d` ではなく `--deep` を使う（ダークモードで `--g-d` は明るい色になるため）。
- 改行の位置：新しい画面や文言を足したら `node source/test/phrase.test.js` で単語の途中で改行していないか確かめる（狭い行は `flex-wrap:wrap` で下に回す）。
