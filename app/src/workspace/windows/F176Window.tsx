// F176 New community post (board Composer): post type, channel, who can read it, title with "Maybe already answered", the text, the repro
// pack (scope: driving path / my selection / whole project; what leaves your computer, with a preview of the first rows and the warning
// when real names would go), Cancel / Save draft / Post, the tips and the calc stamp. Opened with { channel }, { draft } (an extension's
// sol.community.compose, plugins/host.js), { ask: { from, info } } (Ask the community, COM-004) or { listing } (a store listing's thread).
import React from 'react';
import { driveLinksIn } from '../../community/drive.ts';
import { useT, useCommunity, errText, Icon, ModeBanner, calcContext, packOf, useCmLook, lookProps } from './CommunityKit.tsx';
import { COMPOSE_TYPES, PACK_ICON, postableChannels, defaultType, isChannel, ck } from '../../community/channels.ts';
import { maybeAnswered, packLines } from '../../community/model.ts';
import { leaks } from '../../community/repro.ts';
import { askDraft } from '../../community/ask.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

const OPTS = ['names', 'cal', 'res', 'cost', 'notes'];

/** The form a props object starts: an Ask, an extension's draft, a listing or a channel. */
function initial(props: any, t?: any) {
  const p = props || {};
  const ask = p.ask ? askDraft(p.ask.from, p.ask.info, t) : null;
  const d = ask || p.draft || {};
  const channel = isChannel(d.channel) && d.channel !== 'all' ? d.channel : isChannel(p.channel) && p.channel !== 'all' ? p.channel : 'cpm-qa';
  const type = COMPOSE_TYPES.includes(d.type) ? d.type : defaultType(channel);
  return { type: COMPOSE_TYPES.includes(type) ? type : 'question', channel, vis: 'community', title: String(d.title || p.title || '').slice(0, 200), body: String(d.body || '').slice(0, 20000),
    pack: d.repro != null ? !!d.repro : type === 'calc', scope: 'path', opts: { names: true, cal: true, res: false, cost: false, notes: false },
    from: (ask && ask.from) || d.from || null, info: (ask && ask.info) || null, listing: p.listing || null, draftId: null };
}

function Switch({ on, onChange, label, sub, testid }: any) {
  return (
    <button type="button" role="switch" aria-checked={on} className="cm-sw" onClick={() => onChange(!on)} data-testid={testid}>
      <span className="knob" aria-hidden="true" /><span><b>{label}</b>{sub ? <small>{sub}</small> : null}</span>
    </button>
  );
}

export default function F176Window({ api, props, close }: WinWindowProps) {
  const [cmLook] = useCmLook();
  const t = useT(api);
  const { client, mode, me, rev } = useCommunity();
  const [f, setF] = React.useState(() => initial(props, api.t));
  const [all, setAll] = React.useState<any[]>([]), [busy, setBusy] = React.useState(false), [msg, setMsg] = React.useState<any>(null), [drafts, setDrafts] = React.useState(() => client.drafts.list());
  const set = (patch: any) => setF((s: any) => ({ ...s, ...patch }));
  // Ask or an extension opened the composer again with another draft
  React.useEffect(() => { if (props && (props.ask || props.draft || props.listing)) setF(initial(props, api.t)); }, [props]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { let live = true; client.all().then((ps: any) => { if (live) setAll(ps); }, () => {}); return () => { live = false; }; }, [client, rev, mode]);

  const project = api.project(), ctx = calcContext(api), selection = api.selection() || [], selKey = selection.join('|');
  // the pack that would be posted, built (and solved) once per change; the driving path count once per project
  const pack = React.useMemo(() => (project && f.pack ? packOf(api, f.scope, f.opts) : null), [project, f.pack, f.scope, f.opts, selKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pathN = React.useMemo(() => { const p = project ? packOf(api, 'path', { names: true }) : null; return p ? p.counts.activities : 0; }, [project]); // eslint-disable-line react-hooks/exhaustive-deps
  const kb = React.useMemo(() => (pack ? Math.max(1, Math.round(JSON.stringify(pack).length / 1024)) : 0), [pack]);
  const leaked = React.useMemo(() => (pack && project ? leaks(pack, project) : []), [pack, project]); // original names and codes that would leave the computer
  const acts = (project && project.activities) || [], selSet = new Set(selection.map(String));
  const counts = { path: pathN, sel: acts.filter((a: any) => selSet.has(String(a.id))).length, all: acts.length };
  const lines = pack ? packLines(pack) : [];
  const leak = leaked.length > 0;
  const orgs = (me && me.orgs) || [];
  const dupes = maybeAnswered(all, f.title);
  const channels = postableChannels(!!(me && me.staff));
  const projName = project ? [project.name, api.app && api.app._custom && api.app._custom.proj ? api.app._custom.proj.label : null].filter(Boolean).join(' · ') : '';

  const build = () => ({
    channel: f.channel, type: f.type, title: f.title.trim(), body: f.body.trim(), visibility: f.vis, listing: f.listing || undefined, repro: f.pack ? pack : null,
    footer: [t('s_app', { v: ctx.app }), t('s_engine', { v: ctx.engine }), t('s_profile', { v: ctx.profile }), ctx.stamp, ctx.dataDate ? t('s_dd', { v: ctx.dataDate }) : null].filter(Boolean).join(' · '),
  });
  const saveDraft = () => { const r = client.drafts.save({ ...f }, f.draftId); set({ draftId: r.id }); setDrafts(client.drafts.list()); api.toast(t('draft_saved')); };
  const post = async () => {
    setMsg(null);
    if (!f.title.trim() || !f.body.trim()) { setMsg(t('need_title')); return; }
    if (f.type === 'calc' && !pack) { setMsg(t('calc_needs_pack')); return; }
    if (pack && f.opts.names && leak) { setMsg(t('leak_block', { names: leaked.slice(0, 3).join(', ') })); return; }
    if (mode !== 'server') { setMsg(t('offline_post')); return; }
    setBusy(true);
    try {
      const r = await client.post(build());
      if (f.draftId) client.drafts.remove(f.draftId);
      api.toast(t('posted_ok'));
      api.open('F175', { id: r.post.id });
      if (close) close();
    } catch (e) { setMsg(t('post_failed', { msg: errText(e, t) })); } finally { setBusy(false); }
  };
  const resume = (d: any) => set({ ...d.draft, draftId: d.id });
  const discard = (d: any) => { client.drafts.remove(d.id); setDrafts(client.drafts.list()); };
  const fromKey = f.from && ['calc', 'error', 'dcma', 'parity', 'extension'].includes(f.from) ? f.from : null;

  return (
    <div className="cm" {...lookProps(cmLook)} data-testid="cm-compose">
      <div className="cm-compose">
        <form className="cm-col" onSubmit={(e: any) => { e.preventDefault(); post(); }} aria-labelledby="cm-new-h">
          <div>
            <h1 id="cm-new-h">{t('new_h')}</h1>
            <p className="cm-muted" data-testid="cm-lead">{fromKey ? t('lead_from', { src: t('from_' + fromKey), project: projName || t('title') }) : t('lead_plain')}</p>
          </div>
          <ModeBanner mode={mode} t={t} />
          {fromKey ? <div><span className="cm-chip pack" data-testid="cm-from">{t('from_chip', { src: t('from_' + fromKey) })}</span></div> : null}
          <fieldset className="cm-types" data-testid="cm-types">
            <legend className="cm-vh">{t('type_group')}</legend>
            {COMPOSE_TYPES.map((k: any) => (
              <label key={k} className="cm-type">
                <input type="radio" name="cm-type" value={k} checked={f.type === k} onChange={() => set({ type: k, pack: k === 'calc' ? true : f.pack })} data-testid={'cm-type-' + k} />
                <b>{t('ct_' + k)}</b><small>{t('th_' + k)}</small>
              </label>
            ))}
          </fieldset>
          <div className="cm-pair">
            <div className="cm-field">
              <label htmlFor="cm-channel">{t('channel')}</label>
              <select id="cm-channel" value={f.channel} onChange={(e: any) => set({ channel: e.target.value })} data-testid="cm-channel">
                {channels.map((c: any) => <option key={c} value={c}>{t('ch_' + ck(c))}</option>)}
              </select>
            </div>
            <fieldset className="cm-fs">
              <legend className="cm-lab">{t('visibility')}</legend>
              <label className="cm-row"><input type="radio" name="cm-vis" checked={f.vis === 'community'} onChange={() => set({ vis: 'community' })} data-testid="cm-vis-community" />{t('vis_community')}</label>
              <label className="cm-row"><input type="radio" name="cm-vis" checked={f.vis === 'company'} onChange={() => set({ vis: 'company' })} disabled={mode === 'server' && !orgs.length} data-testid="cm-vis-company" />{t('vis_company', { org: (orgs[0] && orgs[0].name) || t('org_default') })}</label>
            </fieldset>
          </div>
          <div className="cm-field">
            <label htmlFor="cm-title">{t('title_l')}</label>
            <input id="cm-title" type="text" value={f.title} maxLength={200} onChange={(e: any) => set({ title: e.target.value })} data-testid="cm-title-in" />
          </div>
          {dupes.length ? (
            <div className="cm-dupes" role="status" data-testid="cm-dupes">
              <b>{t('dupes_h')}</b>
              <ul>{dupes.map((p: any) => <li key={p.id}><button type="button" className="cm-link" onClick={() => api.open('F175', { id: p.id })}>{t('dupe_answered', { title: p.title })}</button></li>)}</ul>
            </div>
          ) : null}
          <div className="cm-field">
            <label htmlFor="cm-body">{t('body_l')}</label>
            <textarea id="cm-body" value={f.body} rows={7} onChange={(e: any) => set({ body: e.target.value })} data-testid="cm-body" />
            <small className="cm-muted" data-testid="cm-drive-hint">{t('drive_hint')}{driveLinksIn(f.body).length ? ' · ' + driveLinksIn(f.body).map((l: any) => t('drive_' + l.kind)).join(', ') : ''}</small>
          </div>
          <section className="cm-pack" aria-labelledby="cm-pack-h" data-testid="cm-pack-sec">
            <div className="cm-row">
              <Icon d={PACK_ICON} /><h2 id="cm-pack-h">{t('pack_h')}</h2>
              <span className="cm-muted" data-testid="cm-pack-size">{pack ? t('pack_size', { n: pack.counts.activities, kb }) : t('pack_not')}</span>
              <span className="cm-grow" />
              <Switch on={f.pack && !!project} onChange={(v: any) => set({ pack: v })} label={f.pack ? t('pack_on') : t('pack_off')} testid="cm-pack-on" />
            </div>
            {!project ? <p className="cm-muted">{t('no_project')}</p> : null}
            {project && f.pack ? (
              <>
                <div className="cm-row" role="group" aria-label={t('which')}>
                  <span className="cm-lab">{t('which')}</span>
                  {[['path', 'sc_path'], ['sel', 'sc_sel'], ['all', 'sc_all']].map(([k, key]: any) => (
                    <button key={k} type="button" className="cm-btn" aria-pressed={f.scope === k} onClick={() => set({ scope: k })} disabled={!(counts as any)[k]} data-testid={'cm-scope-' + k}>{t(key, { n: (counts as any)[k] })}</button>
                  ))}
                </div>
                <h3>{t('leaves')}</h3>
                <div className="cm-opts">
                  {OPTS.map((k: any) => <Switch key={k} on={!!(f as any).opts[k]} onChange={(v: any) => set({ opts: { ...f.opts, [k]: v } })} label={t('o_' + k)} sub={t('oh_' + k)} testid={'cm-opt-' + k} />)}
                </div>
                <div><span className="cm-muted">{t('preview')}</span><pre className="cm-lines cm-mono" data-testid="cm-preview">{lines.join('\n')}</pre></div>
                {leak ? <p className="cm-warn" role="alert" data-testid="cm-warn"><b>{t('warn_b')}</b> {t('warn')}</p> : null}
              </>
            ) : null}
          </section>
          {msg ? <p className="cm-err" role="alert" data-testid="cm-msg">{msg}</p> : null}
          <div className="cm-foot">
            <button type="button" className="cm-btn" onClick={() => close && close()}>{t('cancel')}</button>
            <button type="button" className="cm-btn" onClick={saveDraft} data-testid="cm-save-draft">{t('save_draft')}</button>
            <button type="submit" className="cm-btn primary" disabled={busy} data-testid="cm-post">{busy ? t('posting') : f.type === 'calc' ? t('post_btn_calc') : t('post_btn')}</button>
          </div>
        </form>
        <aside className="cm-aside">
          <section className="cm-card" aria-labelledby="cm-tips-h">
            <h3 id="cm-tips-h">{t('tips_h')}</h3>
            <ul>{['tip1', 'tip2', 'tip3'].map((k: any) => <li key={k}>{t(k)}</li>)}</ul>
          </section>
          <section className="cm-card" aria-labelledby="cm-stamp-h" data-testid="cm-stamp">
            <h3 id="cm-stamp-h">{t('stamp_h')}</h3>
            <ul className="cm-mono">
              <li>{t('s_app', { v: ctx.app })}</li><li>{t('s_engine', { v: ctx.engine })}</li><li>{t('s_profile', { v: ctx.profile })}</li>
              {ctx.dataDate ? <li>{t('s_dd', { v: ctx.dataDate })}</li> : null}
              {pack ? <li data-testid="cm-stamp-hash">{t('s_hash', { v: pack.resultHash })}</li> : null}
            </ul>
          </section>
          {drafts.length ? (
            <section className="cm-card" aria-labelledby="cm-drafts-h" data-testid="cm-drafts">
              <h3 id="cm-drafts-h">{t('drafts_h')}</h3>
              <ul>{drafts.map((d: any) => (
                <li key={d.id} className="cm-row"><span className="cm-grow">{d.draft.title || t('untitled')}</span>
                  <button type="button" className="cm-link" onClick={() => resume(d)}>{t('resume')}</button>
                  <button type="button" className="cm-link" onClick={() => discard(d)}>{t('discard')}</button></li>
              ))}</ul>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
