// F75 Portfolio: the Projects Gantt (one bar per project, milestone markers, a second table view), the PBS hierarchy of any depth, cross-project links, priorities and
// shared levelling, the aggregate dashboard (failed reads keep a row, every figure cites its version and data date), the report (CSV, print page) and the portfolio
// commands, which only report: a member project is READ here and never changed. The programme lives in ext.F75; every figure is recomputed from the members on each render.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { demoLoader, demoProgramme } from '../logic/portfolioDemo.ts';
import * as PF from '../logic/portfolio.js';
import F75Pbs from './F75Pbs.tsx';
import { PortfolioProps, ResourceAssignments, TreeDiagram } from './F75Props.tsx';
import GroupWork from './F75Group.tsx';
import * as PP from '../logic/portfolioProps.ts';
import { getSession } from '../logic/loginGate.ts';
import { canEditNow } from '../logic/appOps.js';
import { useT, useRev, useTips, Chip, Btn, Sec, Tabs, Kpi, Check, Row, Lab, download, copyText } from './c11kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const TABS = ['gantt', 'pbs', 'tree', 'links', 'dash', 'report', 'commands', 'props', 'resources', 'diagram'];
const HWD_TABS = { props: 'pf_tab_props', resources: 'pf_tab_resources', diagram: 'pf_tab_diagram' }; // Wave D tabs (strings ws.hwd.*)
const HC = { good: '#3C8B5A', warn: '#C98B1E', bad: '#B5432F' };
const fmt = (n: any) => Math.round(n).toLocaleString('en-US');
const cite = (c: any) => c.version + ', ' + c.dataDate;

export default function F75Window({ api, props }: WinWindowProps) {
  const t = useT(api); useRev(api);
  const root = React.useRef<any>(null);
  const E = api.engine(), project = api.project(), ext = api.ext('F75') || {}, prog = ext.prog || null;
  const [tab, setTab] = React.useState(props && TABS.includes(props.tab) ? props.tab : 'gantt'); // E-07: the Spider tree opens a tab directly
  const [table, setTable] = React.useState(false);
  const [sel, setSel] = React.useState('');
  const [msg, setMsg] = React.useState<any>(null);
  const [form, setForm] = React.useState({ node: '', parent: '', from: '', fromAct: '', to: '', toAct: '', type: 'FS', lag: '0' });
  const [cons, setCons] = React.useState<any>(null);
  const [retry, setRetry] = React.useState(0);
  const [kind, setKind] = React.useState('scheduled');
  const [rsv, setRsv] = React.useState({ pool: '', member: '', units: '1' });
  const [psel, setPsel] = React.useState<any[]>([]); // projects ticked in the properties tab

  const save = (p: any, label?: any) => { api.setExt('F75', { ...(api.ext('F75') || {}), prog: p }, label); setMsg({ ok: true, text: label }); };
  const res = (r: any, label?: any) => { if (!r.ok) { setMsg({ ok: false, text: r.error }); return false; } save(r.prog, label); return true; };
  const sources = prog && prog.sources;
  const loader = React.useMemo(() => { const dl = demoLoader(E), base = (spec: any) => (spec.src === 'open' ? { ...api.app.project, startDate: (api as any)!.app.state.startDate } : dl(spec)); return PP.fileLoader(E, { sources }, base); }, [E, api, sources]); // eslint-disable-line react-hooks/exhaustive-deps
  const sig = prog ? JSON.stringify(prog.members) : '';
  const facts = React.useMemo(() => (prog ? Object.fromEntries(prog.members.map((m: any) => [m.id, PF.readMember(E, m, loader)])) : {}), [sig, E, loader, project, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = prog ? PF.planDates(prog, facts) : null;
  const g = React.useMemo(() => (prog ? PF.ganttRows(prog, facts) : []), [prog, facts]);
  const dash = prog ? PF.dashboard(prog, facts) : null;
  const rrows = React.useMemo(() => (prog ? PF.reportRows(prog, facts) : []), [prog, facts]);
  const lrows = prog ? PF.linkRows(prog, facts) : [], pools = prog ? PF.poolTable(prog, facts) : [], psum = prog ? PF.programmeScore(prog, facts) : null;
  const fin = React.useMemo(() => (prog && tab === 'report' ? PP.memberFinance(E, prog, loader) : {}), [prog, tab, E, loader, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const reg = prog && tab === 'report' ? PP.registerRows(rrows, fin, prog) : null;
  const scoreTxt = (r: any) => (r.score != null ? r.score.toFixed(1) + ' ' + r.level : '-');

  const loadDemo = () => save(demoProgramme(), t('f75_l_demo'));
  const create = () => save(PF.newProgramme(t('f75_new_name')), t('f75_l_create'));
  const addOpen = () => {
    if (prog.members.some((m: any) => m.src === 'open')) { setMsg({ ok: false, text: t('f75_open_in') }); return; }
    save({ ...prog, members: [...prog.members, { id: 'open', name: project!.name || 'Open project', src: 'open', version: 'Update 1', dataDate: null, start: (api as any)!.app.state.startDate, progress: 0, node: null }] }, t('f75_l_add'));
  };
  const openMember = (m: any) => {
    if (m.src === 'depot' || m.src === 'open') { api.goTab('gantt'); return; }
    api.toast(t('f75_open_other', { n: m.name })); api.goTab('projects');
  };
  const spec = React.useMemo(() => ({
    ctx: { '': ['copycsv'], f75_row: ['openproj', 'projprops', 'exportxer', 'rmproj', 'copyname'], f75_pm: ['openproj', 'projprops', 'exportxer', 'rmproj', 'copyname'], f75_node: ['addchild', 'copyname'], f75_link: ['copyname', 'rmlink'], f75_tile: ['copycsv'] },
    act: { copycsv: () => copyText(api, prog ? PF.reportCsv(rrows) : ''), copyname: (el: any) => copyText(api, el.getAttribute('data-name') || el.innerText),
      openproj: (el: any) => { const m = prog && prog.members.find((x: any) => x.id === el.getAttribute('data-id')); if (m) openMember(m); },
      projprops: (el: any) => { setPsel([el.getAttribute('data-id')]); setTab('props'); },
      exportxer: (el: any) => { const m = prog && prog.members.find((x: any) => x.id === el.getAttribute('data-id')); if (m) try { download(api, m.id + '.xer', PP.memberXer(E, m, loader), 'text/plain'); } catch (e) { setMsg({ ok: false, text: (e as any).message }); } },
      rmproj: (el: any) => res({ ok: true, prog: PP.removeMember(prog, el.getAttribute('data-id')) }, api.t('ws.hwd.pf_l_remove')),
      addchild: (el: any) => { setForm((f: any) => ({ ...f, parent: el.getAttribute('data-id') })); setTab('tree'); },
      rmlink: (el: any) => res({ ok: true, prog: PF.removeLink(prog, el.getAttribute('data-id')) }, t('f75_l_unlink')) },
  }), [api, prog, rrows, E, loader]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctxMenu = useTips(root, api, spec);

  const acts = (id: any) => (facts[id] && facts[id].status === 'ok' ? Object.keys(facts[id].cpm.ES) : []);
  const mems = prog ? prog.members : [];
  const actName = (id: any) => { const [mi, ...r] = id.split('/'); return ((mems.find((m: any) => m.id === mi) || {}).name || mi) + ' ' + r.join('/'); };
  const fromM = form.from || (mems[0] || {}).id || '', toM = form.to || (mems[1] || mems[0] || {}).id || '';
  const fromA = form.fromAct || acts(fromM).slice(-1)[0] || '', toA = form.toAct || acts(toM)[0] || '';
  const addLink = () => { const r = PF.addLink(prog, { from: { member: fromM, activity: fromA }, to: { member: toM, activity: toA }, type: form.type, lag: parseInt(form.lag, 10) || 0, kind }, (facts as any)); res(r, t('f75_l_link')); };

  // ---- gantt geometry
  const okRows = g.filter((r: any) => r.status === 'ok');
  const lo = okRows.length ? Math.min(...okRows.map((r: any) => PF.dayNum(r.start))) : 0, hi = okRows.length ? Math.max(...okRows.map((r: any) => PF.dayNum(r.finish))) : 1, span = Math.max(1, hi - lo + 1);
  const W = 640, X = (iso: any) => 8 + ((PF.dayNum(iso) - lo) / span) * (W - 16);

  const cons1 = (label: any) => { const c = PF.consolidate(Object.values(facts)); setCons({ ...c, label }); if (label === 'new') { const snaps = [...((api.ext('F75') || {}).snaps || []), { at: new Date().toISOString(), ...c }]; api.setExt('F75', { ...(api.ext('F75') || {}), snaps }, t('f75_l_cons')); } };
  const printPdf = () => {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; document.body.appendChild(f);
    f.srcdoc = PF.reportHtml(prog, facts, { line: plan && plan.ok ? t('f75_line_plan') : '' });
    f.onload = () => { try { (f as any)!.contentWindow.focus(); (f as any)!.contentWindow.print(); } catch { /* none */ } setTimeout(() => f.remove(), 3000); };
  };

  // user table field 'Allow to open portfolio' (619-620): a signed-in user the table marks No sees no portfolio
  const sess = getSession(), me = sess && sess.userId != null ? (((api.ext('F74') || {}).org || {}).users || []).find((u: any) => u.id === sess.userId) : null;
  if (me && me.openPortfolio === false) return <div className="c11" data-testid="f75"><div className="c11-note" role="alert" data-testid="f75-noopen">{t('f75_noopen', { n: me.name })}</div></div>;
  return (
    <div className="c11" data-testid="f75" ref={root}>
      <div className="c11-head"><span className="c11-title">{t('f75_title')}</span><span className="c11-sub">{prog ? prog.name + ': ' + t('f75_sub_n', { n: dash!.members, r: dash!.read, f: dash!.failed }) : t('f75_sub')}</span><span className="c11-grow" />
        {prog ? <Chip kind="info" testid="f75-readonly">{t('f75_readonly')}</Chip> : null}</div>
      {!prog ? (
        <div className="c11-body"><Sec title={t('f75_none')} testid="f75-empty"><div className="c11-note">{t('f75_none_note')}</div>
          <Row><Btn kind="primary" onClick={loadDemo} testid="f75-demo">{t('f75_demo')}</Btn><Btn onClick={create} testid="f75-new">{t('f75_new')}</Btn></Row></Sec></div>) : (
        <>
          <Tabs tabs={TABS.map((id: any) => [id, id === 'pbs' ? api.t('ws.pbs.tab') : (HWD_TABS as any)[id] ? api.t('ws.hwd.' + (HWD_TABS as any)[id]) : t('f75_tab_' + id)])} value={tab} onChange={setTab} testid="f75-tab" />
          <div className="c11-body">
            {msg ? <Row><Chip kind={msg.ok ? 'good' : 'bad'} testid="f75-msg">{msg.text}</Chip></Row> : null}

            {tab === 'gantt' ? (
              <Sec title={t('f75_gantt')} testid="f75-gantt" right={<Row><Check checked={table} onChange={setTable} label={t('f75_table')} testid="f75-view-table" /><Btn onClick={addOpen} testid="f75-add-open">{t('f75_add_open')}</Btn></Row>}>
                {plan && !plan.ok ? <Chip kind="bad" testid="f75-loop">{(plan as any).error}</Chip> : null}
                {!table ? (
                  <div style={{ overflowX: 'auto' }}>
                    <svg width={W + 260} height={g.length * 30 + 24} role="img" aria-label={t('f75_gantt')} data-testid="f75-chart" style={{ fontSize: 11 }}>
                      <text x={8} y={12} fill="var(--dim)">{okRows.length ? PF.isoOf(lo) : ''}</text><text x={W - 8} y={12} textAnchor="end" fill="var(--dim)">{okRows.length ? PF.isoOf(hi) : ''}</text>
                      {g.map((r: any, i?: any) => {
                        const y = 20 + i * 30, m = prog.members.find((x: any) => x.id === r.id);
                        return (
                          <g key={r.id} data-testid={'f75-row-' + r.id} data-id={r.id} data-name={r.name} data-status={r.status} onClick={() => setSel(r.id)} style={{ cursor: 'pointer' }}>
                            <rect x={0} y={y - 4} width={W + 260} height={28} fill={sel === r.id ? '#E8F0E4' : 'transparent'} />
                            {r.status === 'ok' ? (
                              <>
                                {r.offset > 0 ? <rect x={X(r.ownStart)} y={y + 4} width={Math.max(3, X(r.ownFinish) - X(r.ownStart))} height={10} fill="none" stroke="#9AA39B" strokeDasharray="3 2" /> : null}
                                <rect x={X(r.start)} y={y + 2} width={Math.max(3, X(r.finish) - X(r.start))} height={14} rx={3} fill={(m && m.props && m.props.color) || (HC as any)[r.health]} opacity={0.85} data-testid={'f75-bar-' + r.id} data-start={r.start} data-finish={r.finish} />
                                <rect x={X(r.start)} y={y + 2} width={Math.max(0, (X(r.finish) - X(r.start)) * r.progress / 100)} height={14} rx={3} fill="var(--ink)" opacity={0.55} />
                                {r.milestones.map((ms: any) => <path key={ms.id} d={'M' + X(ms.date) + ' ' + (y - 1) + ' l4 4 l-4 4 l-4 -4 z'} fill="var(--ink)" data-testid={'f75-ms-' + r.id + '-' + ms.id}><title>{ms.id + ' ' + ms.name + ' ' + ms.date}</title></path>)}
                              </>) : <text x={8} y={y + 12} fill={HC.bad}>{t('f75_failed_row')}</text>}
                            <text x={W + 8} y={y + 8} fontWeight={600}>{r.name}{r.status === 'ok' && r.score != null ? <tspan fill={(HC as any)[r.health]} data-testid={'f75-score-' + r.id}>{'  ' + scoreTxt(r) + (r.trend != null ? ' (' + (r.trend > 0 ? '+' : '') + r.trend + ')' : '')}</tspan> : null}</text>
                            <text x={W + 8} y={y + 20} fill="#636363">{r.status === 'ok' ? r.start + ' - ' + r.finish + ' | ' + r.version + ' | ' + r.dataDate : r.error}</text>
                            <title>{m ? m.name : r.name}</title>
                          </g>);
                      })}
                    </svg>
                  </div>) : (
                  <table className="c11-tbl" data-testid="f75-gtable"><thead><tr><th>{t('f75_c_project')}</th><th>{t('f75_c_version')}</th><th>{t('f75_c_dd')}</th><th>{t('f75_c_start')}</th><th>{t('f75_c_finish')}</th><th>{t('f75_c_health')}</th><th>{t('f75_c_score')}</th><th>{t('f75_c_trend')}</th><th>{t('f75_c_slip')}</th><th>{t('f75_c_progress')}</th><th>{t('f75_c_rounds')}</th><th>{t('f75_c_risk')}</th><th>{t('f75_c_prio')}</th></tr></thead>
                    <tbody>{g.map((r: any) => (
                      <tr key={r.id} data-testid={'f75-trow-' + r.id} data-id={r.id} data-name={r.name}><td>{r.name}</td><td>{r.version || '-'}</td><td className="c11-mono">{r.dataDate || '-'}</td>
                        {r.status === 'ok' ? <><td className="c11-mono">{r.start}</td><td className="c11-mono">{r.finish}</td><td><Chip kind={r.health}>{t('f75_h_' + r.health)}</Chip></td><td className="c11-mono" data-testid={'f75-tscore-' + r.id}>{scoreTxt(r)}</td><td className="c11-mono">{r.trend == null ? '-' : (r.trend > 0 ? '+' : '') + r.trend}</td><td>{r.offset ? '+' + r.offset + ' d' : '0'}</td><td>{r.progress}%</td><td className="c11-mono">{r.rounds ? r.rounds[0] + ' / ' + r.rounds[1] : '-'}</td><td data-testid={'f75-trisk-' + r.id}>{r.topRisk ? r.topRisk.text : '-'}</td></>
                          : <td colSpan={8}><Chip kind="bad">{t('f75_failed_row')}</Chip> {r.error}</td>}<td>{r.priority || '-'}</td></tr>))}</tbody></table>)}
                <Row>{g.map((r: any) => <React.Fragment key={r.id}>{r.status === 'failed' ? <Btn onClick={() => setRetry((n: any) => n + 1)} testid={'f75-retry-' + r.id} data-id={r.id}>{t('f75_retry') + ' ' + r.name}</Btn> : null}<Btn onClick={() => openMember(prog.members.find((m: any) => m.id === r.id))} testid={'f75-open-' + r.id} data-id={r.id}>{(r.status === 'failed' ? t('f75_open_anyway') : t('f75_open')) + ' ' + r.name}</Btn></React.Fragment>)}</Row>
                <div className="c11-note">{t('f75_gantt_note')}</div>
              </Sec>) : null}

            {tab === 'pbs' ? <F75Pbs api={api} prog={prog} facts={facts} save={save} canEdit={canEditNow(api.app)} retry={() => setRetry((n: any) => n + 1)} onOpen={openMember} /> : null}

            {tab === 'tree' ? (
              <>
                <Sec title={t('f75_tree')} testid="f75-tree">
                  <table className="c11-tbl" data-testid="f75-tree-table"><thead><tr><th>{t('f75_c_pbs')}</th><th>{t('f75_c_status')}</th><th>{t('f75_c_version')}</th><th>{t('f75_c_cost')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                    <tbody>{PF.pbsRows(prog, facts).map((r: any) => (
                      <tr key={r.kind + r.id} data-testid={(r.kind === 'node' ? 'f75-node-' : 'f75-pm-') + r.id} data-id={r.id} data-name={r.name} data-depth={r.depth}>
                        <td style={{ paddingLeft: 8 + r.depth * 16 }}>{r.kind === 'node' ? <b>{r.name}</b> : r.name}</td>
                        {r.kind === 'node' ? <><td><Chip kind={r.roll.failed ? 'warn' : 'good'}>{t('f75_roll', { n: r.roll.members, f: r.roll.failed })}</Chip></td><td className="c11-mono">{r.roll.start ? r.roll.start + ' - ' + r.roll.finish : '-'}</td><td>{fmt(r.roll.cost)}</td>
                          <td><select value={(prog.pbs.find((n: any) => n.id === r.id) || {}).parent || ''} onChange={(e: any) => res(PF.moveNode(prog, r.id, e.target.value || null), t('f75_l_move'))} data-testid={'f75-move-' + r.id}><option value="">{t('f75_top')}</option>{prog.pbs.filter((n: any) => n.id !== r.id).map((n: any) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></td></>
                          : <><td><Chip kind={r.facts && r.facts.status === 'ok' ? 'good' : 'bad'}>{r.facts && r.facts.status === 'ok' ? t('f75_st_read') : t('f75_st_failed')}</Chip></td><td className="c11-mono">{(r.facts && r.facts.version) || '-'}</td><td>{r.facts && r.facts.status === 'ok' ? fmt(r.facts.cost) : '-'}</td>
                            <td><select value={r.node || ''} onChange={(e: any) => res(PF.assignMember(prog, r.id, e.target.value || null), t('f75_l_assign'))} data-testid={'f75-assign-' + r.id}><option value="">{t('f75_top')}</option>{prog.pbs.map((n: any) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></td></>}
                      </tr>))}</tbody></table>
                  <div className="c11-note">{t('f75_tree_note')}</div>
                </Sec>
                <Sec title={t('f75_add_node')} testid="f75-addnode">
                  <Row><Lab label={t('f75_c_name')}><input type="text" value={form.node} onChange={(e: any) => setForm({ ...form, node: e.target.value })} data-testid="f75-node-name" /></Lab>
                    <Lab label={t('f75_parent')}><select value={form.parent} onChange={(e: any) => setForm({ ...form, parent: e.target.value })} data-testid="f75-node-parent"><option value="">{t('f75_top')}</option>{prog.pbs.map((n: any) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></Lab>
                    <Btn kind="primary" onClick={() => { if (res(PF.addNode(prog, { id: 'n' + (prog.pbs.length + 1) + '_' + (form.node || '').toLowerCase().replace(/[^a-z0-9]+/g, ''), name: form.node, parent: form.parent || null }), t('f75_l_node'))) setForm({ ...form, node: '' }); }} testid="f75-node-add">{t('f75_add')}</Btn></Row>
                </Sec>
              </>) : null}

            {tab === 'links' ? (
              <>
                <Sec title={t('f75_links')} testid="f75-links">
                  <table className="c11-tbl" data-testid="f75-link-table"><thead><tr><th>{t('f75_c_from')}</th><th>{t('f75_c_type')}</th><th>{t('f75_c_to')}</th><th>{t('f75_c_lag')}</th><th>{t('f75_c_kind')}</th><th>{t('f75_c_tf')}</th><th>{t('f75_c_effect')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                    <tbody>{prog.links.map((l: any, li?: any) => { const d = plan && plan.ok ? plan.dates[l.to.member] : null, lr = lrows[li] || {}; return (
                      <tr key={l.id} data-testid={'f75-link-' + l.id} data-id={l.id} data-name={l.from.member + '.' + l.from.activity + ' ' + l.type + ' ' + l.to.member + '.' + l.to.activity}>
                        <td>{l.from.member}.{l.from.activity}</td><td>{l.type}</td><td>{l.to.member}.{l.to.activity}</td><td>{l.lag}</td><td><select value={l.kind || 'scheduled'} onChange={(e: any) => res(PF.setLinkKind(prog, l.id, e.target.value), t('f75_l_kind'))} data-testid={'f75-kind-' + l.id}><option value="scheduled">{t('f75_k_scheduled')}</option><option value="carried">{t('f75_k_carried')}</option></select></td><td className="c11-mono" data-testid={'f75-tf-' + l.id}>{lr.tf == null ? '-' : lr.tf}{lr.drives ? ' *' : ''}</td><td className="c11-mono">{d ? '+' + d.offset + ' d (' + d.start + ')' : '-'}</td>
                        <td><Btn onClick={() => res({ ok: true, prog: PF.removeLink(prog, l.id) }, t('f75_l_unlink'))} testid={'f75-unlink-' + l.id}>{t('f75_remove')}</Btn></td></tr>); })}</tbody></table>
                  {!prog.links.length ? <div className="c11-note" data-testid="f75-no-links">{t('f75_no_links')}</div> : null}
                  <Row><Lab label={t('f75_c_from')}><select value={fromM} onChange={(e: any) => setForm({ ...form, from: e.target.value, fromAct: '' })} data-testid="f75-lk-from">{mems.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Lab>
                    <Lab label={t('f75_activity')}><select value={fromA} onChange={(e: any) => setForm({ ...form, fromAct: e.target.value })} data-testid="f75-lk-from-act">{acts(fromM).map((a: any) => <option key={a} value={a}>{a}</option>)}</select></Lab>
                    <Lab label={t('f75_c_type')}><select value={form.type} onChange={(e: any) => setForm({ ...form, type: e.target.value })} data-testid="f75-lk-type">{['FS', 'SS', 'FF', 'SF'].map((x: any) => <option key={x} value={x}>{x}</option>)}</select></Lab>
                    <Lab label={t('f75_c_to')}><select value={toM} onChange={(e: any) => setForm({ ...form, to: e.target.value, toAct: '' })} data-testid="f75-lk-to">{mems.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Lab>
                    <Lab label={t('f75_activity')}><select value={toA} onChange={(e: any) => setForm({ ...form, toAct: e.target.value })} data-testid="f75-lk-to-act">{acts(toM).map((a: any) => <option key={a} value={a}>{a}</option>)}</select></Lab>
                    <Lab label={t('f75_c_kind')}><select value={kind} onChange={(e: any) => setKind(e.target.value)} data-testid="f75-lk-kind"><option value="scheduled">{t('f75_k_scheduled')}</option><option value="carried">{t('f75_k_carried')}</option></select></Lab>
                    <Lab label={t('f75_c_lag')}><input type="number" value={form.lag} onChange={(e: any) => setForm({ ...form, lag: e.target.value })} style={{ width: 64 }} data-testid="f75-lk-lag" /></Lab>
                    <Btn kind="primary" onClick={addLink} testid="f75-lk-add">{t('f75_add')}</Btn></Row>
                  <div className="c11-note">{t('f75_links_note')}</div>
                </Sec>
                <Sec title={t('f75_prio')} testid="f75-prio">
                  <Row>{PF.ranked(prog).map((m: any) => <Lab key={m.id} label={m.name}><input type="number" min="1" value={prog.priority[m.id] || ''} onChange={(e: any) => save(PF.setPriority(prog, m.id, parseInt(e.target.value, 10) || 1), t('f75_l_prio'))} style={{ width: 64 }} data-testid={'f75-prio-' + m.id} /></Lab>)}</Row>
                  <Row><Check checked={prog.sharedLevelling} onChange={(v: any) => save({ ...prog, sharedLevelling: v }, t('f75_l_shared'))} label={t('f75_shared')} testid="f75-shared" /></Row>
                  {prog.sharedLevelling ? (
                    <Row><Check checked={prog.levelMode === 'activity'} onChange={(v: any) => save({ ...prog, levelMode: v ? 'activity' : undefined }, t('f75_l_mode'))} label={t('f75_activity_mode')} testid="f75-activity-mode" />
                      {prog.levelMode === 'activity' ? <>
                        <Check checked={!!prog.sharedMaterials} onChange={(v: any) => save({ ...prog, sharedMaterials: v }, t('f75_l_sharemat'))} label={t('f75_share_mat')} testid="f75-share-mat" />
                        <Check checked={!!prog.sharedFinancing} onChange={(v: any) => save({ ...prog, sharedFinancing: v }, t('f75_l_sharefin'))} label={t('f75_share_fin')} testid="f75-share-fin" /></> : null}</Row>) : null}
                  {prog.sharedLevelling && plan && (plan as any).shared && (plan as any).shared.activityError ? <div><Chip kind="bad" testid="f75-act-error">{t('f75_act_error', { e: (plan as any).shared.activityError })}</Chip></div> : null}
                  {prog.sharedLevelling && plan && (plan as any).shared && (plan as any).shared.fit ? (
                    <ul className="c11-list" data-testid="f75-fit">
                      {(plan as any).shared.fit.delays.map((d: any) => <li key={d.act} data-testid={'f75-fit-' + d.act}>{t('f75_fit_delay', { a: actName(d.act), f: d.from, t: d.to })}</li>)}
                      {(plan as any).shared.fit.unresolved.map((u: any, i?: any) => <li key={'u' + i} data-testid="f75-fit-open"><Chip kind="bad">{t('f75_fit_open', { t: u.text, r: u.reason })}</Chip></li>)}
                      {(plan as any).shared.fit.incomplete ? <li><Chip kind="bad">{t('f75_fit_cut')}</Chip></li> : null}</ul>) : null}
                  {prog.sharedLevelling && plan && (plan as any).shared ? (
                    <div data-testid="f75-shared-res"><Chip kind={(plan as any).shared.over ? 'bad' : 'good'} testid="f75-shared-over">{t('f75_over', { n: (plan as any).shared.over })}</Chip>
                      <ul className="c11-list">{(plan as any).shared.placements.map((p: any) => <li key={p.member} data-testid={'f75-place-' + p.member} data-offset={p.offset} data-delay={p.delay}>{(prog.members.find((m: any) => m.id === p.member) || {}).name}: +{p.offset} d{p.delay ? ' (' + t('f75_waits', { n: p.delay }) + ')' : ''}{p.selfOver ? ' - ' + t('f75_self_over') : ''}</li>)}</ul></div>) : null}
                  <table className="c11-tbl" data-testid="f75-pool-table"><thead><tr><th>{t('f75_c_pool')}</th><th>{t('f75_c_cap')}</th><th>{t('f75_c_reserve')}</th>{prog.members.map((m: any) => <th key={m.id}>{m.name}</th>)}<th>{t('f75_c_result')}</th></tr></thead>
                    <tbody>{pools.map((q: any) => (
                      <tr key={q.pool} data-testid={'f75-pool-' + q.pool} data-over={q.over}><td>{q.pool}</td><td>{q.cap}</td>
                        <td data-testid={'f75-reserve-' + q.pool}>{q.reserve ? q.reserve.units + ' ' + t('f75_held_for', { n: (prog.members.find((m: any) => m.id === q.reserve.member) || {}).name }) : '-'}</td>
                        {prog.members.map((m: any) => <td key={m.id}>{q.peaks[m.id] == null ? '-' : q.peaks[m.id]}</td>)}
                        <td><Chip kind={q.over ? 'bad' : 'good'}>{q.over ? t('f75_over', { n: q.over }) : t('f75_pool_ok')}</Chip></td></tr>))}</tbody></table>
                  {pools.length ? (
                    <Row><Lab label={t('f75_c_pool')}><select value={rsv.pool || pools[0].pool} onChange={(e: any) => setRsv({ ...rsv, pool: e.target.value })} data-testid="f75-rsv-pool">{pools.map((q: any) => <option key={q.pool} value={q.pool}>{q.pool}</option>)}</select></Lab>
                      <Lab label={t('f75_c_held')}><select value={rsv.member || (mems[0] || {}).id || ''} onChange={(e: any) => setRsv({ ...rsv, member: e.target.value })} data-testid="f75-rsv-member">{mems.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Lab>
                      <Lab label={t('f75_c_units')}><input type="number" min="0" value={rsv.units} onChange={(e: any) => setRsv({ ...rsv, units: e.target.value })} style={{ width: 64 }} data-testid="f75-rsv-units" /></Lab>
                      <Btn kind="primary" onClick={() => res(PF.setReserve(prog, rsv.pool || pools[0].pool, rsv.member || (mems[0] || {}).id, rsv.units, facts), t('f75_l_reserve'))} testid="f75-rsv-set">{t('f75_set_reserve')}</Btn></Row>) : null}
                  <div className="c11-note">{t('f75_shared_note')}</div>
                  {prog.sharedLevelling && prog.levelMode === 'activity' ? <div className="c11-note" data-testid="f75-activity-note">{t('f75_activity_note')}</div> : null}
                </Sec>
              </>) : null}

            {tab === 'dash' ? (
              <>
                <Sec title={t('f75_dash')} testid="f75-dash">
                  <div className="c11-kpis">
                    <Kpi label={t('f75_cost')} value={fmt(dash!.cost.sum)} sub={t('f75_of_read', { r: dash!.read, m: dash!.members })} testid="f75-tile-cost" />
                    <Kpi label={t('f75_progress')} value={dash!.progress.value == null ? '-' : dash!.progress.value + '%'} sub={t('f75_weighted_' + dash!.progress.weighting)} testid="f75-tile-progress" />
                    <Kpi label={t('f75_overload')} value={fmt(dash!.overload.sum)} sub={dash!.overload.from.map((c: any) => c.value).join(' + ') + ', ' + t('f75_unlevelled')} testid="f75-tile-overload" />
                    <Kpi label={t('f75_latest')} value={dash!.latestFinish.date || '-'} sub={dash!.latestFinish.member} testid="f75-tile-latest" />
                    <Kpi label={t('f75_failed')} value={dash!.failed} sub={t('f75_failed_sub')} testid="f75-tile-failed" />
                    {Object.entries(dash!.load).map(([id, l]: any) => <Kpi key={id} label={t('f75_load', { r: l.name })} value={fmt(l.total)} sub={t('f75_unit_days')} testid={'f75-tile-load-' + id} />)}
                  </div>
                  <table className="c11-tbl" data-testid="f75-dash-table"><thead><tr><th>{t('f75_c_project')}</th><th>{t('f75_c_version')}</th><th>{t('f75_c_dd')}</th><th>{t('f75_c_cost')}</th><th>{t('f75_c_over')}</th><th>{t('f75_c_progress')}</th></tr></thead>
                    <tbody>{dash!.rows.map((r: any) => (
                      <tr key={r.id} data-testid={'f75-drow-' + r.id} data-status={r.status}><td>{r.name}</td><td>{r.version || '-'}</td><td className="c11-mono">{r.dataDate || '-'}</td>
                        {r.status === 'ok' ? <><td>{fmt(r.cost)}</td><td>{r.overloads}</td><td>{r.progress}%</td></> : <td colSpan={3}><Chip kind="bad">{t('f75_failed_row')}</Chip> {r.error}</td>}</tr>))}</tbody></table>
                  <div className="c11-note" data-testid="f75-cite">{t('f75_cite')}: {dash!.cost.from.map(cite).join('; ') || '-'}</div>
                </Sec>
              </>) : null}

            {tab === 'report' ? (
              <Sec title={t('f75_report')} testid="f75-report" right={<Row><Btn onClick={() => download(api, 'portfolio-report.csv', PF.reportCsv(rrows), 'text/csv')} testid="f75-csv">{t('f75_csv')}</Btn><Btn onClick={() => download(api, 'portfolio-register.xlsx', PP.registerXlsx(reg), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')} testid="f75-xlsx">{api.t('ws.hwd.pf_xlsx')}</Btn><Btn onClick={printPdf} testid="f75-pdf">{t('f75_pdf')}</Btn></Row>}>
                <div className="c11-kpis"><Kpi label={t('f75_finish')} value={(PF.consolidate(Object.values(facts)).finish) || '-'} testid="f75-rep-finish" /><Kpi label={t('f75_slip')} value={g.reduce((s: any, r?: any) => s + (r.offset || 0), 0) + ' d'} sub={t('f75_slip_sub')} testid="f75-rep-slip" />
                  <Kpi label={t('f75_next_ms')} value={(() => { const all = okRows.flatMap((r: any) => r.milestones.map((m: any) => ({ ...m, p: r.name }))).filter((m: any) => m.date >= (okRows[0] ? okRows[0].dataDate : '')).sort((a: any, b?: any) => a.date < b.date ? -1 : 1)[0]; return all ? all.date : '-'; })()} testid="f75-rep-ms" /></div>
                <table className="c11-tbl" data-testid="f75-rep-table"><thead><tr>{reg![0].map((h: any) => <th key={h}>{h}</th>)}</tr></thead>
                  <tbody>{reg!.slice(1).map((cells: any, i?: any) => <tr key={i} data-testid={'f75-rep-' + i}>{cells.map((v: any, j?: any) => <td key={j} data-testid={j === 17 ? 'f75-rep-npv-' + i : j === 18 ? 'f75-rep-irr-' + i : undefined}>{j === 13 && v !== '' ? fmt(v) : v}</td>)}</tr>)}
                  </tbody></table>
                <div className="c11-note" data-testid="f75-rep-prog">{t('f75_prog_line', { s: psum!.score == null ? '-' : psum!.score.toFixed(1) + ' ' + psum!.level, r: psum!.rounds ? psum!.rounds[0] + ' / ' + psum!.rounds[1] : '-', n: psum!.read, f: psum!.failed })}</div>
                <div className="c11-note">{t('f75_report_note')}</div>
                <div className="c11-note" data-testid="f75-rep-fin-note">{api.t('ws.hwd.pf_fin_note', { r: PP.portfolioProps(prog).rate })}</div>
              </Sec>) : null}

            {tab === 'props' ? <PortfolioProps api={api} E={E} prog={prog} facts={facts} loader={loader} save={save} res={res} psel={psel} setPsel={setPsel} canEdit={canEditNow(api.app)} /> : null}
            {tab === 'resources' ? <ResourceAssignments api={api} prog={prog} facts={facts} /> : null}
            {tab === 'diagram' ? <TreeDiagram api={api} prog={prog} facts={facts} /> : null}

            {tab === 'commands' ? (
              <Sec title={t('f75_commands')} testid="f75-commands">
                <div className="c11-note">{t('f75_cmd_note')}</div>
                <Row><Btn onClick={create} testid="f75-cmd-create">{t('f75_cmd_create')}</Btn><Btn onClick={() => cons1('current')} testid="f75-cmd-cons">{t('f75_cmd_cons')}</Btn><Btn onClick={() => cons1('new')} testid="f75-cmd-cons-new">{t('f75_cmd_cons_new')}</Btn></Row>
                {cons ? <Chip kind="info" testid="f75-cons-res">{t('f75_cons_res', { f: cons.finish || '-', d: cons.makespan || 0, c: fmt(cons.cost), m: cons.members, x: cons.failed })}</Chip> : null}
                {((ext.snaps) || []).length ? <div className="c11-note" data-testid="f75-snaps">{t('f75_snaps', { n: ext.snaps.length })}</div> : null}
              </Sec>) : null}
            {tab === 'commands' ? <GroupWork api={api} E={E} prog={prog} project={project} save={save} res={res} canEdit={canEditNow(api.app)} /> : null}
          </div>
        </>)}
      {ctxMenu}
    </div>
  );
}
