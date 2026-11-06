// P6 status bar segments (P6BP-130 to 135). The data date stays in ShellChrome (ws-sb-date)
// and is the highest priority, so this list never returns it and never drops it.
// shortcut: reserved 640px for the rest of the bar, raise it if the bar gains a permanent segment
import { normalizeSettings } from '../../analysis/gantt/settings.js';

export const PRIORITY = ['date', 'access', 'baseline', 'user', 'db', 'portfolio'];
const RESERVED = 640;
const ORDER = ['portfolio', 'access', 'baseline', 'user', 'db'];
const px = (text) => Math.ceil(String(text).length * 6.5 + 21);

/** Fields the shell can read, as the plain object p6Segments takes. */
export function barContext(app, env = {}) {
  const p = app && app.project;
  const st = (app && app.state) || {};
  const g = normalizeSettings(st.gantt || {});
  let baseline = null;
  if (g.showCompared && g.compareKey !== 'baseline') {
    const sc = ((app && app.scenarios) || []).find(s => s.id === g.compareKey);
    baseline = sc && sc.name ? sc.name : null;
  } else if (g.showCompared) {
    const ref = p && p.ext && p.ext.F23 && p.ext.F23.baseline;
    if (ref && (ref.code || ref.version)) baseline = [ref.code, ref.version].filter(Boolean).join(' ');
  }
  const named = st.portfolioName;
  const portfolio = named ? String(named) : (st.projRows && st.projRows.length ? 'all' : null);
  const raw = (p && (p.share || p.access)) || st.access || (app && app._live ? 'shared' : null);
  const access = raw && /^(shared|exclusive)$/i.test(String(raw)) ? String(raw).toLowerCase() : null;
  return { portfolio, access, baseline, user: env.user || null, store: env.store || null, edition: env.edition || '', width: env.width != null ? env.width : 1024, reserved: env.reserved };
}

/** Display-ready segments that fit the width, highest priority kept, lowest dropped first. */
export function p6Segments(ctx = {}, tr = (k) => k) {
  const t = (k) => tr('ws.p6bp6.' + k);
  const rows = [];
  if (ctx.portfolio != null && ctx.portfolio !== false) {
    const name = ctx.portfolio === 'all' || ctx.portfolio === '' ? t('all') : String(ctx.portfolio);
    rows.push({ id: 'portfolio', text: t('portfolio') + ' ' + name });
  }
  if (ctx.access === 'shared' || ctx.access === 'exclusive') rows.push({ id: 'access', text: t('access') + ' ' + t(ctx.access) });
  if (ctx.baseline) rows.push({ id: 'baseline', text: t('baseline') + ' ' + ctx.baseline });
  rows.push({ id: 'user', text: t('user') + ' ' + (ctx.user ? String(ctx.user) : t('you')) });
  const store = ctx.store === 'server' || ctx.store === 'remote' ? t('server') : ctx.store === 'local' ? t('local') : '';
  const dbv = [store, ctx.edition || ''].filter(Boolean).join(' · ');
  if (dbv) rows.push({ id: 'db', text: t('db') + ' ' + dbv });
  const room = Math.max(0, (ctx.width == null ? 1024 : ctx.width) - (ctx.reserved == null ? RESERVED : ctx.reserved));
  const rank = Object.fromEntries(PRIORITY.map((id, i) => [id, i]));
  const sized = rows.map(r => ({ ...r, w: px(r.text) }));
  let sum = sized.reduce((s, r) => s + r.w, 0);
  const gone = new Set();
  for (const r of [...sized].sort((a, b) => (rank[b.id] ?? 9) - (rank[a.id] ?? 9))) {
    if (sum <= room) break;
    gone.add(r.id); sum -= r.w;
  }
  const order = Object.fromEntries(ORDER.map((id, i) => [id, i]));
  return sized.filter(r => !gone.has(r.id)).sort((a, b) => order[a.id] - order[b.id]).map(({ id, text }) => ({ id, text }));
}
