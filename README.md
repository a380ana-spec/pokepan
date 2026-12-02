# Poke Pan

英会話サークルのための学習・出欠・チーム管理アプリ（単体HTMLのPWA）。

- 公開URL：`https://<ユーザー名>.github.io/<リポジトリ名>/`
- Firebase（プロジェクト `pokepan-91ae3`）につながっています。メールアドレスとパスワードで登録・ログインし、サークル全員で同じデータを使います。
- Firebase の `apiKey` などの設定は公開しても問題ない値です。データは Firestore のルールとログインで守られています。

## ファイル
| ファイル | 内容 |
|---|---|
| index.html | アプリ本体 |
| sw.js | オフライン起動・プッシュ通知 |
| manifest.json と icon-*.png / apple-touch-icon.png | ホーム画面に追加したときの名前とアイコン |
| .nojekyll | GitHub Pages でファイルをそのまま配信するための目印 |
