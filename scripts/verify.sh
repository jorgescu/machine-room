#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .ci-output
case "${1:-core}" in
  core)
    npm ci --no-audit --no-fund
    while IFS= read -r -d '' src; do node --check "$src"; done < <(git ls-files -z '*.js' '*.mjs' '*.cjs' ':!dist/**' ':!**/runtime.js')
    npm run typecheck
    npm test
    npm run build
    ;;
  integration)
    python -m pip install --require-hashes -r ci/requirements.txt
    if [[ -z "${BROWSER_EXECUTABLE:-}" ]]; then python -m playwright install --with-deps chromium; fi
    browser_args=(); if [[ -n "${BROWSER_EXECUTABLE:-}" ]]; then browser_args=(--chromium "$BROWSER_EXECUTABLE"); fi
    python tests/browser.py "${browser_args[@]}" --out .ci-output/browser
    ;;
  *) echo "Unknown verification lane" >&2; exit 64 ;;
esac
