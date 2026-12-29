// F85 Health checks (PlanLab parity: HCK-002..008). The findings of the ACTIVE metric set grouped by severity, each naming its activities
// (click selects the row everywhere); the additional checks; progress against the baseline and change against another version; the review
// (expected or real, with a change set of fixes, and the connected model's wording of each flag on request); the organisation's own checks; the same set run on every version of the project; the
// assurance report as Word or PDF. Pure logic: workspace/logic/healthView.js over analysis/quality and agent/dcma.js.
import React from 'react';
import { useAppRev, Btn, Chip, Sec, Tabs, Kpi, showInGantt, downloadBytes, printHtml, useVersionList } from './c08kit.tsx';
import { bus, useBus } from '../components/useBus.js';
import * as H from '../logic/healthView.js';
import { runHealth, dcmaHealthScore, schemeLabel } from '../../agent/dcma.js';
import { addTenantCheck, removeTenantCheck, tenantChecks, emptyTenantLib, reviewFlags, explainFlags, flagKey, runChecksAll } from '../../analysis/quality/customChecks.ts';
import { applyEdits } from '../../agent/agent.js';
import { build } from '../logic/reportFormats.js';
import { addStrings } from '../../i18n/index.js';
import pl3c from '../../i18n/ws/pl3c.json' with { type: 'json' };
import p6Wave3a from '../../i18n/ws/p6Wave3a.json' with { type: 'json' };
import { auditOrg } from '../../projects/auditLog.ts';
import { orgRequest, collabClient } from '../logic/collab.js';
import type { WinApi, WinWindowProps } from './winApi.ts';
addStrings(pl3c);
addStrings(p6Wave3a);

const KIND = { fail: 'bad', warn: 'warn', pass: 'good', none: 'na' };
const readLib = () => { try { return JSON.parse((localStorage as any).getItem(H.TENANT_KEY)) || emptyTenantLib(); } catch { return emptyTenantLib(); } };
const BLANK = { code: '', name: '', filter: '', denominator: 'incomplete AND normal', pass: '5', warn: '10' };

export default function F85Window({ api, props }: WinWindowProps) {
  const t = api.t, app = api.app, project = api.project();
  // HCK-003: signed in, the organisation is the account's and its checks live on the server (record setting/checks.tenant); signed out, in this browser
  const client = React.useMemo(() => (props && props.client) || (auditOrg() != null ? collabClient(orgRequest(), auditOrg()) : null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const org = (props && props.org) || (client ? String(auditOrg()) : 'local'), base = React.useRef(''), [own, setOwn] = React.useState('');
  // what another member saved is checked like a check typed here: an invalid definition is dropped, another organisation's key is not read
  const fromServer = (remote: any) => tenantChecks(remote, org).reduce((l: any, d?: any) => (addTenantCheck(l, org, d) as any).lib || l, emptyTenantLib());
  React.useEffect(() => { if (client) client.loadChecks().then((r: any) => { if (!r.ok) return setOwn(api.t('ws.pl3c.chk_fail', { e: r.error })); base.current = r.base; if (r.lib) setLib(fromServer(r.lib)); }); }, [client]); // eslint-disable-line react-hooks/exhaustive-deps
  useAppRev(api);
  const { vers, active } = useVersionList(api);
  const [tab, setTab] = React.useState((props && props.tab) || 'find');
  const [lib, setLib] = React.useState(() => (props && props.lib) || readLib());
  const [form, setForm] = React.useState(BLANK);
  const [errs, setErrs] = React.useState<any[]>([]);
  const [refId, setRefId] = React.useState('');
  const [all, setAll] = React.useState<any>(null);
  const [msg, setMsg] = React.useState('');
  const cpm = api.cpm(), solved = !!(cpm && cpm.ok); // = app.cpmForView(): the CPM the Validation tab scores (Spider / P6 profile included, AUD2-C9)
  const scheme = H.activeScheme(project, lib, org);
  const findings = solved ? runHealth(project, cpm, scheme, app.healthOpts()) : [], groups = H.severityGroups(findings.filter((f: any) => f.group !== 'extras')), extras = findings.filter((f: any) => f.group === 'extras'), score = dcmaHealthScore(findings);
  const items = (props && props.items) || vers;
  const runAll = () => setAll(runChecksAll(items.map((v: any) => ({ key: v.id, name: v.label, project: v.project })), scheme));
  // HCK-008: the Checks button of the project page (F05) opens this tab and runs the set at once
  React.useEffect(() => { if (props && props.run && items.length && !all) runAll(); }, [items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = items.filter((v: any) => !active || v.id !== active.cutoff.id), ref = others.find((v: any) => String(v.id) === refId) || others[others.length - 1] || null;
  const [activeFilter, setActiveFilter] = useBus('filter', null);
  const filterOffenders = (label: any, list?: any) => {
    if (!list || !list.length) return;
    const def = { name: label, sel: { mode: 'only', ids: [...list] } };
    setActiveFilter({ ids: [...list], links: null, chips: [{ id: 'f85', label: label + ' · ' + list.length }], def, label });
    bus.set('filterDef', def);
    showInGantt(api, list);
  };
  const ids = (list: any, max: any = 14, checkLabel: any = '', checkCode: any = '') => (
    <span>
      {list.slice(0, max).map((id: any) => <button key={id} type="button" className="c4-chip" data-testid={'f85-id-' + id} onClick={() => api.select([id])}>{id}</button>)}
      {list.length > max ? <Chip>{'+' + (list.length - max)}</Chip> : null}
      {list.length ? <Btn onClick={() => showInGantt(api, list)}>{t('ws.pl2s.h_show')}</Btn> : null}
      {list.length ? <Btn onClick={() => filterOffenders(checkLabel || 'Health check', list)} data-feature="PXO55" data-testid={checkCode ? 'f85-filter-' + checkCode : 'f85-filter-row'}>{t('ws.p6w3a.f85_filter_gantt', { n: list.length })}</Btn> : null}
    </span>
  );
  const res = (r: any) => <Chip kind={(KIND as any)[r] || 'na'}>{t('ws.pl2s.sev_' + (H.SEVERITIES.includes(r) ? r : 'none'))}</Chip>;
  const saveLib = async (next: any) => {
    const prev = lib; setLib(next); setOwn('');
    if (!client) { try { localStorage.setItem(H.TENANT_KEY, JSON.stringify(next)); } catch { /* kept for this session only */ } return; }
    const r = await client.saveChecks(next, base.current);
    if (r.ok) base.current = r.base;
    else if (r.current) { base.current = r.current.base; setLib(fromServer(r.current.lib)); setOwn(t('ws.pl3c.chk_conflict')); }
    else { setLib(prev); setOwn(t('ws.pl3c.chk_fail', { e: r.error })); }
  };
  const addCheck = () => {
    const r = addTenantCheck(lib, org, { code: form.code.trim(), name: form.name.trim(), std: 'contract', scope: 'acts', filter: form.filter, denominator: form.denominator, direction: 'lower', bands: { pass: +form.pass / 100, warn: +form.warn / 100 }, unit: 'pct' });
    if ((r as any).errors) { setErrs((r as any).errors); return; }
    setErrs([]); setForm(BLANK); saveLib((r as any).lib);
  };
  const exportAs = (fmt: any) => {
    const f = build(H.assuranceReport(findings, { name: project!.name, scheme: schemeLabel(scheme), score: (score as any) }), fmt);
    if (f.bytes) downloadBytes(api, f.name, f.bytes, f.mime); else printHtml((f as any).html);
  };
  const [shareTo, setShareTo] = React.useState(''), [shareMsg, setShareMsg] = React.useState('');
  const shareIt = async () => {
    const to = shareTo.split(/[\s,;]+/).filter(Boolean);
    if (!to.length) return setShareMsg(t('ws.pl2s.h_share_none'));
    const rep = H.assuranceReport(findings, { name: project!.name, scheme: schemeLabel(scheme), score: (score as any) });
    const r = await client.shareReport(rep.title, (rep.subtitle || '') + ' · ' + groups.map((g: any) => t('ws.pl2s.sev_' + g.sev) + ' ' + g.findings.length).join(', '), to);
    setShareMsg(r.ok ? t(r.delivered ? 'ws.pl2s.h_share_ok' : 'ws.pl2s.h_share_logged', { n: r.sent }) : t('ws.pl2s.h_share_fail', { e: r.error }));
  };
  const field = (k: any, label?: any, w?: any) => <label style={{ display: 'grid', gap: 2, fontSize: 11 }}>{label}<input value={(form as any)[k]} style={{ width: w }} data-testid={'f85-in-' + k} onChange={(e: any) => setForm({ ...form, [k]: e.target.value })} /></label>;
  const rv = tab === 'review' && solved ? reviewFlags(project, cpm, scheme) : null;
  // HCK-006: the connected model words each flag on request; verdicts and the change set stay the rules' (explainFlags reads the text only)
  const mdl = app.modelChatOf ? app.modelChatOf() : null, [ex, setEx] = React.useState({ notes: {}, busy: false, msg: '' });
  const explain = async () => {
    setEx((e: any) => ({ ...e, busy: true, msg: t('ws.pl2s.x_busy', { model: mdl.name }) }));
    const r = await explainFlags(project, (rv as any), mdl.chat), n = Object.keys(r.notes).length;
    const bad = r.error || r.unreadable; // a batch that failed keeps the notes of the others: say both
    setEx((e: any) => ({ notes: { ...e.notes, ...r.notes }, busy: false, msg: [(n || !bad) && t('ws.pl2s.x_done', { n, m: rv!.flags.length, model: mdl.name }), r.error && t('ws.pl2s.x_fail', { e: r.error }), r.unreadable && t('ws.pl2s.x_unreadable'), r.capped && t('ws.pl2s.x_capped', { cap: r.capped })].filter(Boolean).join(' ') }));
  };
  const chg = tab === 'prog' && ref ? H.changeChecks({ label: ref.label, project: ref.project, startDate: ref.startDate || (app as any)!.state.startDate }, { label: t('ws.pl2s.h_open'), project, startDate: (app as any)!.state.startDate }) : null;

  return (
    <div data-testid="f85" data-screen="F85" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Kpi label={t('ws.pl2s.h_score')} value={score == null ? '—' : score} sub={schemeLabel(scheme)} testid="f85-score" />
        <span style={{ fontSize: 11, color: 'var(--muted)' }} data-testid="f85-method">{t('ws.pl2s.h_method')}</span>
        {groups.map((g: any) => <Chip key={g.sev} kind={(KIND as any)[g.sev]} testid={'f85-n-' + g.sev}>{t('ws.pl2s.sev_' + g.sev) + ' ' + g.findings.length}</Chip>)}
        {activeFilter && activeFilter.chips && activeFilter.chips.some((c: any) => c.id === 'f85') ? <Btn onClick={() => { setActiveFilter(null); bus.set('filterDef', null); }} data-testid="f85-clear-filter" data-feature="PXO55">{t('ws.p6w3a.f85_clear_filter')}</Btn> : null}
        <Btn onClick={() => exportAs('docx')} disabled={!solved} data-testid="f85-docx">{t('ws.pl2s.h_docx')}</Btn>
        <Btn onClick={() => exportAs('pdf')} disabled={!solved} data-testid="f85-pdf">{t('ws.pl2s.h_pdf')}</Btn>
        {client ? (
          <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }} data-testid="f85-share">
            <input value={shareTo} onChange={(e: any) => setShareTo(e.target.value)} placeholder={t('ws.pl2s.h_share_ph')} aria-label={t('ws.pl2s.h_share_ph')} style={{ width: 200 }} data-testid="f85-share-to" />
            <Btn onClick={shareIt} disabled={!solved} data-testid="f85-share-go">{t('ws.pl2s.h_share')}</Btn>
            {shareMsg ? <span role="status" data-testid="f85-share-msg">{shareMsg}</span> : null}
          </span>
        ) : null}
      </div>
      {!solved ? <div role="alert" data-testid="f85-unsolved">{t('ws.pl2s.h_unsolved')}</div> : null}
      <Tabs value={tab} onChange={setTab} tabs={['find', 'extra', 'prog', 'review', 'own', 'all'].map((v: any) => ({ v, label: t('ws.pl2s.htab_' + v) }))} />

      {tab === 'find' ? groups.map((g: any) => (
        <Sec key={g.sev} title={t('ws.pl2s.sev_' + g.sev) + ' · ' + g.findings.length} testid={'f85-sev-' + g.sev}>
          <table className="c4-table"><tbody>
            {g.findings.map((f: any) => <tr key={f.id} data-testid={'f85-f-' + f.code}><td><b>{(f.no ? '#' + f.no + ' ' : '') + f.title}</b><div>{f.message}</div></td><td>{ids(f.ids || [], 14, f.title, f.code)}</td></tr>)}
          </tbody></table>
        </Sec>
      )) : null}
      {tab === 'find' && extras.length ? (
        <Sec title={t('ws.pl2s.h_extras') + ' · ' + extras.length} testid="f85-extras">
          <table className="c4-table"><tbody>
            {extras.map((f: any) => <tr key={f.id} data-testid={'f85-f-' + f.code}><td>{res(f.status)} <b>{f.title}</b><div>{f.message}</div></td><td>{ids(f.ids || [], 14, f.title, f.code)}</td></tr>)}
          </tbody></table>
        </Sec>
      ) : null}

      {tab === 'extra' ? (
        <table className="c4-table" data-testid="f85-extra"><tbody>
          {H.extraChecks(project, cpm).map((r: any) => <tr key={r.key} data-testid={'f85-x-' + r.key}><td>{t('ws.pl2s.x_' + r.key)}</td><td>{r.n}</td><td>{res(r.result)}</td><td>{ids(r.ids)}</td></tr>)}
        </tbody></table>
      ) : null}

      {tab === 'prog' && solved ? (
        <>
          <Sec title={t('ws.pl2s.h_progress')} testid="f85-prog">
            <table className="c4-table"><tbody>
              {H.progressChecks(project, cpm).map((r: any) => <tr key={r.code} data-testid={'f85-p-' + r.code}><td>{r.name}</td><td>{r.text}</td><td>{res(r.result)}</td><td>{ids(r.ids)}</td></tr>)}
            </tbody></table>
          </Sec>
          <Sec title={t('ws.pl2s.h_change')} testid="f85-chg">
            {others.length ? (
              <label>{t('ws.pl2s.h_against')} <select value={ref ? String(ref.id) : ''} onChange={(e: any) => setRefId(e.target.value)} data-testid="f85-ref">{others.map((v: any) => <option key={v.id} value={String(v.id)}>{v.label}</option>)}</select></label>
            ) : <div data-testid="f85-noref">{t('ws.pl2s.h_noref')}</div>}
            {chg ? (
              <table className="c4-table"><tbody>
                <tr data-testid="f85-chg-total"><td>{t('ws.pl2s.h_changes')}</td><td>{chg.total}</td><td>{res(chg.result)}</td><td>{t('ws.pl2s.h_redflags', { n: chg.redFlags })}</td></tr>
                {chg.rows.map((r: any) => <tr key={r.key} data-testid={'f85-c-' + r.key}><td>{r.label}</td><td>{r.n}</td><td /><td>{ids(r.ids.filter((id: any) => project!.activities.some((a: any) => a.id === id)))}</td></tr>)}
              </tbody></table>
            ) : null}
          </Sec>
        </>
      ) : null}

      {rv ? (
        <Sec title={t('ws.pl2s.h_review', { a: rv.verified.before, b: rv.verified.after == null ? '—' : rv.verified.after })} testid="f85-review"
          right={<>
            <Btn disabled={!mdl || ex.busy || !rv.flags.length} data-testid="f85-explain" onClick={explain} title={mdl ? t('ws.pl2s.x_tip', { model: mdl.name }) : undefined}>{mdl ? t('ws.pl2s.x_btn', { model: mdl.name }) : t('ws.pl2s.x_btn0')}</Btn>
            <Btn kind="primary" disabled={!rv.changeSet.edits.length} data-testid="f85-apply" onClick={() => { api.commit(applyEdits(project, rv.changeSet.edits), rv.changeSet.label); setMsg(rv.changeSet.label); }}>{t('ws.pl2s.h_apply', { n: rv.changeSet.edits.length })}</Btn>
          </>}>
          <table className="c4-table"><tbody>
            {rv.flags.map((f: any, i?: any) => (
              <tr key={i} data-testid={'f85-flag-' + f.id}><td>{f.title}</td><td>{ids([f.id])}</td>
                <td><Chip kind={f.verdict === 'real' ? 'bad' : 'good'}>{t('ws.pl2s.v_' + f.verdict)}</Chip></td><td>{f.reason}{(ex as any).notes[flagKey(f)] ? <div className="c4-muted" data-testid={'f85-note-' + f.id}>{t('ws.pl2s.x_by') + ': ' + (ex as any).notes[flagKey(f)]}</div> : null}</td>
                <td>{f.edit ? f.edit.field + ' ' + f.edit.activityId + ': ' + f.edit.before + ' → ' + f.edit.after : ''}</td></tr>
            ))}
          </tbody></table>
          {!mdl ? <div className="c4-muted" data-testid="f85-nomodel">{t('ws.pl2s.x_nomodel')}</div> : null}
          {ex.msg ? <div role="status" data-testid="f85-explain-msg">{ex.msg}</div> : null}
          {msg ? <div role="status">{msg}</div> : null}
        </Sec>
      ) : null}

      {tab === 'own' ? (
        <Sec title={t('ws.pl2s.h_own', { org })} testid="f85-own">
          <div className="c4-muted" data-testid="f85-own-where">{client ? t('ws.pl3c.chk_org', { o: org }) : t('ws.pl3c.chk_local')}</div>
          {own ? <div role="alert" data-testid="f85-own-msg">{own}</div> : null}
          <table className="c4-table"><tbody>
            {tenantChecks(lib, org).map((d: any) => <tr key={d.code} data-testid={'f85-own-' + d.code}><td>{d.code}</td><td>{d.name}</td><td className="c4-mono">{d.filter}</td><td><Btn onClick={() => saveLib(removeTenantCheck(lib, org, d.code))}>{t('ws.pl2s.h_remove')}</Btn></td></tr>)}
          </tbody></table>
          <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
            {field('code', t('ws.pl2s.o_code'), 60)}{field('name', t('ws.pl2s.o_name'), 180)}{field('filter', t('ws.pl2s.o_filter'), 260)}{field('denominator', t('ws.pl2s.o_den'), 180)}{field('pass', t('ws.pl2s.o_pass'), 50)}{field('warn', t('ws.pl2s.o_warn'), 50)}
            <Btn kind="primary" onClick={addCheck} data-testid="f85-add">{t('ws.pl2s.h_add')}</Btn>
          </div>
          {errs.length ? <ul role="alert" data-testid="f85-errs">{errs.map((e: any, i?: any) => <li key={i}>{e.field + ': ' + e.message}</li>)}</ul> : null}
        </Sec>
      ) : null}

      {tab === 'all' ? (
        <Sec title={t('ws.pl2s.h_all')} testid="f85-all"
          right={<Btn kind="primary" data-testid="f85-run-all" disabled={!items.length} onClick={runAll}>{t('ws.pl2s.h_run_all', { n: items.length })}</Btn>}>
          {all ? (
            <table className="c4-table"><tbody>
              {all.rows.map((r: any) => <tr key={r.key} data-testid={'f85-all-' + r.key}><td>{r.name}{r.key === all.worst ? <Chip kind="bad">{t('ws.pl2s.h_worst')}</Chip> : null}</td>
                {r.error ? <td colSpan={4} role="alert">{r.error}</td> : <><td>{r.composite}</td><td>{t('ws.pl2s.sev_pass') + ' ' + r.pass}</td><td>{t('ws.pl2s.sev_warn') + ' ' + r.warn}</td><td>{t('ws.pl2s.sev_fail') + ' ' + r.fail + (r.failing.length ? ' · ' + r.failing.join(' ') : '')}</td></>}</tr>)}
            </tbody></table>
          ) : <div>{t('ws.pl2s.h_all_hint')}</div>}
        </Sec>
      ) : null}
    </div>
  );
}
