#!/usr/bin/env bash
# The Bash guard denies what it exists to deny and lets ordinary commands through.
set -euo pipefail
cd "$(dirname "$0")/../.."
# The guard prints nothing to allow a command, and a deny decision to refuse it.
verdict() {
	local out
	out="$(jq -n --arg c "$1" '{tool_input: {command: $c}}' | scripts/agent/guard-bash.sh)"
	if [[ -z "$out" ]]; then echo allow; else jq -r '.hookSpecificOutput.permissionDecision' <<<"$out"; fi
}
expect() {
	local want="$1" cmd="$2" got
	got="$(verdict "$cmd")"
	[[ "$got" == "$want" ]] || { echo "FAIL: want $want, got $got: $cmd" >&2; exit 1; }
}
expect deny  'make test | tail -3'
expect deny  'cd web && npx playwright test tests/a.spec.ts 2>&1 | grep -E "passed|failed"'
expect deny  'go test ./internal/... | head'
expect deny  'node scripts/check-classnames.mjs | tail -1'
expect allow 'set -o pipefail; make test | tail -3'
expect allow 'scripts/agent/quiet make test'
expect allow 'out="$(make test 2>&1)"; code=$?; grep FAIL <<<"$out"'
expect allow 'git log --oneline | head -5'
expect allow 'git commit -m "make test | tail is now denied"'
# The wrapper the deny message names keeps the check's exit code and shows a failure in full.
scripts/agent/quiet true >/dev/null || { echo 'FAIL: quiet turned a pass into a failure' >&2; exit 1; }
log="$(mktemp)"; trap 'rm -f "$log"' EXIT
if scripts/agent/quiet sh -c 'echo first line; echo cause >&2; exit 3' >"$log" 2>&1; then echo 'FAIL: quiet hid a failure' >&2; exit 1; fi
grep -q 'first line' "$log" && grep -q 'cause' "$log" || { echo 'FAIL: quiet cut a failure output' >&2; exit 1; }
echo 'ok: guard-bash denies masked checks and allows the rest'
