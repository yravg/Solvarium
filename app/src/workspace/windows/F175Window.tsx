// F175 Community post (board ReproPost): breadcrumb, type and status, the question, the repro pack (counts, calc stamp, result hash, what
// the poster sees, Open in my sandbox), I see this too / Follow / Copy link / Report, the replies (accepted answer, diff box, Helpful, Reply,
// Mark as answer for the poster), the reply box and the aside (status, same pack on other engines, related). COM-006: a Showcase post with
// an extension or a layout shows what it includes and its scopes, and installs after the consent box (community/install.js). Opened with
// { id }, or { listing: key } from a store listing's Discussion tab (the thread whose post names the listing).
import React from 'react';
import { driveLinksIn } from '../../community/drive.js';
import { promptDialog } from '../../util/appDialog.ts';
import { useT, useCommunity, errText, Icon, Avatar, StatusChip, ModeBanner, ReactionBar, useCmLook, lookProps } from './CommunityKit.tsx';
import { PACK_ICON, ck, THUMB_ICON, SAME_ICON, hueOf } from '../../community/channels.js';
import { relAge, statusOf, canAnswer, threadOf, relatedOf, threadForListing, encodeState, sandboxResult } from '../../community/model.js';
import { readAttachment, attachmentSummary, installAttachment, openSandbox } from '../../community/install.js';
import { scopeText } from '../../plugins/schema.ts';
import { getLocale } from '../../i18n/index.js';
import type { WinApi, WinWindowProps } from './winApi.ts';

// COM-006: a post's .solx installs like a store install (policy, all-or-nothing installPackage); loaded only on Install
async function viaStore(api: any, pkg?: any) {
  const [x, b, o] = await Promise.all([import('../logic/extInstall.js'), import('../../plugins/extBoot.js'), import('../../plugins/orgStore.ts')]);
  const p = await o.loadPolicy({}).catch(() => ({ policy: o.devicePolicy(), killList: [] }));
  return x.installFromPost(x.appCtx(api, b.sharedRegistry()), pkg, { policy: p.policy, killList: p.killList || [], role: api.role() } as any);
}

function InstallCard({ api, t, att }: any) {
  const pkg = React.useMemo(() => readAttachment(att), [att]), s = attachmentSummary(att, pkg); // the card shows what installAttachment(pkg) installs
  const [ok, setOk] = React.useState(false), [state, setState] = React.useState('idle'), [msg, setMsg] = React.useState('');
  if (!s) return null;
  if (s.errors) return <section className="cm-install" data-testid="cm-install"><p className="cm-err" role="alert">{t('inst_failed', { msg: s.errors.join('; ') })}</p></section>;
  const go = async () => {
    setState('busy');
    try {
      const r = att.kind === 'solx' ? await viaStore(api, pkg) : await installAttachment(api.app, att, {}, pkg);
      if (r && r.ok) { setState('done'); api.toast(t('inst_done')); } else { setState('idle'); setMsg(t('inst_failed', { msg: ((r && r.errors) || []).join('; ') })); }
    } catch (e) { setState('idle'); setMsg(t('inst_failed', { msg: String((e && (e as any).message) || e) })); }
  };
  const scopes = scopeText(s.scopes, (getLocale as any)());
  return (
    <section className="cm-install" aria-labelledby="cm-inst-h" data-testid="cm-install">
      <h2 id="cm-inst-h">{t('inst_title')}</h2>
      <p>{t('inst_by', { name: s.name, version: s.version || '', author: s.author || '' })}</p>
      <div><b>{t('inst_includes')}</b><ul>{s.included.map((x: any, i?: any) => <li key={i}>{t('inst_k_' + x.kind, { name: x.name })}</li>)}</ul></div>
      {scopes.length ? <div><b>{t('inst_scopes')}</b><ul data-testid="cm-inst-scopes">{scopes.map((x: any) => <li key={x.scope}>{x.text}</li>)}</ul></div> : <p className="cm-muted">{t('inst_noscopes')}</p>}
      <label className="cm-row"><input type="checkbox" checked={ok} onChange={(e: any) => setOk(e.target.checked)} disabled={state === 'done'} data-testid="cm-inst-ok" />{t('inst_terms')}</label>
      <div className="cm-row">
        <button type="button" className="cm-btn primary" onClick={go} disabled={!ok || state !== 'idle'} data-testid="cm-inst-go">{state === 'busy' ? t('inst_busy') : state === 'done' ? t('inst_done') : t('inst_btn')}</button>
        {!ok && state === 'idle' ? <span className="cm-muted">{t('inst_terms_first')}</span> : null}
      </div>
      {msg ? <p className="cm-err" role="alert">{msg}</p> : null}
    </section>
  );
}

// GDS-008: Google Drive / Docs / Sheets links in the text as cards (community/drive.js); a new tab, no referrer
function DriveLinks({ text, t, testid }: any) {
  const links = driveLinksIn(text);
  if (!links.length) return null;
  return (
    <div className="cm-drive" data-testid={testid}>
      {links.map((l: any) => (
        <a key={l.kind + l.id} className={'cm-drive-card ' + l.kind} href={l.url} target="_blank" rel="noopener noreferrer">
          <span className="cm-drive-ic" aria-hidden="true" />
          <span><b>{t('drive_' + l.kind)}</b><small>{t('drive_open')}</small></span>
        </a>
      ))}
    </div>
  );
}

function Reply({ c, post, me, t, onHelpful, onEmo, onReply, onAnswer, children }: any) {
  const accepted = post.answerId === c.id;
  return (
    <article className={'cm-reply' + (accepted ? ' accepted' : '')} aria-label={c.author.name} data-testid={'cm-reply-' + c.id}>
      <div className="cm-row">
        <Avatar person={c.author} size={26} />
        <b>{c.author.name}</b>
        {c.staff ? <span className="cm-chip staff">{t('badge_staff')}</span> : null}
        <span className="cm-muted">{t('age_ago', { age: relAge(c.createdAt, Date.now(), { d: t('u_d'), h: t('u_h'), m: t('u_m'), now: t('u_now') }) })}</span>
        {accepted ? <span className="cm-chip accepted" data-testid="cm-accepted">{t('accepted')}</span> : null}
      </div>
      <p className="cm-body">{c.body}</p>
      <DriveLinks text={c.body} t={t} testid={'cm-drive-links-' + c.id} />
      {c.diff ? <p className="cm-diff">{c.diff}</p> : null}
      <div className="cm-row">
        <button type="button" className="cm-react" aria-pressed={!!c.mineHelpful} onClick={() => onHelpful(c)} data-testid={'cm-helpful-' + c.id}><Icon d={THUMB_ICON} size={14} />{t('helpful', { n: c.helpful || 0 })}</button>
        {onEmo ? <ReactionBar emoji={c.emoji} mine={c.mineEmoji} onToggle={onEmo(c.id)} t={t} testid={'cm-emo-' + c.id} /> : null}
        <button type="button" className="cm-btn ghost" onClick={() => onReply(c)} disabled={post.locked}>{t('reply')}</button>
        {canAnswer(post, me) && !accepted ? <button type="button" className="cm-btn" onClick={() => onAnswer(c)} data-testid={'cm-answer-' + c.id}>{t('mark_answer')}</button> : null}
      </div>
      {children}
    </article>
  );
}

export default function F175Window({ api, props }: WinWindowProps) {
  const [cmLook] = useCmLook();
  const t = useT(api);
  const { client, mode, me, rev } = useCommunity();
  const [id, setId] = React.useState((props && props.id) || null);
  const [view, setView] = React.useState<any>(null), [all, setAll] = React.useState<any[]>([]), [err, setErr] = React.useState<any>(null), [none, setNone] = React.useState(false);
  const [text, setText] = React.useState(''), [parent, setParent] = React.useState<any>(null), [sandbox, setSandbox] = React.useState<any>(null);
  const box = React.useRef<any>(null);
  const listing = props && props.listing;

  React.useEffect(() => { if (props && props.id) setId(props.id); }, [props && props.id]);
  React.useEffect(() => {
    let live = true;
    client.all().then((ps: any) => { if (live) setAll(ps); }, () => {});
    // the thread of a store listing: the server filters by the listing key (the first page of all posts may not hold it)
    if (listing && !(props && props.id)) client.list({ listing }).then((d: any) => { if (!live) return; const th = threadForListing(d.posts, listing); setNone(!th); setId(th ? th.id : null); }, () => {});
    return () => { live = false; };
  }, [client, listing, rev, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!id) return undefined;
    let live = true;
    setErr(null);
    client.get(id).then((v: any) => { if (live) setView(v); }, (e: any) => { if (live) { setView(null); setErr(e && e.code === 'NOT_FOUND' ? t('not_found') : errText(e, t)); } });
    return () => { live = false; };
  }, [client, id, rev, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (view && api.app && api.app.viewCommunity) api.app.viewCommunity(encodeState({ ch: view.post.channel, post: view.post.id })); }, [view && view.post.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = (e: any) => api.toast(errText(e, t));
  if (listing && none) {
    return (
      <div className="cm" {...lookProps(cmLook)} data-testid="cm-thread">
        <div className="cm-mod"><p data-testid="cm-listing-none">{t('listing_none')}</p>
          <button type="button" className="cm-btn primary" onClick={() => api.open('F176', { channel: 'showcase', listing, title: (props && props.name) || '' })} data-testid="cm-start-discussion">{t('start_discussion')}</button></div>
      </div>
    );
  }
  if (err) return <div className="cm" {...lookProps(cmLook)} data-testid="cm-thread"><div className="cm-mod"><p className="cm-err" role="alert">{err}</p></div></div>;
  if (!view) return <div className="cm" {...lookProps(cmLook)} data-testid="cm-thread"><div className="cm-mod"><p className="cm-muted" role="status">{t('loading')}</p></div></div>;

  const { post, comments } = view, thread = threadOf(comments), status = statusOf(post), pack = post.repro;
  const units = { d: t('u_d'), h: t('u_h'), m: t('u_m'), now: t('u_now') };
  const answer = comments.find((c: any) => c.id === post.answerId);
  const toList = (ch: any) => api.open('F174', { cm: encodeState({ ch }) });
  const same = () => client.react(post.id, { kind: 'same', on: !post.mineSame }).catch(fail);
  const follow = () => client.follow('post:' + post.id, !post.following).catch(fail);
  const copy = () => {
    const url = api.app && api.app.viewShareUrl ? api.app.viewShareUrl() : String(globalThis.location && globalThis.location.href);
    Promise.resolve(globalThis.navigator && navigator.clipboard ? navigator.clipboard.writeText(url) : null).then(() => api.toast(t('link_copied')), () => api.toast(url));
  };
  const report = async () => {
    const why = await promptDialog({ title: api.t('ws.dlg.report_title'), message: t('report_prompt'), confirmLabel: api.t('ws.dlg.report_confirm'), testid: 'f175-report' });
    if (why && why.trim()) client.report(post.id, why.trim().slice(0, 500)).then(() => api.toast(t('reported')), fail);
  };
  const sandboxGo = async () => {
    try { const r = await openSandbox(api.app, pack); setSandbox(r ? sandboxResult(pack, r) : { off: true }); } catch (e) { setSandbox(null); api.toast(String((e && (e as any).message) || e)); }
  };
  const send = () => {
    if (!text.trim()) { api.toast(t('reply_empty')); return; }
    client.reply(post.id, { body: text.trim(), parentId: parent ? parent.id : null }).then(() => { setText(''); setParent(null); api.toast(t('reply_posted')); }, fail);
  };
  const emo = (commentId: any) => (kind: any, on?: any) => client.react(post.id, { kind, on, commentId }).catch(fail);
  const helpful = (c: any) => client.react(post.id, { kind: 'helpful', on: !c.mineHelpful, commentId: c.id }).catch(fail);
  const startReply = (c: any) => { setParent(c); if (box.current) box.current.focus(); };
  const markAnswer = (c: any) => client.answer(post.id, c.id).catch(fail);
  const setStatus = (s: any) => client.moderate(post.id, 'status', { status: s || null }).catch(fail);
  const related = relatedOf(all, post);

  return (
    <div className="cm" {...lookProps(cmLook)} data-testid="cm-thread">
      <div className="cm-post-page" style={{ "--hue": hueOf(post.channel) }}>
        <div className="cm-col">
          <nav className="cm-crumb" aria-label={t('crumb')}>
            <button type="button" className="cm-link" onClick={() => toList('all')}>{t('title')}</button><span aria-hidden="true">/</span>
            <button type="button" className="cm-link" onClick={() => toList(post.channel)} data-testid="cm-back">{t('back', { name: t('ch_' + ck(post.channel)) })}</button>
          </nav>
          <ModeBanner mode={mode} t={t} />
          <div className="cm-row">
            <span className="cm-chip type">{t('type_' + post.type)}</span>
            <StatusChip status={status} t={t} testid="cm-status" />
            {post.card ? <span className="cm-chip card">{post.card}</span> : null}
            {post.locked ? <span className="cm-chip">{t('locked')}</span> : null}
            <span className="cm-muted">{post.views != null ? t('posted', { age: relAge(post.createdAt, Date.now(), units), n: post.views }) : t('age_ago', { age: relAge(post.createdAt, Date.now(), units) })}</span>
          </div>
          <h1 data-testid="cm-post-title">{post.title}</h1>
          <div className="cm-row"><Avatar person={post.author} /><b>{post.author.name}</b><span className="cm-muted">{post.author.staff ? t('role_staff') : t('role_planner')}</span></div>
          <p className="cm-body">{post.body}</p>
          <DriveLinks text={post.body} t={t} testid="cm-drive-links" />
          {pack ? (
            <section className="cm-pack" aria-labelledby="cm-pack-h" data-testid="cm-pack">
              <div className="cm-row"><Icon d={PACK_ICON} /><h2 id="cm-pack-h">{t('pack_title')}</h2>
                <span className="cm-muted">{t('pack_counts', { a: pack.activities, l: pack.links || 0, c: pack.calendars || 0, names: pack.options && pack.options.names === false ? t('names_real') : t('names_replaced') })}</span>
                <span className="cm-grow" />
                <button type="button" className="cm-btn primary" onClick={sandboxGo} data-testid="cm-sandbox">{sandbox && !sandbox.off ? t('opened_sandbox') : t('open_sandbox')}</button>
              </div>
              {sandbox ? <p className={sandbox.off ? 'cm-banner' : 'cm-ok'} role="status" data-testid="cm-sandbox-msg">{sandbox.off ? t('sandbox_off') : sandbox.same ? t('sandbox_same', { hash: sandbox.hash }) : t('sandbox_diff', { hash: sandbox.hash, theirs: sandbox.theirs })}</p> : null}
              {sandbox && !sandbox.off ? <p className="cm-muted">{t('sandbox_note')}</p> : null}
              <div className="cm-kv">
                <div><span>{t('pack_engine')}</span><b className="cm-mono">{pack.engine}</b></div>
                <div><span>{t('pack_profile')}</span><b>{pack.profile}</b></div>
                <div><span>{t('pack_dd')}</span><b className="cm-mono">{pack.dataDate || ''}</b></div>
                <div><span>{t('pack_hash')}</span><b className="cm-mono" data-testid="cm-hash">{pack.hash}</b></div>
              </div>
              {pack.lines && pack.lines.length ? <div><h3>{t('pack_poster')}</h3><pre className="cm-lines cm-mono">{pack.lines.join('\n')}</pre></div> : null}
            </section>
          ) : null}
          {post.attachment ? <InstallCard key={post.id} api={api} t={t} att={post.attachment} /> : null}
          <div className="cm-row">
            <button type="button" className="cm-react" aria-pressed={!!post.mineSame} onClick={same} data-testid="cm-same"><Icon d={SAME_ICON} size={14} />{t('same', { n: post.same || 0 })}</button>
            <ReactionBar emoji={post.emoji} mine={post.mineEmoji} onToggle={emo(null)} t={t} testid="cm-emo" />
            <button type="button" className="cm-btn" aria-pressed={!!post.following} onClick={follow} data-testid="cm-follow-post">{post.following ? t('following') : t('follow_post')}</button>
            <button type="button" className="cm-btn" onClick={copy} data-testid="cm-copy">{t('copy_link')}</button>
            <button type="button" className="cm-btn ghost" onClick={report} data-testid="cm-report">{t('report')}</button>
          </div>
          <h2 data-testid="cm-replies-h">{comments.length === 1 ? t('reply_1_h') : t('replies_h', { n: comments.length })}</h2>
          {thread.map((c: any) => (
            <Reply key={c.id} c={c} post={post} me={me} t={t} onHelpful={helpful} onEmo={emo} onReply={startReply} onAnswer={markAnswer}>
              {c.children.length ? <div className="cm-children">{c.children.map((k: any) => <Reply key={k.id} c={k} post={post} me={me} t={t} onHelpful={helpful} onEmo={emo} onReply={startReply} onAnswer={markAnswer} />)}</div> : null}
            </Reply>
          ))}
          {post.locked ? <p className="cm-banner" role="status">{t('locked_note')}</p> : (
            <div className="cm-box" data-testid="cm-reply-box">
              <label className="cm-lab" htmlFor="cm-reply-text">{t('your_reply')}</label>
              {parent ? <div className="cm-row"><span className="cm-chip">{t('replying_to', { name: parent.author.name })}</span><button type="button" className="cm-link" onClick={() => setParent(null)}>{t('cancel')}</button></div> : null}
              <textarea id="cm-reply-text" ref={box} value={text} placeholder={t('reply_ph')} onChange={(e: any) => setText(e.target.value)} data-testid="cm-reply-text" />
              <div className="cm-row">
                <span className="cm-grow" />
                <button type="button" className="cm-btn primary" onClick={send} data-testid="cm-send">{t('post_reply')}</button>
              </div>
            </div>
          )}
        </div>
        <aside className="cm-aside">
          <section className="cm-card" aria-labelledby="cm-side-st">
            <h3 id="cm-side-st">{t('side_status')}</h3>
            <div><StatusChip status={status} t={t} /></div>
            <dl>
              <dt>{t('k_channel')}</dt><dd>{t('ch_' + ck(post.channel))}</dd>
              <dt>{t('k_answer')}</dt><dd data-testid="cm-answer-by">{answer ? t('answer_by', { name: answer.author.name }) : t('answer_none')}</dd>
              {post.followers != null ? <><dt>{t('k_followers')}</dt><dd>{post.followers}</dd></> : null}
            </dl>
            <p className="cm-muted">{t('status_note')}</p>
            {me && (me.staff || me.admin) ? (
              <label className="cm-field"><span className="cm-lab">{t('set_status')}</span>
                <select value={post.status || ''} onChange={(e: any) => setStatus(e.target.value)} data-testid="cm-set-status">
                  <option value="">{t('st_none')}</option>
                  {['under_review', 'planned', 'in_progress', 'ready_to_test', 'completed', 'closed'].map((s: any) => <option key={s} value={s}>{t('st_' + s)}</option>)}
                </select>
              </label>
            ) : null}
          </section>
          {pack && pack.engines ? (
            <section className="cm-card" aria-labelledby="cm-side-eng" data-testid="cm-engines">
              <h3 id="cm-side-eng">{t('other_engines')}</h3>
              <dl>{['day', 'spider', 'p6'].filter((k: any) => pack.engines[k]).map((k: any) => <React.Fragment key={k}><dt>{t('e_' + k)}</dt><dd className="cm-mono">{pack.engines[k]}</dd></React.Fragment>)}</dl>
              <p className="cm-muted">{t('engines_note')}</p>
            </section>
          ) : null}
          <section className="cm-card" aria-labelledby="cm-side-rel">
            <h3 id="cm-side-rel">{t('related')}</h3>
            {related.length ? <ul>{related.map((p: any) => <li key={p.id}><button type="button" className="cm-link" onClick={() => setId(p.id)}>{p.title}</button></li>)}</ul> : <p className="cm-muted">{t('related_none')}</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
