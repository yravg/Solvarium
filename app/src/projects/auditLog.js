// Append-only project audit log (T-12-05). One row per accepted agent proposal: who, when, which
// project, the proposal text and the before/after values. The API has append, list and csv only:
// there is no path to edit or delete a row. Rows are frozen when read.
// Local backend: localStorage key airl.audit.v1. The row shape matches the store audit rows
// ({ at, user, action, ... }) so a server log (server/audit.mjs) can take them unchanged.
// Nothing is dropped: no row cap. The browser has a storage quota, so status() warns at WARN_BYTES and
// reports a write the quota refused; the answer is to export the CSV, never to trim the log.

const KEY = 'airl.audit.v1';
export const WARN_BYTES = 3_000_000;
let failed = false; // the last write the browser refused (shared: the log is opened from several screens)

// Before/after values between two projects: finish span plus every activity whose duration or links changed.
export function diffProjects(before, after) {
  const map = (p) => new Map((p && p.activities || []).map(a => [a.id, a]));
  const b = map(before), a = map(after);
  const links = (x) => (x.preds || []).map(l => l.id + ':' + (l.type || 'FS') + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '')).join(' ');
  const rows = [];
  for (const [id, x] of b) {
    const y = a.get(id);
    if (!y) { rows.push({ id, field: 'activity', before: x.name || id, after: '(removed)' }); continue; }
    if (x.dur !== y.dur) rows.push({ id, field: 'duration', before: String(x.dur), after: String(y.dur) });
    if (links(x) !== links(y)) rows.push({ id, field: 'links', before: links(x), after: links(y) });
  }
  for (const [id, y] of a) if (!b.has(id)) rows.push({ id, field: 'activity', before: '(new)', after: y.name || id });
  return rows;
}

export function createAuditLog({ storage, clock } = {}) {
  const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const now = clock || (() => Date.now());
  const read = () => { try { return JSON.parse((st && st.getItem(KEY)) || '[]'); } catch { return []; } };
  return {
    // row: { user, project, version, action, text, before, after, changes: [{ id, field, before, after }] }
    append(row) {
      const all = read();
      const out = { seq: (all.length ? all[all.length - 1].seq : 0) + 1, at: now(), action: 'accept', ...row };
      try { st && st.setItem(KEY, JSON.stringify([...all, out])); failed = false; } catch { failed = true; }
      return Object.freeze({ ...out });
    },
    // rows, bytes held, near (size threshold reached), failed (the last write was refused by the browser)
    status() {
      let raw = ''; try { raw = (st && st.getItem(KEY)) || ''; } catch { /* blocked */ }
      return { rows: read().length, bytes: raw.length, near: raw.length >= WARN_BYTES, failed };
    },
    list(project) {
      return read().filter(r => project == null || r.project === project).map(r => Object.freeze(r));
    },
  };
}

const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

// One CSV line per changed value; a proposal with no value change still gets one line.
export function auditCsv(rows) {
  const head = ['time', 'user', 'project', 'version', 'action', 'proposal', 'finish before', 'finish after', 'activity', 'field', 'value before', 'value after'];
  const lines = [head.join(',')];
  for (const r of rows) {
    const base = [new Date(r.at).toISOString(), r.user, r.project, r.version, r.action, r.text, r.before, r.after];
    const ch = r.changes && r.changes.length ? r.changes : [{}];
    for (const c of ch) lines.push([...base, c.id, c.field, c.before, c.after].map(cell).join(','));
  }
  return lines.join('\n') + '\n';
}
