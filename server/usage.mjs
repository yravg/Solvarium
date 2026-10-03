// Usage recorder and operations page (T-11-05). Every successful signed-in API call bumps its organisation's
// daily counters; project saves and agent requests are counted as they pass, and the app reports schedule runs
// (they happen in the browser) through POST /api/orgs/:org/usage. The operations page is for the operators
// named in SCHEDMATE_OPERATORS (emails) only: everyone else gets 404, so it does not exist for them.
import { backupStatus } from './backup.mjs';
import { HttpError } from './auth.mjs';

export const USAGE_KINDS = ['api-call', 'project-save', 'schedule-run', 'agent-request'];
const COLS = ['activeUsers', ...USAGE_KINDS];
const LABEL = { activeUsers: 'Active users', 'api-call': 'API calls', 'project-save': 'Projects saved', 'schedule-run': 'Schedule runs', 'agent-request': 'Agent requests' };
const SPAN = { day: 1, week: 7, month: 30 };
const esc = (s) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

export function createUsage({ db, auth, now = () => Date.now(), operators = [], backupDir = null }) {
  const ops = new Set(operators.map(e => String(e).trim().toLowerCase()).filter(Boolean));
  const today = () => new Date(now()).toISOString().slice(0, 10);

  const usage = {
    async record(orgId, userId, kinds) {
      const day = today();
      // each bump is one atomic upsert, so parallel requests never lose a count
      for (const k of kinds) await db.run('INSERT INTO usage_daily (day, account_id, kind, count) VALUES (?, ?, ?, 1) ON CONFLICT (day, account_id, kind) DO UPDATE SET count = usage_daily.count + 1', day, orgId, k);
      await db.run('INSERT INTO usage_users (day, account_id, user_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', day, orgId, userId);
    },

    /** Called by index.mjs after each successful signed-in request. The organisation is the one in the path,
     *  else ?org, else the user's first; nothing is counted for an organisation the user is not in. */
    async track(req, path, user) {
      if (!user || /^\/(api\/)?ops\b/.test(path) || /\/usage$/.test(path)) return;
      const q = new URL(req.url, 'http://x').searchParams.get('org');
      const m = /^\/api\/orgs\/(\d+)\//.exec(path);
      const org = Number(m ? m[1] : q || ((await auth.orgsOf(user))[0] || {}).id);
      if (!org || !(await auth.roleIn(user.id, org))) return;
      const kinds = ['api-call'];
      if (req.method === 'PUT' && /\/records\/project\//.test(path)) kinds.push('project-save');
      if (req.method === 'POST' && path === '/api/ai/chat') kinds.push('agent-request');
      await usage.record(org, user.id, kinds);
    },

    /** The app reports events that happen in the browser. Only schedule runs are accepted from clients. */
    async report(user, orgId, kind) {
      if (!(await auth.roleIn(user.id, orgId))) throw new HttpError(404, 'Not found.');
      if (kind !== 'schedule-run') throw new HttpError(400, 'Only schedule-run can be reported.');
      await usage.record(Number(orgId), user.id, [kind]);
      return { recorded: kind };
    },

    operator(user) { if (!user || !ops.has(String(user.email).toLowerCase())) throw new HttpError(404, 'Not found.'); },

    /** Per-tenant totals for the day, week (7 days) or month (30 days) ending on `date`, a daily series, and the backups. */
    async summary(period = 'day', date = today()) {
      if (!SPAN[period]) period = 'day';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) date = today();
      const from = addDays(date, 1 - SPAN[period]);
      const tenants = [];
      for (const t of await db.all('SELECT id, name FROM accounts ORDER BY name' + db.bin)) {
        const row = { id: t.id, name: t.name, activeUsers: (await db.get('SELECT COUNT(DISTINCT user_id) AS n FROM usage_users WHERE account_id = ? AND day BETWEEN ? AND ?', t.id, from, date)).n };
        for (const k of USAGE_KINDS) row[k] = (await db.get('SELECT COALESCE(SUM(count), 0) AS n FROM usage_daily WHERE account_id = ? AND kind = ? AND day BETWEEN ? AND ?', t.id, k, from, date)).n;
        tenants.push(row);
      }
      const series = [];
      for (let d = from; d <= date; d = addDays(d, 1)) {
        const s = { day: d };
        for (const k of USAGE_KINDS) s[k] = (await db.get('SELECT COALESCE(SUM(count), 0) AS n FROM usage_daily WHERE kind = ? AND day = ?', k, d)).n;
        series.push(s);
      }
      return { period, from, to: date, tenants, series, backups: backupDir ? backupStatus(backupDir, now()) : null };
    },

    csv(s) {
      const cell = (v) => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
      const rows = [['from', 'to', 'tenant_id', 'tenant', ...COLS], ...s.tenants.map(t => [s.from, s.to, t.id, t.name, ...COLS.map(c => t[c])])];
      return { file: { name: `schedmate-usage-${s.period}-${s.to}.csv`, type: 'text/csv; charset=utf-8', bytes: rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n' } };
    },

    page(s) {
      const max = Math.max(1, ...s.series.map(d => d['api-call']));
      const W = 640, H = 120, bw = W / s.series.length;
      const bars = s.series.map((d, i) => { const h = Math.round(d['api-call'] / max * (H - 20)); return `<rect x="${(i * bw + 1).toFixed(1)}" y="${H - 14 - h}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${h}" fill="#3aa57a"><title>${d.day}: ${d['api-call']} API calls</title></rect>`; }).join('');
      const axis = `<text x="0" y="${H - 2}" font-size="10">${s.from}</text><text x="${W}" y="${H - 2}" font-size="10" text-anchor="end">${s.to}</text>`;
      const link = (p) => `<a href="?period=${p}&date=${s.to}"${p === s.period ? ' aria-current="page"' : ''}>${p}</a>`;
      const b = s.backups;
      const backups = !b ? '<p>No backup folder is configured (SCHEDMATE_BACKUP_DIR).</p>' : `<ul data-testid="ops-backups">${Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map(d => { const x = b.backups.find(y => y.day === d); return `<li>${d}: ${x ? 'backup ' + Math.round(x.bytes / 1024) + ' KB' : '<strong>missing</strong>'}</li>`; }).join('')}</ul>
<p data-testid="ops-restore">Restore test: ${b.lastRestoreTest ? `${esc(b.lastRestoreTest.at)} ${b.lastRestoreTest.pass ? 'passed' : '<strong>failed</strong>'} (backup ${esc(b.lastRestoreTest.backup)})` : '<strong>none yet</strong>'}. ${b.restoreTestCurrent ? 'A passed test is within the last 7 days.' : '<strong>No passed test in the last 7 days.</strong>'}</p>`;
      return { html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SchedMate operations</title>
<style>body{font:14px system-ui,sans-serif;margin:24px;max-width:960px;color:#1d2b25;background:#fff}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #d6e2dc;padding:6px 8px;text-align:right}th:first-child,td:first-child{text-align:left}a[aria-current]{font-weight:700}svg{max-width:100%;height:auto}</style></head><body>
<h1>SchedMate operations</h1>
<form method="get"><nav>Period: ${['day', 'week', 'month'].map(link).join(' · ')}</nav> <label>Ending <input type="date" name="date" value="${s.to}"></label><input type="hidden" name="period" value="${s.period}"> <button>Show</button> <a href="/api/ops/usage.csv?period=${s.period}&date=${s.to}" download>Download CSV</a></form>
<h2>Usage per tenant, ${s.from} to ${s.to}</h2>
<table data-testid="ops-usage"><thead><tr><th>Tenant</th>${COLS.map(c => `<th>${LABEL[c]}</th>`).join('')}</tr></thead><tbody>${s.tenants.map(t => `<tr><td>${esc(t.name)} <small>#${t.id}</small></td>${COLS.map(c => `<td>${t[c]}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${COLS.length + 1}">No tenants yet.</td></tr>`}</tbody></table>
<h2>API calls per day</h2>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="API calls per day, ${s.from} to ${s.to}">${bars}${axis}</svg>
<h2>Backups, last 7 days</h2>
${backups}
</body></html>` };
    },
  };
  return usage;
}

// Routes for index.mjs, in its [method, pattern, handler, signedIn] shape.
export function usageRoutes(usage) {
  const q = (req) => { const u = new URL(req.url, 'http://x').searchParams; return [u.get('period') || 'day', u.get('date') || undefined]; };
  return [
    ['POST', /^\/api\/orgs\/([\w-]+)\/usage$/, ({ user, m, body }) => usage.report(user, m[1], body.kind), true],
    ['GET', /^\/ops$/, async ({ user, req }) => { usage.operator(user); return usage.page(await usage.summary(...q(req))); }, true],
    ['GET', /^\/api\/ops\/usage$/, async ({ user, req }) => { usage.operator(user); return usage.summary(...q(req)); }, true],
    ['GET', /^\/api\/ops\/usage\.csv$/, async ({ user, req }) => { usage.operator(user); return usage.csv(await usage.summary(...q(req))); }, true],
  ];
}
