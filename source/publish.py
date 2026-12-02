#!/usr/bin/env python3
"""Poke Pan を公開用に組み立てて、リポジトリのいちばん上（GitHub Pages が配信する場所）にコピーします。

    python3 source/publish.py      # そのあと git commit と git push で公開（1〜2分で反映）

- site-config.json（サークルの Firebase 設定）を index.html の EMBED_CFG に組み込みます。
- 最後に設定なしでもう一度組み立て直すので、source/dist は「お試し／テスト用」の状態に戻ります。
"""
import json, os, shutil, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
cfg = json.load(open(os.path.join(here, 'site-config.json'), encoding='utf-8'))
build = [sys.executable, os.path.join(here, 'build.py')]
sj = json.load(open(os.path.join(here, 'site.json'), encoding='utf-8'))
site = sj['siteUrl']                      # published address (for link previews)
push = sj.get('pushBase', '')             # URL of the push server (source/server), '' = none yet
subprocess.run(build, check=True, env=dict(os.environ, POKEPAN_FIREBASE_CONFIG=json.dumps(cfg), POKEPAN_SITE_URL=site, POKEPAN_PUSH_BASE=push))
pub = os.path.join(here, 'dist', 'public')
copied = []
for f in sorted(os.listdir(pub)):
    shutil.copy(os.path.join(pub, f), os.path.join(root, f))
    copied.append(f)
built = open(os.path.join(root, 'index.html'), encoding='utf-8').read()
assert cfg['projectId'] in built, 'Firebase settings were not embedded'
subprocess.run(build, check=True, stdout=subprocess.DEVNULL)   # back to the unconfigured build for tests
print('公開用ファイルを更新しました:', ', '.join(copied))
print('Firestore のルールが変わった場合は source/dist/firestore.rules の中身を Firebase の「ルール」に貼り直してもらうこと')
