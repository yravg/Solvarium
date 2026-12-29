// F37 Plans, limits and editions: a read-only view over the real plan rules (F46 decide() / planStatus(), billing PLANS). The catalogue, the cap
// statement, the projects on the plan, the downgrade preview, the refusal codes with an import dry run, viewer mode and the Spider edition reference.
// Nothing here changes a plan or a project; what is not built (academic tier, activity cap, sign-in-free viewer, edition flags) says so.
import React from 'react';
import { FREE_PLAN, planStatus as realStatus, fmtDmyHm } from '../../analysis/reports/plan.ts';
import { catalogue, tierTable, ACADEMIC, capStatement, projectRows, downgradePreview, padRows, ERROR_CODES, httpFor, importCheck, archivesFromRows, capWhatIf, VIEWER, EDITION_MATRIX, EDITIONS, DECISIONS, auditRows } from '../logic/plansView.js';
import { EDITIONS as EDS, readEdition, writeEdition, editionHeld, featureOn } from '../logic/editions.js';
import { useAppRev, Chip, Btn, Sec, Kpi, Tabs, Radio, copyText, winTip, onCtx, tipProps } from './c10kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const CAPS = [{ v: 'none', label: 'ws.f37.wi_c_none' }, { v: '40', label: '40' }, { v: '200', label: '200' }];
const Mark = ({ on }: any) => <span className={on ? 'c10-ok' : 'c4-muted'}>{on ? '✓' : '–'}</span>;

export default function F37Window({ api }: WinWindowProps) {
  const t = api.t;
  useAppRev(api);
  const [tab, setTab] = React.useState('plans');
  const [padN, setPadN] = React.useState<any>(null); // null = the real project list
  const [wiN, setWiN] = React.useState(98); // FinMat
  const [wiCap, setWiCap] = React.useState('none');
  const [code, setCode] = React.useState('NEW-1');
  const [dry, setDry] = React.useState<any>(null);
  const [copied, setCopied] = React.useState(false);
  const [ed, setEd] = React.useState(() => readEdition(globalThis.localStorage));
  const setEdition = (patch: any) => { setEd(writeEdition(globalThis.localStorage, patch)); api.app.setState((st: any) => ({ edRev: (st.edRev || 0) + 1 })); }; // the banner and the guards read the storage

  const rows = (api.app.state && api.app.state.projRows) || [];
  const now = Date.now();
  let status = null;
  try { status = api.app.projApi && api.app.projApi.planStatus ? api.app.projApi.planStatus() : null; } catch { status = null; }
  if (!status) status = { ...realStatus(rows, [], now, FREE_PLAN), enforced: false };
  const plan = status.plan || FREE_PLAN, tz = status.tz || undefined;
  const cat = catalogue(plan.tier);
  const cap = capStatement(status);
  const prows = projectRows(rows, status);
  const roRows = prows.filter((r: any) => r.state === 'readonly');
  const planName = t('ws.f37.p_' + plan.tier);
  const lim = cap.limit == null ? t('ws.f37.no_limit') : String(cap.limit);

  const activeNow = rows.filter((p: any) => p.kind !== 'catalog' && !p.archived_at).length;
  const shown = padN == null ? rows : padRows(rows, padN);
  const down = downgradePreview(shown, [], now, FREE_PLAN, tz);
  const wi = capWhatIf(Number(wiN) || 0, wiCap === 'none' ? null : Number(wiCap));
  const audit = auditRows(api.app.projApi && api.app.projApi.audit ? api.app.projApi.audit() : [], 8);

  const stateText = (r: any) => (r.state === 'readonly' ? t(status.enforced ? 'ws.f37.s_readonly' : 'ws.f37.s_over') : r.state === 'archived' ? t(r.holdsSlot ? 'ws.f37.s_holds' : 'ws.f37.s_archived') : r.limit == null ? t('ws.f37.s_active_u') : t('ws.f37.s_active', { k: r.slot, n: r.limit }));
  const summary = [`${planName} · ${cap.unlimited ? t('ws.f37.cap_stmt_u', { a: cap.inUse }) : t('ws.f37.cap_stmt', { a: cap.inUse, b: cap.limit })}`, ...prows.map((r: any) => `${r.code} · ${r.name} · ${r.activities} · ${stateText(r)}`)].join('\n');
  const doCopy = () => copyText(summary).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  const runDry = () => setDry(importCheck(rows, archivesFromRows(rows), now, plan, { short: code.trim() || 'NEW-1', db: 'local' }, tz));

  const Plans = () => (
    <>
      <Sec title={t('ws.f37.sec_status')} right={<span className="c4-muted">{t('ws.f37.status_sub', { t: fmtDmyHm(now) })}</span>} testid="f37-status">
        <div className="c10-filters">
          <Chip kind="good" testid="f37-plan-chip">{planName}</Chip>
          <Chip kind={status.enforced ? 'good' : 'warn'} testid="f37-enforced">{status.enforced ? t('ws.f37.st_enforced') : t('ws.f37.st_local')}</Chip>
          <Btn onClick={doCopy} tip="ws.f37.tip_copy" testid="f37-copy">{copied ? t('ws.f37.copied') : t('ws.f37.copy_sum')}</Btn>
          <Btn onClick={() => api.goTab('projects')} tip="ws.f37.tip_projects" testid="f37-go-projects">{t('ws.f37.go_projects')}</Btn>
        </div>
        {roRows.length && status.enforced ? (
          <div className="c10-note" style={{ marginTop: 8 }} data-testid="f37-ro-banner">
            <b>{t('ws.f37.ro_title')}</b>
            <div>{t('ws.f37.ro_text', { name: roRows.map((r: any) => r.name).join(', '), plan: planName, n: cap.limit })}</div>
          </div>) : null}
      </Sec>
      <Sec title={t('ws.f37.sec_cat')} right={<span className="c4-muted">{t('ws.f37.cat_sub')}</span>} testid="f37-catalogue">
        <div className="c10-two">
          {cat.map((c: any) => (
            <div key={c.id} className="c10-card" data-testid={'f37-plan-' + c.id}>
              <h5>{t('ws.f37.p_' + c.id)} {c.current ? <Chip kind="good">{t('ws.f37.p_current')}</Chip> : null} {c.draft ? <Chip kind="warn">{t('ws.f37.p_draft')}</Chip> : null} {c.buyable ? <Chip kind="good">{t('ws.f37.p_buy')}</Chip> : !c.available ? <Chip kind="na">{t('ws.f37.p_nobuy')}</Chip> : null}</h5>
              <p><b data-testid={'f37-price-' + c.id}>{c.priceText || t('ws.f37.price_none')}</b>{c.id === 'free' ? ' · ' + t('ws.f37.price_free_period') : c.id === 'pro' || c.id === 'plus' ? ' · ' + t('ws.f37.price_pro_period') : ''}</p>
              {c.id === 'free' ? <><p>{t('ws.f37.free_1', { n: c.activeLimit })}</p><p>{t('ws.f37.free_2', { n: c.archivesPerWeek })}</p><p>{t('ws.f37.free_3')}</p><p className="c4-muted">{t('ws.f37.free_t')}</p></> : null}
              {c.id === 'pro' || c.id === 'plus' ? <><p>{t('ws.f37.pro_1', { n: c.activeLimit })}</p><p>{t('ws.f37.pro_2')}</p><p>{t('ws.f37.pro_3', { plan: t('ws.f37.p_' + c.id) })}</p><p className="c4-muted">{t('ws.f37.pro_t')}</p></> : null}
              {c.id === 'team' ? <><p>{t('ws.f37.team_1')}</p><p>{t('ws.f37.team_2')}</p><p className="c4-muted">{t('ws.f37.team_t')}</p></> : null}
            </div>))}
          <div className="c10-card" data-testid="f37-plan-academic">
            <h5>{t('ws.f37.p_academic')} <Chip kind="na">{t('ws.f37.p_ref')}</Chip></h5>
            <p><b>{t('ws.f37.cap_ac_v', { n: ACADEMIC.activityCap })}</b></p>
            <p>{t('ws.f37.ac_1', { cap: ACADEMIC.activityCap, n: ACADEMIC.openProjects })}</p><p>{t('ws.f37.ac_2')}</p>
            <p className="c4-muted">{t('ws.f37.ac_t')}</p>
          </div>
        </div>
      </Sec>
      <Sec title={t('ws.f37.tiers')} right={<span className="c4-muted">{t('ws.f37.tiers_sub')}</span>} testid="f37-tiers">
        <div className="c10-tbl-wrap"><table className="c4-tbl" data-testid="f37-tier-table">
          <thead><tr><th>{t('ws.f37.col_tier')}</th><th>{t('ws.f37.col_price')}</th><th className="n">{t('ws.f37.col_active')}</th><th className="n">{t('ws.f37.col_arch')}</th><th className="n">{t('ws.f37.col_acts')}</th><th>{t('ws.f37.col_state')}</th></tr></thead>
          <tbody>{tierTable(plan.tier).map((r: any) => (
            <tr key={r.id} data-testid={'f37-tier-' + r.id}><td><b>{t('ws.f37.p_' + r.id)}</b> {r.current ? <Chip kind="good">{t('ws.f37.p_current')}</Chip> : null}</td><td>{r.price || '—'}</td>
              <td className="n">{r.id === 'team' ? '—' : r.activeProjects == null ? t('ws.f37.unlimited') : r.activeProjects}</td><td className="n">{r.id === 'team' ? '—' : r.archivesPerWeek == null ? (r.id === 'academic' ? '—' : t('ws.f37.unlimited')) : r.archivesPerWeek}</td>
              <td className="n">{r.activityCap == null ? t('ws.f37.none') : r.activityCap}</td>
              <td><Chip kind={r.state === 'enforced' ? 'good' : r.state === 'draft' ? 'warn' : 'na'}>{t('ws.f37.ts_' + r.state.replace(/-/g, '_'))}</Chip></td></tr>))}</tbody>
        </table></div>
        <div className="c10-note" style={{ marginTop: 6 }}>{t('ws.f37.tiers_note')}</div>
      </Sec>
      <Sec title={t('ws.f37.sec_cap')} right={<span className="c4-muted">{t('ws.f37.cap_sub')}</span>} testid="f37-cap">
        <div className="c4-kpis">
          <Kpi label={planName} value={cap.unlimited ? t('ws.f37.cap_stmt_u', { a: cap.inUse }) : t('ws.f37.cap_stmt', { a: cap.inUse, b: cap.limit })} sub={t('ws.f37.cap_unit') + ' · ' + (cap.blocked ? t('ws.f37.cap_blocked', { n: cap.blocked }) : t('ws.f37.cap_clear'))} testid="f37-cap-free" />
          <Kpi label={t('ws.f37.cap_ac')} value={t('ws.f37.cap_ac_v', { n: ACADEMIC.activityCap })} sub={t('ws.f37.cap_ac_s')} testid="f37-cap-ac" />
        </div>
        <h5 style={{ margin: '10px 0 4px' }}>{t('ws.f37.dec_title')}</h5>
        {DECISIONS.map((d: any) => (
          <div key={d.id} className="c10-step" data-testid={'f37-dec-' + d.id}>
            <span className="c4-muted" style={{ minWidth: 78 }}>{d.date || '–'}</span>
            <span style={{ fontSize: 12.5, flex: 1 }}>{t('ws.f37.dec_' + d.id)}</span>
            <Chip kind={d.state === 'decided' ? 'good' : 'warn'}>{t('ws.f37.dec_' + d.state)}</Chip>
          </div>))}
      </Sec>
      <Sec title={t('ws.f37.sec_proj')} right={<span className="c4-muted">{t('ws.f37.proj_sub', { plan: planName, n: cap.inUse + cap.blocked, l: lim })}</span>} testid="f37-projects">
        {prows.length === 0 ? <div className="c10-note" data-testid="f37-proj-none">{t('ws.f37.proj_none')}</div> : (
          <div className="c10-tbl-wrap"><table className="c4-tbl" data-testid="f37-proj-table">
            <thead><tr><th>{t('ws.f37.th_project')}</th><th>{t('ws.f37.th_code')}</th><th>{t('ws.f37.th_act')}</th><th>{t('ws.f37.th_state')}</th></tr></thead>
            <tbody>{prows.map((r: any) => (
              <tr key={r.id} data-testid={'f37-proj-' + r.id}>
                <td><b>{r.name}</b></td><td>{r.code}</td><td>{r.activities}</td>
                <td><Chip kind={r.state === 'readonly' ? (status.enforced ? 'bad' : 'warn') : r.state === 'archived' ? 'na' : 'good'}>{stateText(r)}</Chip></td>
              </tr>))}</tbody>
          </table></div>)}
      </Sec>
    </>
  );

  const Downgrade = () => (
    <>
      <Sec title={t('ws.f37.sec_down')} right={<span className="c4-muted">{t('ws.f37.down_sub')}</span>} testid="f37-down">
        <div className="c10-filters">
          <label className="c4-muted" {...tipProps('ws.f37.tip_down_n', 'F37:down')}>{t('ws.f37.down_n')} <input type="number" min="0" max="500" value={padN == null ? activeNow : padN} onChange={(e: any) => setPadN(Math.max(0, Math.min(500, Number(e.target.value) || 0)))} style={{ width: 64 }} data-testid="f37-down-n" /></label>
          <span className="c4-muted">{t('ws.f37.down_now', { n: activeNow })}</span>
        </div>
        <div className="c4-kpis" style={{ marginTop: 8 }}>
          <Kpi label={t('ws.f37.k_stay')} value={String(down.stay)} sub={t('ws.f37.k_stay_s', { n: FREE_PLAN.activeLimit })} testid="f37-k-stay" />
          <Kpi label={t('ws.f37.k_ro')} value={String(down.readOnly)} sub={t('ws.f37.k_ro_s')} testid="f37-k-ro" />
          <Kpi label={t('ws.f37.k_del')} value={String(down.deleted)} sub={t('ws.f37.k_del_s')} testid="f37-k-del" />
        </div>
        <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f37.down_note')}</div>
      </Sec>
      <Sec title={t('ws.f37.sec_whatif')} right={<span className="c4-muted">{t('ws.f37.whatif_sub')}</span>} testid="f37-whatif">
        <div className="c10-filters">
          <label className="c4-muted" {...tipProps('ws.f37.tip_wi_n', 'F37:whatif')}>{t('ws.f37.wi_n')} <input type="number" min="0" max="100000" value={wiN} onChange={(e: any) => setWiN(e.target.value)} style={{ width: 72 }} data-testid="f37-wi-n" /></label>
          <span className="c4-muted" {...tipProps('ws.f37.tip_wi_cap', 'F37:whatif')}>{t('ws.f37.wi_cap')}</span>
          <Radio value={wiCap} onChange={setWiCap} options={CAPS.map((c: any) => ({ v: c.v, label: c.label.startsWith('ws.') ? t(c.label) : c.label }))} testid="f37-wi-cap" />
        </div>
        <div className="c4-kpis" style={{ marginTop: 8 }}>
          <Kpi label={t('ws.f37.wi_cap')} value={wi.editable ? t('ws.f37.wi_editable') : t('ws.f37.wi_readonly')} sub={wi.cap == null ? t('ws.f37.wi_t_none') : wi.editable ? t('ws.f37.wi_t_ok', { n: wi.activities, c: wi.cap }) : t('ws.f37.wi_t_ro', { n: wi.activities, c: wi.cap, o: wi.over, f: wi.firstBlocked })} testid="f37-wi-result" />
        </div>
        <div className="c10-note" style={{ marginTop: 8 }} data-testid="f37-wi-note">{t('ws.f37.wi_nobuilt')}</div>
      </Sec>
    </>
  );

  const Refusals = () => (
    <>
      <Sec title={t('ws.f37.sec_dry')} right={<span className="c4-muted">{t('ws.f37.dry_sub')}</span>} testid="f37-dry">
        <div className="c10-filters">
          <label className="c4-muted" {...tipProps('ws.f37.tip_dry_id', 'F37:dry')}>{t('ws.f37.dry_id')} <input type="text" value={code} onChange={(e: any) => setCode(e.target.value)} style={{ width: 120 }} data-testid="f37-dry-code" /></label>
          <Btn kind="primary" onClick={runDry} tip="ws.f37.tip_dry" testid="f37-dry-btn">{t('ws.f37.dry_btn')}</Btn>
        </div>
        {dry ? <div className={'c10-note ' + (dry.allow ? 'c10-ok' : 'c10-no')} style={{ marginTop: 8 }} data-testid="f37-dry-result">{dry.allow ? t('ws.f37.dry_ok', { m: dry.message }) : t('ws.f37.dry_no', { c: dry.code, h: dry.http, m: dry.message })}</div> : null}
      </Sec>
      <Sec title={t('ws.f37.sec_codes')} right={<span className="c4-muted">{t('ws.f37.codes_sub')}</span>} testid="f37-codes">
        <div className="c10-tbl-wrap"><table className="c4-tbl" data-testid="f37-code-table">
          <thead><tr><th>{t('ws.f37.th_code')}</th><th>{t('ws.f37.th_http')}</th><th>{t('ws.f37.th_meaning')}</th></tr></thead>
          <tbody>{ERROR_CODES.map((c: any) => (
            <tr key={c} data-testid={'f37-code-' + c}><td><code>entitlement_{c}</code></td><td>{httpFor(c)}</td><td>{t('ws.f37.ec_' + c)}</td></tr>))}</tbody>
        </table></div>
      </Sec>
      <Sec title={t('ws.f37.sec_audit')} right={<span className="c4-muted">{t('ws.f37.audit_sub')}</span>} testid="f37-audit">
        {audit.length === 0 ? <div className="c10-note" data-testid="f37-audit-none">{t('ws.f37.audit_none')}</div> : (
          <div className="c10-tbl-wrap"><table className="c4-tbl" data-testid="f37-audit-table">
            <thead><tr><th>{t('ws.f37.th_when')}</th><th>{t('ws.f37.th_user')}</th><th>{t('ws.f37.th_action')}</th><th>{t('ws.f37.th_subject')}</th><th>{t('ws.f37.th_msg')}</th></tr></thead>
            <tbody>{audit.map((r: any, i?: any) => (<tr key={i} data-testid="f37-audit-row"><td>{fmtDmyHm(Date.parse(r.at) || 0)}</td><td>{r.user}</td><td>{r.action}</td><td>{r.subject}</td><td style={{ fontSize: 12 }}>{r.message}</td></tr>))}</tbody>
          </table></div>)}
      </Sec>
    </>
  );

  const Viewer = () => (
    <>
      <Sec title={t('ws.f37.sec_viewer')} right={<span className="c4-muted">{t('ws.f37.viewer_sub')}</span>} testid="f37-viewer">
        <div className="c10-filters" data-testid="f37-viewer-caps">
          {VIEWER.allowed.map((a: any) => <Chip key={a} kind="good" testid={'f37-v-' + a}>✓ {t('ws.f37.v_' + a)}</Chip>)}
          {VIEWER.refused.map((r: any) => <Chip key={r.id} kind="bad" testid={'f37-v-' + r.id}>✕ {t('ws.f37.v_' + r.id)} {r.http}</Chip>)}
        </div>
        <div className="c4-muted" style={{ marginTop: 6 }} data-testid="f37-role">{t('ws.f37.your_role', { r: api.role() })}</div>
        <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f37.v_note')}</div>
      </Sec>
      <Sec title={t('ws.f37.sec_edsel')} right={<span className="c4-muted">{t('ws.f37.edsel_sub')}</span>} testid="f37-edsel">
        <div className="c10-filters">
          <label className="c4-muted" {...tipProps('ws.f37.tip_ed_edition', 'F37:edition')}>{t('ws.f37.edsel_edition')}{' '}
            <select value={ed.edition} onChange={(e: any) => setEdition({ edition: e.target.value })} data-testid="f37-edsel-edition">
              {EDS.map((e: any) => <option key={e} value={e}>{t('ws.f37.edsel_' + e)}</option>)}
            </select></label>
          {ed.edition === 'free' ? <label className="c4-muted" {...tipProps('ws.f37.tip_ed_cap', 'F37:edition')}>{t('ws.f37.edsel_cap')}{' '}
            <input type="number" min="1" max="100000" value={ed.cap} onChange={(e: any) => setEdition({ cap: e.target.value })} style={{ width: 80 }} data-testid="f37-edsel-cap" /></label> : null}
          {ed.edition === 'free' ? <label className="c4-muted" {...tipProps('ws.f37.tip_ed_ms', 'F37:edition')}>
            <input type="checkbox" checked={ed.countMilestones} onChange={(e: any) => setEdition({ countMilestones: e.target.checked })} aria-describedby="f37-edsel-ms-help" data-testid="f37-edsel-ms" /> {t('ws.f37.edsel_ms')}</label> : null}
          {ed.edition === 'viewer' ? <label className="c4-muted" {...tipProps('ws.f37.tip_ed_progress', 'F37:edition')}>
            <input type="checkbox" checked={ed.progressEntry} onChange={(e: any) => setEdition({ progressEntry: e.target.checked })} data-testid="f37-edsel-progress" /> {t('ws.f37.edsel_progress')}</label> : null}
        </div>
        {ed.edition === 'free' ? <div className="c4-muted" style={{ marginTop: 6 }} id="f37-edsel-ms-help" data-testid="f37-edsel-ms-help">{t(ed.countMilestones ? 'ws.f37.edsel_ms_on' : 'ws.f37.edsel_ms_off')} {t('ws.f37.edsel_ms_rec')}</div> : null}
        <div className="c4-muted" style={{ marginTop: 6 }} data-testid="f37-edsel-flags">{t('ws.f37.edsel_on', { f: EDITION_MATRIX.filter((r: any) => featureOn(ed, r.id)).map((r: any) => t('ws.f37.e_' + r.id)).join(' · ') })}</div>
        {editionHeld(globalThis.localStorage) ? <div className="c10-note" role="alert" style={{ marginTop: 8 }} data-testid="f37-ed-held">{'⚠ '}{t('ws.ed.err_storage')}</div> : null}
        <div className="c10-note" style={{ marginTop: 8 }}>{t('ws.f37.edsel_note')}</div>
      </Sec>
      <Sec title={t('ws.f37.sec_ed')} right={<span className="c4-muted">{t('ws.f37.ed_sub')}</span>} testid="f37-editions">
        <div className="c10-tbl-wrap"><table className="c4-tbl" data-testid="f37-edition-table">
          <thead><tr><th>{t('ws.f37.th_cap')}</th>{EDITIONS.map((e: any) => <th key={e}>{t('ws.f37.ed_' + e)}</th>)}</tr></thead>
          <tbody>{EDITION_MATRIX.map((r: any) => (
            <tr key={r.id} data-testid={'f37-ed-' + r.id}><td>{t('ws.f37.e_' + r.id)}</td>{r.flags.map((f: any, i?: any) => <td key={i}><Mark on={f} /></td>)}</tr>))}</tbody>
        </table></div>
        <div className="c10-note" style={{ marginTop: 8 }} data-testid="f37-ed-note">{t('ws.f37.ed_note')}</div>
      </Sec>
    </>
  );

  const body = { plans: Plans, downgrade: Downgrade, refusals: Refusals, viewer: Viewer }[tab];
  return (
    <div className="c4" data-testid="f37" {...winTip('F37')} onContextMenu={onCtx(api)}>
      <div className="c4-head"><span className="c4-title">{t('ws.f37.title')}</span><span className="c4-sub">{t('ws.f37.sub')}</span></div>
      <div className="c4-body">
        <Tabs value={tab} onChange={setTab} tabs={['plans', 'downgrade', 'refusals', 'viewer'].map((v: any) => ({ v, label: t('ws.f37.tab_' + v) }))} />
        {(body as any)()}
      </div>
    </div>
  );
}
