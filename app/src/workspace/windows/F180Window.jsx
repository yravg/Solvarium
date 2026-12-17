// F180 Publish to the store (PLG-060 screens; server/publicStore.mjs). Tabs: Profile (the author handle, set once, and the name readers see),
// Submit (a .solx from a file or handed by Dev Tools as props.solx: checked here with readSolx, then the server checks and scans it again),
// My submissions (status and the reviewer's reason), Review (instance admins only: approve, reject with a reason, verify the author).
// Signed out or offline every tab says so; nothing is kept on this computer.
import React from 'react';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/plgpub.json' with { type: 'json' };
import { publicStore, solxToSubmission } from '../../plugins/storePublic.js';
import { readSolx } from '../../plugins/solx.js';
import { CATEGORIES } from '../../plugins/storeModel.js';
import { Btn, Sec, Callout, Chip, Tabs, Row, Lab } from './c11kit.jsx';
addStrings(strings);

const err = (r) => (r.body && r.body.error) || (r.status === 0 ? 'offline' : String(r.status));

export default function F180Window({ api, props }) {
  const s = (k, v) => api.t('ws.plgpub.' + k, v), cat = (c) => api.t('ws.plgstore.cat_' + c);
  const ps = React.useMemo(() => publicStore(), []);
  const [me, setMe] = React.useState(null), [tab, setTab] = React.useState((props && props.tab) || 'submit');
  const [msg, setMsg] = React.useState(null), [busy, setBusy] = React.useState(false);
  const [handle, setHandle] = React.useState(''), [name, setName] = React.useState('');
  const [pkg, setPkg] = React.useState(null), [form, setForm] = React.useState({ category: '', summary: '', notes: '' });
  const [mine, setMine] = React.useState(null), [queue, setQueue] = React.useState(null), [reasons, setReasons] = React.useState({});
  const load = React.useCallback(async () => {
    const r = await ps.me();
    setMe(r.status === 200 ? r.body : { offline: true, why: err(r) });
    if (r.status === 200 && r.body.author) setName(r.body.author.name);
  }, [ps]);
  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => {
    if (tab === 'mine') ps.mine().then(r => setMine(r.status === 200 ? r.body.submissions : []));
    if (tab === 'review') ps.queue().then(r => setQueue(r.status === 200 ? r.body.submissions : []));
  }, [tab, ps]);
  const take = (bytes) => {
    const r = readSolx(bytes);
    if (!r.ok) { setPkg(null); setMsg({ kind: 'bad', text: s('bad_file', { why: r.errors.join('; ') }) }); return; }
    setPkg(r); setMsg(null); setForm(f => ({ ...f, summary: f.summary || r.manifest.description || '' }));
  };
  const solx = props && props.solx, nonce = props && props.nonce;
  React.useEffect(() => { if (solx) { setTab('submit'); take(solx); } }, [solx, nonce]); // eslint-disable-line react-hooks/exhaustive-deps -- Dev Tools hands the bytes once
  const fromFile = async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) take(new Uint8Array(await f.arrayBuffer())); };
  const act = async (fn, ok) => {
    setBusy(true);
    try { const r = await fn(); setMsg(r.status === 200 ? { kind: 'info', text: ok(r.body) } : { kind: 'bad', text: s('refused', { why: err(r) }) }); return r; } finally { setBusy(false); }
  };
  const saveProfile = () => act(() => ps.saveAuthor({ handle, name }), () => s('profile_saved')).then(load);
  const submit = () => act(() => ps.submit(solxToSubmission(pkg.manifest, pkg.files, form)), (b) => s('submitted', { key: b.submission.key, version: b.submission.version }))
    .then(r => { if (r.status === 200) { setPkg(null); setTab('mine'); } });
  const review = (x, decision) => act(() => ps.review(x.id, decision, reasons[x.id] || ''), () => s(decision === 'approve' ? 'approved' : 'rejected', { key: x.key, version: x.version }))
    .then(() => ps.queue().then(r => setQueue(r.status === 200 ? r.body.submissions : [])));
  const verify = (x) => act(() => ps.verify(x.author.handle, !x.author.verified), () => s('verified_set', { handle: x.author.handle }))
    .then(() => ps.queue().then(r => setQueue(r.status === 200 ? r.body.submissions : [])));

  const wrap = (body) => <div className="c11" data-testid="f180"><div className="c11-head"><span className="c11-title">{s('title')}</span><span className="c11-sub">{s('sub')}</span></div><div className="c11-body">{body}</div></div>;
  if (!me) return wrap(<div className="c11-note" role="status">{s('loading')}</div>);
  if (me.offline) return wrap(<Callout kind="lock" testid="f180-offline">{s('offline', { why: me.why })}</Callout>);
  const author = me.author, tabs = [['submit', s('tab_submit')], ['mine', s('tab_mine')], ['profile', s('tab_profile')], ...(me.admin ? [['review', s('tab_review')]] : [])];
  return wrap(<>
    <Tabs tabs={tabs} value={tab} onChange={(k) => { setTab(k); setMsg(null); }} testid="f180-tab" />
    {msg ? <Callout kind={msg.kind} testid="f180-msg">{msg.text}</Callout> : null}
    {tab === 'profile' || (tab === 'submit' && !author) ? <Sec title={s('tab_profile')} testid="f180-profile">
      {!author ? <p className="c11-note">{s('profile_first')}</p> : <p className="c11-note" data-testid="f180-handle">@{author.handle} {author.verified ? <Chip kind="ok">{s('verified')}</Chip> : <Chip>{s('not_verified')}</Chip>}</p>}
      <Row>
        {!author ? <Lab label={s('handle')}><input value={handle} onChange={e => setHandle(e.target.value.toLowerCase())} placeholder="acme-planning" data-testid="f180-in-handle" /></Lab> : null}
        <Lab label={s('name')}><input value={name} onChange={e => setName(e.target.value)} data-testid="f180-in-name" /></Lab>
        <Btn kind="primary" disabled={busy || !name.trim() || (!author && !handle)} onClick={saveProfile} testid="f180-save-profile">{s('save')}</Btn>
      </Row>
    </Sec> : null}
    {tab === 'submit' && author ? <Sec title={s('tab_submit')} testid="f180-submit">
      <label className="c11-btn" style={{ cursor: 'pointer' }}>{s('choose')}<input type="file" accept=".solx" onChange={fromFile} data-testid="f180-file" style={{ display: 'none' }} /></label>
      {pkg ? <>
        <p data-testid="f180-pkg"><b>{pkg.manifest.name}</b> <span className="c11-note">{pkg.manifest.key} · {pkg.manifest.version} · {s('files', { n: Object.keys(pkg.files).length })}</span></p>
        <Row>
          <Lab label={s('category')}><select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} data-testid="f180-category"><option value="">{s('category_none')}</option>{CATEGORIES.map(c => <option key={c} value={c}>{cat(c)}</option>)}</select></Lab>
          <Lab label={s('summary')}><input value={form.summary} maxLength={300} onChange={e => setForm({ ...form, summary: e.target.value })} data-testid="f180-summary" style={{ minWidth: 260 }} /></Lab>
        </Row>
        <Lab label={s('notes')}><textarea rows={3} value={form.notes} maxLength={4000} onChange={e => setForm({ ...form, notes: e.target.value })} data-testid="f180-notes" style={{ width: '100%' }} /></Lab>
        <p className="c11-note">{s('submit_note')}</p>
        <Btn kind="primary" disabled={busy} onClick={submit} testid="f180-send">{s('send')}</Btn>
      </> : <p className="c11-note">{s('choose_note')}</p>}
    </Sec> : null}
    {tab === 'mine' ? <Sec title={s('tab_mine')} testid="f180-mine">
      {!mine ? <div className="c11-note" role="status">{s('loading')}</div> : !mine.length ? <div className="c11-note">{s('mine_none')}</div>
        : <table className="c11-tbl"><thead><tr><th>{s('col_key')}</th><th>{s('col_version')}</th><th>{s('col_status')}</th><th>{s('col_reason')}</th><th>{s('col_at')}</th></tr></thead>
          <tbody>{mine.map(x => <tr key={x.id} data-testid={'f180-mine-' + x.status}><td>{x.key}</td><td>{x.version}</td><td>{s('st_' + x.status)}</td><td>{x.reason || ''}</td><td>{String(x.createdAt).slice(0, 10)}</td></tr>)}</tbody></table>}
    </Sec> : null}
    {tab === 'review' && me.admin ? <Sec title={s('tab_review')} testid="f180-review">
      {!queue ? <div className="c11-note" role="status">{s('loading')}</div> : !queue.length ? <div className="c11-note" data-testid="f180-queue-none">{s('queue_none')}</div>
        : queue.map(x => <div key={x.id} className="c11-sec" data-testid={'f180-q-' + x.id}>
          <b>{x.manifest.name}</b> <span className="c11-note">{x.key} · {x.version} · @{x.author.handle} · {Math.round(x.size / 1024)} KB</span>{' '}
          {x.author.verified ? <Chip kind="ok">{s('verified')}</Chip> : null}
          <div className="c11-note">{s('scopes')}: {(x.checks && x.checks.scopes || []).map(c => c.tier + ' ' + c.scope).join(', ') || s('no_scopes')}</div>
          {x.notes ? <div className="c11-note" style={{ whiteSpace: 'pre-wrap' }}>{x.notes}</div> : null}
          <Row>
            <input value={reasons[x.id] || ''} onChange={e => setReasons({ ...reasons, [x.id]: e.target.value })} placeholder={s('reason')} aria-label={s('reason')} data-testid={'f180-reason-' + x.id} style={{ flex: 1 }} />
            <Btn kind="primary" disabled={busy} onClick={() => review(x, 'approve')} testid={'f180-approve-' + x.id}>{s('approve')}</Btn>
            <Btn kind="danger" disabled={busy || !(reasons[x.id] || '').trim()} onClick={() => review(x, 'reject')} testid={'f180-reject-' + x.id}>{s('reject')}</Btn>
            <Btn disabled={busy} onClick={() => verify(x)} testid={'f180-verify-' + x.id}>{x.author.verified ? s('unverify') : s('verify')}</Btn>
          </Row>
        </div>)}
    </Sec> : null}
  </>);
}
