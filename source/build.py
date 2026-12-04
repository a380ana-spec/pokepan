#!/usr/bin/env python3
"""Poke Pan build.
   src/index.src.html + src/teams.js + src/ext.js  ->  dist/public/index.html (single self-contained file)
   public/* (manifest, icons, sw.js)                ->  dist/public/
   FIRESTORE_RULES inside the app                   ->  dist/firestore.rules
   + dist/firebase.json, dist/firestore.indexes.json (Firebase Hosting / Firestore deploy)"""
import os, shutil, json, re, subprocess
root = os.path.dirname(os.path.abspath(__file__))
src = lambda *p: os.path.join(root, *p)
s = open(src('src/index.src.html'), encoding='utf-8').read()
for mark, f in (('/*@@TEAMS@@*/', 'teams.js'), ('/*@@EXT@@*/', 'ext.js'), ('/*@@NOTIFY@@*/', 'notify.js'), ('/*@@TRIAL@@*/', 'trial.js'), ('/*@@SPLIT@@*/', 'split.js'), ('/*@@STAFF@@*/', 'staff.js'), ('/*@@PHRASE@@*/', 'phrase.js'), ('/*@@WORDS@@*/', 'words.js'), ('/*@@GRAMMAR@@*/', 'grammar.js')):
    assert s.count(mark) == 1, mark
    s = s.replace(mark, open(src('src', f), encoding='utf-8').read())
# Optional: inject settings at build time (GitHub Actions sets these from repository variables)
cfg = os.environ.get('POKEPAN_FIREBASE_CONFIG', '').strip()
if cfg:
    cfg_obj = json.loads(cfg)
    assert cfg_obj.get('apiKey') and cfg_obj.get('projectId'), 'POKEPAN_FIREBASE_CONFIG needs apiKey and projectId'
    assert s.count('const EMBED_CFG=null;') == 1
    s = s.replace('const EMBED_CFG=null;', 'const EMBED_CFG=' + json.dumps(cfg_obj, ensure_ascii=False) + ';')
pb = os.environ.get('POKEPAN_PUSH_BASE', '').strip().rstrip('/')
if pb:
    assert s.count('const PUSH_BASE="";') == 1
    s = s.replace('const PUSH_BASE="";', 'const PUSH_BASE=' + json.dumps(pb) + ';')
# link previews need absolute addresses: POKEPAN_SITE_URL is the published URL (publish.py reads it from site.json)
site = os.environ.get('POKEPAN_SITE_URL', '').strip()
if site:
    site = site.rstrip('/') + '/'
    assert s.count('content="og-image.png"') == 2 and s.count('<meta property="og:url" content="./">') == 1
    s = s.replace('content="og-image.png"', 'content="' + site + 'og-image.png"').replace('<meta property="og:url" content="./">', '<meta property="og:url" content="' + site + '">')
# Japanese phrase model for line breaking (BudouX, Apache-2.0)
assert s.count('/*@@BUDOUX@@*/{}') == 1
s = s.replace('/*@@BUDOUX@@*/{}', open(src('tools', 'budoux-ja.json'), encoding='utf-8').read().strip())
out = src('dist'); pub = os.path.join(out, 'public')
os.makedirs(pub, exist_ok=True)
open(os.path.join(pub, 'index.html'), 'w', encoding='utf-8').write(s)
for f in os.listdir(src('public')):
    if f not in ('icon.svg', 'icon-source.png'):   # design sources stay in source/ only
        shutil.copy(src('public', f), os.path.join(pub, f))
# Firestore rules are defined once, inside the app (FIRESTORE_RULES) -> write them out with node
js = r'''const fs=require("fs");const h=fs.readFileSync(process.argv[1],"utf8");
const FOUNDERS=JSON.parse(h.match(/const FOUNDERS=(\[[^\]]*\]);/)[1]);
const a=h.indexOf("const FIRESTORE_RULES=`")+"const FIRESTORE_RULES=".length,b=h.indexOf("}`;",a)+2;
process.stdout.write(eval(h.slice(a,b))+"\n");'''
rules = subprocess.run(['node', '-e', js, os.path.join(pub, 'index.html')], capture_output=True, text=True, check=True).stdout
open(os.path.join(out, 'firestore.rules'), 'w').write(rules)
json.dump({"indexes": [], "fieldOverrides": []}, open(os.path.join(out, 'firestore.indexes.json'), 'w'), indent=2)
json.dump({
  "hosting": {
    "public": "public",
    "ignore": ["**/.*"],
    "headers": [
      {"source": "/sw.js", "headers": [{"key": "Cache-Control", "value": "no-cache"}]},
      {"source": "/index.html", "headers": [{"key": "Cache-Control", "value": "no-cache"}]},
      {"source": "/", "headers": [{"key": "Cache-Control", "value": "no-cache"}]},
      {"source": "/manifest.json", "headers": [{"key": "Content-Type", "value": "application/manifest+json"}]}
    ]
  },
  "firestore": {"rules": "firestore.rules", "indexes": "firestore.indexes.json"}
}, open(os.path.join(out, 'firebase.json'), 'w'), indent=2, ensure_ascii=False)
# claude.ai link version: the page content only (the host adds doctype/head/body); no PWA files there
art = s
for old in ('<!doctype html>\n<html lang="ja">\n<head>\n', '<meta charset="utf-8">\n', '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n',
            '<link rel="manifest" href="manifest.json">\n', '<link rel="icon" type="image/png" sizes="192x192" href="icon-192.png">\n', '<link rel="apple-touch-icon" href="apple-touch-icon.png">\n',
            '</head>\n<body>\n', '</body>\n</html>\n'):
    assert art.count(old) == 1, old
    art = art.replace(old, '')
import re as _re
# no PWA files / site link tags on claude.ai; its own link preview comes from thumb.png
art = _re.sub(r'^<(?:link rel="icon"|link rel="apple-touch-icon"|meta property="og:|meta name="twitter:|meta name="msapplication)[^\n]*\n', '', art, flags=_re.M)
art = art.replace('<title>Poke Pan</title>\n', '<title>Poke Pan</title>\n<link rel="artifact-thumbnail" href="thumb.png">\n', 1)
os.makedirs(os.path.join(out, 'artifact'), exist_ok=True)
open(os.path.join(out, 'artifact', 'pokepan.html'), 'w', encoding='utf-8').write(art)
print("built", os.path.join(pub, 'index.html'), len(s), "bytes;", rules.count('\n'), "lines of rules")
