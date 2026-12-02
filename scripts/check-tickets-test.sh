#!/usr/bin/env bash
# Proves scripts/check-tickets.sh fails on the mistakes it exists to catch: a status outside the
# tracker's vocabulary, and `done` with unticked criteria. A clean tree must still pass.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tree="$(mktemp -d)"
trap 'rm -rf "$tree"' EXIT
mkdir -p "$tree/.scratch/x/issues"
issue() { printf '# T\n\nStatus: %s\n\n%s\n' "$2" "$3" > "$tree/.scratch/x/issues/$1.md"; }

issue 01 'done, with one deliberate omission' '- [x] verified by a test'
issue 02 'needs-review' '- [ ] rests on a live check'
"$here/check-tickets.sh" "$tree" >/dev/null || { echo 'FAIL: a valid tree was rejected' >&2; exit 1; }

issue 03 'accepted' '- [x] ok'
if "$here/check-tickets.sh" "$tree" >/dev/null 2>&1; then echo 'FAIL: an unknown status passed' >&2; exit 1; fi
rm "$tree/.scratch/x/issues/03.md"

issue 04 'done' '- [ ] not verified'
if "$here/check-tickets.sh" "$tree" >/dev/null 2>&1; then echo 'FAIL: done with an unticked criterion passed' >&2; exit 1; fi
echo 'ok: check-tickets catches unknown statuses and unticked done tickets'
