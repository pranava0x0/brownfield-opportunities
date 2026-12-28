#!/usr/bin/env bash
# The one local gate, and the same steps CI runs. Stops at the first failure.
#
#   bash scripts/check.sh             # offline, under a minute and a half
#   bash scripts/check.sh --browser   # also opens the site in Chromium
#
# docs/a is not in git, so it is built first: the node and browser tests read it.
# Before a pull request, also run python3 scripts/check_citations.py (network).
set -uo pipefail
cd "$(dirname "$0")/.."

browser=0
for arg in "$@"; do
  case "$arg" in
    --browser) browser=1 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

began=$SECONDS
step() {
  local name=$1 start=$SECONDS rc
  shift
  printf '\n== %s\n' "$name"
  "$@"
  rc=$?
  if [ "$rc" -ne 0 ]; then
    printf -- '-- %s: FAILED (exit %d) after %ds\n' "$name" "$rc" "$((SECONDS - start))"
    exit "$rc"
  fi
  printf -- '-- %s: ok, %ds\n' "$name" "$((SECONDS - start))"
}

step "build docs/a"        node build/atlas.mjs
step "node tests"        node --test --test-reporter=dot tests/node/*.test.mjs tests/test_*.mjs
step "python unit tests" python3 -m pytest tests --ignore=tests/e2e -q -p no:cacheprovider
step "data validation"   python3 scripts/validate_data.py --fail-on FAIL
step "writing"           python3 scripts/check_writing.py
if git rev-parse --verify --quiet origin/main >/dev/null; then
  step "commit messages" python3 scripts/check_writing.py --commits origin/main..HEAD
fi
if [ "$browser" -eq 1 ]; then
  step "browser tests"   python3 -m pytest tests/e2e -q -p no:cacheprovider
fi
printf '\nall steps passed in %ds\n' "$((SECONDS - began))"
