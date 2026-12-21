#!/usr/bin/env sh
# Gate "selesai" untuk Stop hook tim: typecheck + test.
set -e
cd "$(dirname "$0")/.."
npm run --silent typecheck
npm test --silent
