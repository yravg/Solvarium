#!/usr/bin/env bash
# F204 feedback inbox for any agent or shell (Claude Code, Cursor, Codex, Hermes, OpenCode). Reads and writes the API
# (engine-rs/crates/solvarium-server/src/feedback.rs, Node twin server/feedback.mjs) as a signed-in organisation owner or server admin.
#   bash tools/feedback.sh list [open|in_progress|fixed|wont_fix|all] [page]   newest first (default: open)
#   bash tools/feedback.sh show <FB-id>                                  one note as Markdown (paste it into any agent)
#   bash tools/feedback.sh next                                          the oldest open note as Markdown (for a worker loop)
#   bash tools/feedback.sh status <FB-id> <open|in_progress|fixed|wont_fix>  set the status (old names triaged/done/wontfix work too)
#   bash tools/feedback.sh claim <FB-id> "<agent name>"                     in progress, by that agent (shared inbox, EXT-009)
#   bash tools/feedback.sh fixed <FB-id> <commit> "<what changed>"          fixed, with the commit and a note
#   bash tools/feedback.sh export [csv|json]                             the export file to stdout
# Env: SOLV_API (default http://127.0.0.1:33034), SOLV_SESSION (the sm_session cookie value of an owner or admin; required, never
# printed: it reaches curl on stdin, not on the command line), SOLV_ORG (organisation id; empty = every note, server admins only).
set -euo pipefail
API="${SOLV_API:-http://127.0.0.1:33034}"
ORG="${SOLV_ORG:-}"
cmd="${1:-list}"; shift || true
[ -n "${SOLV_SESSION:-}" ] || { echo "Set SOLV_SESSION to the sm_session cookie value of an owner or admin." >&2; exit 2; }
case "$ORG" in ''|*[!0-9]*) [ -z "$ORG" ] || { echo "SOLV_ORG must be an organisation id (digits)." >&2; exit 2; } ;; esac

# curl with the session cookie passed as a config on stdin (never in argv or the environment of a child process listing)
call() { # method path [json-body]
  local body="${3:-}"
  if [ -n "$body" ]; then
    printf 'header = "cookie: sm_session=%s"\nheader = "content-type: application/json"\ndata = "%s"\n' \
      "$SOLV_SESSION" "$(printf '%s' "$body" | sed 's/\\/\\\\/g; s/"/\\"/g')" | curl -sS -K - -X "$1" "$API$2"
  else
    printf 'header = "cookie: sm_session=%s"\n' "$SOLV_SESSION" | curl -sS -K - -X "$1" "$API$2"
  fi
}
q() { # the query string from key=value pairs, empty values dropped
  python3 -c 'import sys,urllib.parse; print(urllib.parse.urlencode([tuple(a.split("=",1)) for a in sys.argv[1:] if a.split("=",1)[1]]))' "$@"
}
api() { # call, then stop the script with the server's error when the answer is {"error": ...}
  local out; out=$(call "$@")
  printf '%s' "$out" | python3 -c '
import json,sys
try: d=json.loads(sys.stdin.read())
except Exception: sys.exit(0)
if isinstance(d,dict) and "error" in d: print("error: "+str(d["error"]), file=sys.stderr); sys.exit(1)' || return 1
  printf '%s' "$out"
}
MD='
import json,sys
r=json.load(sys.stdin)
rows=r.get("rows",[r]) if isinstance(r,dict) else r
for n in rows:
    c=n.get("context") or {}; vp=c.get("viewport") or {}
    print("## Feedback %s %s (%s)" % (n["id"], n.get("screen") or "", n["status"]))
    print(); print(n["text"]); print()
    for p in n.get("pins") or []:
        print("%d. [%s] `%s`%s%s" % (p["n"], p["intent"], p["selector"], " (%s)" % p["label"] if p.get("label") else "", " - " + p["note"] if p.get("note") else ""))
    print(); print("URL: %s · %sx%s · %s · %s · from %s · %s" % (n.get("url") or "/", vp.get("w",0), vp.get("h",0), c.get("theme",""), c.get("appVersion",""), n.get("author") or n.get("email") or "", n["createdAt"]))
    print()'

case "$cmd" in
  list)
    st="${1:-open}"; [ "$st" = all ] && st=""
    out=$(api GET "/api/feedback?$(q "org=$ORG" "status=$st" "page=${2:-1}")"); printf '%s' "$out" | python3 -c '
import json,sys
d=json.load(sys.stdin)
print("%d notes (page %d, %d a page)" % (d["total"], d["page"], d["limit"]))
for i in d["rows"]:
    print("%s  %-8s %-6s %-3d %s" % (i["id"], i["status"], i.get("screen") or "", len(i.get("pins") or []), i["text"].replace("\n"," ")[:70]))'
    ;;
  show)
    id="${1:?FB-id}"
    out=$(api GET "/api/feedback?$(q "org=$ORG" "limit=200")"); sel=$(printf '%s' "$out" | python3 -c '
import json,sys
want=sys.argv[1]; d=json.load(sys.stdin)
hit=[r for r in d["rows"] if r["id"]==want]
if not hit: print("not found on the newest 200 notes: " + want, file=sys.stderr); sys.exit(1)
json.dump({"rows":hit}, sys.stdout)' "$id"); printf '%s' "$sel" | python3 -c "$MD"
    ;;
  next)
    out=$(api GET "/api/feedback?$(q "org=$ORG" "status=open" "limit=200")"); sel=$(printf '%s' "$out" | python3 -c '
import json,sys
d=json.load(sys.stdin)
if not d["rows"]: print("no open feedback", file=sys.stderr); sys.exit(3)
json.dump({"rows":[d["rows"][-1]]}, sys.stdout)'); printf '%s' "$sel" | python3 -c "$MD"
    ;;
  status)
    id="${1:?FB-id}"; st="${2:?open|triaged|done|wontfix}"
    case "$id" in FB-[0-9a-f]*) ;; *) echo "not a feedback id: $id" >&2; exit 2 ;; esac
    case "$st" in open|in_progress|fixed|wont_fix|triaged|done|wontfix) ;; *) echo "status must be open, in_progress, fixed or wont_fix" >&2; exit 2 ;; esac
    out=$(api PATCH "/api/feedback/$id" "{\"status\":\"$st\"}"); printf '%s' "$out" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["id"], "->", d["status"])'
    ;;
  claim|fixed)
    id="${1:?FB-id}"
    case "$id" in FB-[0-9a-f]*) ;; *) echo "not a feedback id: $id" >&2; exit 2 ;; esac
    if [ "$cmd" = claim ]; then body=$(python3 -c 'import json,sys; print(json.dumps({"status":"in_progress","by":sys.argv[1],"note":"claimed"}))' "${2:?agent name}")
    else body=$(python3 -c 'import json,sys; print(json.dumps({"status":"fixed","commit":sys.argv[1],"note":sys.argv[2]}))' "${2:?commit}" "${3:-}"); fi
    out=$(api PATCH "/api/feedback/$id" "$body"); printf '%s' "$out" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["id"], "->", d["status"], d.get("by",""), d.get("commit",""))'
    ;;
  export)
    out=$(api GET "/api/feedback/export?$(q "org=$ORG" "format=${1:-csv}")"); printf '%s' "$out"
    ;;
  *) sed -n '2,13p' "$0"; exit 2 ;;
esac
