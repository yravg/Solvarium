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
import { confirmDialog } from '../../util/appDialog.ts';
import strings from '../../i18n/ws/plgstore.json' with { type: 'json' };
import researchStrings from '../../i18n/ws/research.json' with { type: 'json' };
import modStrings from '../../i18n/ws/mods.json' with { type: 'json' };
import { sharedRegistry } from '../../plugins/extBoot.js';
import { listings, view, counts, CATEGORIES, WORKS_WITH, NAVS, SORTS, MAKERS, COMING, placesOf, goTarget } from '../../plugins/storeModel.ts';
import { runtimeId } from '../../plugins/runtime.ts';
import LazyWindow from '../LazyWindow.jsx';
import './addinsPage.css';
import { scopeText } from '../../plugins/schema.ts';
import { allows, refusal } from '../../plugins/policy.ts';
import { orgStore, loadPolicy, devicePolicy, onPolicy } from '../../plugins/orgStore.ts';
import { publicStore, toCatalogue } from '../../plugins/storePublic.ts';
import { getRole } from '../../projects/role.ts';
import { bestEffort } from '../../util/safe.js';
import { auditOrg } from '../../projects/auditLog.ts';
import { inspectPackage, consentModel, installPackage, uninstallPackage, appCtx } from '../logic/extInstall.ts';
import { Btn, Sec, Callout, Chip, Check, Tabs, Row, copyText } from './c11kit.tsx';
import { Dialog } from './imexKit.tsx';
import { useWsStrings } from '../strings.js';
addStrings(strings); addStrings(modStrings); addStrings(researchStrings);

const ADD_KEYS = new Set(['windows', 'commands', 'templates', 'calendars', 'layouts', 'checks', 'wiki', 'fields', 'codes', 'wbs', 'reports', 'scripts', 'dashboards']);
const CATALOGUE = '/extensions/';
const DETAIL = ['overview', 'permissions', 'versions', 'discussion', 'docs'];
const b64bytes = (s?: any) => Uint8Array.from(atob(String(s || '')), (c?: any) => c.charCodeAt(0));
const FOLLOW_KEY = 'airl.store.follow.v1';
const readFollow = () => { try { return new Set(JSON.parse(localStorage.getItem(FOLLOW_KEY) || '[]')); } catch (e: any) { return new Set<any>(); } };
const initials = (name?: any) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w?: any) => w[0]).join('').toUpperCase();

export interface F171WindowProps {
  api: any;
  props?: Record<string, any>;
}

export default function F171Window({ api, props }: F171WindowProps) {
  useWsStrings(); // as a page (Add-ins tab) no window host has loaded the ws.plg.* table yet
  const t = (k?: any, v?: any) => api.t('ws.plg.' + k, v), s = (k?: any, v?: any) => api.t('ws.plgstore.' + k, v);
  const reg = React.useMemo(() => sharedRegistry(), []);
  const org = auditOrg(), store = React.useMemo(() => orgStore(), []), pubStore = React.useMemo(() => publicStore(), []);
  const [pub, setPub] = React.useState<any[]>([]), [stars, setStars] = React.useState(5);
  const [list, setList] = React.useState<any>(null), [cat, setCat] = React.useState<any>(null), [company, setCompany] = React.useState<any[]>([]);
  const [policy, setPolicy] = React.useState(() => devicePolicy()), [killList, setKill] = React.useState<any[]>([]);
  const [nav, setNav] = React.useState((props && props.nav) || 'all'), [category, setCategory] = React.useState(''), [q, setQ] = React.useState('');
  const [works, setWorks] = React.useState(''), [sort, setSort] = React.useState('popular'), [maker, setMaker] = React.useState(''), [follow, setFollow] = React.useState(readFollow);
  const [detail, setDetail] = React.useState<any>(null), [dtab, setDtab] = React.useState('overview'), [versions, setVersions] = React.useState<any>(null);
  const [dlg, setDlg] = React.useState<any>(null), [msg, setMsg] = React.useState<any>(null), [busy, setBusy] = React.useState(false);
  // CPA canvas v4: as the Add-ins tab (props.page) the Store is a focused page; mine = the installed add-in open inside it (CP13)
  const page = !!(props && props.page), [mine, setMine] = React.useState((props && props.mine) || null), searchRef = React.useRef<any>(null);
  React.useEffect(() => {
    if (!page) return undefined;
    const onKey = (e?: any) => { if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') && !(e.target && e.target.isContentEditable) && searchRef.current) { e.preventDefault(); setMine(null); searchRef.current.focus(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [page]);
  const refresh = React.useCallback(() => reg.list().then(setList).catch(() => setList([])), [reg]);
  React.useEffect(() => { refresh(); return reg.onChange(() => { refresh(); }); }, [reg, refresh]);
  React.useEffect(() => { fetch(CATALOGUE + 'index.json').then((r?: any) => (r.ok ? r.json() : null)).then((j?: any) => setCat(Array.isArray(j) ? j : false)).catch(() => setCat(false)); }, []);
  React.useEffect(() => { if (store.connected) store.list().then((r?: any) => setCompany(r.status === 200 && r.body ? r.body.packages || [] : [])).catch(bestEffort('company store list: offline')); }, [store]);
  React.useEffect(() => { loadPolicy({}).then((r?: any) => { setPolicy(r.policy); setKill(r.killList || []); }).catch(bestEffort('store policy: the device policy stays')); return onPolicy(setPolicy); }, []);
  const role = api.role(), viewer = role === 'viewer', lang = getLocale() === 'id' ? 'id' : 'en';
  const install = allows(policy, 'install', { role }), publicOn = allows(policy, 'publicStore').ok;
  const ctx = () => appCtx(api, reg);
  const addText = (a?: any) => (ADD_KEYS.has(a.kind) ? t('add_' + a.kind, { n: a.n }) : t('add_other', { n: a.n, kind: a.kind }));
  // PLG-060: the public store answers only a signed-in user; offline or signed out it is simply not a source
  React.useEffect(() => { if (publicOn) pubStore.listings().then((r?: any) => setPub(r.status === 200 && r.body ? (r.body.listings || []).map(toCatalogue) : [])).catch(bestEffort('public store: offline')); else setPub([]); }, [pubStore, publicOn]);
  const all = React.useMemo(() => listings({ catalogue: publicOn && cat ? cat : [], company, installed: list || [], pub: publicOn ? pub : [], coming: publicOn ? COMING : [] }), [cat, company, list, publicOn, pub]);
  const shown = view(all, { nav, category, q, works, sort, maker }), n = counts(all);

  const open = (pkg?: any) => {
    const prev = (list || []).find((r?: any) => r.key === pkg.manifest.key);
    const no = refusal(pkg.manifest, policy, { company: !!(pkg.origin && pkg.origin.company), verified: !!(pkg.origin && pkg.origin.verified), killList });
    if (no) { setMsg({ kind: 'bad', text: s('refused', { why: no.message || no.code || '' }) }); return; }
    setMsg(null); setDlg({ pkg, model: consentModel(pkg.manifest, { files: pkg.files, previous: prev ? prev.manifest : null, lang }), terms: false });
  };
  const fromBytes = (bytes?: any) => { const r = inspectPackage(bytes); if (r.ok) open(r); else setMsg({ kind: 'bad', text: t('st_bad_file', { why: (r.errors || []).join('; ') }) }); };
  const solx = props && props.solx, nonce = props && props.nonce;
  React.useEffect(() => { if (solx) fromBytes(solx); }, [solx, nonce]); // eslint-disable-line react-hooks/exhaustive-deps -- Dev Tools "Install here" hands the bytes once
  const fromFile = async (e?: any) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) fromBytes(new Uint8Array(await f.arrayBuffer())); };
  const get = async (c?: any) => {
    try {
      if (c.org && (!c.file || c.sources.has('company'))) {
        const r = await store.version(c.key, c.org.live);
        if (r.status !== 200 || !r.body) throw new Error((r.body && r.body.error) || String(r.status));
        const files = Object.fromEntries(Object.entries(r.body.files || {}).map(([p, b]: any) => [p, b64bytes(b)]));
        open({ ok: true, manifest: r.body.manifest, files, origin: { org, company: !c.org.imported, verified: false } });
        return;
      }
      if (!c.file && c.publicKey) {
        const r = await pubStore.version(c.publicKey, c.version);
        if (r.status !== 200 || !r.body) throw new Error((r.body && r.body.error) || String(r.status));
        const files = Object.fromEntries(Object.entries(r.body.files || {}).map(([p, b]: any) => [p, b64bytes(b)]));
        open({ ok: true, manifest: r.body.manifest, files, origin: { public: true, verified: !!c.verified } });
        return;
      }
      const r = await fetch(CATALOGUE + c.file); if (!r.ok) throw new Error(String(r.status));
      fromBytes(new Uint8Array(await r.arrayBuffer()));
    } catch (err: any) { setMsg({ kind: 'bad', text: t('st_bad_file', { why: String(err.message || err) }) }); }
  };
  const doInstall = async () => {
    setBusy(true);
    try {
      const m = dlg.model, r = await installPackage(ctx(), dlg.pkg);
      setDlg(null);
      setMsg(r.ok ? { kind: (r as any).skipped.length ? 'warn' : 'info', text: [t('st_done_install', { name: m.name, version: m.version }), ...((r as any).skipped || [])].join(' ') } : { kind: 'bad', text: r.errors.join('; ') });
      if (r.ok) { setNav('installed'); setDetail(null); setMine(null); }
    } finally { setBusy(false); }
  };
  const doUninstall = async (c?: any) => {
    if (!(await confirmDialog({ title: t('st_uninstall'), message: t('st_uninstall_q', { name: c.name }), confirmLabel: t('st_uninstall'), tone: 'danger', testid: 'f171-uninstall' }))) return;
    if (mine === c.key) setMine(null);
    setBusy(true);
    try { const r = await uninstallPackage(ctx(), c.key); setMsg(r.errors ? { kind: 'bad', text: r.errors.join('; ') } : { kind: r.kept.length ? 'warn' : 'info', text: [t('st_done_uninstall', { name: c.name }), ...r.kept].join(' ') }); } finally { setBusy(false); }
  };
  const request = async (c?: any) => { await copyText(api, s('request_text', { name: c.name, version: c.version, key: c.key })); setMsg({ kind: 'info', text: s('request_copied') }); };
  const showDetail = (c?: any) => {
    setDetail(c.key); setDtab('overview'); setVersions(null);
    if (c.sources.has('company')) store.versions(c.key).then((r?: any) => setVersions(r.status === 200 && r.body ? r.body.versions : null)).catch(bestEffort('company versions: offline'));
  };
  const discuss = (c?: any) => api.open('F175', { listing: c.key, name: c.name });
  // PLG-060: an owner or editor copies a public listing into the company store (deploy stays a Dev Tools / F172 step), then may rate it
  const writer = store.connected && ['owner', 'editor'].includes(getRole());
  const companyInstall = async (c?: any) => {
    setBusy(true);
    try {
      const r = await pubStore.install(org || '', c.publicKey, c.version);
      setMsg(r.status === 200 ? { kind: 'info', text: s('pub_installed', { name: c.name, version: r.body.version }) } : { kind: 'bad', text: s('pub_failed', { why: (r.body && r.body.error) || r.status }) });
      if (r.status === 200) store.list().then((x?: any) => setCompany(x.status === 200 && x.body ? x.body.packages || [] : [])).catch(bestEffort('company store list: offline'));
    } finally { setBusy(false); }
  };
  const rate = async (c?: any) => {
    const r = await pubStore.rate(c.publicKey, org || '', stars);
    if (r.status === 200) { setMsg({ kind: 'info', text: s('pub_rated', { n: r.body.rating.average, count: r.body.rating.count }) }); setPub((p?: any) => p.map((x?: any) => (x.key === c.key ? { ...x, rating: r.body.rating.average } : x))); }
    else setMsg({ kind: 'bad', text: s('pub_failed', { why: (r.body && r.body.error) || r.status }) });
  };

  const toggleFollow = (key?: any) => setFollow((f?: any) => {
    const next = new Set(f); if (next.has(key)) next.delete(key); else next.add(key);
    try { localStorage.setItem(FOLLOW_KEY, JSON.stringify([...next])); } catch (e: any) { bestEffort('store follow: storage blocked, kept for this visit')(e); }
    return next;
  });
  const comingText = (c?: any) => (c.coming === 'soon' ? s('coming_soon') : s('coming', { m: c.coming }));
  // UX-012: the store lists many cards on one screen, so every generic action verb ("Install", "Follow", "Uninstall", ...)
  // would otherwise be announced identically from each seat (measured: "Install" x6, "Follow" x4, en+id). Each action
  // seat now composes its own listing name into the announced name; the visible labels stay plain.
  const seatName = (base?: any, c?: any) => String(base || '') + (c && c.name ? ': ' + String(c.name) : '');
  const action = (c?: any) => {
    if (c.coming) return <Btn aria-pressed={follow.has(c.key)} aria-label={seatName(follow.has(c.key) ? s('following') : s('follow'), c)} onClick={() => toggleFollow(c.key)} testid={'f171-follow-' + c.key} title={s('follow_tip')}>{follow.has(c.key) ? s('following') : s('follow')}</Btn>;
    if (c.installed && !c.update) {
      return (<span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <Chip testid={'f171-have-' + c.key}>{t('st_is_installed', { version: c.installed })}</Chip>
        <Check checked={c.enabled} off={viewer || busy} label={t('st_on')} onChange={(on?: any) => reg.setEnabled(c.key, on)} testid={'f171-on-' + c.key} />
        <Btn kind="danger" disabled={viewer || busy} aria-label={seatName(t('st_uninstall'), c)} onClick={() => doUninstall(c)} testid={'f171-un-' + c.key}>{t('st_uninstall')}</Btn></span>);
    }
    if (!c.file && !c.org && !c.publicKey) return null; // installed from a file and offered nowhere: nothing to fetch
    if (!install.ok && install.request) return <Btn onClick={() => request(c)} disabled={viewer} aria-label={seatName(s('request'), c)} testid={'f171-request-' + c.key} title={s('approval')}>{s('request')}</Btn>;
    return <Btn kind="primary" disabled={viewer || busy} aria-label={seatName(c.update ? s('update_to', { version: c.update }) : t('st_install'), c)} onClick={() => get(c)} testid={'f171-get-' + c.key}>{c.update ? s('update_to', { version: c.update }) : t('st_install')}</Btn>;
  };
  const placeText = (p?: any) => s('place_' + p.k, { g: p.k === 'ribbon' ? api.t('ws.hdr.g_' + p.v) : p.v });
  const where = (c?: any) => {
    const rec = (list || []).find((r?: any) => r.key === c.key), ps = rec ? placesOf(rec.manifest) : [];
    return ps.length ? <div className="c11-note" data-testid={'f171-where-' + c.key} style={{ whiteSpace: 'normal', marginTop: 4 }}><b>{s('shows_on')}:</b> {ps.map(placeText).join(' · ')}</div> : null;
  };
  const card = (c?: any) => (
    <li key={c.key} className="c11-sec" data-testid={(c.installed ? 'f171-row-' : 'f171-c-') + c.key} style={{ listStyle: 'none', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <span aria-hidden="true" style={{ width: 36, height: 36, flex: '0 0 36px', border: '1.5px solid currentColor', borderRadius: 8, display: 'grid', placeItems: 'center', fontFamily: 'var(--font-mono, monospace)', fontWeight: 600, opacity: 0.8 }}>{initials(c.name)}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <button type="button" onClick={() => showDetail(c)} data-testid={'f171-open-' + c.key} title={s('open')} style={{ fontWeight: 600, background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit', font: 'inherit' }}>{c.name}</button>{' '}
        {c.coming ? <span className="c11-note">{comingText(c)}</span> : <span className="c11-note">{t('st_by', { author: c.author || s('src_file') })} · {c.version}</span>}{' '}
        {c.verified ? <Chip kind="ok">{t('st_verified')}</Chip> : null}
        {c.description ? <div className="c11-note" style={{ whiteSpace: 'normal' }}>{c.description}</div> : null}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
          <Chip testid={'f171-by-' + c.key}>{s('by_' + c.maker)}</Chip>
          {c.coming ? null : <><Chip testid={'f171-kind-' + c.key}>{s('kind_' + c.kind)}</Chip>
          <Chip kind={c.tier === 'T3' ? 'warn' : undefined} testid={'f171-tier-' + c.key}>{c.tier} · {t('tier_' + c.tier)}</Chip></>}
          {[...c.sources].map((x?: any) => <Chip key={x}>{s('src_' + x)}</Chip>)}
          <span className="c11-note">{c.installs != null ? s('installs', { n: c.installs }) : s('installs_none')} · {c.rating != null ? s('rating', { n: c.rating }) : s('rating_none')}</span>
        </div>
        {c.installed ? where(c) : null}
      </div>
      {action(c)}
    </li>
  );
  // ---- page mode (CPA CP01 / CP13): My add-ins, table rows, the add-in inside, Go there
  const recOf = (key?: any) => (list || []).find((r?: any) => r.key === key) || null;
  const winOf = (r?: any) => (r && (r.manifest.windows || [])[0]) || null;
  const goTo = (r?: any) => { const tab = goTarget(r.manifest); if (tab) api.goTab(tab); };
  const openRow = (c?: any) => { const r = recOf(c.key); if (!r) return; if (winOf(r)) { setMine(c.key); setDetail(null); } else goTo(r); };
  const rowOpen = (c?: any) => {
    const r = recOf(c.key); if (!r) return null;
    if (winOf(r)) return <Btn aria-label={seatName(s('open_here'), c)} onClick={() => openRow(c)} testid={'f171-open-in-' + c.key}>{s('open_here')}</Btn>;
    return goTarget(r.manifest) ? <Btn aria-label={seatName(s('go_there'), c)} onClick={() => goTo(r)} testid={'f171-go-' + c.key}>{s('go_there')}</Btn> : null;
  };
  const statusOf = (c?: any) => (c.coming ? 'coming' : c.installed ? (c.update ? 'update' : 'on') : 'off');
  const prow = (c?: any) => (
    <li key={c.key} className="adp-row" data-testid={(c.installed ? 'f171-row-' : 'f171-c-') + c.key}>
      <span className="adp-logo" aria-hidden="true">{initials(c.name)}</span>
      <div className="adp-cell">
        <span className="adp-name"><button type="button" className="adp-link" onClick={() => showDetail(c)} data-testid={'f171-open-' + c.key} title={s('open')}>{c.name}</button>
          <Chip testid={'f171-by-' + c.key}>{s('by_' + c.maker)}</Chip>{c.verified ? <Chip kind="ok">{t('st_verified')}</Chip> : null}</span>
        <span className="adp-desc">{c.description || ''}</span>
        {c.installed ? where(c) : null}
      </div>
      <span className="adp-cat">{c.categories && c.categories[0] ? s('cat_' + c.categories[0]) : ''}</span>
      <span className="adp-st" data-s={statusOf(c)} data-testid={'f171-st-' + c.key}>{c.coming ? comingText(c) : c.installed ? t('st_is_installed', { version: c.installed }) : s('st_not')}</span>
      <span className="adp-acts">{c.installed && !c.update ? <>{rowOpen(c)}
        <Check checked={c.enabled} off={viewer || busy} label={t('st_on')} onChange={(on?: any) => reg.setEnabled(c.key, on)} testid={'f171-on-' + c.key} />
        <Btn kind="danger" disabled={viewer || busy} onClick={() => doUninstall(c)} testid={'f171-un-' + c.key}>{t('st_uninstall')}</Btn></> : action(c)}</span>
    </li>
  );
  const mineView = (key?: any) => {
    const r = recOf(key), c = all.find((x?: any) => x.key === key); if (!r || !c) return null;
    const w = winOf(r), id = w ? runtimeId(key, w.id) : null, feat = id && api.app && api.app.wsFeature ? api.app.wsFeature(id) : null, tab = goTarget(r.manifest);
    const places = placesOf(r.manifest).map(placeText).join(' · ');
    return (
      <div className="adp-addin" data-testid={'f171-addin-' + key}>
        <div className="adp-strip">
          <span className="adp-logo" aria-hidden="true">{initials(c.name)}</span><b>{c.name}</b><Chip>{s('by_' + c.maker)}</Chip><span className="c11-note">{c.installed}</span>
          {places ? <span className="c11-note">· {s('shows_on')}: {w ? s('shows_here') + ' · ' : ''}{places}</span> : null}<span className="c11-grow" />
          {w ? <Btn onClick={() => api.open(id)} disabled={!feat} aria-label={seatName(s('pop_out'), c)} testid={'f171-popout-' + key} title={s('pop_out_tip')}>{s('pop_out')}</Btn> : null}
          {!w && tab ? <Btn kind="primary" aria-label={seatName(s('go_there'), c)} onClick={() => goTo(r)} testid={'f171-go-' + key}>{s('go_there')}</Btn> : null}
          <Btn aria-label={seatName(s('about'), c)} onClick={() => showDetail(c)} testid={'f171-about-' + key}>{s('about')}</Btn>
          <Check checked={c.enabled} off={viewer || busy} label={t('st_on')} onChange={(on?: any) => reg.setEnabled(key, on)} testid={'f171-on-' + key} />
          <Btn kind="danger" disabled={viewer || busy} aria-label={seatName(t('st_uninstall'), c)} onClick={() => doUninstall(c)} testid={'f171-un-' + key}>{t('st_uninstall')}</Btn>
        </div>
        {w ? (feat ? <div className="adp-win" data-testid={'f171-addin-win-' + key}><LazyWindow feature={feat} api={api} props={{}} win={{ key: 'page-' + key, id, mode: 'page', zone: 'page', focused: true, active: true }} close={() => setMine(null)} /></div>
          : <Callout testid={'f171-addin-off-' + key}>{s('addin_off')}</Callout>)
          : <Sec title={s('where_title')} testid={'f171-where-box-' + key}><p style={{ whiteSpace: 'normal' }}>{tab === 'home' ? s('where_home') : tab ? s('where_gantt') : s('where_list', { places })}</p>
            {tab ? <Btn kind="primary" onClick={() => goTo(r)} testid={'f171-go2-' + key}>{s('go_there')}</Btn> : null}</Sec>}
      </div>
    );
  };
  const d = detail && all.find((c?: any) => c.key === detail);
  const rec = d && (list || []).find((r?: any) => r.key === d.key);
  const scopes = (rec && rec.manifest.scopes) || (d && d.scopes) || null;
  const emptyText = nav === 'installed' ? s('none_installed') : nav === 'company' && !store.connected ? s('no_company') : s('none');
  const help = (rec && rec.manifest.help) || [];
  const callouts = (<>
    {viewer ? <Callout kind="lock" testid="f171-viewer">{t('st_viewer')}</Callout> : null}
    {!publicOn ? <Callout kind="lock" testid="f171-public-off">{s('public_off')}</Callout> : null}
    {!install.ok && install.request ? <Callout kind="warn" testid="f171-approval">{s('approval')}</Callout> : null}
    {cat === false && publicOn ? <Callout testid="f171-nocat">{t('st_no_catalogue')}</Callout> : null}
    {msg ? <Callout kind={msg.kind} testid="f171-msg">{msg.text}</Callout> : null}
  </>);
  const detailEl = d ? (
            <div data-testid="f171-detail">
              <Row><Btn onClick={() => setDetail(null)} testid="f171-back">{s('back')}</Btn><b>{d.name}</b><span className="c11-note">{d.version}</span><span className="c11-grow" />{action(d)}</Row>
              <Tabs tabs={DETAIL.map((k?: any) => [k, s('tab_' + k)])} value={dtab} onChange={(k?: any) => { setDtab(k); if (k === 'discussion') discuss(d); }} testid="f171-dtab" />
              {dtab === 'overview' ? <Sec title={s('tab_overview')} testid="f171-d-overview"><p style={{ whiteSpace: 'normal' }}>{d.description}</p>
                {d.engines ? <div data-testid="f171-research">{d.engines.map((k?: any) => <div key={k} className="c11-sec" data-testid={'f171-engine-' + k}><b>{api.t('ws.research.' + k + '_name')}</b> <Chip>{s('coming_soon')}</Chip><div className="c11-note" style={{ whiteSpace: 'normal' }}>{api.t('ws.research.' + k + '_desc')}</div></div>)}
                  <p className="c11-note" style={{ whiteSpace: 'normal' }}>{api.t('ws.research.plug')}</p></div> : null}
                <div className="c11-note">{d.key} · {[...d.sources].map((x?: any) => s('src_' + x)).join(', ')}{d.worksWith.length ? ' · ' + s('works') + ': ' + d.worksWith.map((w?: any) => s('works_' + w)).join(', ') : ''}</div>
                {d.publicKey && writer ? <div className="c11-row" data-testid="f171-pub">
                  <Btn disabled={busy} onClick={() => companyInstall(d)} testid="f171-pub-install" title={s('pub_install_hint')}>{s('pub_install')}</Btn>
                  <select value={stars} onChange={(e?: any) => setStars(Number(e.target.value))} aria-label={s('pub_stars')} data-testid="f171-pub-stars">{[5, 4, 3, 2, 1].map((n?: any) => <option key={n} value={n}>{n + ' / 5'}</option>)}</select>
                  <Btn disabled={busy} onClick={() => rate(d)} testid="f171-pub-rate">{s('pub_rate')}</Btn></div> : null}</Sec>
                : dtab === 'permissions' ? <Sec title={s('tab_permissions')} testid="f171-d-permissions">{scopes ? (scopes.length ? <ul>{scopeText(scopes, lang).map((r?: any) => <li key={r.scope} data-scope={r.scope}><b>{r.tier}</b> {r.text}</li>)}</ul> : <div className="c11-note">{s('no_scopes')}</div>) : <div className="c11-note">{s('scopes_after')}</div>}</Sec>
                : dtab === 'versions' ? <Sec title={s('tab_versions')} testid="f171-d-versions">{versions && versions.length ? <ul>{versions.slice().reverse().map((v?: any) => <li key={v.version}><b>{v.version}</b> <span className="c11-note">{String(v.createdAt || '').slice(0, 10)}</span> {v.notes || ''}</li>)}</ul> : <div className="c11-note">{s('versions_local', { version: d.version })}</div>}</Sec>
                : dtab === 'discussion' ? <Sec title={s('tab_discussion')} testid="f171-d-discussion"><p className="c11-note">{s('discussion_note')}</p><Btn onClick={() => discuss(d)} testid="f171-discuss">{s('discussion_open')}</Btn></Sec>
                : <Sec title={s('tab_docs')} testid="f171-d-docs">{help.length ? <ul>{help.map((h?: any, i?: any) => <li key={i}>{h.title || h.id || h.file || ''}</li>)}</ul> : <div className="c11-note">{s('no_docs')}</div>}</Sec>}
            </div>
  ) : null;
  const consentEl = dlg ? <Consent t={t} m={dlg.model} terms={dlg.terms} busy={busy} addText={addText} onTerms={(v?: any) => setDlg((x?: any) => ({ ...x, terms: v }))} onClose={() => setDlg(null)} onInstall={doInstall} /> : null;
  const fileLabel = (<label className="c11-btn" style={{ cursor: viewer ? 'not-allowed' : 'pointer' }} data-testid="f171-file-label">{t('st_from_file')}
    <input type="file" accept=".solx" onChange={fromFile} disabled={viewer || busy} data-testid="f171-file" style={{ display: 'none' }} /></label>);
  const meterN = n.all - all.filter((c?: any) => c.coming).length;
  const filters = (<>
    <input ref={searchRef} type="search" value={q} onChange={(e?: any) => setQ(e.target.value)} placeholder={s('search')} aria-label={s('search')} data-testid="f171-search" style={{ flex: 1, minWidth: 120 }} />
    <select value={works} onChange={(e?: any) => setWorks(e.target.value)} aria-label={s('works')} data-testid="f171-works"><option value="">{s('works_any')}</option>{WORKS_WITH.map((w?: any) => <option key={w} value={w}>{s('works_' + w)}</option>)}</select>
    <select value={sort} onChange={(e?: any) => setSort(e.target.value)} aria-label={s('sort')} data-testid="f171-sort">{SORTS.map((x?: any) => <option key={x} value={x}>{s('sort_' + x)}</option>)}</select>
  </>);
  const listEl = list && cat !== null && !shown.length ? <Callout testid={nav === 'installed' ? 'f171-empty' : 'f171-none'}>{emptyText}</Callout> : null;

  if (page) {
    const mineRecs = (list || []).slice().sort((a?: any, b?: any) => String(a.manifest.name).localeCompare(String(b.manifest.name)));
    const navBtn = (on?: any, onClick?: any, testid?: any, label?: any, count?: any) => <button type="button" key={testid} className="adp-nav-b" aria-pressed={on ? 'true' : 'false'} onClick={onClick} data-testid={testid}><span>{label}</span>{count != null ? <small>{count}</small> : null}</button>;
    return (
      <div className="c11 adp" data-testid="f171" data-page="1">
        <nav className="adp-nav" aria-label={s('nav')} data-testid="f171-nav">
          <div className="adp-ws"><i aria-hidden="true">S</i>{s('page_title')}</div>
          <div className="adp-lab">{s('store')}</div>
          {NAVS.map((k?: any) => navBtn(!mine && nav === k, () => { setNav(k); setDetail(null); setMine(null); }, 'f171-nav-' + k, s('nav_' + k), n[k]))}
          <div className="adp-lab">{s('mine')}</div>
          {mineRecs.length ? mineRecs.map((r?: any) => navBtn(mine === r.key, () => (winOf(r) ? (setMine(r.key), setDetail(null)) : setMine(r.key)), 'f171-mine-' + r.key, r.manifest.name, winOf(r) ? null : (goTarget(r.manifest) === 'home' ? s('hint_home') : goTarget(r.manifest) ? s('hint_gantt') : s('hint_data'))))
            : <div className="c11-note adp-pad" data-testid="f171-mine-none">{s('mine_none')}</div>}
          <div className="adp-lab">{s('source')}</div>
          {navBtn(!maker, () => { setMaker(''); setMine(null); }, 'f171-src-all', s('src_all'))}
          {MAKERS.map((m?: any) => navBtn(maker === m, () => { setMaker(m); setDetail(null); setMine(null); }, 'f171-src-' + m, s('by_' + m), n['by_' + m]))}
          <div className="adp-lab">{s('categories')}</div>
          {navBtn(!category, () => { setCategory(''); setMine(null); }, 'f171-cat-all', s('cat_all'))}
          {CATEGORIES.map((c?: any) => navBtn(category === c, () => { setCategory(c); setDetail(null); setMine(null); }, 'f171-cat-' + c, s('cat_' + c), n[c]))}
          <div className="adp-lab">{s('build')}</div>
          {navBtn(false, () => api.open('F170'), 'f171-build-dev', s('build_dev'))}
          {navBtn(false, () => api.open('F179'), 'f171-build-ai', s('build_ai'))}
          {navBtn(false, () => api.open('F172'), 'f171-build-rules', s('build_rules'))}
          <div className="adp-sum" data-testid="f171-meter"><span>{s('meter', { n: n.installed, all: meterN })}</span><span className="adp-meter" aria-hidden="true"><i style={{ width: (meterN ? Math.round(100 * n.installed / meterN) : 0) + '%' }} /></span></div>
        </nav>
        <main className="adp-main">
          {callouts}
          {mine ? mineView(mine) : <>
            <div className="adp-head"><h2>{nav === 'all' ? s('store') : s('nav_' + nav)}</h2><span className="adp-count">{shown.length}</span><span className="c11-note">{s('sub')}</span></div>
            <div className="adp-tool">{filters}
              <label className="c11-check"><input type="checkbox" checked={nav === 'installed'} onChange={(e?: any) => { setNav(e.target.checked ? 'installed' : 'all'); setDetail(null); }} data-testid="f171-only" /><span>{s('installed_only')}</span></label>
              {fileLabel}<span className="c11-note adp-keys" aria-hidden="true"><kbd>/</kbd> {s('key_search')}</span></div>
            {d ? detailEl : listEl || <ul className="adp-table" data-testid={nav === 'installed' ? 'f171-list' : 'f171-cat'}>
              <li className="adp-row adp-th" aria-hidden="true"><span /><span>{s('col_addin')}</span><span className="adp-cat">{s('col_cat')}</span><span>{s('col_status')}</span><span className="adp-acts">{s('col_action')}</span></li>
              {shown.map(prow)}</ul>}
          </>}
        </main>
        {consentEl}
      </div>
    );
  }

  return (
    <div className="c11" data-testid="f171">
      <div className="c11-head"><span className="c11-title">{s('title')}</span><span className="c11-sub">{s('sub')}</span><span className="c11-grow" />
        <span className="c11-note" data-testid="f171-meter">{s('meter', { n: n.installed, all: n.all - all.filter((c?: any) => c.coming).length })}</span>
        {fileLabel}
      </div>
      <div className="c11-body" style={{ display: 'flex', flexDirection: 'row', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <nav aria-label={s('nav')} data-testid="f171-nav" style={{ flex: '0 0 190px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {NAVS.map((k?: any) => <Chip key={k} pressed={nav === k} onClick={() => { setNav(k); setDetail(null); setMine(null); }} testid={'f171-nav-' + k}>{s('nav_' + k)} ({n[k]})</Chip>)}
          <div className="c11-note" style={{ marginTop: 8 }}>{s('categories')}</div>
          <Chip pressed={!category} onClick={() => { setCategory(''); setMine(null); }} testid="f171-cat-all">{s('cat_all')}</Chip>
          {CATEGORIES.map((c?: any) => <Chip key={c} pressed={category === c} onClick={() => { setCategory(c); setDetail(null); setMine(null); }} testid={'f171-cat-' + c}>{s('cat_' + c)} ({n[c]})</Chip>)}
          <div className="c11-note" style={{ marginTop: 8 }}>{s('source')}</div>
          <Chip pressed={!maker} onClick={() => { setMaker(''); setMine(null); }} testid="f171-src-all">{s('src_all')}</Chip>
          {MAKERS.map((m?: any) => <Chip key={m} pressed={maker === m} onClick={() => { setMaker(m); setDetail(null); setMine(null); }} testid={'f171-src-' + m}>{s('by_' + m)} ({n['by_' + m]})</Chip>)}
          <div className="c11-note" style={{ marginTop: 8 }}>{s('build')}</div>
          <Btn onClick={() => api.open('F170')} testid="f171-build-dev">{s('build_dev')}</Btn>
          <Btn onClick={() => api.open('F179')} testid="f171-build-ai">{s('build_ai')}</Btn>
          <Btn onClick={() => api.open('F172')} testid="f171-build-rules">{s('build_rules')}</Btn>
        </nav>
        <section style={{ flex: '1 1 320px', minWidth: 0 }}>
          {callouts}
          <Row>{filters}</Row>
          {d ? detailEl : list && cat !== null && !shown.length ? <Callout testid={nav === 'installed' ? 'f171-empty' : 'f171-none'}>{emptyText}</Callout>
            : <ul style={{ padding: 0, margin: 0 }} data-testid={nav === 'installed' ? 'f171-list' : 'f171-cat'}>{shown.map(card)}</ul>}
        </section>
      </div>
      {consentEl}
    </div>
  );
}

function Consent({ t, m, terms, busy, addText, onTerms, onClose, onInstall }: any) {
  const title = m.update ? t('dl_update', { name: m.name, from: m.update.from, version: m.version }) : t('dl_install', { name: m.name, version: m.version });
  return (
    <Dialog title={title} sub={t('st_by', { author: m.author }) + (m.verified ? ' · ' + t('st_verified') : '')} onClose={onClose} width={560} testid="f171-dlg">
      <Sec title={m.update ? t('dl_new') : t('dl_able')} testid="f171-dlg-able">
        {m.tiers.length ? m.tiers.map((g?: any) => (
          <div key={g.tier} data-testid={'f171-dlg-tier-' + g.tier}><b>{g.tier} · {t('tier_' + g.tier)}</b>
            <ul>{g.rows.map((r?: any) => <li key={r.scope} data-scope={r.scope}>{r.text}</li>)}</ul></div>))
          : <div className="c11-note" data-testid="f171-dlg-noscope">{m.update ? t('dl_no_new') : t('dl_no_scope')}</div>}
      </Sec>
      {m.points && m.points.length ? <Sec title={tr('ws.mods.dl_shows')} testid="f171-dlg-mod">{/* MOD-004: a SolvaMod's contribution points and tier; Q3 */}
        <p><b>{tr('ws.mods.tier_' + m.tier)}</b> · {m.points.map((p?: any) => tr('ws.mods.pt_' + p)).join(', ')}</p>
        <p className="c11-note">{tr('ws.mods.dl_runs')} {m.adminOnly ? tr('ws.mods.dl_admin', { tier: m.tier }) : tr('ws.mods.dl_q3')}</p>
      </Sec> : null}
      <Sec title={t('dl_not')} testid="f171-dlg-not"><ul>{m.willNot.map((k?: any) => <li key={k}>{t(k)}</li>)}</ul></Sec>
      {m.adds.length ? <Sec title={t('dl_adds')} testid="f171-dlg-adds"><ul>{m.adds.map((a?: any) => <li key={a.kind}>{addText(a)}</li>)}</ul></Sec> : null}
      <Sec title={t('dl_for')}>
        <label className="c11-check"><input type="radio" name="f171-for" defaultChecked data-testid="f171-dlg-me" /><span>{t('dl_me')}</span></label>{' '}
        <label className="c11-check" title={t('dl_company_off')}><input type="radio" name="f171-for" disabled data-testid="f171-dlg-company" /><span>{t('dl_company')}</span><small className="c11-note"> {t('dl_company_off')}</small></label>
      </Sec>
      <Check checked={terms} onChange={onTerms} label={t('dl_terms')} testid="f171-dlg-terms" />
      <div className="acts"><Btn onClick={onClose} testid="f171-dlg-cancel">{t('dl_cancel')}</Btn> <Btn kind="primary" disabled={!terms || busy} onClick={onInstall} testid="f171-dlg-install">{m.update ? t('st_update') : t('st_install')}</Btn></div>
    </Dialog>
  );
}
