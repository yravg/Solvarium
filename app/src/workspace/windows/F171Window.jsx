// F171 Extensions, the local part (PLG-012, PRD 6.12): the Installed list (on / off, uninstall), install from a .solx file and the curated
// Solvarium catalogue (public/extensions/index.json, built by scripts/build-extensions.mjs). Every install goes through the consent dialog
// (board Install.dc.html): what it will be able to do by tier, what it will not, what it adds, a licence tick; an update asks only for the
// new scopes. The org store ("My company") is the server version (PLG-030) and says so here.
import React from 'react';
import { getLocale } from '../../i18n/index.js';
import { sharedRegistry } from '../../plugins/extBoot.js';
import { inspectPackage, consentModel, installPackage, uninstallPackage } from '../logic/extInstall.js';
import { Btn, Sec, Callout, Chip, Check, Tabs } from './c11kit.jsx';
import { Dialog } from './imexKit.jsx';

const ADD_KEYS = new Set(['windows', 'commands', 'templates', 'calendars', 'layouts', 'checks', 'wiki', 'fields', 'codes', 'wbs', 'reports', 'scripts']);
const CATALOGUE = '/extensions/';

export default function F171Window({ api }) {
  const t = (k, v) => api.t('ws.plg.' + k, v);
  const reg = React.useMemo(() => sharedRegistry(), []);
  const [list, setList] = React.useState(null), [cat, setCat] = React.useState(null), [tab, setTab] = React.useState('installed');
  const [dlg, setDlg] = React.useState(null), [msg, setMsg] = React.useState(null), [busy, setBusy] = React.useState(false);
  const refresh = React.useCallback(() => reg.list().then(setList).catch(() => setList([])), [reg]);
  React.useEffect(() => { refresh(); return reg.onChange(() => { refresh(); }); }, [reg, refresh]);
  React.useEffect(() => { fetch(CATALOGUE + 'index.json').then(r => (r.ok ? r.json() : null)).then(j => setCat(Array.isArray(j) ? j : false)).catch(() => setCat(false)); }, []);
  const viewer = api.role() === 'viewer', lang = getLocale() === 'id' ? 'id' : 'en';
  const app = api.app || {};
  const ctx = () => ({
    registry: reg, storage: localStorage, api, E: api.engine(), startDate: (app.state && app.state.startDate) || undefined,
    user: app.gtScope ? app.gtScope().user : 'local',
    project: app._custom && app._custom.proj ? app._custom.proj.id : '', // shortcut: the saved version's project id is the attach key of a check set; an imported file attaches nothing
  });
  const addText = (a) => (ADD_KEYS.has(a.kind) ? t('add_' + a.kind, { n: a.n }) : t('add_other', { n: a.n, kind: a.kind }));

  const open = (pkg) => {
    const prev = (list || []).find(r => r.key === pkg.manifest.key);
    setMsg(null); setDlg({ pkg, model: consentModel(pkg.manifest, { files: pkg.files, previous: prev ? prev.manifest : null, lang }), terms: false });
  };
  const fromBytes = (bytes) => { const r = inspectPackage(bytes); if (r.ok) open(r); else setMsg({ kind: 'bad', text: t('st_bad_file', { why: (r.errors || []).join('; ') }) }); };
  const fromFile = async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) fromBytes(new Uint8Array(await f.arrayBuffer())); };
  const fromCat = async (c) => {
    try { const r = await fetch(CATALOGUE + c.file); if (!r.ok) throw new Error(String(r.status)); fromBytes(new Uint8Array(await r.arrayBuffer())); } catch (err) { setMsg({ kind: 'bad', text: t('st_bad_file', { why: String(err.message || err) }) }); }
  };
  const doInstall = async () => {
    setBusy(true);
    try {
      const m = dlg.model, r = await installPackage(ctx(), dlg.pkg);
      setDlg(null);
      setMsg(r.ok ? { kind: r.skipped.length ? 'warn' : 'info', text: [t('st_done_install', { name: m.name, version: m.version }), ...r.skipped].join(' ') } : { kind: 'bad', text: r.errors.join('; ') });
      if (r.ok) setTab('installed');
    } finally { setBusy(false); }
  };
  const doUninstall = async (rec) => {
    if (!window.confirm(t('st_uninstall_q', { name: rec.manifest.name }))) return;
    setBusy(true);
    try { const r = await uninstallPackage(ctx(), rec.key); setMsg(r.errors ? { kind: 'bad', text: r.errors.join('; ') } : { kind: r.kept.length ? 'warn' : 'info', text: [t('st_done_uninstall', { name: rec.manifest.name }), ...r.kept].join(' ') }); } finally { setBusy(false); }
  };
  const installedOf = (key) => (list || []).find(r => r.key === key);

  const card = (m, right, testid) => (
    <li key={m.key} className="c11-sec" data-testid={testid} style={{ listStyle: 'none', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>{m.name}</b> <span className="c11-note">{m.version}</span>{' '}
        <span className="c11-note">{t('st_by', { author: (m.author && m.author.name) || m.author || '' })}</span>{' '}
        {(m.author && m.author.verified) || m.verified ? <Chip kind="ok">{t('st_verified')}</Chip> : null}
        {m.description ? <div className="c11-note" style={{ whiteSpace: 'normal' }}>{m.description}</div> : null}
      </div>
      {right}
    </li>
  );

  return (
    <div className="c11" data-testid="f171">
      <div className="c11-head"><span className="c11-title">{t('st_title')}</span><span className="c11-sub">{t('st_sub')}</span><span className="c11-grow" />
        <label className="c11-btn" style={{ cursor: viewer ? 'not-allowed' : 'pointer' }} data-testid="f171-file-label">{t('st_from_file')}
          <input type="file" accept=".solx" onChange={fromFile} disabled={viewer || busy} data-testid="f171-file" style={{ display: 'none' }} /></label>
      </div>
      <div className="c11-body">
        {viewer ? <Callout kind="lock" testid="f171-viewer">{t('st_viewer')}</Callout> : null}
        {msg ? <Callout kind={msg.kind} testid="f171-msg">{msg.text}</Callout> : null}
        <Tabs tabs={[['installed', t('st_installed') + (list ? ' (' + list.length + ')' : '')], ['catalogue', t('st_catalogue')]]} value={tab} onChange={setTab} testid="f171-tab" />
        {tab === 'installed' ? (
          list && !list.length ? <Callout testid="f171-empty">{t('st_none')}</Callout>
            : <ul style={{ padding: 0, margin: 0 }} data-testid="f171-list">{(list || []).map(r => card(r.manifest, (
              <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <Check checked={r.enabled} off={viewer || busy} label={t('st_on')} onChange={(on) => reg.setEnabled(r.key, on)} testid={'f171-on-' + r.key} />
                <Btn kind="danger" disabled={viewer || busy} onClick={() => doUninstall(r)} testid={'f171-un-' + r.key}>{t('st_uninstall')}</Btn>
              </span>), 'f171-row-' + r.key))}</ul>
        ) : cat === false ? <Callout testid="f171-nocat">{t('st_no_catalogue')}</Callout> : (
          <ul style={{ padding: 0, margin: 0 }} data-testid="f171-cat">{(cat || []).map(c => {
            const have = installedOf(c.key), same = have && have.version === c.version;
            return card(c, same ? <Chip testid={'f171-have-' + c.key}>{t('st_is_installed', { version: c.version })}</Chip>
              : <Btn kind="primary" disabled={viewer || busy} onClick={() => fromCat(c)} testid={'f171-get-' + c.key}>{have ? t('st_update') : t('st_install')}</Btn>, 'f171-c-' + c.key);
          })}</ul>
        )}
      </div>
      {dlg ? <Consent t={t} m={dlg.model} terms={dlg.terms} busy={busy} addText={addText} onTerms={(v) => setDlg(d => ({ ...d, terms: v }))} onClose={() => setDlg(null)} onInstall={doInstall} /> : null}
    </div>
  );
}

function Consent({ t, m, terms, busy, addText, onTerms, onClose, onInstall }) {
  const title = m.update ? t('dl_update', { name: m.name, from: m.update.from, version: m.version }) : t('dl_install', { name: m.name, version: m.version });
  return (
    <Dialog title={title} sub={t('st_by', { author: m.author }) + (m.verified ? ' · ' + t('st_verified') : '')} onClose={onClose} width={560} testid="f171-dlg">
      <Sec title={m.update ? t('dl_new') : t('dl_able')} testid="f171-dlg-able">
        {m.tiers.length ? m.tiers.map(g => (
          <div key={g.tier} data-testid={'f171-dlg-tier-' + g.tier}><b>{g.tier} · {t('tier_' + g.tier)}</b>
            <ul>{g.rows.map(r => <li key={r.scope} data-scope={r.scope}>{r.text}</li>)}</ul></div>))
          : <div className="c11-note" data-testid="f171-dlg-noscope">{m.update ? t('dl_no_new') : t('dl_no_scope')}</div>}
      </Sec>
      <Sec title={t('dl_not')} testid="f171-dlg-not"><ul>{m.willNot.map(k => <li key={k}>{t(k)}</li>)}</ul></Sec>
      {m.adds.length ? <Sec title={t('dl_adds')} testid="f171-dlg-adds"><ul>{m.adds.map(a => <li key={a.kind}>{addText(a)}</li>)}</ul></Sec> : null}
      <Sec title={t('dl_for')}>
        <label className="c11-check"><input type="radio" name="f171-for" defaultChecked data-testid="f171-dlg-me" /><span>{t('dl_me')}</span></label>{' '}
        <label className="c11-check" title={t('dl_company_off')}><input type="radio" name="f171-for" disabled data-testid="f171-dlg-company" /><span>{t('dl_company')}</span><small className="c11-note"> {t('dl_company_off')}</small></label>
      </Sec>
      <Check checked={terms} onChange={onTerms} label={t('dl_terms')} testid="f171-dlg-terms" />
      <div className="acts"><Btn onClick={onClose} testid="f171-dlg-cancel">{t('dl_cancel')}</Btn> <Btn kind="primary" disabled={!terms || busy} onClick={onInstall} testid="f171-dlg-install">{m.update ? t('st_update') : t('st_install')}</Btn></div>
    </Dialog>
  );
}
