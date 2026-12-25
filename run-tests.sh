#!/usr/bin/env bash
# Runs the almanac's test flows: conformance (spec adapter then ofa validate), security and unit.
# Usage: ./run-tests.sh [conformance|security|unit|all]; no argument or "all" runs all three.
# Prints == flow: <name> == before each flow and a pass/fail summary line after it; exits non-zero on failure.
# OFA_DIR overrides the format repository folder (default: ../open-football-almanac).
set -u
cd "$(dirname "$0")"

run_conformance() {
  node --test test/conformance/*.test.ts && node "${OFA_DIR:-../open-football-almanac}/src/cli.ts" validate .
}

run_security() {
  node --test test/security/*.test.ts
}

run_unit() {
  node --test test/unit/*.test.ts
}

run_flow() {
  local name="$1"
  echo "== flow: $name =="
  if "run_$name"; then
    echo "flow $name: pass"
    return 0
  fi
  echo "flow $name: fail"
  return 1
}

flow="${1:-all}"
case "$flow" in
  conformance | security | unit)
    run_flow "$flow"
    exit $?
    ;;
  all)
    failed=0
    run_flow conformance || failed=1
    run_flow security || failed=1
    run_flow unit || failed=1
    exit "$failed"
    ;;
  *)
    echo "Usage: ./run-tests.sh [conformance|security|unit|all]" >&2
    exit 2
    ;;
esac
