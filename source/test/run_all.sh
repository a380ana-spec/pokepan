#!/usr/bin/env bash
# Poke Pan の自動テストをすべて実行します（約10分）。
#   bash source/test/run_all.sh
# 必要なもの: python3, node, Playwright + Chromium（require('playwright') が動くこと）,
#             Java と firebase-tools（Firestore/Auth エミュレーター用。無ければ npm で入れます）
set -u
SRC="$(cd "$(dirname "$0")/.." && pwd)"
cd "$SRC"
OUT="${OUT:-$SRC/.testroot/out}"; export OUT
pids=()
cleanup(){ for p in "${pids[@]}"; do kill "$p" 2>/dev/null; done; pkill -f "cloud-firestore-emulator" 2>/dev/null; true; }
trap cleanup EXIT

python3 build.py >/dev/null || { echo "build failed"; exit 1; }
[ -f emu/node_modules/firebase/firebase-app-compat.js ] || (cd emu && npm install --silent >/dev/null 2>&1)
command -v firebase >/dev/null || npm install -g firebase-tools@13 >/dev/null 2>&1
cp dist/firestore.rules emu/firestore.rules

# web roots: :8080 = the unconfigured build, :8090 = the same build plus the Firebase SDK files
# (also served under /pokepan/ like a GitHub Pages project site)
rm -rf .testroot && mkdir -p .testroot/web/fb .testroot/web/pokepan/fb "$OUT"
cp -r dist/public/. .testroot/web/ && cp -r dist/public/. .testroot/web/pokepan/
cp emu/node_modules/firebase/firebase-{app,auth,firestore}-compat.js .testroot/web/fb/
cp .testroot/web/fb/* .testroot/web/pokepan/fb/
(cd dist/public && exec python3 -m http.server 8080 >/dev/null 2>&1) & pids+=($!)
(cd .testroot/web && exec python3 -m http.server 8090 >/dev/null 2>&1) & pids+=($!)
(cd emu && exec firebase emulators:start --only firestore,auth --project demo-pokepan > "$OUT/emulator.log" 2>&1) & pids+=($!)
for i in $(seq 1 90); do grep -q "All emulators ready" "$OUT/emulator.log" 2>/dev/null && break; sleep 2; done
grep -q "All emulators ready" "$OUT/emulator.log" || echo "WARNING: emulator did not start (emu.* and github-pages tests will fail)"

total=0; failed=0
(cd server && [ -d node_modules/web-push ] || npm install --silent >/dev/null 2>&1)
(cd push-worker && [ -x node_modules/.bin/wrangler ] || npm install --silent >/dev/null 2>&1)
for t in server.test.js ito.test.js teams.test.js trial.test.js split.test.js staff.test.js cloud.test.js ui.test.js notify.test.js emu.test.js emu.notify.test.js github-pages.test.js phrase.test.js games.test.js push-worker.test.js emu.push.test.js emu.react.test.js v28.test.js; do
  timeout 400 node "test/$t" > "$OUT/$t.txt" 2>&1; rc=$?
  p=$(grep -c '^PASS' "$OUT/$t.txt"); f=$(grep -c '^FAIL' "$OUT/$t.txt")
  # a test that stops with an error (rc != 0) counts as failed even if it printed no FAIL line
  if [ "$f" -gt 0 ] || [ "$p" -eq 0 ] || [ "$rc" -ne 0 ]; then failed=$((failed+1)); echo "NG  $t: $p pass / $f fail (exit $rc)"; grep '^FAIL' "$OUT/$t.txt"; tail -3 "$OUT/$t.txt"
  else echo "OK  $t: $p pass"; fi
  total=$((total+p))
done
echo "合計 $total 項目合格 / 失敗したテストファイル $failed 件（詳細: $OUT）"
[ "$failed" -eq 0 ]
