// F30 Headless CLI, automation API & run console: runs `product-cli run <script> [--macros f] [--quiet]` on the stand-in project files with the log streamed
// and the exit code 0 / 1 / 2; the JSON report per calculation command; the golden replay of the House A scripts; the hosted API reference with a model
// of its rules; every route as OpenAPI; the JS / Python bindings; and the regression harness. The engine is the same session the F71 editor and the server use.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { cliExecute, parityOf, tokenize, usage, hasFlag, toggleFlag } from '../logic/cmdCli.js';
import { createSession, logLine, reportJson } from '../logic/cmdSession.js';
import { demoFs, goldenReplay, SCRIPT_1, SCRIPT_2, SCRIPT_3, NIGHTLY, MONTHLY } from '../logic/cmdDemo.js';
import { parseMacroFile } from '../logic/cmdScript.js';
import { ROUTES, HTTP_CODES, TOKEN_RULES, LIMITS, effectiveRole, hostedRun, openApi, jsSample, pythonSample, REGRESSION } from '../logic/hostedApi.js';
import { run as apiRun, command as apiCommand } from '../logic/scriptApi.ts';
import { scripts as PKG_SCRIPTS } from '../../../package.json';
import { tokenClient, roleChoices, suitesFrom } from '../logic/tokenApi.ts';
import { roleOf } from '../logic/hostedApi.js';
import { readAccount, savedOrg } from '../../projects/account.ts';
import { useT, useRev, useTips, Chip, Btn, Sec, Tabs, Row, Lab, Kpi, Check, copyText, download } from './c11kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const EXTRA = { 'script1.pscript': SCRIPT_1, 'script2.pscript': SCRIPT_2, 'script3.pscript': SCRIPT_3 };
const fsFor = () => demoFs(EXTRA);
const PRESETS = [
  ['nightly', 'product-cli run nightly.pscript --macros site.pmac --quiet'], ['verbose', 'product-cli run nightly.pscript --macros site.pmac'], ['dry', 'product-cli run nightly.pscript --macros site.pmac --dry-run --json out/report.json'],
  ['monthly', 'product-cli run monthly.pscript --quiet'], ['script1', 'product-cli run script1.pscript --quiet --json out/s1.json'], ['viewer', 'product-cli run script2.pscript --macros site.pmac --role viewer'], ['missing', 'product-cli run nope.pscript'],
];
const EXIT_KIND = { 0: 'good', 1: 'warn', 2: 'bad' };
const REPORT_SCRIPTS = [['script1', SCRIPT_1, null], ['script2', SCRIPT_2, { CODE: 'CF' }], ['script3', SCRIPT_3, { CODE: 'CF' }], ['monthly', MONTHLY, null]];
const methodKind = { GET: 'info', POST: 'good', PUT: 'warn', PATCH: 'warn', DELETE: 'bad' };

export default function F30Window({ api, props }: WinWindowProps) {
  const t = useT(api); useRev(api);
  const root = React.useRef<any>(null);
  const E = api.engine();
  const [tab, setTab] = React.useState((props && props.tab) || 'console');
  const [cmd, setCmd] = React.useState(PRESETS[0][1]);
  const [lines, setLines] = React.useState<any[]>([]), [res, setRes] = React.useState<any>(null), [busy, setBusy] = React.useState(false);
  const timer = React.useRef<any>(null);
  React.useEffect(() => () => clearInterval(timer.current), []);

  const runCmd = (suffix: any) => {
    clearInterval(timer.current);
    const line = cmd + (suffix || ''), fs = fsFor();
    const r = cliExecute(line, { E, fs, now: () => Date.UTC(2024, 0, 3, 9, 0) });
    let parity = null;
    if (r.result && r.args && r.args.script) {
      const text = new TextDecoder().decode(fs.readFile(r.args.script) || new Uint8Array());
      const mb = r.args.macros ? fsFor().readFile(r.args.macros) : null;
      try { parity = parityOf(E, text, fsFor, { macros: mb ? parseMacroFile(new TextDecoder().decode(mb)) : {}, now: () => Date.UTC(2024, 0, 3, 9, 0) }); } catch { parity = null; }
    }
    const head = ['$ ' + line.replace(/^(product-cli|schedmate-cli)\s+/, 'product-cli ')];
    setLines(head); setRes(null); setBusy(true);
    const all = r.lines; let i = 0;
    timer.current = setInterval(() => {
      if (i < all.length) { const next = all[i++]; setLines((s: any) => [...s, next]); return; }
      clearInterval(timer.current); setBusy(false);
      setRes({ exit: r.exit, json: r.json, files: fs.list().filter((f: any) => /^out\//.test(f)), parity, stats: r.result ? r.result.stats : null, line });
    }, 35);
  };
  const stop = () => { clearInterval(timer.current); setBusy(false); setLines((s: any) => [...s, t('f30_stopped')]); };

  const spec = React.useMemo(() => ({
    ctx: { '': ['copylog'], f30_run: ['rundry', 'runjson'], f30_cmd: ['clearcmd'], f30_log: ['copylog'], f30_route: ['copyroute'], f30_reg: ['copyname'] },
    act: { copylog: () => copyText(api, (root.current.querySelector('[data-testid="f30-log"]') || {}).innerText || ''), rundry: () => runCmd(' --dry-run'), runjson: () => runCmd(' --json out/report.json'),
      clearcmd: () => setCmd(''), copyroute: (el: any) => copyText(api, el.getAttribute('data-route') || el.innerText), copyname: (el: any) => copyText(api, el.innerText) },
  }), [api, cmd]); // eslint-disable-line react-hooks/exhaustive-deps
  const menu = useTips(root, api, spec);

  return (
    <div className="c11" data-testid="f30" ref={root}>
      <div className="c11-head"><span className="c11-title">{t('f30_title')}</span><span className="c11-sub">{t('f30_sub')}</span><span className="c11-grow" />
        {[0, 1, 2].map((x: any) => <span key={x} className="c11-exit" data-exit={x} data-testid={'f30-legend-' + x} style={{ opacity: res && res.exit === x ? 1 : .35 }}>{x}</span>)}</div>
      <Tabs tabs={[['console', t('f30_tab_console')], ['report', t('f30_tab_report')], ['golden', t('f30_tab_golden')], ['api', t('f30_tab_api')], ['openapi', t('f30_tab_openapi')], ['bindings', t('f30_tab_bindings')], ['regression', t('f30_tab_regression')]]} value={tab} onChange={setTab} testid="f30-tab" />
      <div className="c11-body">
        {tab === 'console' ? <Console t={t} cmd={cmd} setCmd={setCmd} lines={lines} res={res} busy={busy} run={() => (runCmd as any)()} stop={stop} /> : null}
        {tab === 'report' ? <Reports t={t} E={E} api={api} /> : null}
        {tab === 'golden' ? <Golden t={t} E={E} /> : null}
        {tab === 'api' ? <HostedApi t={t} E={E} api={api} /> : null}
        {tab === 'openapi' ? <OpenApi t={t} api={api} /> : null}
        {tab === 'bindings' ? <Bindings t={t} api={api} E={E} /> : null}
        {tab === 'regression' ? <Regression t={t} E={E} api={api} /> : null}
      </div>
      {menu}
    </div>
  );
}

// ---------------------------------------------------------------- console
function Console({ t, cmd, setCmd, lines, res, busy, run, stop }: any) {
  return (
    <>
      <Sec title={t('f30_cli')} testid="f30-cli">
        <Row><select value="" onChange={(e: any) => { if (e.target.value) setCmd(e.target.value); }} data-testid="f30-preset" aria-label={t('f30_preset')}><option value="">{t('f30_preset')}</option>{PRESETS.map(([id, c]: any) => <option key={id} value={c}>{t('f30_p_' + id)}</option>)}</select></Row>
        <Row><input type="text" style={{ flex: 1, minWidth: 320, fontFamily: 'var(--font-mono, monospace)' }} value={cmd} onChange={(e: any) => setCmd(e.target.value)} onKeyDown={(e: any) => { if (e.key === 'Enter' && !busy) run(); }} data-testid="f30-cmd" aria-label={t('f30_cmd')} />
          <Btn kind="primary" onClick={run} disabled={busy || !cmd.trim()} testid="f30-run">{t('f30_run')}</Btn><Btn onClick={stop} disabled={!busy} testid="f30-stop">{t('f30_stop')}</Btn></Row>
        <Row>{[['--quiet', 'quiet'], ['--dry-run', 'dry'], ['--skip-unsupported', 'skip']].map(([f, id]: any) => <Check key={f} checked={hasFlag(cmd, f)} onChange={(v: any) => setCmd(toggleFlag(cmd, f, v))} label={f} testid={'f30-flag-' + id} />)}
          <Check checked={hasFlag(cmd, '--json')} onChange={(v: any) => setCmd(toggleFlag(cmd, '--json', v, 'out/report.json'))} label="--json out/report.json" testid="f30-flag-json" /></Row>
        <pre className="c11-note c11-mono" style={{ margin: 0, whiteSpace: 'pre-wrap' }} data-testid="f30-usage">{usage()}</pre>
      </Sec>
      <div className="c11-cols">
        <Sec title={t('f30_log')} testid="f30-logbox" right={res ? <span className="c11-exit" data-exit={res.exit} data-testid="f30-exit">{res.exit}</span> : busy ? <Chip kind="info" testid="f30-running">{t('f30_running')}</Chip> : null}>
          <div className="c11-log" data-testid="f30-log" aria-live="polite">{lines.length ? lines.map((l: any, i?: any) => <div key={i} className={/^(error|warning|\s*\d+ .*error)/i.test(l) ? 'error' : /warn/i.test(l) ? 'warn' : ''}>{l}</div>) : <div className="skipped">{t('f30_empty')}</div>}</div>
          {res ? <Row><Chip kind={(EXIT_KIND as any)[res.exit]} testid="f30-exit-chip">{t('f30_exit_' + res.exit)}</Chip>
            {res.parity ? <Chip kind={res.parity.identical ? 'good' : 'bad'} testid="f30-parity" title={t('f30_parity_title')}>{res.parity.identical ? t('f30_parity_ok') : t('f30_parity_bad')}</Chip> : null}
            {res.stats ? <Chip kind="na" testid="f30-stats">{t('f30_stats', { n: res.stats.executed, m: res.stats.statements, w: res.stats.warnings })}</Chip> : null}</Row> : null}
        </Sec>
        <Sec title={t('f30_json')} testid="f30-jsonbox">
          {res && res.json ? <pre className="c11-code" data-testid="f30-json">{res.json}</pre> : <div className="c11-note">{t('f30_json_none')}</div>}
          {res ? <div className="c11-note" data-testid="f30-files">{res.files.length ? t('f30_files', { f: res.files.join(', ') }) : t('f30_files_none')}</div> : null}
        </Sec>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- JSON report per calculation command
function Reports({ t, E, api }: any) {
  const [which, setWhich] = React.useState('script3'), [out, setOut] = React.useState<any>(null);
  const go = (id: any) => {
    const hit = REPORT_SCRIPTS.find((x: any) => x[0] === id) || [], text = hit[1], macros = hit[2], r = createSession({ E, fs: fsFor(), macros: macros || {}, user: 'report' }).run(text);
    setWhich(id); setOut({ exit: r.exit, reports: r.reports });
  };
  React.useEffect(() => { go('script3'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Row>{REPORT_SCRIPTS.map(([id]: any) => <Btn key={id} kind={id === which ? 'primary' : ''} onClick={() => go(id)} testid={'f30-rep-' + id}>{t('f30_rep_' + id)}</Btn>)}
        <span className="c11-note">{t('f30_rep_note')}</span></Row>
      {out ? out.reports.map((r: any, i?: any) => (
        <Sec key={i} title={r.command} testid={'f30-report-' + r.command} right={<Btn onClick={() => copyText(api, JSON.stringify(r, null, 2))} testid="f30-report-copy">{t('f30_copy_json')}</Btn>}>
          <Row>{r.makespan != null ? <Chip kind="info" testid={'f30-report-makespan-' + r.command}>{t('f30_makespan', { n: r.makespan })}</Chip> : null}{r.finish ? <Chip kind="na">{r.finish}</Chip> : null}
            {r.bestOrder ? <Chip kind={r.bestOrder.replaysThroughAirl ? 'good' : 'bad'} testid="f30-bestorder">{t('f30_bestorder', { n: r.bestOrder.makespan, v: r.bestOrder.replaysThroughAirl ? t('f30_yes') : t('f30_no') })}</Chip> : null}</Row>
          <pre className="c11-code" style={{ maxHeight: 160 }} data-testid={'f30-report-json-' + r.command}>{JSON.stringify(r, null, 2)}</pre>
        </Sec>
      )) : null}
      {out && !out.reports.length ? <div className="c11-note">{t('f30_rep_none')}</div> : null}
    </>
  );
}

// ---------------------------------------------------------------- golden replay
function Golden({ t, E }: any) {
  const rows = React.useMemo(() => goldenReplay(E), [E]);
  return (
    <Sec title={t('f30_golden')} testid="f30-golden">
      <div className="c11-note">{t('f30_golden_note')}</div>
      <table className="c11-tbl" data-testid="f30-golden-table"><thead><tr><th>{t('f30_g_script')}</th><th>{t('f30_g_cmd')}</th><th>{t('f30_g_golden')}</th><th>{t('f30_g_standin')}</th><th>{t('f30_g_real')}</th></tr></thead>
        <tbody>{rows.map((g: any) => (
          <tr key={g.id} data-testid={'f30-golden-' + g.id}><td>{g.script}</td><td className="c11-mono">{g.command}</td>
            <td>{g.expected.makespan} wd · {g.expected.finish}{g.expected.cost != null ? ' · R$ ' + g.expected.cost.toLocaleString('en-US', { minimumFractionDigits: 2 }) : ''}</td>
            <td><Chip kind={g.standIn.ok ? 'good' : 'bad'} testid={'f30-golden-standin-' + g.id}>{g.standIn.ok ? t('f30_g_match') : t('f30_g_diff')}</Chip> <span className="c11-note">{g.standIn.actual ? g.standIn.actual.makespan + ' wd · ' + g.standIn.actual.finish : ''}</span></td>
            <td><Chip kind={g.real.status === 'pass' ? 'good' : g.real.status === 'fail' ? 'bad' : 'na'} testid={'f30-golden-real-' + g.id}>{t('f30_g_real_' + g.real.status)}</Chip></td></tr>))}</tbody></table>
      <div className="c11-note" style={{ marginTop: 6 }}>{t('f30_g_how')}</div>
    </Sec>
  );
}

// ---------------------------------------------------------------- hosted API
/** the personal API token panel: your tokens of the organisation (masked, with scope and Revoke) and a form that mints one over the token routes of the API server */
function TokenPanel({ t, api }: any) {
  const [st, setSt] = React.useState({ state: 'loading' }), [rows, setRows] = React.useState<any[]>([]), [msg, setMsg] = React.useState<any>(null), [secret, setSecret] = React.useState<any>(null);
  const [role, setRole] = React.useState(''), [label, setLabel] = React.useState('');
  const client = React.useMemo(() => ((st as any).org == null ? null : tokenClient(async (method: any, path?: any, body?: any) => {
    const r = await fetch(path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    let b = null; try { b = await r.json(); } catch { /* no body */ }
    return { status: r.status, body: b };
  }, (st as any).org)), [(st as any).org]);
  const refresh = React.useCallback(async (c: any) => { const r = await (c || client).list(); if (r.ok) setRows(r.rows); else setMsg({ ok: false, text: r.error }); }, [client]);
  React.useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { me } = await readAccount();
        if (!live) return;
        if (!me || !me.user) { setSt({ state: 'none' }); return; }
        const id = savedOrg(globalThis.localStorage), o = (me.orgs || []).find((x: any) => String(x.id) === String(id)) || (me.orgs || [])[0];
        setSt(o ? { state: 'ok', org: o.id, orgName: o.name, member: roleOf(o.role) || 'viewer', user: me.user.name || me.user.email } as any : { state: 'none' });
      } catch { if (live) setSt({ state: 'none' }); }
    })();
    return () => { live = false; };
  }, []);
  React.useEffect(() => { if (client) refresh(client); }, [client]); // eslint-disable-line react-hooks/exhaustive-deps
  const choices = roleChoices((st as any).member || 'viewer'), pick = role || choices[choices.length - 1];
  const mint = async () => { const r = await client!.mint({ role: pick, label: label.trim() }); if (!r.ok) { setMsg({ ok: false, text: r.status + ' ' + (r as any).error }); return; } setSecret(r); setLabel(''); setMsg({ ok: true, text: t('f30_tp_minted', { r: (r as any).role }) }); (refresh as any)(); };
  const revoke = async (id: any) => { const r = await client!.revoke(id); setMsg(r.ok ? { ok: true, text: t('f30_tp_revoked') } : { ok: false, text: r.status + ' ' + (r as any).error }); (refresh as any)(); };
  return (
    <Sec title={t('f30_tp')} testid="f30-tp" right={<Btn onClick={() => client && (refresh as any)()} disabled={!client} testid="f30-tp-refresh">{t('f30_tp_refresh')}</Btn>}>
      <div className="c11-note" data-testid="f30-tp-state">{st.state === 'ok' ? t('f30_tp_who', { u: (st as any).user, o: (st as any).orgName || (st as any).org, r: (st as any).member }) : st.state === 'loading' ? t('f30_tp_loading') : t('f30_tp_none')}</div>
      {st.state === 'ok' ? (
        <>
          <Row><Lab label={t('f30_tp_label')}><input type="text" value={label} maxLength={80} onChange={(e: any) => setLabel(e.target.value)} data-testid="f30-tp-label" placeholder="nightly" /></Lab>
            <Lab label={t('f30_tp_scope')}><select value={pick} onChange={(e: any) => setRole(e.target.value)} data-testid="f30-tp-role">{choices.map((r: any) => <option key={r} value={r}>{r}</option>)}</select></Lab>
            <Btn kind="primary" onClick={mint} testid="f30-tp-mint">{t('f30_tp_mint')}</Btn></Row>
          {secret ? <Row><code className="c11-code" data-testid="f30-tp-secret">{secret.token}</code><Btn onClick={() => copyText(api, secret.token)} testid="f30-tp-copy">{t('f30_tp_copy')}</Btn><Btn onClick={() => setSecret(null)} testid="f30-tp-done">{t('f30_tp_done')}</Btn><span className="c11-note">{t('f30_tp_once')}</span></Row> : null}
          {msg ? <Chip kind={msg.ok ? 'good' : 'bad'} testid="f30-tp-msg">{msg.text}</Chip> : null}
          <table className="c11-tbl" data-testid="f30-tp-table"><thead><tr><th>{t('f30_tp_label')}</th><th>{t('f30_tp_token')}</th><th>{t('f30_tp_scope')}</th><th>{t('f30_tp_created')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
            <tbody>{rows.map((r: any) => <tr key={r.id} data-testid={'f30-tp-row-' + r.id} data-revoked={r.revoked ? '1' : '0'}><td>{r.label || '-'}</td><td className="c11-mono">{r.masked}</td><td><Chip kind="info">{r.role}</Chip></td><td className="c11-mono">{String(r.createdAt || '').slice(0, 16).replace('T', ' ')}</td>
              <td>{r.revoked ? <Chip kind="na">{t('f30_tp_revoked_chip')}</Chip> : <Btn onClick={() => revoke(r.id)} testid={'f30-tp-revoke-' + r.id}>{t('f30_tp_revoke')}</Btn>}</td></tr>)}</tbody></table>
          {!rows.length ? <div className="c11-note" data-testid="f30-tp-empty">{t('f30_tp_empty')}</div> : null}
        </>) : null}
      <div className="c11-note">{t('f30_tp_note')}</div>
    </Sec>
  );
}
function HostedApi({ t, E, api }: any) {
  const [member, setMember] = React.useState('admin'), [token, setToken] = React.useState(''), [org, setOrg] = React.useState('own'), [pstate, setPstate] = React.useState('active');
  const [script, setScript] = React.useState('PROJSAVEAS (X, 1, out);'), [out, setOut] = React.useState<any>(null);
  const eff = effectiveRole(member, token || null);
  const send = () => {
    if (org !== 'own') { setOut({ status: 404, body: { error: 'not found' } }); return; }
    const r = hostedRun({ E, role: eff, project: { id: 'p1', archived: pstate === 'archived', readOnly: pstate === 'readonly' }, body: { script, files: Object.fromEntries(fsFor().list().map((f: any) => [f, 'x'])) } } as any);
    setOut(r);
  };
  return (
    <>
      <Sec title={t('f30_hosted')} testid="f30-hosted">
        <div className="c11-code" data-testid="f30-route">POST /api/orgs/:org/scripts/run{'\n'}Authorization: Bearer smt_...   {'{'} "script": "PROJCALCSCHED ();", "files": {'{'} "in/a.txt": "..." {'}'}, "macros": "CODE = CF", "dryRun": false {'}'}</div>
        <div className="c11-note">{t('f30_limits', { s: LIMITS.script, f: LIMITS.files, b: LIMITS.fileBytes })}</div>
      </Sec>
      <div className="c11-cols">
        <Sec title={t('f30_codes')} testid="f30-codes"><table className="c11-tbl"><tbody>{HTTP_CODES.map(([c, s]: any) => <tr key={c} data-testid={'f30-code-' + c}><td><Chip kind={c === 200 ? 'good' : c === 402 ? 'warn' : 'bad'}>{c}</Chip></td><td>{s}</td></tr>)}</tbody></table></Sec>
        <Sec title={t('f30_tokens')} testid="f30-tokens"><ul className="c11-list">{TOKEN_RULES.map((r: any, i?: any) => <li key={i} data-testid="f30-token-rule">{r}</li>)}</ul></Sec>
      </div>
      <TokenPanel t={t} api={api} />
      <Sec title={t('f30_try')} testid="f30-try">
        <div className="c11-note">{t('f30_try_note')}</div>
        <Row>
          <Lab label={t('f30_org')}><select value={org} onChange={(e: any) => setOrg(e.target.value)} data-testid="f30-org"><option value="own">{t('f30_org_own')}</option><option value="other">{t('f30_org_other')}</option></select></Lab>
          <Lab label={t('f30_member')}><select value={member} onChange={(e: any) => setMember(e.target.value)} data-testid="f30-member">{['viewer', 'planner', 'admin'].map((r: any) => <option key={r} value={r}>{r}</option>)}</select></Lab>
          <Lab label={t('f30_token')}><select value={token} onChange={(e: any) => setToken(e.target.value)} data-testid="f30-tokenrole"><option value="">{t('f30_no_token')}</option>{['viewer', 'planner', 'admin'].map((r: any) => <option key={r} value={r}>{r}</option>)}</select></Lab>
          <Lab label={t('f30_pstate')}><select value={pstate} onChange={(e: any) => setPstate(e.target.value)} data-testid="f30-pstate"><option value="active">{t('f35_state_active')}</option><option value="readonly">{t('f35_state_readonly')}</option><option value="archived">{t('f35_state_archived')}</option></select></Lab>
          <Chip kind="info" testid="f30-effective">{t('f30_effective', { r: eff })}</Chip>
        </Row>
        <Row><input type="text" style={{ flex: 1, minWidth: 260, fontFamily: 'var(--font-mono, monospace)' }} value={script} onChange={(e: any) => setScript(e.target.value)} data-testid="f30-try-script" aria-label={t('f30_try_script')} /><Btn kind="primary" onClick={send} testid="f30-try-send">{t('f30_send')}</Btn></Row>
        {out ? <div data-testid="f30-try-result" data-status={out.status}><Row><Chip kind={out.status === 200 ? 'good' : out.status === 402 ? 'warn' : 'bad'} testid="f30-try-status">{out.status}</Chip>{out.body.code ? <Chip kind="na" testid="f30-try-code">{out.body.code}</Chip> : null}<span className="c11-note">{out.body.error || t('f30_try_exit', { n: out.body.exit })}</span></Row>
          <pre className="c11-code" style={{ maxHeight: 130 }}>{JSON.stringify({ ...out.body, log: out.body.log ? out.body.log.slice(0, 4) : undefined }, null, 2)}</pre></div> : null}
      </Sec>
    </>
  );
}

// ---------------------------------------------------------------- OpenAPI
function OpenApi({ t, api }: any) {
  const [q, setQ] = React.useState(''), [tag, setTag] = React.useState('');
  const tags = [...new Set(ROUTES.map((r: any) => r.tag))];
  const list = ROUTES.filter((r: any) => (!tag || r.tag === tag) && (!q || (r.method + ' ' + r.path + ' ' + r.summary).toLowerCase().includes(q.toLowerCase())));
  const doc = () => JSON.stringify(openApi(ROUTES, { title: 'Solvarium API', version: '1' }), null, 2);
  return (
    <Sec title={t('f30_openapi', { n: ROUTES.length })} testid="f30-openapi" right={<><Btn onClick={() => copyText(api, doc())} testid="f30-oa-copy">{t('f30_copy_json')}</Btn><Btn onClick={() => download(api, 'openapi.json', doc())} testid="f30-oa-download">{t('f30_download')}</Btn></>}>
      <Row><input type="search" value={q} onChange={(e: any) => setQ(e.target.value)} placeholder={t('f30_oa_search')} data-testid="f30-oa-search" aria-label={t('f30_oa_search')} />
        <select value={tag} onChange={(e: any) => setTag(e.target.value)} data-testid="f30-oa-tag" aria-label={t('f30_oa_tag')}><option value="">{t('f30_oa_alltags')}</option>{tags.map((x: any) => <option key={x} value={x}>{x}</option>)}</select>
        <span className="c11-note" data-testid="f30-oa-count">{t('f30_oa_count', { n: list.length, m: ROUTES.length })}</span></Row>
      <div className="c11-scroll" style={{ maxHeight: 420 }}><table className="c11-tbl" data-testid="f30-oa-table"><thead><tr><th>{t('f30_oa_method')}</th><th>{t('f30_oa_path')}</th><th>{t('f30_oa_summary')}</th><th>{t('f30_oa_auth')}</th><th>{t('f30_oa_codes')}</th></tr></thead>
        <tbody>{list.map((r: any) => <tr key={r.method + r.path} data-testid="f30-route-row" data-route={r.method + ' ' + r.path}><td><Chip kind={(methodKind as any)[r.method]}>{r.method}</Chip></td><td className="c11-mono">{r.path}</td><td>{r.summary}</td><td>{r.auth}{r.role ? ' · ' + r.role : ''}</td><td className="c11-mono">{r.codes.join(' ')}</td></tr>)}</tbody></table></div>
    </Sec>
  );
}

// ---------------------------------------------------------------- bindings
function Bindings({ t, api, E }: any) {
  const [lang, setLang] = React.useState('js'), [name, setName] = React.useState('PROJCALCSCHED'), [args, setArgs] = React.useState(''), [out, setOut] = React.useState<any>(null);
  const project = api.project();
  const runCommand = () => { const r = apiCommand(name.trim(), args.split(',').map((s: any) => s.trim()).filter(Boolean), { E, project, role: 'planner', startDate: api.app.state.startDate }); setOut({ kind: 'command', data: r }); };
  const runRun = () => { const r = apiRun('PROJCALCSCHED ();\nPROJCALCCOST ();', { E, project, role: 'planner', startDate: api.app.state.startDate }); setOut({ kind: 'run', data: { exit: r.exit, reports: r.reports, stats: r.stats } }); };
  const sample = lang === 'js' ? jsSample() : pythonSample();
  return (
    <>
      <Sec title={t('f30_bindings')} testid="f30-bindings" right={<><Btn kind={lang === 'js' ? 'primary' : ''} onClick={() => setLang('js')} testid="f30-lang-js">JavaScript</Btn><Btn kind={lang === 'py' ? 'primary' : ''} onClick={() => setLang('py')} testid="f30-lang-py">Python</Btn></>}>
        <pre className="c11-code" data-testid="f30-sample">{sample}</pre><Row><Btn onClick={() => copyText(api, sample)} testid="f30-sample-copy">{t('f30_copy_sample')}</Btn></Row>
      </Sec>
      <Sec title={t('f30_bind_try')} testid="f30-bind-try">
        <div className="c11-note">{t('f30_bind_note')}</div>
        <Row><Lab label="command(name, args)"><input type="text" value={name} onChange={(e: any) => setName(e.target.value)} data-testid="f30-bind-name" /></Lab><Lab label="args"><input type="text" value={args} onChange={(e: any) => setArgs(e.target.value)} data-testid="f30-bind-args" placeholder="a, b" /></Lab>
          <Btn kind="primary" onClick={runCommand} testid="f30-bind-command">command()</Btn><Btn onClick={runRun} testid="f30-bind-run">run()</Btn></Row>
        {out ? <pre className="c11-code" style={{ maxHeight: 200 }} data-testid="f30-bind-out" data-kind={out.kind}>{JSON.stringify(out.data, null, 2)}</pre> : null}
      </Sec>
    </>
  );
}

// ---------------------------------------------------------------- regression harness
function checkOf(id: any, E?: any) {
  const stand = () => goldenReplay(E);
  if (id === 'R1') return { ok: (stand as any)!().find((g: any) => g.id === 's1').standIn.ok, got: 'script 1' };
  if (id === 'R2') return { ok: (stand as any)!().find((g: any) => g.id === 's2').standIn.ok, got: 'script 2' };
  if (id === 'R3') { const r = createSession({ E, fs: fsFor(), macros: { CODE: 'CF' } }).run(NIGHTLY); return { ok: r.exit === 1 && r.stats.warnings === 2, got: 'exit ' + r.exit + ', ' + r.stats.warnings + ' warnings' }; }
  if (id === 'R4') { const p = parityOf(E, NIGHTLY, fsFor, { macros: { CODE: 'CF' } }); return { ok: p.identical, got: p.identical ? 'identical' : 'differs' }; }
  if (id === 'R5') { const r = createSession({ E, fs: fsFor(), role: 'viewer' }).run('PROJSAVEAS (X, 1, out);'), h = createSession({ E, fs: fsFor(), hidden: (c: any) => c === 'A9' }).run('SM_SETDUR (A9, 1);'); return { ok: r.exit === 2 && r.log.some((e: any) => e.code === 403), got: 'viewer ' + ((r.log.find((e: any) => e.code) || {}) as any).code + (h.log.some((e: any) => e.code === 404) ? ', hidden 404' : '') }; }
  if (id === 'R6') { const r = hostedRun({ E, role: 'admin', project: { id: 'p', archived: true }, body: { script: 'PROJSAVEAS (X, 1, out);' } } as any); return { ok: r.status === 402, got: 'HTTP ' + r.status }; }
  return { ok: false, got: '' };
}
function Regression({ t, E, api }: any) {
  const [res, setRes] = React.useState({}), [sq, setSq] = React.useState(''), suites = React.useMemo(() => suitesFrom(PKG_SCRIPTS), []);
  const shown = suites.filter((s: any) => !sq || s.id.includes(sq.toLowerCase()));
  const runAll = () => { const o = {}; for (const r of REGRESSION) { try { (o as any)[r.id] = checkOf(r.id, E); } catch (e) { (o as any)[r.id] = { ok: false, got: String((e as any).message || e) }; } } setRes(o); };
  const passed = Object.values(res).filter((x: any) => x.ok).length;
  return (
    <Sec title={t('f30_regression')} testid="f30-regression" right={<Btn kind="primary" onClick={runAll} testid="f30-reg-run">{t('f30_reg_run')}</Btn>}>
      <div className="c11-note">{t('f30_reg_note')}</div>
      <table className="c11-tbl"><thead><tr><th>#</th><th>{t('f30_reg_name')}</th><th>{t('f30_reg_exit')}</th><th>{t('f30_reg_suite')}</th><th>{t('f30_reg_result')}</th></tr></thead>
        <tbody>{REGRESSION.map((r: any) => <tr key={r.id} data-testid={'f30-reg-' + r.id}><td>{r.id}</td><td>{r.name}</td><td>{r.exit}</td><td className="c11-mono">{r.suite}</td>
          <td>{(res as any)[r.id] ? <Chip kind={(res as any)[r.id].ok ? 'good' : 'bad'} testid={'f30-reg-result-' + r.id}>{(res as any)[r.id].ok ? t('f30_pass') : t('f30_fail')}</Chip> : <span className="c11-note">-</span>} <span className="c11-note">{(res as any)[r.id] ? (res as any)[r.id].got : ''}</span></td></tr>)}</tbody></table>
      {Object.keys(res).length ? <div className="c11-kpis" style={{ marginTop: 8 }}><Kpi label={t('f30_reg_passed')} value={passed + ' / ' + REGRESSION.length} testid="f30-reg-total" /></div> : null}
      <h4 style={{ margin: '14px 0 4px' }} data-testid="f30-suites-title">{t('f30_suites', { n: suites.length })}</h4>
      <div className="c11-note">{t('f30_suites_note')}</div>
      <Row><input type="search" value={sq} onChange={(e: any) => setSq(e.target.value)} placeholder={t('f30_suites_search')} aria-label={t('f30_suites_search')} data-testid="f30-suites-search" /><span className="c11-note" data-testid="f30-suites-count">{t('f30_suites_count', { n: shown.length, m: suites.length })}</span></Row>
      <div className="c11-scroll" style={{ maxHeight: 300 }}><table className="c11-tbl" data-testid="f30-suites"><thead><tr><th>{t('f30_suite')}</th><th>{t('f30_suite_cmd')}</th><th>{t('f30_suite_kind')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
        <tbody>{shown.map((s: any) => <tr key={s.id} data-testid={'f30-suite-' + s.id} data-kind={s.kind}><td>{s.name}</td><td className="c11-mono">{s.cmd}</td><td><Chip kind={s.kind === 'browser' ? 'info' : 'na'}>{t('f30_kind_' + s.kind)}</Chip></td><td><Btn onClick={() => copyText(api, s.cmd)} testid={'f30-suite-copy-' + s.id}>{t('f30_copy_cmd')}</Btn></td></tr>)}</tbody></table></div>
    </Sec>
  );
}
