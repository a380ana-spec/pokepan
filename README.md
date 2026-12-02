# Poke Pan

英会話サークルのための学習・出欠・チーム管理アプリ（単体HTMLのPWA）。

- 公開URL：`https://<ユーザー名>.github.io/<リポジトリ名>/`
- Firebase の設定（`index.html` の `EMBED_CFG`）が空のあいだは **お試しモード**（サンプルデータ入り・データは各自の端末だけ）で動きます。
- サークル全員で使うには、Firebase の設定を `EMBED_CFG` に入れ、Firestore のルールを公開してください（手順はリリースノート RELEASE.md の「4. GitHub Pages で公開する手順」）。

## ファイル
| ファイル | 内容 |
|---|---|
| index.html | アプリ本体 |
| sw.js | オフライン起動・プッシュ通知 |
| manifest.json と icon-*.png / apple-touch-icon.png | ホーム画面に追加したときの名前とアイコン |
| .nojekyll | GitHub Pages でファイルをそのまま配信するための目印 |
