#!/usr/bin/env bash
# A ticket's Status line must agree with its acceptance criteria (docs/agents/issue-tracker.md):
# `done` means every box is ticked, and `ready-for-agent` means not started, so a ticket whose
# boxes are all ticked cannot still say it. Older tickets say `resolved`; they are left alone.
# The status must be a word from the tracker's vocabulary (triage-labels.md and issue-tracker.md);
# prose after it ("done, with one deliberate omission") is allowed.
# Usage: scripts/check-tickets.sh [repository root], so a test can point it at a fixture tree.
set -euo pipefail
cd "${1:-$(dirname "$0")/..}"
allowed=" needs-triage needs-info ready-for-agent ready-for-human wontfix needs-review done claimed resolved "
status=0
shopt -s nullglob
for file in .scratch/*/issues/*.md; do
  state=$(sed -n 's/^\*\*Status:\*\* *//p; s/^Status: *//p' "$file" | head -n1)
  open=$(grep -c '^- \[ \]' "$file" || true)
  ticked=$(grep -c '^- \[[xX]\]' "$file" || true)
  word="${state%%[ ,.]*}"
  if [[ -n "$state" && "$allowed" != *" $word "* ]]; then
    echo "FAIL: $file: Status '$word' is not in the tracker's vocabulary (docs/agents/issue-tracker.md)" >&2; status=1
  fi
  if [[ "$state" == "done" && "$open" -gt 0 ]]; then
    echo "FAIL: $file: Status is done but $open criteria are unticked (use needs-review)" >&2; status=1
  fi
  if [[ "$state" == "ready-for-agent" && "$open" -eq 0 && "$ticked" -gt 0 ]]; then
    echo "FAIL: $file: every criterion is ticked but Status is still ready-for-agent" >&2; status=1
  fi
done
[[ $status == 0 ]] && echo "ok: ticket status lines match their criteria"
exit $status
