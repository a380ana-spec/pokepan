# Poke Pan

英会話サークルのための学習・出欠・チーム管理アプリ（単体HTMLのPWA）。

- 公開URL：`https://<ユーザー名>.github.io/<リポジトリ名>/`
- Firebase（プロジェクト `pokepan-91ae3`）につながっています。メールアドレスとパスワードで登録・ログインし、サークル全員で同じデータを使います。
- Firebase の `apiKey` などの設定は公開しても問題ない値です。データは Firestore のルールとログインで守られています。

## アプリを直すとき
元のファイルは `source/` にあります。直し方・公開のしかたは [CLAUDE.md](CLAUDE.md)、設計や仕様は [source/RELEASE.md](source/RELEASE.md) を見てください。いちばん上の `index.html` は組み立て済みの完成品なので、直接は編集しません。

## 公開中のファイル（いちばん上）
| ファイル | 内容 |
|---|---|
| index.html | アプリ本体 |
| sw.js | オフライン起動・プッシュ通知 |
| manifest.json と icon-*.png / apple-touch-icon.png | ホーム画面に追加したときの名前とアイコン |
| .nojekyll | GitHub Pages でファイルをそのまま配信するための目印 |
