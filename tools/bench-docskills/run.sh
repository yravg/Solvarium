#!/usr/bin/env bash
# Speed test for docs/requirements/agent-doc-skills.prd.md. Synthetic files only.
# Usage: LO=<libreoffice program dir> PY=<venv python with openpyxl python-docx python-pptx unoserver>
#        BIN=<built bench-docskills> SKILL=<anthropic skills dir> bash run.sh <work dir>
# Prints one line per tool and file: median of N runs, in ms (cold = new LibreOffice process per call).
set -euo pipefail
W=${1:?work dir}; N=${N:-5}
mkdir -p "$W/in" "$W/out"
"$PY" -I "$(dirname "$0")/gen.py" "$W/in" >/dev/null
export PATH="$LO:$PATH"

now() { date +%s%N; }
median() { sort -n | awk '{a[NR]=$1} END {print a[int((NR+1)/2)]}'; }
time_n() { # label, command...
  local label=$1; shift; local t=() fail=""
  for _ in $(seq "$N"); do local s; s=$(now); "$@" >/dev/null 2>&1 || fail=" FAIL"; t+=($(( ($(now) - s) / 1000000 ))); done
  printf '%-42s %8s ms%s\n' "$label" "$(printf '%s\n' "${t[@]}" | median)" "$fail"
}

# 1. Formula recalculation of plan.xlsx (5000 rows, ~30k formulas)
recalc_skill() { cp "$W/in/plan.xlsx" "$W/out/skill.xlsx"; (cd "$SKILL/xlsx/scripts" && "$PY" recalc.py "$W/out/skill.xlsx" 120); }
time_n "xlsx recalc  LibreOffice cold (skill)" recalc_skill
time_n "xlsx recalc  gridcraft-calc"           "$BIN" grid "$W/in/plan.xlsx" "$W/out/grid.xlsx"
time_n "xlsx recalc  IronCalc"                 "$BIN" iron "$W/in/plan.xlsx" "$W/out/iron.xlsx"

# 2. Render to PDF (what the skills use for page images)
for f in narrative.docx plan.xlsx deck.pptx; do
  time_n "pdf  $f  LibreOffice cold" soffice --headless --norestore --convert-to pdf --outdir "$W/out/lo" "$W/in/$f"
  time_n "pdf  $f  office2pdf"       "$BIN" pdf "$W/in/$f" "$W/out/o2p-${f%.*}.pdf"
done

# 3. LibreOffice kept running (unoserver): the fair comparison for a server
export PYTHONPATH="$LO" LD_LIBRARY_PATH="$LO" URE_BOOTSTRAP="vnd.sun.star.pathname:$LO/fundamentalrc"
"$(dirname "$PY")/unoserver" --executable "$LO/soffice" --port 2003 --uno-port 2002 >/dev/null 2>&1 &
SRV=$!; trap 'kill $SRV 2>/dev/null || true; pkill -f "uno-port 2002" || true' EXIT
for _ in $(seq 60); do "$(dirname "$PY")/unoconvert" --port 2003 "$W/in/deck.pptx" "$W/out/warmup.pdf" >/dev/null 2>&1 && break; sleep 1; done
for f in narrative.docx plan.xlsx deck.pptx; do
  time_n "pdf  $f  LibreOffice warm" "$(dirname "$PY")/unoconvert" --port 2003 "$W/in/$f" "$W/out/warm-${f%.*}.pdf"
done
time_n "xlsx recalc  LibreOffice warm (load+save)" "$(dirname "$PY")/unoconvert" --port 2003 --convert-to xlsx "$W/in/plan.xlsx" "$W/out/warm.xlsx"

# Correctness: the check cells each tool computed
"$BIN" grid "$W/in/plan.xlsx" "$W/out/grid.xlsx"
"$BIN" iron "$W/in/plan.xlsx" "$W/out/iron.xlsx"
"$PY" -I -c 'import openpyxl,sys
for f in sys.argv[1:]:
    ws=openpyxl.load_workbook(f,data_only=True)["Plan"]; print(f.rsplit("/",1)[1], {k: ws[k].value for k in ("D5001","I1","I2","I3")})' \
  "$W/out/skill.xlsx" "$W/out/grid.xlsx" "$W/out/iron.xlsx" "$W/out/warm.xlsx"
