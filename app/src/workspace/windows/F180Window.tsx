// F180 Publish to the store (PLG-060 screens; server/publicStore.mjs). Tabs: Profile (the author handle, set once, and the name readers see),
// Submit (a .solx from a file or handed by Dev Tools as props.solx: checked here with readSolx, then the server checks and scans it again),
// My submissions (status and the reviewer's reason), Review (instance admins only: approve, reject with a reason, verify the author).
// Signed out or offline every tab says so; nothing is kept on this computer.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/plgpub.json' with { type: 'json' };
import { publicStore, solxToSubmission } from '../../plugins/storePublic.ts';
import { readSolx } from '../../plugins/solx.ts';
import { CATEGORIES } from '../../plugins/storeModel.ts';
import { Btn, Sec, Callout, Chip, Tabs, Row, Lab } from './c11kit.tsx';
addStrings(strings);

interface StoreResp<T = unknown> {
  status: number;
  body?: T & { error?: string };
}

interface AuthorInfo {
  handle: string;
  name: string;
  verified?: boolean;
}

interface MeState {
  offline?: boolean;
  why?: string;
  author?: AuthorInfo | null;
  admin?: boolean;
}

interface SolxPkg {
  ok: boolean;
  errors?: string[];
  manifest: { name: string; key: string; version: string; description?: string };
  files: Record<string, unknown>;
}

interface SubmissionItem {
  id: string;
  key: string;
  version: string;
  status: string;
  reason?: string;
  createdAt?: string;
  size: number;
  notes?: string;
  manifest: { name: string };
  author: AuthorInfo;
  checks?: { scopes?: { tier: string; scope: string }[] };
}

const err = (r: StoreResp<unknown>): string => (r.body && r.body.error) || (r.status === 0 ? 'offline' : String(r.status));

export interface F180WindowProps {
  api: { t: (k: string, v?: Record<string, unknown>) => string };
  props?: { tab?: string; solx?: Uint8Array; nonce?: number };
}

export default function F180Window({ api, props }: F180WindowProps) {
  const s = (k: string, v?: Record<string, unknown>) => api.t('ws.plgpub.' + k, v), cat = (c: string) => api.t('ws.plgstore.cat_' + c);
  const ps = useMemo(() => publicStore(), []);
  const [me, setMe] = useState<MeState | null>(null), [tab, setTab] = useState((props && props.tab) || 'submit');
  const [msg, setMsg] = useState<{ kind: string; text: string } | null>(null), [busy, setBusy] = useState(false);
  const [handle, setHandle] = useState(''), [name, setName] = useState('');
  const [pkg, setPkg] = useState<SolxPkg | null>(null), [form, setForm] = useState({ category: '', summary: '', notes: '' });
  const [mine, setMine] = useState<SubmissionItem[] | null>(null), [queue, setQueue] = useState<SubmissionItem[] | null>(null), [reasons, setReasons] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const r = await ps.me() as StoreResp<MeState>;
    setMe(r.status === 200 && r.body ? r.body : { offline: true, why: err(r) });
    if (r.status === 200 && r.body && r.body.author) setName(r.body.author.name);
  }, [ps]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (tab === 'mine') ps.mine().then((r: StoreResp<{ submissions: SubmissionItem[] }>) => setMine(r.status === 200 && r.body ? r.body.submissions : []));
    if (tab === 'review') ps.queue().then((r: StoreResp<{ submissions: SubmissionItem[] }>) => setQueue(r.status === 200 && r.body ? r.body.submissions : []));
  }, [tab, ps]);
  const take = (bytes: Uint8Array) => {
    const r = readSolx(bytes) as unknown as SolxPkg;
    if (!r.ok) { setPkg(null); setMsg({ kind: 'bad', text: s('bad_file', { why: (r.errors || []).join('; ') }) }); return; }
    setPkg(r); setMsg(null); setForm(f => ({ ...f, summary: f.summary || r.manifest.description || '' }));
  };
  const solx = props && props.solx, nonce = props && props.nonce;
  useEffect(() => { if (solx) { setTab('submit'); take(solx); } }, [solx, nonce]); // eslint-disable-line react-hooks/exhaustive-deps -- Dev Tools hands the bytes once
  const fromFile = async (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) take(new Uint8Array(await f.arrayBuffer())); };
  const act = async <T,>(fn: () => Promise<StoreResp<T>>, ok: (body: T) => string) => {
    setBusy(true);
    try { const r = await fn(); setMsg(r.status === 200 && r.body ? { kind: 'info', text: ok(r.body) } : { kind: 'bad', text: s('refused', { why: err(r) }) }); return r; } finally { setBusy(false); }
  };
  const saveProfile = () => act(() => ps.saveAuthor({ handle, name }) as Promise<StoreResp<unknown>>, () => s('profile_saved')).then(load);
  const submit = () => {
    if (!pkg) return;
    void act(() => ps.submit(solxToSubmission(pkg.manifest, pkg.files, form)) as Promise<StoreResp<{ submission: { key: string; version: string } }>>, (b) => s('submitted', { key: b.submission.key, version: b.submission.version }))
      .then(r => { if (r.status === 200) { setPkg(null); setTab('mine'); } });
  };
  const review = (x: SubmissionItem, decision: string) => act(() => ps.review(x.id, decision, reasons[x.id] || '') as Promise<StoreResp<unknown>>, () => s(decision === 'approve' ? 'approved' : 'rejected', { key: x.key, version: x.version }))
    .then(() => ps.queue().then((r: StoreResp<{ submissions: SubmissionItem[] }>) => setQueue(r.status === 200 && r.body ? r.body.submissions : [])));
  const verify = (x: SubmissionItem) => act(() => ps.verify(x.author.handle, !x.author.verified) as Promise<StoreResp<unknown>>, () => s('verified_set', { handle: x.author.handle }))
    .then(() => ps.queue().then((r: StoreResp<{ submissions: SubmissionItem[] }>) => setQueue(r.status === 200 && r.body ? r.body.submissions : [])));

  const wrap = (body: ReactNode) => <div className="c11" data-testid="f180"><div className="c11-head"><span className="c11-title">{s('title')}</span><span className="c11-sub">{s('sub')}</span></div><div className="c11-body">{body}</div></div>;
  if (!me) return wrap(<div className="c11-note" role="status">{s('loading')}</div>);
  if (me.offline) return wrap(<Callout kind="lock" testid="f180-offline">{s('offline', { why: me.why })}</Callout>);
  const author = me.author, tabs: [string, string][] = [['submit', s('tab_submit')], ['mine', s('tab_mine')], ['profile', s('tab_profile')], ...(me.admin ? [['review', s('tab_review')] as [string, string]] : [])];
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
          <Lab label={s('category')}><select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} data-testid="f180-category"><option value="">{s('category_none')}</option>{(CATEGORIES as string[]).map(c => <option key={c} value={c}>{cat(c)}</option>)}</select></Lab>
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
