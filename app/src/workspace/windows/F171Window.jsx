// F171 Store (PRD 6.12, board Store.dc.html; PLG-012 local part, PLG-040 org store, COM-006 discussion). Nav: All, Installed, Company,
// Updates; the 13 categories; search; works-with filter (day grid, Spider, P6); sort (Popular, Name, Recently updated). Cards come from
// plugins/storeModel.js listings: the Solvarium catalogue (public/extensions/index.json), the organisation store when signed in, and what this
// computer has installed. A card shows a mono icon, name, author and version, text, kind and tier chips, installs, rating and its action, and
// opens a detail: Overview, Permissions (scopes in plain words), Versions, Discussion (the Community thread of the listing, F175) and Docs.
// Every install goes through the consent dialog (board Install.dc.html); an update asks only for the new scopes. Install from a .solx file,
// or from Dev Tools (props.solx). F172: "admin approval" turns Install into Request install for a member; "public store" off hides the
// Solvarium catalogue. CPA board CP01: the Add-ins tab shows this window as its page (props.page); a Source filter (who made it), a badge per row,
// the Coming add-ins with Follow (never a dead Install), the Build group (Dev Tools, Build with AI, Company rules) and the installed meter.
import React from 'react';
import { getLocale, addStrings, tr } from '../../i18n/index.js';
import strings from '../../i18n/ws/plgstore.js';
import modStrings from '../../i18n/ws/mods.js';
import { sharedRegistry } from '../../plugins/extBoot.js';
import { listings, view, counts, CATEGORIES, WORKS_WITH, NAVS, SORTS, MAKERS, COMING, placesOf } from '../../plugins/storeModel.js';
import { scopeText } from '../../plugins/schema.js';
import { allows, refusal } from '../../plugins/policy.js';
import { orgStore, loadPolicy, devicePolicy, onPolicy } from '../../plugins/orgStore.js';
import { publicStore, toCatalogue } from '../../plugins/storePublic.js';
import { getRole } from '../../projects/role.js';
import { bestEffort } from '../../util/safe.js';
import { auditOrg } from '../../projects/auditLog.js';
import { inspectPackage, consentModel, installPackage, uninstallPackage, appCtx } from '../logic/extInstall.js';
import { Btn, Sec, Callout, Chip, Check, Tabs, Row, copyText } from './c11kit.jsx';
import { Dialog } from './imexKit.jsx';
import { useWsStrings } from '../strings.js';
addStrings(strings); addStrings(modStrings);

const ADD_KEYS = new Set(['windows', 'commands', 'templates', 'calendars', 'layouts', 'checks', 'wiki', 'fields', 'codes', 'wbs', 'reports', 'scripts', 'dashboards']);
const CATALOGUE = '/extensions/';
const DETAIL = ['overview', 'permissions', 'versions', 'discussion', 'docs'];
const b64bytes = (s) => Uint8Array.from(atob(String(s || '')), c => c.charCodeAt(0));
const FOLLOW_KEY = 'airl.store.follow.v1';
const readFollow = () => { try { return new Set(JSON.parse(localStorage.getItem(FOLLOW_KEY) || '[]')); } catch (e) { return new Set(); } };
const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

export default function F171Window({ api, props }) {
  useWsStrings(); // as a page (Add-ins tab) no window host has loaded the ws.plg.* table yet
  const t = (k, v) => api.t('ws.plg.' + k, v), s = (k, v) => api.t('ws.plgstore.' + k, v);
  const reg = React.useMemo(() => sharedRegistry(), []);
  const org = auditOrg(), store = React.useMemo(() => orgStore(), []), pubStore = React.useMemo(() => publicStore(), []);
  const [pub, setPub] = React.useState([]), [stars, setStars] = React.useState(5);
  const [list, setList] = React.useState(null), [cat, setCat] = React.useState(null), [company, setCompany] = React.useState([]);
  const [policy, setPolicy] = React.useState(() => devicePolicy()), [killList, setKill] = React.useState([]);
  const [nav, setNav] = React.useState((props && props.nav) || 'all'), [category, setCategory] = React.useState(''), [q, setQ] = React.useState('');
  const [works, setWorks] = React.useState(''), [sort, setSort] = React.useState('popular'), [maker, setMaker] = React.useState(''), [follow, setFollow] = React.useState(readFollow);
  const [detail, setDetail] = React.useState(null), [dtab, setDtab] = React.useState('overview'), [versions, setVersions] = React.useState(null);
  const [dlg, setDlg] = React.useState(null), [msg, setMsg] = React.useState(null), [busy, setBusy] = React.useState(false);
  const refresh = React.useCallback(() => reg.list().then(setList).catch(() => setList([])), [reg]);
  React.useEffect(() => { refresh(); return reg.onChange(() => { refresh(); }); }, [reg, refresh]);
  React.useEffect(() => { fetch(CATALOGUE + 'index.json').then(r => (r.ok ? r.json() : null)).then(j => setCat(Array.isArray(j) ? j : false)).catch(() => setCat(false)); }, []);
  React.useEffect(() => { if (store.connected) store.list().then(r => setCompany(r.status === 200 && r.body ? r.body.packages || [] : [])).catch(bestEffort('company store list: offline')); }, [store]);
  React.useEffect(() => { loadPolicy({}).then(r => { setPolicy(r.policy); setKill(r.killList || []); }).catch(bestEffort('store policy: the device policy stays')); return onPolicy(setPolicy); }, []);
  const role = api.role(), viewer = role === 'viewer', lang = getLocale() === 'id' ? 'id' : 'en';
  const install = allows(policy, 'install', { role }), publicOn = allows(policy, 'publicStore').ok;
  const ctx = () => appCtx(api, reg);
  const addText = (a) => (ADD_KEYS.has(a.kind) ? t('add_' + a.kind, { n: a.n }) : t('add_other', { n: a.n, kind: a.kind }));
  // PLG-060: the public store answers only a signed-in user; offline or signed out it is simply not a source
  React.useEffect(() => { if (publicOn) pubStore.listings().then(r => setPub(r.status === 200 && r.body ? (r.body.listings || []).map(toCatalogue) : [])).catch(bestEffort('public store: offline')); else setPub([]); }, [pubStore, publicOn]);
  const all = React.useMemo(() => listings({ catalogue: publicOn && cat ? cat : [], company, installed: list || [], pub: publicOn ? pub : [], coming: publicOn ? COMING : [] }), [cat, company, list, publicOn, pub]);
  const shown = view(all, { nav, category, q, works, sort, maker }), n = counts(all);

  const open = (pkg) => {
    const prev = (list || []).find(r => r.key === pkg.manifest.key);
    const no = refusal(pkg.manifest, policy, { company: !!(pkg.origin && pkg.origin.company), verified: !!(pkg.origin && pkg.origin.verified), killList });
    if (no) { setMsg({ kind: 'bad', text: s('refused', { why: no.message || no.code || '' }) }); return; }
    setMsg(null); setDlg({ pkg, model: consentModel(pkg.manifest, { files: pkg.files, previous: prev ? prev.manifest : null, lang }), terms: false });
  };
  const fromBytes = (bytes) => { const r = inspectPackage(bytes); if (r.ok) open(r); else setMsg({ kind: 'bad', text: t('st_bad_file', { why: (r.errors || []).join('; ') }) }); };
  const solx = props && props.solx, nonce = props && props.nonce;
  React.useEffect(() => { if (solx) fromBytes(solx); }, [solx, nonce]); // eslint-disable-line react-hooks/exhaustive-deps -- Dev Tools "Install here" hands the bytes once
  const fromFile = async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) fromBytes(new Uint8Array(await f.arrayBuffer())); };
  const get = async (c) => {
    try {
      if (c.org && (!c.file || c.sources.has('company'))) {
        const r = await store.version(c.key, c.org.live);
        if (r.status !== 200 || !r.body) throw new Error((r.body && r.body.error) || String(r.status));
        const files = Object.fromEntries(Object.entries(r.body.files || {}).map(([p, b]) => [p, b64bytes(b)]));
        open({ ok: true, manifest: r.body.manifest, files, origin: { org, company: !c.org.imported, verified: false } });
        return;
      }
      if (!c.file && c.publicKey) {
        const r = await pubStore.version(c.publicKey, c.version);
        if (r.status !== 200 || !r.body) throw new Error((r.body && r.body.error) || String(r.status));
        const files = Object.fromEntries(Object.entries(r.body.files || {}).map(([p, b]) => [p, b64bytes(b)]));
        open({ ok: true, manifest: r.body.manifest, files, origin: { public: true, verified: !!c.verified } });
        return;
      }
      const r = await fetch(CATALOGUE + c.file); if (!r.ok) throw new Error(String(r.status));
      fromBytes(new Uint8Array(await r.arrayBuffer()));
    } catch (err) { setMsg({ kind: 'bad', text: t('st_bad_file', { why: String(err.message || err) }) }); }
  };
  const doInstall = async () => {
    setBusy(true);
    try {
      const m = dlg.model, r = await installPackage(ctx(), dlg.pkg);
      setDlg(null);
      setMsg(r.ok ? { kind: r.skipped.length ? 'warn' : 'info', text: [t('st_done_install', { name: m.name, version: m.version }), ...r.skipped].join(' ') } : { kind: 'bad', text: r.errors.join('; ') });
      if (r.ok) { setNav('installed'); setDetail(null); }
    } finally { setBusy(false); }
  };
  const doUninstall = async (c) => {
    if (!window.confirm(t('st_uninstall_q', { name: c.name }))) return;
    setBusy(true);
    try { const r = await uninstallPackage(ctx(), c.key); setMsg(r.errors ? { kind: 'bad', text: r.errors.join('; ') } : { kind: r.kept.length ? 'warn' : 'info', text: [t('st_done_uninstall', { name: c.name }), ...r.kept].join(' ') }); } finally { setBusy(false); }
  };
  const request = async (c) => { await copyText(api, s('request_text', { name: c.name, version: c.version, key: c.key })); setMsg({ kind: 'info', text: s('request_copied') }); };
  const showDetail = (c) => {
    setDetail(c.key); setDtab('overview'); setVersions(null);
    if (c.sources.has('company')) store.versions(c.key).then(r => setVersions(r.status === 200 && r.body ? r.body.versions : null)).catch(bestEffort('company versions: offline'));
  };
  const discuss = (c) => api.open('F175', { listing: c.key, name: c.name });
  // PLG-060: an owner or editor copies a public listing into the company store (deploy stays a Dev Tools / F172 step), then may rate it
  const writer = store.connected && ['owner', 'editor'].includes(getRole());
  const companyInstall = async (c) => {
    setBusy(true);
    try {
      const r = await pubStore.install(org, c.publicKey, c.version);
      setMsg(r.status === 200 ? { kind: 'info', text: s('pub_installed', { name: c.name, version: r.body.version }) } : { kind: 'bad', text: s('pub_failed', { why: (r.body && r.body.error) || r.status }) });
      if (r.status === 200) store.list().then(x => setCompany(x.status === 200 && x.body ? x.body.packages || [] : [])).catch(bestEffort('company store list: offline'));
    } finally { setBusy(false); }
  };
  const rate = async (c) => {
    const r = await pubStore.rate(c.publicKey, org, stars);
    if (r.status === 200) { setMsg({ kind: 'info', text: s('pub_rated', { n: r.body.rating.average, count: r.body.rating.count }) }); setPub(p => p.map(x => (x.key === c.key ? { ...x, rating: r.body.rating.average } : x))); }
    else setMsg({ kind: 'bad', text: s('pub_failed', { why: (r.body && r.body.error) || r.status }) });
  };

  const toggleFollow = (key) => setFollow(f => {
    const next = new Set(f); if (next.has(key)) next.delete(key); else next.add(key);
    try { localStorage.setItem(FOLLOW_KEY, JSON.stringify([...next])); } catch (e) { bestEffort('store follow: storage blocked, kept for this visit')(e); }
    return next;
  });
  const action = (c) => {
    if (c.coming) return <Btn aria-pressed={follow.has(c.key)} onClick={() => toggleFollow(c.key)} testid={'f171-follow-' + c.key} title={s('follow_tip')}>{follow.has(c.key) ? s('following') : s('follow')}</Btn>;
    if (c.installed && !c.update) {
      return (<span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <Chip testid={'f171-have-' + c.key}>{t('st_is_installed', { version: c.installed })}</Chip>
        <Check checked={c.enabled} off={viewer || busy} label={t('st_on')} onChange={(on) => reg.setEnabled(c.key, on)} testid={'f171-on-' + c.key} />
        <Btn kind="danger" disabled={viewer || busy} onClick={() => doUninstall(c)} testid={'f171-un-' + c.key}>{t('st_uninstall')}</Btn></span>);
    }
    if (!c.file && !c.org && !c.publicKey) return null; // installed from a file and offered nowhere: nothing to fetch
    if (!install.ok && install.request) return <Btn onClick={() => request(c)} disabled={viewer} testid={'f171-request-' + c.key} title={s('approval')}>{s('request')}</Btn>;
    return <Btn kind="primary" disabled={viewer || busy} onClick={() => get(c)} testid={'f171-get-' + c.key}>{c.update ? s('update_to', { version: c.update }) : t('st_install')}</Btn>;
  };
  const placeText = (p) => s('place_' + p.k, { g: p.k === 'ribbon' ? api.t('ws.hdr.g_' + p.v) : p.v });
  const where = (c) => {
    const rec = (list || []).find(r => r.key === c.key), ps = rec ? placesOf(rec.manifest) : [];
    return ps.length ? <div className="c11-note" data-testid={'f171-where-' + c.key} style={{ whiteSpace: 'normal', marginTop: 4 }}><b>{s('shows_on')}:</b> {ps.map(placeText).join(' · ')}</div> : null;
  };
  const card = (c) => (
    <li key={c.key} className="c11-sec" data-testid={(c.installed ? 'f171-row-' : 'f171-c-') + c.key} style={{ listStyle: 'none', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <span aria-hidden="true" style={{ width: 36, height: 36, flex: '0 0 36px', border: '1.5px solid currentColor', borderRadius: 8, display: 'grid', placeItems: 'center', fontFamily: 'var(--font-mono, monospace)', fontWeight: 600, opacity: 0.8 }}>{initials(c.name)}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <button type="button" onClick={() => showDetail(c)} data-testid={'f171-open-' + c.key} title={s('open')} style={{ fontWeight: 600, background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit', font: 'inherit' }}>{c.name}</button>{' '}
        {c.coming ? <span className="c11-note">{s('coming', { m: c.coming })}</span> : <span className="c11-note">{t('st_by', { author: c.author || s('src_file') })} · {c.version}</span>}{' '}
        {c.verified ? <Chip kind="ok">{t('st_verified')}</Chip> : null}
        {c.description ? <div className="c11-note" style={{ whiteSpace: 'normal' }}>{c.description}</div> : null}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
          <Chip testid={'f171-by-' + c.key}>{s('by_' + c.maker)}</Chip>
          {c.coming ? null : <><Chip testid={'f171-kind-' + c.key}>{s('kind_' + c.kind)}</Chip>
          <Chip kind={c.tier === 'T3' ? 'warn' : undefined} testid={'f171-tier-' + c.key}>{c.tier} · {t('tier_' + c.tier)}</Chip></>}
          {[...c.sources].map(x => <Chip key={x}>{s('src_' + x)}</Chip>)}
          <span className="c11-note">{c.installs != null ? s('installs', { n: c.installs }) : s('installs_none')} · {c.rating != null ? s('rating', { n: c.rating }) : s('rating_none')}</span>
        </div>
        {c.installed ? where(c) : null}
      </div>
      {action(c)}
    </li>
  );
  const d = detail && all.find(c => c.key === detail);
  const rec = d && (list || []).find(r => r.key === d.key);
  const scopes = (rec && rec.manifest.scopes) || (d && d.scopes) || null;
  const emptyText = nav === 'installed' ? s('none_installed') : nav === 'company' && !store.connected ? s('no_company') : s('none');
  const help = (rec && rec.manifest.help) || [];

  return (
    <div className="c11" data-testid="f171">
      <div className="c11-head"><span className="c11-title">{props && props.page ? s('page_title') : s('title')}</span><span className="c11-sub">{s('sub')}</span><span className="c11-grow" />
        <span className="c11-note" data-testid="f171-meter">{s('meter', { n: n.installed, all: n.all - all.filter(c => c.coming).length })}</span>
        <label className="c11-btn" style={{ cursor: viewer ? 'not-allowed' : 'pointer' }} data-testid="f171-file-label">{t('st_from_file')}
          <input type="file" accept=".solx" onChange={fromFile} disabled={viewer || busy} data-testid="f171-file" style={{ display: 'none' }} /></label>
      </div>
      <div className="c11-body" style={{ display: 'flex', flexDirection: 'row', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <nav aria-label={s('nav')} data-testid="f171-nav" style={{ flex: '0 0 190px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {NAVS.map(k => <Chip key={k} pressed={nav === k} onClick={() => { setNav(k); setDetail(null); }} testid={'f171-nav-' + k}>{s('nav_' + k)} ({n[k]})</Chip>)}
          <div className="c11-note" style={{ marginTop: 8 }}>{s('categories')}</div>
          <Chip pressed={!category} onClick={() => setCategory('')} testid="f171-cat-all">{s('cat_all')}</Chip>
          {CATEGORIES.map(c => <Chip key={c} pressed={category === c} onClick={() => { setCategory(c); setDetail(null); }} testid={'f171-cat-' + c}>{s('cat_' + c)} ({n[c]})</Chip>)}
          <div className="c11-note" style={{ marginTop: 8 }}>{s('source')}</div>
          <Chip pressed={!maker} onClick={() => setMaker('')} testid="f171-src-all">{s('src_all')}</Chip>
          {MAKERS.map(m => <Chip key={m} pressed={maker === m} onClick={() => { setMaker(m); setDetail(null); }} testid={'f171-src-' + m}>{s('by_' + m)} ({n['by_' + m]})</Chip>)}
          <div className="c11-note" style={{ marginTop: 8 }}>{s('build')}</div>
          <Btn onClick={() => api.open('F170')} testid="f171-build-dev">{s('build_dev')}</Btn>
          <Btn onClick={() => api.open('F179')} testid="f171-build-ai">{s('build_ai')}</Btn>
          <Btn onClick={() => api.open('F172')} testid="f171-build-rules">{s('build_rules')}</Btn>
        </nav>
        <section style={{ flex: '1 1 320px', minWidth: 0 }}>
          {viewer ? <Callout kind="lock" testid="f171-viewer">{t('st_viewer')}</Callout> : null}
          {!publicOn ? <Callout kind="lock" testid="f171-public-off">{s('public_off')}</Callout> : null}
          {!install.ok && install.request ? <Callout kind="warn" testid="f171-approval">{s('approval')}</Callout> : null}
          {cat === false && publicOn ? <Callout testid="f171-nocat">{t('st_no_catalogue')}</Callout> : null}
          {msg ? <Callout kind={msg.kind} testid="f171-msg">{msg.text}</Callout> : null}
          <Row>
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={s('search')} aria-label={s('search')} data-testid="f171-search" style={{ flex: 1, minWidth: 120 }} />
            <select value={works} onChange={e => setWorks(e.target.value)} aria-label={s('works')} data-testid="f171-works"><option value="">{s('works_any')}</option>{WORKS_WITH.map(w => <option key={w} value={w}>{s('works_' + w)}</option>)}</select>
            <select value={sort} onChange={e => setSort(e.target.value)} aria-label={s('sort')} data-testid="f171-sort">{SORTS.map(x => <option key={x} value={x}>{s('sort_' + x)}</option>)}</select>
          </Row>
          {d ? (
            <div data-testid="f171-detail">
              <Row><Btn onClick={() => setDetail(null)} testid="f171-back">{s('back')}</Btn><b>{d.name}</b><span className="c11-note">{d.version}</span><span className="c11-grow" />{action(d)}</Row>
              <Tabs tabs={DETAIL.map(k => [k, s('tab_' + k)])} value={dtab} onChange={(k) => { setDtab(k); if (k === 'discussion') discuss(d); }} testid="f171-dtab" />
              {dtab === 'overview' ? <Sec title={s('tab_overview')} testid="f171-d-overview"><p style={{ whiteSpace: 'normal' }}>{d.description}</p>
                <div className="c11-note">{d.key} · {[...d.sources].map(x => s('src_' + x)).join(', ')}{d.worksWith.length ? ' · ' + s('works') + ': ' + d.worksWith.map(w => s('works_' + w)).join(', ') : ''}</div>
                {d.publicKey && writer ? <div className="c11-row" data-testid="f171-pub">
                  <Btn disabled={busy} onClick={() => companyInstall(d)} testid="f171-pub-install" title={s('pub_install_hint')}>{s('pub_install')}</Btn>
                  <select value={stars} onChange={e => setStars(Number(e.target.value))} aria-label={s('pub_stars')} data-testid="f171-pub-stars">{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n + ' / 5'}</option>)}</select>
                  <Btn disabled={busy} onClick={() => rate(d)} testid="f171-pub-rate">{s('pub_rate')}</Btn></div> : null}</Sec>
                : dtab === 'permissions' ? <Sec title={s('tab_permissions')} testid="f171-d-permissions">{scopes ? (scopes.length ? <ul>{scopeText(scopes, lang).map(r => <li key={r.scope} data-scope={r.scope}><b>{r.tier}</b> {r.text}</li>)}</ul> : <div className="c11-note">{s('no_scopes')}</div>) : <div className="c11-note">{s('scopes_after')}</div>}</Sec>
                : dtab === 'versions' ? <Sec title={s('tab_versions')} testid="f171-d-versions">{versions && versions.length ? <ul>{versions.slice().reverse().map(v => <li key={v.version}><b>{v.version}</b> <span className="c11-note">{String(v.createdAt || '').slice(0, 10)}</span> {v.notes || ''}</li>)}</ul> : <div className="c11-note">{s('versions_local', { version: d.version })}</div>}</Sec>
                : dtab === 'discussion' ? <Sec title={s('tab_discussion')} testid="f171-d-discussion"><p className="c11-note">{s('discussion_note')}</p><Btn onClick={() => discuss(d)} testid="f171-discuss">{s('discussion_open')}</Btn></Sec>
                : <Sec title={s('tab_docs')} testid="f171-d-docs">{help.length ? <ul>{help.map((h, i) => <li key={i}>{h.title || h.id || h.file || ''}</li>)}</ul> : <div className="c11-note">{s('no_docs')}</div>}</Sec>}
            </div>
          ) : list && cat !== null && !shown.length ? <Callout testid={nav === 'installed' ? 'f171-empty' : 'f171-none'}>{emptyText}</Callout>
            : <ul style={{ padding: 0, margin: 0 }} data-testid={nav === 'installed' ? 'f171-list' : 'f171-cat'}>{shown.map(card)}</ul>}
        </section>
      </div>
      {dlg ? <Consent t={t} m={dlg.model} terms={dlg.terms} busy={busy} addText={addText} onTerms={(v) => setDlg(x => ({ ...x, terms: v }))} onClose={() => setDlg(null)} onInstall={doInstall} /> : null}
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
      {m.points && m.points.length ? <Sec title={tr('ws.mods.dl_shows')} testid="f171-dlg-mod">{/* MOD-004: a SolvaMod's contribution points and tier; Q3 */}
        <p><b>{tr('ws.mods.tier_' + m.tier)}</b> · {m.points.map(p => tr('ws.mods.pt_' + p)).join(', ')}</p>
        <p className="c11-note">{tr('ws.mods.dl_runs')} {m.adminOnly ? tr('ws.mods.dl_admin', { tier: m.tier }) : tr('ws.mods.dl_q3')}</p>
      </Sec> : null}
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
