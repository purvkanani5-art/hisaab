#!/usr/bin/env bash
# bash tests/test.sh [unit|e2e]  -> unit (node, fixtures, no network), build, e2e (Playwright on dist/; skipped if missing)
set -e
cd "$(dirname "$0")/.."
NODE="${NODE:-$( [ -x D:/PersonalBooks/tools/node/node.exe ] && echo D:/PersonalBooks/tools/node/node.exe || echo node )}"
export NODE
export NODE_PATH="${NODE_PATH:-D:/PersonalBooks/app/frontend/node_modules}"   # Playwright lives outside the repo
what="${1:-all}"
if [ "$what" != e2e ]; then "$NODE" tests/unit/run.js | tail -1; fi
if [ "$what" != unit ]; then python tools/build.py && "$NODE" tests/e2e/run.js | grep -E '^(FAIL|PASSED|FAILED|SKIP|  )' || true; fi
