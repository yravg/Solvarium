#!/usr/bin/env python3
"""Sync account records (projects, versions, scenarios, sessions, lessons) between this laptop's API database and the VPS one.

  python tools/sync-records.py status            what differs, nothing written (also the dry run: run it first)
  python tools/sync-records.py pull --yes        VPS -> laptop, newest updated_at wins per record
  python tools/sync-records.py push --yes        laptop -> VPS, same rule
  python tools/sync-records.py both --yes        pull, then push
pull / push / both print the same plan as status and write nothing without --yes.

Rule: per (account_id, kind, id) the record with the newer updated_at wins; equal or missing on one side is copied across.
Records the other side replaces are saved first to <db dir>/.sync-backup/<stamp>-<side>.json. Nothing is ever deleted.
Stop the laptop API before pull / push (SQLite file); the VPS API may keep running (WAL, busy timeout).
shortcut: the project index (kind project, id index) is one record per account, so two edits on both sides keep only the newer
whole index (the older one is in the backup); a per-project merge is the upgrade.
Env: SOLV_VPS_HOST (default hostinger-ts-dev), SOLV_VPS_DB, SOLV_LOCAL_DB.
"""
import base64, gzip, json, os, sqlite3, subprocess, sys, time

HOST = os.environ.get('SOLV_VPS_HOST', 'hostinger-ts-dev')
REMOTE_DB = os.environ.get('SOLV_VPS_DB', '/home/user/dev/Solvarium/yravgSolvarium/app/api.local.db')
HERE = os.path.dirname(os.path.abspath(__file__))
LOCAL_DB = os.environ.get('SOLV_LOCAL_DB', os.path.join(HERE, '..', 'app', 'api.local.db'))
COLS = ['account_id', 'kind', 'id', 'project', 'data', 'updated_by', 'updated_at']


def open_db(path):
    c = sqlite3.connect(path, timeout=15)
    c.execute('PRAGMA busy_timeout=15000')
    return c


def rows_of(c):
    return [dict(zip(COLS, r)) for r in c.execute('SELECT %s FROM records' % ','.join(COLS))]


def key(r):
    return (r['account_id'], r['kind'], r['id'])


def plan(src, dst):
    """Rows of src that dst lacks or holds older. -> (new, newer) lists of (src row, dst row | None)."""
    d = {key(r): r for r in dst}
    out = []
    for r in src:
        o = d.get(key(r))
        if o is None or (r['updated_at'] or '') > (o['updated_at'] or ''):
            out.append((r, o))
    return out


def apply(db, rows, side):
    """Write rows (src side) into db; the rows they replace go to the backup file. -> (written, skipped_accounts)."""
    c = open_db(db)
    accounts = {r[0] for r in c.execute('SELECT id FROM accounts')}
    have = {key(r): r for r in rows_of(c)}
    todo = plan(rows, list(have.values()))
    written, skipped, backup = 0, set(), []
    c.execute('BEGIN IMMEDIATE')
    try:
        for r, old in todo:
            if r['account_id'] not in accounts:
                skipped.add(r['account_id']); continue
            if old: backup.append(old)
            c.execute('INSERT OR REPLACE INTO records (%s) VALUES (%s)' % (','.join(COLS), ','.join('?' * len(COLS))), [r[k] for k in COLS])
            written += 1
        if backup:
            d = os.path.join(os.path.dirname(os.path.abspath(db)), '.sync-backup'); os.makedirs(d, exist_ok=True)
            with open(os.path.join(d, time.strftime('%Y%m%d-%H%M%S') + '-' + side + '.json'), 'w', encoding='utf8') as f: json.dump(backup, f)
        c.execute('COMMIT')
    except Exception:
        c.execute('ROLLBACK'); raise
    return written, sorted(skipped)


def pack(obj): return base64.b64encode(gzip.compress(json.dumps(obj).encode())).decode()
def unpack(s): return json.loads(gzip.decompress(base64.b64decode(s)).decode())


# ---- remote side: this same file runs on the VPS as `python3 /tmp/solv-sync.py dump|apply <db>` ----
def remote_main(mode, db):
    if mode == 'dump':
        print(pack(rows_of(open_db(db))))
    elif mode == 'apply':
        w, s = apply(db, unpack(sys.stdin.read().strip()), 'vps')
        print(json.dumps({'written': w, 'skipped': s}))


def ssh(mode, stdin_text=None):
    # the script is copied to the VPS first, so stdin stays free for the payload
    base = ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', HOST]
    put = subprocess.run(base + ['cat > /tmp/solv-sync.py'], input=open(os.path.abspath(__file__), encoding='utf8').read(), capture_output=True, text=True, encoding='utf8')
    if put.returncode: sys.exit('ssh copy failed: ' + put.stderr.strip()[-300:])
    r = subprocess.run(base + ['python3 /tmp/solv-sync.py ' + mode + ' ' + shquote(REMOTE_DB)], input=stdin_text, capture_output=True, text=True, encoding='utf8')
    if r.returncode: sys.exit('ssh failed (%d): %s' % (r.returncode, r.stderr.strip()[-300:]))
    return r.stdout.strip()


def shquote(s): return "'" + s.replace("'", "'\\''") + "'"


def describe(label, todo):
    by = {}
    for r, o in todo: by.setdefault((r['account_id'], r['kind']), [0, 0])[0 if o is None else 1] += 1
    print(label + (':' if todo else ': nothing'))
    for (a, k), (n, u) in sorted(by.items()): print('  account %s %-9s %d new, %d newer' % (a, k, n, u))


def selftest():
    import tempfile
    d = tempfile.mkdtemp(); a, b = os.path.join(d, 'a.db'), os.path.join(d, 'b.db')
    for p in (a, b):
        c = sqlite3.connect(p); c.execute('CREATE TABLE accounts (id INTEGER)'); c.execute('INSERT INTO accounts VALUES (1)')
        c.execute('CREATE TABLE records (account_id INTEGER, kind TEXT, id TEXT, project TEXT, data TEXT, updated_by TEXT, updated_at TEXT, PRIMARY KEY (account_id, kind, id))'); c.commit(); c.close()
    def put(p, rid, data, at, acc=1):
        c = sqlite3.connect(p); c.execute('INSERT OR REPLACE INTO records VALUES (?,?,?,?,?,?,?)', (acc, 'version', rid, None, data, 'u', at)); c.commit(); c.close()
    put(a, '1', 'old', '2026-01-01'); put(b, '1', 'new', '2026-02-01'); put(b, '2', 'only-b', '2026-01-01'); put(b, '3', 'no-account', '2026-01-01', acc=9); put(a, '4', 'only-a', '2026-01-01')
    w, s = apply(a, rows_of(open_db(b)), 'laptop')
    got = {r['id']: r['data'] for r in rows_of(open_db(a))}
    assert w == 2 and s == [9], (w, s)
    assert got == {'1': 'new', '2': 'only-b', '4': 'only-a'}, got  # newer wins, missing copied, nothing deleted, unknown account skipped
    assert any(f.endswith('-laptop.json') for f in os.listdir(os.path.join(d, '.sync-backup')))  # the replaced row is kept
    global LOCAL_DB, ssh
    LOCAL_DB, ssh = b, lambda mode, text=None: pack(rows_of(open_db(a)))  # fake VPS = a; laptop = b
    before = sorted(r['id'] for r in rows_of(open_db(b)))
    sys.argv = ['x', 'pull']; main()  # no --yes: plan only
    assert sorted(r['id'] for r in rows_of(open_db(b))) == before, 'wrote without --yes'
    sys.argv = ['x', 'pull', '--yes']; main()
    assert '4' in {r['id'] for r in rows_of(open_db(b))}, 'did not write with --yes'
    print('selftest ok')


def main():
    args = [a for a in sys.argv[1:] if a != '--yes']
    yes = len(args) < len(sys.argv) - 1
    mode = args[0] if args else 'status'
    if mode == 'selftest': return selftest()
    if mode not in ('status', 'pull', 'push', 'both'): sys.exit(__doc__)
    local = rows_of(open_db(LOCAL_DB))
    remote = unpack(ssh('dump'))
    print('laptop %d records, VPS %d records' % (len(local), len(remote)))
    pull, push = plan(remote, local), plan(local, remote)
    describe('VPS has newer or new (pull)', pull)
    describe('laptop has newer or new (push)', push)
    if mode != 'status' and not yes:
        print('dry run, nothing written: add --yes to %s' % mode); return
    if mode in ('pull', 'both') and pull:
        w, s = apply(LOCAL_DB, remote, 'laptop'); print('pulled %d records into the laptop database%s' % (w, ', skipped accounts %s (not in the laptop database)' % s if s else ''))
    if mode in ('push', 'both') and push:
        out = json.loads(ssh('apply', pack(local))); print('pushed %d records to the VPS%s' % (out['written'], ', skipped accounts %s' % out['skipped'] if out['skipped'] else ''))
    if mode == 'status': print('read only: run pull, push or both to copy')


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] in ('dump', 'apply') and sys.argv[2].startswith('/'): remote_main(sys.argv[1], sys.argv[2])
    else: main()
