// F29 About, offline, platforms and privacy: the version / data-format stamp, release notes read from CHANGELOG.md, the single-file size meter,
// the delivery forms, the offline ZIP and file-name rule, the offline status table, supported platforms, and the privacy settings (telemetry off, crash report opt-in).
import React from 'react';
import changelog from '../../../../CHANGELOG.md?raw';
import { APP_VERSION, APP_COMMIT } from '../../version.js';
import { BUDGET_BYTES, CEILING_BYTES, sizeMeter, sizeFromChangelog, dataFormatOf, fileStem, zipName, xmlName, releaseNotes, OFFLINE, PLATFORMS, NODE_MIN, NODE_CI, bitnessNote, DELIVERY, crashReport, containsProject, analyticsHits } from '../logic/about.ts';
import indexHtml from '../../../index.html?raw';
import pkgText from '../../../package.json?raw';
import { Chip, Btn, Sec, Kpi, Tabs, Bar, Check, copyText, winTip, onCtx, tipProps } from './c10kit.tsx';
import { KINDS as USAGE_KINDS, canToggle, serverTotals, localCounts } from '../logic/usageCounters.ts';
import { STORAGE_KEYS } from '../../ids.ts';
import { SUPPORT_PREF, validAddress } from '../logic/helpPages.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

const STORE_KEY = STORAGE_KEYS.projects;
const kind = { ok: 'good', 'over-budget': 'warn', 'over-ceiling': 'bad', unknown: 'na' };
const num = (n: any) => Number(n).toLocaleString('en-US');
const is64 = () => /x86_64|x64|win64|wow64|arm64|aarch64|intel mac/i.test((typeof navigator !== 'undefined' && navigator.userAgent) || '');
const platformName = () => { const u = (typeof navigator !== 'undefined' && navigator.userAgent) || ''; return (/Windows/.test(u) ? 'Win' : /Mac/.test(u) ? 'macOS' : /Linux/.test(u) ? 'Linux' : 'Other') + (is64() ? ' 64-bit' : ''); };

export default function F29Window({ api }: WinWindowProps) {
  const t = api.t, prefs = api.prefs('F29');
  const [tab, setTab] = React.useState('about');
  const [picked, setPicked] = React.useState<any>(null); // { name, size } of a built single-file page the user measured
  const [copied, setCopied] = React.useState('');
  const [online, setOnline] = React.useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const [crashOn, setCrashOn] = React.useState(() => !!prefs.get('crash', false));
  const [lastErr, setLastErr] = React.useState<any>(null);
  const [usageOn, setUsageOn] = React.useState(() => !!prefs.get('usage', false)), [usage, setUsage] = React.useState<any>(null);
  const owner = canToggle(api.role());
  const [addr, setAddr] = React.useState(() => String(prefs.get(SUPPORT_PREF, '') || '')), [addrMsg, setAddrMsg] = React.useState('');   // A-05: the support address of Help > Support
  const saveAddr = () => { const a = addr.trim(); if (a && !validAddress(a)) { setAddrMsg('bad'); return; } prefs.set(SUPPORT_PREF, a); setAddr(a); setAddrMsg(a ? 'saved' : 'cleared'); };
  React.useEffect(() => {              // counters on: the server recorder when it answers (signed-in operator), else what this browser stores
    if (!usageOn) { setUsage(null); return undefined; }
    let live = true; const rd = (k: any, d?: any) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch { return d; } };
    const local = { source: 'local', counts: localCounts({ updates: rd(STORAGE_KEYS.updates, []), projects: rd(STORAGE_KEYS.projects, null), sessions: rd(STORAGE_KEYS.sessions, []) }) };
    setUsage(local);
    (typeof fetch === 'function' ? fetch('/api/ops/usage?period=month', { credentials: 'same-origin' }).then((r: any) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null)).then((j: any) => {
      const tot = serverTotals(j); if (live && tot) setUsage({ source: 'server', counts: tot });
    });
    return () => { live = false; };
  }, [usageOn]);
  const toggleUsage = (v: any) => { if (!owner) return; setUsageOn(v); prefs.set('usage', v); };
  React.useEffect(() => { const up = () => setOnline(true), down = () => setOnline(false); window.addEventListener('online', up); window.addEventListener('offline', down); return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); }; }, []);
  React.useEffect(() => {
    if (!crashOn) { setLastErr(null); return undefined; }
    const h = (e: any) => setLastErr(e && e.error ? e.error : { name: 'Error', message: String((e && e.message) || ''), stack: '' });
    window.addEventListener('error', h); return () => window.removeEventListener('error', h);
  }, [crashOn]);

  const act = api.app.projActive ? api.app.projActive() : null; // { project, cutoff } of the open saved version
  const proj = api.project();
  const code = act ? act.project.code : '', label = act ? act.cutoff.label : '', dd = act ? String(act.cutoff.cutoff_date || '').slice(0, 10) : '';
  const stem = fileStem(code, label, dd);
  const fromLog = React.useMemo(() => sizeFromChangelog(changelog), []);
  const bytes = picked ? picked.size : fromLog;
  const meter = sizeMeter(bytes);
  const notes = React.useMemo(() => releaseNotes(changelog, 3), []);
  const hits = React.useMemo(() => { try { return analyticsHits(JSON.parse(pkgText), indexHtml); } catch { return []; } }, []);
  const fallbacks = OFFLINE.filter((r: any) => r.state === 'falls-back').length;
  const fileProto = typeof location !== 'undefined' && location.protocol === 'file:';

  const buildInfo = [`Solvarium ${APP_VERSION}`, `commit ${APP_COMMIT}`, `data format ${dataFormatOf(STORE_KEY)}`, act ? `open version ${code} · ${label} · ${dd}` : 'no saved version open', `platform ${platformName()}`].join('\n');
  const doCopy = (id: any, text?: any) => copyText(text).then(() => { setCopied(id); setTimeout(() => setCopied((c: any) => (c === id ? '' : c)), 1500); });
  const pick = (e: any) => { const f = e.target.files && e.target.files[0]; setPicked(f ? { name: f.name, size: f.size } : null); };
  const [health, setHealth] = React.useState<any>(null);   // GET /healthz of the server that served this page; null while asking, false when nothing answers (a static build)
  React.useEffect(() => {
    let live = true;
    (typeof fetch === 'function' ? fetch('/healthz').then((r: any) => (r.ok ? r.json() : false)).catch(() => false) : Promise.resolve(false)).then((j: any) => { if (live) setHealth(j && typeof j === 'object' && j.ok ? j : false); });
    return () => { live = false; };
  }, []);
  const toggleCrash = (b: any) => { setCrashOn(b); prefs.set('crash', b); };

  const sample = React.useMemo(() => { const e = new TypeError('cannot read properties of undefined'); e.stack = 'TypeError: x\n    at solveCPM (engine.js:1:1)\n    at onLevel (App.js:1:1)'; return e; }, []);
  const err = crashOn && lastErr ? lastErr : sample;
  const report = React.useMemo(() => crashReport(err, { app: APP_VERSION, commit: APP_COMMIT, platform: platformName() }, proj), [err, proj]);
  const reportText = JSON.stringify(report, null, 2);
  const leaks = containsProject(report, proj);

  const About = () => (
    <>
      <Sec title={t('ws.f29.sec_stamp')} right={<span className="c4-muted">{t('ws.f29.stamp_sub')}</span>} testid="f29-stamp">
        <div className="c4-kpis">
          <Kpi label={t('ws.f29.k_version')} value={APP_VERSION} sub={t('ws.f29.k_version_s')} testid="f29-k-version" />
          <Kpi label={t('ws.f29.k_commit')} value={APP_COMMIT} sub={t('ws.f29.k_commit_s')} testid="f29-k-commit" />
          <Kpi label={t('ws.f29.k_format')} value={String(dataFormatOf(STORE_KEY))} sub={t('ws.f29.k_format_s')} testid="f29-k-format" />
          <Kpi label={t('ws.f29.k_open')} value={act ? code + ' · ' + label : t('ws.f29.k_open_none')} sub={act ? t('ws.f29.k_open_s', { d: dd }) : ''} testid="f29-k-open" />
        </div>
        <div className="c10-filters" style={{ marginTop: 8 }}>
          <Btn onClick={() => doCopy('build', buildInfo)} tip="ws.f29.tip_copy_build" testid="f29-copy-build">{copied === 'build' ? t('ws.f29.copied') : t('ws.f29.copy_build')}</Btn>
        </div>
        <div className="c10-filters" style={{ marginTop: 8 }} data-testid="f29-health">
          <span className="c4-muted">{t('ws.f29.health')}</span>
          {health ? <code className="c4-mono" data-testid="f29-health-json">{JSON.stringify(health)}</code> : <span className="c4-muted" data-testid="f29-health-none">{health === null ? '…' : t('ws.f29.health_none')}</span>}
        </div>
        <div className="c10-note" style={{ marginTop: 6 }} data-testid="f29-checklist">{t('ws.f29.checklist')}</div>
      </Sec>
      <Sec title={t('ws.f29.notes')} right={<span className="c4-muted">{t('ws.f29.notes_sub')}</span>} testid="f29-notes">
        {notes.map((n: any) => (
          <div key={n.version} className="c10-step" data-testid="f29-note">
            <b style={{ minWidth: 86 }}>{n.version === 'Unreleased' ? t('ws.f29.unreleased') : n.version}</b>
            <span className="c4-muted" style={{ minWidth: 78 }}>{n.date || ''}</span>
            <span style={{ fontSize: 12.5 }}>{n.text}</span>
          </div>))}
      </Sec>
      <Sec title={t('ws.f29.sec_size')} right={<span className="c4-muted">{t('ws.f29.size_sub', { b: num(BUDGET_BYTES) })}</span>} testid="f29-size">
        {meter.state === 'unknown' ? <div className="c10-note" data-testid="f29-size-none">{t('ws.f29.size_none')}</div> : (
          <>
            <div className="c4-kpis">
              <Kpi label={t('ws.f29.size_kb', { kb: meter.kb })} value={t('ws.f29.size_pct', { p: meter.pct })} sub={t('ws.f29.size_bytes', { n: num(bytes) })} testid="f29-size-kpi" />
              <Kpi label={t('ws.f29.sec_size')} value={t('ws.f29.st_' + meter.state.replace(/-/g, '_'))} sub={meter.over ? t('ws.f29.size_over', { n: num(meter.over) }) : t('ws.f29.size_headroom', { n: num(meter.headroom) })} testid="f29-size-state" />
            </div>
            <div style={{ margin: '8px 0 2px' }}><Bar pct={Math.min(100, (meter as any).pct)} /></div>
            <div className="c10-filters"><Chip kind={(kind as any)[meter.state]} testid="f29-size-chip">{t('ws.f29.st_' + meter.state.replace(/-/g, '_'))}</Chip><span className="c4-muted" data-testid="f29-size-src">{picked ? t('ws.f29.size_src_file', { n: picked.name }) : t('ws.f29.size_src_log')} · {t('ws.f29.size_bytes', { n: num(CEILING_BYTES) })} max</span></div>
          </>)}
        <div className="c10-filters" style={{ marginTop: 8 }}>
          <label className="c4-muted" {...tipProps('ws.f29.tip_pick')}>{t('ws.f29.pick_file')} <input type="file" accept=".html,text/html" onChange={pick} data-testid="f29-size-file" /></label>
        </div>
        <div className="c4-muted" style={{ fontSize: 11.5, marginTop: 6 }}>{t('ws.f29.size_cmd')}</div>
      </Sec>
      <Sec title={t('ws.f29.sec_delivery')} testid="f29-delivery">
        <div className="c10-two">{DELIVERY.map((d: any) => (
          <div key={d.id} className="c10-card" data-testid={'f29-d-' + d.id}>
            <h5>{t('ws.f29.d_' + d.id)} <Chip kind={d.state === 'built' ? 'good' : 'na'}>{t('ws.f29.s_' + d.state)}</Chip></h5>
            <p>{t('ws.f29.d_' + d.id + '_t')}</p>
          </div>))}</div>
      </Sec>
      <Sec title={t('ws.uia.a5_su_sec')} testid="f29-support">
        <form noValidate onSubmit={(e: any) => { e.preventDefault(); if (owner) saveAddr(); }} className="c10-filters">
          <label className="c4-muted" htmlFor="f29-support-addr">{t('ws.uia.a5_su_label')}</label>
          <input id="f29-support-addr" className="c10-input" style={{ width: 280, maxWidth: "100%" }} type="email" value={addr} maxLength={254} disabled={!owner} onChange={(e: any) => { setAddr(e.target.value); setAddrMsg(''); }} aria-describedby="f29-support-hint" aria-invalid={addrMsg === 'bad' ? 'true' : undefined} data-testid="f29-support-addr" />
          <button type="submit" className="c4-btn" disabled={!owner} data-testid="f29-support-save">{t('ws.uia.a5_su_save')}</button>
        </form>
        <div className="c10-note" id="f29-support-hint" data-testid="f29-support-hint" style={{ marginTop: 6 }}>{owner ? (prefs.get(SUPPORT_PREF, '') ? t('ws.uia.a5_su_hint_set') : t('ws.uia.a5_su_hint_empty')) : t('ws.uia.a5_su_owner')}</div>
        <div role={addrMsg === 'bad' ? 'alert' : 'status'} className="c10-note" data-testid="f29-support-msg" style={addrMsg === 'bad' ? { color: 'var(--bad, #b3261e)' } : undefined}>{addrMsg ? t('ws.uia.a5_su_' + (addrMsg === 'bad' ? 'bad' : addrMsg)) : ''}</div>
      </Sec>
    </>
  );

  const Offline = () => (
    <>
      <Sec title={t('ws.f29.sec_zip')} right={<span className="c4-muted">{t('ws.f29.zip_sub')}</span>} testid="f29-zip">
        <div className="c4-kpis">
          <Kpi label={t('ws.f29.zip_name')} value={zipName(code, label, dd)} testid="f29-zip-name" />
          <Kpi label={t('ws.f29.xml_name')} value={xmlName(code, label, dd)} testid="f29-xml-name" />
          <Kpi label={t('ws.f29.rule')} value={t('ws.f29.rule_text')} sub={stem === 'project' ? '' : stem} testid="f29-rule" />
        </div>
        <div className="c10-filters" style={{ marginTop: 8 }}>
          <Btn kind="primary" onClick={() => api.app.onExportZip && api.app.onExportZip()} disabled={!proj} tip="ws.f29.tip_zip" testid="f29-zip-btn">{t('ws.f29.zip_btn')}</Btn>
        </div>
        <div className="c10-note" style={{ marginTop: 8 }} data-testid="f29-naming-open">{t('ws.f29.naming_open')}</div>
      </Sec>
      <Sec title={t('ws.f29.sec_offline')} right={<span className="c4-muted">{t('ws.f29.offline_sub')}</span>} testid="f29-offline">
        <div className="c10-filters" data-testid="f29-net">
          <Chip kind={online ? 'good' : 'warn'} testid="f29-net-chip">{online ? t('ws.f29.net_online') : t('ws.f29.net_offline')}</Chip>
          <span className="c4-muted">{fileProto ? t('ws.f29.net_file') : t('ws.f29.net_web')}</span>
        </div>
        <div style={{ fontSize: 12.5, margin: '6px 0' }}>{t('ws.f29.net_all', { n: fallbacks })}</div>
        <div className="c10-tbl-wrap"><table className="c4-tbl" data-testid="f29-offline-table">
          <thead><tr><th>{t('ws.f29.th_feature')}</th><th>{t('ws.f29.th_network')}</th><th>{t('ws.f29.th_offline')}</th></tr></thead>
          <tbody>{OFFLINE.map((r: any) => (
            <tr key={r.id} data-testid={'f29-off-' + r.id}>
              <td><b>{t('ws.f29.f_' + r.id)}</b></td>
              <td>{r.optional ? t('ws.f29.optional') : t('ws.f29.not_needed')}</td>
              <td><Chip kind={r.state === 'works' ? 'good' : r.state === 'open' ? 'warn' : 'na'}>{t('ws.f29.o_' + r.state.replace(/-/g, '_'))}</Chip> <span style={{ fontSize: 12 }}>{t('ws.f29.fd_' + r.id)}</span></td>
            </tr>))}</tbody>
        </table></div>
      </Sec>
    </>
  );

  const Platforms = () => (
    <>
      <Sec title={t('ws.f29.sec_platforms')} right={<span className="c4-muted">{t('ws.f29.platforms_sub')}</span>} testid="f29-platforms">
        <div className="c10-tbl-wrap"><table className="c4-tbl" data-testid="f29-platform-table">
          <thead><tr><th>{t('ws.f29.th_platform')}</th><th>{t('ws.f29.th_arch')}</th><th>{t('ws.f29.th_runs')}</th><th>{t('ws.f29.th_ci')}</th></tr></thead>
          <tbody>{PLATFORMS.map((p: any) => (
            <tr key={p.id} data-testid={'f29-pf-' + p.id}>
              <td>{p.os}</td><td>{p.arch}</td><td>{p.id.startsWith('win') && p.arch === 'x64' ? t('ws.f29.run_win') : t('ws.f29.run_browser')}</td>
              <td><Chip kind={p.ci ? 'good' : 'na'}>{p.ci ? t('ws.f29.ci_yes') : t('ws.f29.ci_no')}</Chip></td>
            </tr>))}</tbody>
        </table></div>
        <div className="c10-note" style={{ marginTop: 8 }} data-testid="f29-bits"><b>{t(bitnessNote(false))}</b><div className="c4-muted">{t('ws.f29.bits_now', { b: platformName() })}</div></div>
        <div className="c10-card" style={{ marginTop: 8 }} data-testid="f29-api"><h5>{t('ws.f29.api_title')}</h5><p>{t('ws.f29.api_node', { n: NODE_MIN, c: NODE_CI })}</p></div>
        <div className="c4-muted" style={{ fontSize: 11.5, marginTop: 6 }}>{t('ws.f29.ci_note')}</div>
      </Sec>
    </>
  );

  const Privacy = () => (
    <>
      <Sec title={t('ws.f29.sec_privacy')} right={<span className="c4-muted">{t('ws.f29.privacy_sub')}</span>} testid="f29-privacy">
        <div className="c10-card" data-testid="f29-telemetry">
          <h5>{t('ws.f29.tel_title')} <Chip kind="good" testid="f29-tel-state">{t('ws.f29.tel_off')}</Chip></h5>
          <p>{t('ws.f29.tel_text')}</p>
          <p className="c4-muted" data-testid="f29-tel-scan">{t('ws.f29.tel_scan', { n: hits.length })}</p>
        </div>
        <div className="c10-card" style={{ marginTop: 8 }} data-testid="f29-crash">
          <h5>{t('ws.f29.crash_title')} <Chip kind={crashOn ? 'warn' : 'good'} testid="f29-crash-state">{crashOn ? 'ON' : t('ws.f29.tel_off')}</Chip></h5>
          <p>{t('ws.f29.crash_text')}</p>
          <span {...tipProps('ws.f29.tip_crash')}><Check checked={crashOn} onChange={toggleCrash} label={t('ws.f29.crash_label')} sub={t('ws.f29.crash_sub')} testid="f29-crash-toggle" /></span>
          <div className="c10-note" data-testid="f29-crash-nosend">{t('ws.f29.crash_nosend')}</div>
          <h5 style={{ margin: '10px 0 4px' }}>{t('ws.f29.crash_prev')} <span className="c4-muted">{crashOn && lastErr ? t('ws.f29.crash_last') : t('ws.f29.crash_sample')}</span></h5>
          <pre className="c10-pre" data-testid="f29-crash-report">{reportText}</pre>
          <div className="c10-filters" style={{ marginTop: 6 }}>
            <Btn onClick={() => doCopy('crash', reportText)} tip="ws.f29.tip_crash_copy" testid="f29-crash-copy">{copied === 'crash' ? t('ws.f29.copied') : t('ws.f29.crash_copy')}</Btn>
            <span className={leaks ? 'c10-no' : 'c10-ok'} data-testid="f29-crash-check">{leaks ? t('ws.f29.crash_leak') : t('ws.f29.crash_clean')}</span>
          </div>
        </div>
        <div className="c10-card" style={{ marginTop: 8 }} data-testid="f29-usage"><h5>{t('ws.f29.usage_title')} <Chip kind={usageOn ? 'warn' : 'good'} testid="f29-usage-state">{usageOn ? 'ON' : t('ws.f29.tel_off')}</Chip></h5><p>{t('ws.f29.usage_text')}</p>
          <span {...tipProps('ws.f29.tip_usage')}><Check checked={usageOn} off={!owner} onChange={toggleUsage} label={t('ws.f29.usage_label')} sub={owner ? t('ws.f29.usage_sub') : t('ws.f29.usage_owner')} testid="f29-usage-toggle" /></span>
          {usageOn && usage ? (
            <div data-testid="f29-usage-counters" style={{ marginTop: 6 }}>
              <div className="c4-kpis">{USAGE_KINDS.map((k: any) => <Kpi key={k} label={t('ws.f29.u_' + k.replace(/-/g, '_'))} value={usage.counts[k] == null ? '—' : num(usage.counts[k])} testid={'f29-u-' + k} />)}</div>
              <div className="c10-note" data-testid="f29-usage-source">{usage.source === 'server' ? t('ws.f29.u_server', { from: usage.counts.from, to: usage.counts.to, n: usage.counts.tenants }) : t('ws.f29.u_local')}</div>
            </div>) : null}</div>
      </Sec>
    </>
  );

  const body = { about: About, offline: Offline, platforms: Platforms, privacy: Privacy }[tab];
  return (
    <div className="c4" data-testid="f29" {...winTip('F29')} onContextMenu={onCtx(api)}>
      <div className="c4-head"><span className="c4-title">{t('ws.f29.title')}</span><span className="c4-sub">{t('ws.f29.sub')}</span></div>
      <div className="c4-body">
        <Tabs value={tab} onChange={setTab} tabs={['about', 'offline', 'platforms', 'privacy'].map((v: any) => ({ v, label: t('ws.f29.tab_' + v) }))} />
        {(body as any)()}
      </div>
    </div>
  );
}
