#!/bin/bash
# Compatibility entry point for callers of the original build script.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if [ ! -x node_modules/.bin/tsc ]; then
  echo 'build: run pnpm install --frozen-lockfile first' >&2
  exit 1
fi
exec node_modules/.bin/tsc -p tsconfig.json
