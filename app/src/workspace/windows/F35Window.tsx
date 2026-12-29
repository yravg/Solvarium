// F35 Command registry, policy & agent / audit bridge: every script command with its family, status, role and effect; the policy a command meets
// (role, read-only, archived, hidden node); the families reference; and the bridge that turns an agent proposal into a script, runs it (or previews it
// with --dry-run) on a copy under the chosen role and state, and shows the audit rows it writes.
import React from 'react';
import { pressable } from '../logic/gridA11y.js';
import { registry, GROUPS, FAMILY_IDS, PRIORITY_21, familyCounts, statusCounts, appendixEntries, policyOf } from '../logic/cmdRegistry.js';
import { createSession, memFs, logLine } from '../logic/cmdSession.js';
import { proposalToScript } from '../logic/scriptLib.js';
import { coverage, coverageLines, registryJson, policyTranscript, paramMeaning, paramExample } from '../logic/cmdCoverage.js';
import * as AG from '../../agent/agent.js';
import { useT, useRev, useTips, Chip, Btn, Sec, Kpi, Row, Lab, Check, copyText, download } from './c11kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const ST = { implemented: 'good', stub: 'warn', unsupported: 'bad' };
const ROLES = ['viewer', 'planner', 'admin'], STATES = ['active', 'readonly', 'archived'];
const DEFAULT_ASK = 'Delay A16 Roof structure by 3 working days';
const CODE_KIND = { 403: 'bad', 402: 'warn', 404: 'na' };
const view = (Q: any) => JSON.stringify(Q.activities.map((a: any) => [a.id, a.dur, (a.preds || []).map((p: any) => [p.id, p.type, p.lag || 0]), Object.entries(a.req || {})]));
const LIMIT = 120;

/** the agent proposal for a sentence: wording like "3 working days" is normalised to what the parser reads ("3 days") */
export function proposeFor(project: any, text?: any) {
  const r = AG.resolveEditIntent(project, String(text || '').replace(/\bworking\s+days?\b/gi, 'days').replace(/\bwd\b/gi, 'days'));
  return r && r.proposal && r.proposal.edits && r.proposal.edits.length ? { ok: true, proposal: r.proposal } : { ok: false, proposal: null, reason: (r && r.summary) || '' };
}

export default function F35Window({ api, props }: WinWindowProps) {
  const t = useT(api); useRev(api);
  const root = React.useRef<any>(null);
  const project = api.project(), E = api.engine();
  const [fam, setFam] = React.useState((props && props.family) || 'ALL'), [st, setSt] = React.useState(''), [pri, setPri] = React.useState(false), [q, setQ] = React.useState(''), [grp, setGrp] = React.useState('');
  const [sel, setSel] = React.useState((props && props.command) || 'PROJCALCSCHED'), [all, setAll] = React.useState(false);
  const [role, setRole] = React.useState('planner'), [state, setState] = React.useState('active'), [hiddenIds, setHiddenIds] = React.useState('');
  const [ask, setAsk] = React.useState(DEFAULT_ASK), [prop, setProp] = React.useState<any>(null), [script, setScript] = React.useState(''), [dry, setDry] = React.useState(true), [res, setRes] = React.useState<any>(null);

  const reg = registry(), fc = familyCounts(), total = appendixEntries().length;
  const list = React.useMemo(() => reg.filter((e: any) => (fam === 'ALL' || e.family === fam) && (!st || e.status === st) && (!pri || e.priority) && (!grp || e.group === grp)
    && (!q || (e.name + ' ' + e.description).toLowerCase().includes(q.toLowerCase()))), [reg, fam, st, pri, grp, q]);
  const sc = statusCounts(list), cov = React.useMemo(() => coverage(), []), pol = React.useMemo(() => policyTranscript(E), [E]);
  const cur = reg.find((e: any) => e.name === sel) || list[0] || reg[0];
  const groupCounts = React.useMemo(() => { const c = {}; for (const e of appendixEntries()) (c as any)[e.group] = ((c as any)[e.group] || 0) + 1; return c; }, []);
  const ctxOf = () => ({ role, readOnly: state === 'readonly', archived: state === 'archived', hidden: hiddenIds.trim() ? ((code: any) => hiddenIds.split(/[\s,;]+/).filter(Boolean).includes(String(code))) : null });

  const propose = (text: any) => {
    const r = proposeFor(project, text);
    if (!r.ok) { setProp({ ok: false, reason: r.reason }); setScript(''); setRes(null); return; }
    const s = proposalToScript(r.proposal); setProp({ ok: true, proposal: r.proposal, count: s.count, skipped: s.skipped }); setScript(s.text); setRes(null);
  };
  const fromChat = () => {
    const msgs = (api.app.state && api.app.state.agent && api.app.state.agent.msgs) || [], m = [...msgs].reverse().find((x: any) => x.proposal && x.proposal.edits && x.proposal.edits.length);
    if (!m) { api.toast(t('f35_no_chat')); return; }
    const s = proposalToScript(m.proposal); setProp({ ok: true, proposal: m.proposal, count: s.count, skipped: s.skipped }); setScript(s.text); setRes(null);
  };
  const user = (() => { try { return (api.app.wsShellInfo && api.app.wsShellInfo().user) || role; } catch { return role; } })();
  const run = (forceDry: any) => {
    const dryRun = forceDry != null ? forceDry : dry, c = ctxOf();
    const sess = createSession({ E, project, fs: memFs(), user, gantt: api.app.state && api.app.state.gantt, role: c.role, readOnly: c.readOnly, archived: c.archived, hidden: c.hidden, dryRun });
    const r = sess.run(script);
    let equal = null;
    if (prop && prop.ok && !dryRun && r.exit === 0) { try { equal = view(sess.project()) === view(AG.applyEdits(project, prop.proposal.edits)); } catch { equal = null; } }
    const refused = r.log.filter((e: any) => e.status === 'refused'), out = { exit: r.exit, log: r.log, rows: dryRun ? r.planned : r.audit, dry: dryRun, refused, equal, applied: false };
    if (!dryRun && r.exit === 0 && r.audit.length) {
      const prev = (api.ext('F35') || {}).audit || [], P2 = sess.project();
      api.commit({ ...P2, ext: { ...(P2.ext || {}), F35: { ...(P2.ext && P2.ext.F35), audit: [...prev, ...r.audit].slice(-200) } } }, t('f35_commit_label'));
      out.applied = true;
    }
    setRes(out);
  };
  const saved = (api.ext('F35') || {}).audit || [];

  const spec = React.useMemo(() => ({
    ctx: { '': ['reset'], f35_cmd: ['open', 'copyname', 'toscript'], f35_fam: ['onlyfam'], f35_script: ['clear'], f35_audit: ['copyrow'] },
    act: {
      reset: () => { setFam('ALL'); setSt(''); setPri(false); setQ(''); setGrp(''); },
      open: (el: any, id?: any) => setSel(id.replace('f35-cmd-', '')),
      copyname: (el: any, id?: any) => copyText(api, id.replace('f35-cmd-', '')),
      toscript: (el: any, id?: any) => setScript((s: any) => s + (s && !s.endsWith('\n') ? '\n' : '') + id.replace('f35-cmd-', '') + ' ();\n'),
      onlyfam: (el: any, id?: any) => setFam(id.replace('f35-fam-', '')),
      clear: () => { setScript(''); setRes(null); },
      copyrow: (el: any) => copyText(api, el.innerText),
    },
  }), [api]);
  const menu = useTips(root, api, spec);
  const cmdLine = (name: any) => name + ' ();';

  return (
    <div className="c11" data-testid="f35" ref={root}>
      <div className="c11-head"><span className="c11-title">{t('f35_title')}</span><span className="c11-sub">{t('f35_sub', { n: total })}</span><span className="c11-grow" />
        <Chip kind="good" testid="f35-st-implemented-n">{t('f35_n_impl', { n: statusCounts(appendixEntries()).implemented })}</Chip>
        <Btn onClick={() => download(api, 'schedmate-registry.json', registryJson(), 'application/json')} testid="f35-export-json">{t('f35_export_json')}</Btn></div>
      <div className="c11-body">
        <div className="c11-note" data-testid="f35-coverage">{coverageLines(cov)[0]} <span className="c11-mono">schedmate commands --coverage</span></div>
        <Row>
          {['ALL', ...FAMILY_IDS, 'EXT'].map((f: any) => <Chip key={f} kind={f === fam ? 'info' : ''} pressed={f === fam} onClick={() => setFam(f)} testid={'f35-fam-' + f}>{f === 'ALL' ? t('f35_all') : f}{' '}<b data-testid={'f35-famn-' + f}>{f === 'ALL' ? reg.length : f === 'EXT' ? reg.length - total : fc[f]}</b></Chip>)}
          <span className="c11-grow" />
          {['implemented', 'stub', 'unsupported'].map((s: any) => <Chip key={s} kind={(ST as any)[s]} pressed={st === s} onClick={() => setSt(st === s ? '' : s)} testid={'f35-st-' + s}>{t('f35_st_' + s)} <b>{(sc as any)[s]}</b></Chip>)}
        </Row>
        <Row>
          <input type="search" placeholder={t('f35_search')} value={q} onChange={(e: any) => setQ(e.target.value)} data-testid="f35-search" aria-label={t('f35_search')} />
          <select value={grp} onChange={(e: any) => setGrp(e.target.value)} data-testid="f35-group" aria-label={t('f35_group')}><option value="">{t('f35_all_groups')}</option>{GROUPS.map((g: any) => <option key={g[0]} value={g[0]}>{g[1]}</option>)}</select>
          <Check checked={pri} onChange={setPri} label={t('f35_priority', { n: PRIORITY_21.length })} testid="f35-priority" />
          <span className="c11-note" data-testid="f35-shown">{t('f35_shown', { n: list.length, m: reg.length })}</span>
        </Row>
        <div className="c11-cols">
          <div className="c11-scroll" style={{ maxHeight: 340 }}>
            <table className="c11-tbl" data-testid="f35-table"><thead><tr><th>{t('f35_c_cmd')}</th><th>{t('f35_c_family')}</th><th>{t('f35_c_status')}</th><th>{t('f35_c_role')}</th><th>{t('f35_c_effect')}</th></tr></thead>
              <tbody>{(all ? list : list.slice(0, LIMIT)).map((e: any) => (
                <tr key={e.name + e.overload} className={'click' + (e.priority ? ' pri' : '') + (cur && e.name === cur.name ? ' sel' : '')} data-testid={'f35-cmd-' + e.name} data-priority={e.priority ? '1' : '0'} data-status={e.status} {...pressable(() => setSel(e.name))}>
                  <td className="c11-mono">{e.name}{e.priority ? <> <Chip kind="info">{t('f35_p21')}</Chip></> : null}</td><td>{e.family}</td><td><Chip kind={(ST as any)[e.status]}>{t('f35_st_' + e.status)}</Chip></td><td>{e.minRole}</td><td>{e.effect}</td></tr>))}</tbody></table>
            {!all && list.length > LIMIT ? <div style={{ padding: 6 }}><Btn onClick={() => setAll(true)} testid="f35-more">{t('f35_more', { n: list.length - LIMIT })}</Btn></div> : null}
          </div>
          {cur ? (
            <Sec title={t('f35_detail')} testid="f35-drawer" kind="" right={<Chip kind={(ST as any)[cur.status]} testid="f35-drawer-status">{t('f35_st_' + cur.status)}</Chip>}>
              <div className="c11-code" data-testid="f35-drawer-sig">{cur.name + ' (' + cur.signature + ')'}</div>
              <div style={{ marginTop: 6 }}>{cur.description}</div>
              <div className="c11-note" style={{ marginTop: 4 }}>{t('f35_d_meta', { family: cur.family, group: cur.groupLabel, role: cur.minRole, effect: cur.effect })}{cur.audit ? ' · ' + t('f35_d_audited') : ''}</div>
              {cur.statusNote ? <div className="c11-note" data-testid="f35-drawer-note">{cur.statusNote}</div> : null}
              <div className="c11-note">{t('f35_d_ui')}: <b>{cur.ui ? (cur.ui.label || cur.ui.feature) : t('f35_d_noui')}</b>{cur.ui && cur.ui.feature ? ' (' + cur.ui.feature + ')' : ''}</div>
              {cur.params.length ? <table className="c11-tbl" data-testid="f35-drawer-params"><thead><tr><th>{t('f35_p_name')}</th><th>{t('f35_p_type')}</th><th>{t('f35_p_meaning')}</th><th>{t('f35_p_example')}</th></tr></thead>
                <tbody>{cur.params.map((p: any) => <tr key={p.name} data-testid={'f35-param-' + p.name}><td className="c11-mono">{p.name}{p.key ? <> <Chip kind="info">KEY</Chip></> : null}</td><td>{p.type}</td><td>{paramMeaning(cur, p) || '-'}</td><td className="c11-mono">{paramExample(p)}</td></tr>)}</tbody></table> : <div className="c11-note">{t('f35_d_noparams')}</div>}
              <Row><Btn onClick={() => setScript((s: any) => s + (s && !s.endsWith('\n') ? '\n' : '') + cmdLine(cur.name) + '\n')} testid="f35-d-toscript">{t('f35_d_toscript')}</Btn><Btn onClick={() => copyText(api, cur.name + ' (' + cur.signature + ')')} testid="f35-d-copy">{t('f35_d_copy')}</Btn></Row>
            </Sec>
          ) : null}
        </div>

        <div className="c11-cols">
          <Sec title={t('f35_policy')} testid="f35-policy">
            <Row>
              <Lab label={t('f35_role')}><select value={role} onChange={(e: any) => setRole(e.target.value)} data-testid="f35-role">{ROLES.map((r: any) => <option key={r} value={r}>{t('f35_role_' + r)}</option>)}</select></Lab>
              <Lab label={t('f35_state')}><select value={state} onChange={(e: any) => setState(e.target.value)} data-testid="f35-state">{STATES.map((s: any) => <option key={s} value={s}>{t('f35_state_' + s)}</option>)}</select></Lab>
              <Lab label={t('f35_hidden')}><input type="text" value={hiddenIds} onChange={(e: any) => setHiddenIds(e.target.value)} placeholder="A5, A6" data-testid="f35-hidden" /></Lab>
            </Row>
            <div className="c11-note">{t('f35_policy_note')}</div>
            {cur ? (
              <table className="c11-tbl c11-matrix" data-testid="f35-pm" style={{ marginTop: 6 }}><thead><tr><th>{cur.name}</th>{STATES.map((s: any) => <th key={s}>{t('f35_state_' + s)}</th>)}</tr></thead>
                <tbody>{ROLES.map((r: any) => <tr key={r}><td>{t('f35_role_' + r)}</td>{STATES.map((s: any) => { const v = policyOf(cur, { role: r, readOnly: s === 'readonly', archived: s === 'archived' }); return <td key={s}><Chip kind={v ? (CODE_KIND as any)[v.status] : 'good'} testid={`f35-pm-${r}-${s}`}>{v ? v.status : t('f35_ok')}</Chip></td>; })}</tr>)}</tbody></table>
            ) : null}
            {cur ? (() => { const v = policyOf(cur, ctxOf(), ({ pos: hiddenIds.trim() ? hiddenIds.split(/[\s,;]+/).filter(Boolean).slice(0, 1) : [], opts: {} } as any)); return <div className={'c11-note'} style={{ marginTop: 6 }} data-testid="f35-verdict" data-status={v ? v.status : 200}>{v ? v.status + ' - ' + v.reason : t('f35_verdict_ok', { name: cur.name })}</div>; })() : null}
          </Sec>
          <Sec title={t('f35_families')} testid="f35-families">
            <div className="c11-scroll" style={{ maxHeight: 210 }}><table className="c11-tbl"><tbody>{GROUPS.map((g: any) => <tr key={g[0]} className={'click' + (grp === g[0] ? ' sel' : '')} data-testid={'f35-grp-' + g[0]} {...pressable(() => setGrp(grp === g[0] ? '' : g[0]))}><td>{g[1]}</td><td className="n">{(groupCounts as any)[g[0]] || 0}</td></tr>)}</tbody></table></div>
          </Sec>
        </div>

        <Sec title={t('f35_transcript')} testid="f35-transcript">
          <div className="c11-note">{t('f35_transcript_note')}</div>
          {pol.map((x: any) => (
            <div key={x.title} data-testid={'f35-tr-' + x.title} data-exit={x.exit} style={{ marginTop: 6 }}>
              <Row><b>{t('f35_tr_' + x.title)}</b><span className="c11-exit" data-exit={x.exit}>{x.exit}</span><span className="c11-mono">{x.cmd}</span></Row>
              <div className="c11-log">{x.lines.map((l: any, i?: any) => <div key={i}>{l}</div>)}</div>
            </div>))}
        </Sec>
        <Sec title={t('f35_bridge')} testid="f35-bridge">
          <div className="c11-note">{t('f35_bridge_note')}</div>
          <Row><input type="text" style={{ flex: 1, minWidth: 260 }} value={ask} onChange={(e: any) => setAsk(e.target.value)} data-testid="f35-ask" aria-label={t('f35_ask')} onKeyDown={(e: any) => { if (e.key === 'Enter') propose(ask); }} />
            <Btn kind="primary" onClick={() => propose(ask)} testid="f35-propose">{t('f35_propose')}</Btn><Btn onClick={fromChat} testid="f35-use-chat">{t('f35_use_chat')}</Btn></Row>
          {prop && !prop.ok ? <div className="c11-note" data-testid="f35-noprop">{t('f35_noprop')} {prop.reason}</div> : null}
          {prop && prop.ok ? <Row><Chip kind="info" testid="f35-prop-n">{t('f35_prop_n', { n: prop.count })}</Chip>{prop.skipped.length ? <Chip kind="warn" testid="f35-prop-skipped">{t('f35_prop_skipped', { n: prop.skipped.length })}</Chip> : null}
            <Btn onClick={() => copyText(api, script)} testid="f35-copy-script">{t('f35_copy_script')}</Btn></Row> : null}
          <textarea rows={5} value={script} onChange={(e: any) => setScript(e.target.value)} data-testid="f35-script" aria-label={t('f35_script')} spellCheck={false} placeholder={t('f35_script_ph')} onKeyDown={(e: any) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && script.trim()) { e.preventDefault(); (run as any)(); } }} />
          <Row><Check checked={dry} onChange={setDry} label={t('f35_dry')} testid="f35-dry" />
            <Btn kind="primary" onClick={() => (run as any)()} disabled={!script.trim()} testid="f35-run">{dry ? t('f35_run_dry') : t('f35_run')}</Btn><span className="c11-note">{t('f35_run_as', { role: t('f35_role_' + role), state: t('f35_state_' + state) })}</span></Row>
          {res ? (
            <div data-testid="f35-result" data-exit={res.exit} data-dry={res.dry ? '1' : '0'}>
              <Row><span className="c11-exit" data-exit={res.exit} data-testid="f35-exit">{res.exit}</span>
                {res.dry ? <Chip kind="info" testid="f35-dry-chip">{t('f35_dry_chip')}</Chip> : null}
                {res.applied ? <Chip kind="good" testid="f35-applied">{t('f35_applied')}</Chip> : null}
                {res.equal === true ? <Chip kind="good" testid="f35-equal">{t('f35_equal')}</Chip> : res.equal === false ? <Chip kind="bad" testid="f35-equal">{t('f35_not_equal')}</Chip> : null}
                {res.refused.map((e: any, i?: any) => <Chip key={i} kind={(CODE_KIND as any)[e.code] || 'bad'} testid={'f35-refusal-' + e.code}>{e.code}</Chip>)}</Row>
              <div className="c11-log" data-testid="f35-log">{res.log.map((e: any, i?: any) => <div key={i} className={e.status}>{logLine(e)}</div>)}</div>
              <div className="c11-note" style={{ marginTop: 6 }}>{res.dry ? t('f35_audit_planned', { n: res.rows.length }) : t('f35_audit_written', { n: res.rows.length })}</div>
              {res.rows.length ? <AuditTable rows={res.rows} t={t} testid="f35-audit" /> : null}
            </div>
          ) : null}
        </Sec>
        <Sec title={t('f35_audit_saved', { n: saved.length })} testid="f35-saved">{saved.length ? <AuditTable rows={saved.slice(-8)} t={t} testid="f35-saved" /> : <div className="c11-note">{t('f35_audit_none')}</div>}</Sec>
        <div className="c11-kpis"><Kpi label={t('f35_k_total')} value={reg.length} testid="f35-k-total" /><Kpi label={t('f35_k_pri')} value={PRIORITY_21.length} testid="f35-k-pri" /><Kpi label={t('f35_k_runs')} value={sc.implemented} sub={t('f35_k_runs_sub')} testid="f35-k-runs" /></div>
      </div>
      {menu}
    </div>
  );
}

function AuditTable({ rows, t, testid }: any) {
  return (
    <div className="c11-scroll" style={{ maxHeight: 150 }}><table className="c11-tbl" data-testid={testid + '-table'}><thead><tr><th>{t('f35_a_at')}</th><th>{t('f35_a_user')}</th><th>{t('f35_a_cmd')}</th><th>{t('f35_a_digest')}</th><th className="n">{t('f35_a_line')}</th></tr></thead>
      <tbody>{rows.map((r: any, i?: any) => <tr key={i} data-testid={testid + '-row'}><td className="c11-mono">{typeof r.at === 'number' ? new Date(r.at).toISOString().slice(0, 16).replace('T', ' ') : String(r.at || '').slice(0, 16).replace('T', ' ')}</td><td>{r.user}</td><td className="c11-mono">{r.command}</td><td className="c11-mono">{r.digest}</td><td className="n">{r.line}</td></tr>)}</tbody></table></div>
  );
}
