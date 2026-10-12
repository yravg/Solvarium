import React, { useEffect, useState } from 'react';
import { tr } from '../../../i18n/index.js';
import { openAdminPlansApi } from '../../../projects/adminPlansApi.js';

// Admin · Plans: instance-wide plan limits (server/plans.mjs adminPlanRoutes), gated by SCHEDMATE_ADMIN_EMAILS,
// never the per-org ROLES — editing a tier's numbers here changes them for every account on that tier. A
// non-admin's GET 404s (requireAdmin), so this screen just shows "not available", the same as the route not existing.
const blank = (v) => (v == null ? '' : String(v));
const parse = (s) => (String(s).trim() === '' ? null : String(s).trim());

export default function AdminPlans({ ctx }) {
  const [api] = useState(() => openAdminPlansApi());
  const [state, setState] = useState('loading'); // loading | denied | error | ready
  const [plans, setPlans] = useState([]);
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(null);

  const load = () => {
    setState('loading');
    api.list().then((r) => {
      setPlans(r.plans);
      setDraft(Object.fromEntries(r.plans.map((p) => [p.tier, { activeLimit: blank(p.activeLimit), archivesPerWeek: blank(p.archivesPerWeek) }])));
      setState('ready');
    }).catch((e) => setState(e.status === 404 ? 'denied' : 'error'));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setField = (tier, field, value) => setDraft((d) => ({ ...d, [tier]: { ...d[tier], [field]: value } }));
  const save = (tier) => async () => {
    setBusy(tier);
    try {
      const d = draft[tier];
      const r = await api.setTier(tier, { activeLimit: parse(d.activeLimit), archivesPerWeek: parse(d.archivesPerWeek) });
      setPlans((ps) => ps.map((p) => (p.tier === tier ? { ...p, activeLimit: r.activeLimit, archivesPerWeek: r.archivesPerWeek } : p)));
      setDraft((d2) => ({ ...d2, [tier]: { activeLimit: blank(r.activeLimit), archivesPerWeek: blank(r.archivesPerWeek) } }));
      ctx.toast(tr('projects.admin_plans_saved', { tier }));
    } catch (e) { ctx.toast(e.message); }
    setBusy(null);
  };

  if (state === 'loading') return <div className="panel" style={{ padding: 14 }}>{tr('shell.tab_loading')}</div>;
  if (state === 'denied') return <div className="panel" data-testid="admin-plans-denied" style={{ padding: 14 }}>{tr('projects.admin_plans_denied')}</div>;
  if (state === 'error') return <div className="panel" data-testid="admin-plans-error" style={{ padding: 14 }}>{tr('projects.admin_plans_error')}</div>;

  const field = { className: 'mono', type: 'number', min: 0, placeholder: tr('projects.admin_unlimited'), style: { width: 72, height: 24, textAlign: 'center' } };
  return (
    <div style={{ padding: '10px 14px 12px' }} data-testid="admin-plans">
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', maxWidth: 640 }}>
        <div className="ph"><span className="lbl">{tr('projects.admin_plans_title')}</span><span className="cap">{tr('projects.admin_plans_sub')}</span></div>
        <div className="tr h" style={{ gridTemplateColumns: '90px 1fr 1fr 80px' }}>
          <span>{tr('projects.admin_tier')}</span><span>{tr('projects.admin_active_limit')}</span><span>{tr('projects.admin_archives_per_week')}</span><span />
        </div>
        {plans.map((p) => (
          <div key={p.tier} className="tr" data-testid={'admin-plan-' + p.tier} style={{ gridTemplateColumns: '90px 1fr 1fr 80px', alignItems: 'center' }}>
            <b style={{ fontSize: 12, textTransform: 'capitalize' }}>{p.tier}</b>
            <input {...field} value={(draft[p.tier] || {}).activeLimit || ''} onChange={(e) => setField(p.tier, 'activeLimit', e.target.value)} data-testid={'admin-plan-' + p.tier + '-active'} />
            <input {...field} value={(draft[p.tier] || {}).archivesPerWeek || ''} onChange={(e) => setField(p.tier, 'archivesPerWeek', e.target.value)} data-testid={'admin-plan-' + p.tier + '-archives'} />
            <button className="btn sm" type="button" disabled={busy === p.tier} onClick={save(p.tier)} data-testid={'admin-plan-' + p.tier + '-save'}>{tr('projects.admin_plans_save')}</button>
          </div>
        ))}
        <div style={{ padding: '8px 14px 10px', fontSize: 11, color: 'var(--muted)' }}>{tr('projects.admin_plans_note')}</div>
      </div>
    </div>
  );
}
