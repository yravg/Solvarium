import { useEffect, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { Tag } from '../reports/bits.jsx';
import { fmtDmy } from '../../../analysis/reports/plan.js';
import { DEFAULT_YEARS, MAX_YEARS, policyOf, setPolicy, retentionSummary } from '../../../analysis/retention.ts';
import { syncRetention } from '../../../analysis/retentionSync.js';
import { OFFLINE_BUILD } from '../../../analysis/context.js';
import { createAuditLog } from '../../../projects/auditLog.js';
import { canManage, getRole } from '../../../projects/role.js';
import { tr } from '../../../i18n/index.js';

export interface RetentionProps {
  ctx: {
    v?: { agProjectCode?: string };
    toast: (msg: string) => void;
    [key: string]: unknown;
  };
  rows?: Array<Record<string, any>>;
}

const TagBadge = Tag as (props: { kind?: string; style?: CSSProperties; children?: ReactNode }) => ReactElement;

// Settings · Data retention & audit (AuditRetention.dc.html, F46). Sets the period, shows what it flags; deletes nothing.
export default function Retention({ ctx, rows = [] }: RetentionProps): ReactElement {
  const project = ctx.v && ctx.v.agProjectCode; // the code audit rows carry; the override is keyed by it
  const [scope, setScope] = useState<string | null>(null); // null = workspace
  const [tick, setTick] = useState(0);
  const [draft, setDraft] = useState(() => policyOf(null));
  const role = getRole(), can = canManage(role);
  const local = (): Storage | null => (typeof localStorage !== 'undefined' ? localStorage : null);
  const sync = (): Promise<void> => syncRetention(local(), { embed: OFFLINE_BUILD }).then((r: string) => { if (r === 'pulled') { setDraft(policyOf(scope)); setTick(t => t + 1); } });
  useEffect(() => { if (local()) sync(); }, []);
  const pick = (s: string | null): void => { setScope(s); setDraft(policyOf(s)); };
  const save = (): void => {
    const r = setPolicy(draft, { scope, role, user: role });
    if (!r.ok) { ctx.toast(tr(r.code === 'role' ? 'retention.owner_only' : 'retention.bad_years', { max: MAX_YEARS })); return; }
    setDraft(r.policy); setTick(tick + 1); ctx.toast(tr('retention.saved')); sync();
  };
  const st = createAuditLog().status();
  const S = retentionSummary([...createAuditLog().list(), ...rows], (r: { project?: string }) => policyOf(r.project || null));
  const saved = policyOf(scope);
  const dirty = draft.forever !== saved.forever || draft.years !== saved.years;
  const box: CSSProperties = { padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 };
  return (
    <div className="panel" data-testid="retention" data-tick={tick} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div className="ph"><span className="lbl">{tr('retention.title')}</span><div style={{ flexGrow: 1 }} />
        <select data-testid="retention-scope" aria-label={tr('retention.scope')} value={scope == null ? '' : scope} onChange={e => pick(e.target.value || null)} style={{ fontSize: 11, height: 22, maxWidth: 150 }}>
          <option value="">{tr('retention.workspace')}</option>{project ? <option value={project}>{project}</option> : null}
        </select></div>
      <div style={{ ...box, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
        <div className="card" style={box}>
          <span className="lbl">{tr('retention.keep_for')}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button className="btn sm" type="button" aria-label={tr('retention.fewer')} disabled={!can || draft.forever || draft.years <= 1} onClick={() => setDraft({ ...draft, years: draft.years - 1 })}>−</button>
            <input data-testid="retention-years" className="mono" type="number" min={1} max={MAX_YEARS} aria-label={tr('retention.years')} value={draft.years} disabled={!can || draft.forever}
              onChange={e => setDraft({ ...draft, years: Math.round(+e.target.value) || 0 })} style={{ width: 52, textAlign: 'center', height: 24 }} />
            <button className="btn sm" type="button" aria-label={tr('retention.more')} disabled={!can || draft.forever || draft.years >= MAX_YEARS} onClick={() => setDraft({ ...draft, years: draft.years + 1 })}>+</button>
            <span style={{ fontSize: 12, fontWeight: 600 }}>{tr('retention.years')}</span><span className="cap">{tr('retention.default', { n: DEFAULT_YEARS })}</span>
          </div>
          <span className="cap">{tr('retention.counted')}</span>
        </div>
        <div className="card" style={box}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600 }}>
            <input data-testid="retention-forever" type="checkbox" disabled={!can} checked={draft.forever} onChange={e => setDraft({ ...draft, forever: e.target.checked })} />{tr('retention.forever')}</label>
          <span className="cap">{tr('retention.forever_note')}</span>
        </div>
      </div>
      <div className="card" style={{ ...box, margin: '0 12px', background: '#EEF4EC', borderColor: 'var(--line-2)' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700 }}>
          <input data-testid="retention-never-purge" type="checkbox" checked disabled readOnly />{tr('retention.never_purge')}<TagBadge kind="ok">{tr('retention.locked')}</TagBadge></label>
        <span className="cap">{tr('retention.never_purge_note')}</span>
      </div>
      {st.near || st.failed ? <div className="card" data-testid="retention-storage" style={{ ...box, margin: '0 12px', background: 'var(--card)', borderColor: 'var(--line)' }}><span className="cap">{tr(st.failed ? 'retention.storage_failed' : 'retention.storage_near', { n: (st.bytes / 1e6).toFixed(1) })}</span></div> : null}
      <div style={{ ...box, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }} data-testid="retention-kpis">
        <div className="kpi" style={{ minWidth: 0 }}><span className="lbl">{tr('retention.entries')}</span><span className="v" style={{ fontSize: 17 }}>{S.entries}</span></div>
        <div className="kpi" style={{ minWidth: 0 }}><span className="lbl">{tr('retention.oldest')}</span><span className="v" style={{ fontSize: 17 }}>{S.oldest == null ? '—' : fmtDmy(S.oldest)}</span></div>
        <div className="kpi" style={{ minWidth: 0 }}><span className="lbl">{tr('retention.past')}</span><span className="v" style={{ fontSize: 17, color: S.past ? 'var(--warn-ink)' : undefined }} data-testid="retention-past">{S.past}</span></div>
        <div className="kpi" style={{ minWidth: 0 }}><span className="lbl">{tr('retention.first_flag')}</span><span className="v" style={{ fontSize: 17 }}>{S.firstFlag == null ? '—' : fmtDmy(S.firstFlag)}</span></div>
      </div>
      <div style={{ ...box, flexDirection: 'row', alignItems: 'center' }}>
        {can ? null : <span className="cap" data-testid="retention-owner-only">{tr('retention.owner_only')}</span>}
        <div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" data-testid="retention-reset" disabled={!can} onClick={() => setDraft({ years: DEFAULT_YEARS, forever: false })}>{tr('retention.reset', { n: DEFAULT_YEARS })}</button>
        <button className="btn ink sm" type="button" data-testid="retention-save" disabled={!can || !dirty} onClick={save}>{tr('retention.save')}</button>
      </div>
    </div>
  );
}
