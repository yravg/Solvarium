// F200 Reviews: the review and sign-off workflow (REV-01). Rules: analysis/review/workflow.js (pure). The book lives in project.ext.F200,
// so it is saved with the project version, travels with it and is undone like any other edit (api.setExt).
// Left: the register and the form that starts a review. Right: the inspector of one review, laid out like the document control inspector
// the owner uses: identity, status, meta, the workflow of each revision cycle in two tracks, revision history, audit trail, actions.
// Second tab: the version history (saved versions, which is a baseline, which a review approved).
// A file under review is not stored: only its name and SHA-256 are, so every signature is bound to that exact file. Its bytes stay in this
// window for the session; any copy can be checked against the checksum later.
// shortcut: reviewers reach each other through the project (its saved version syncs for signed-in members); there is no inbox or e-mail
// notice yet. Upgrade when the server has a review queue.
import React from 'react';
import { Btn, Chip, Tabs, useAppRev, useVersionList, downloadBytes } from './c08kit.tsx';
import { FilePick, muted, Err } from './fieldkit.tsx';
import { sizeProblem } from '../../io/uploadGuard.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/review.json' with { type: 'json' };
import * as W from '../../analysis/review/workflow.ts';
import * as V from '../logic/versions.js';
import { approvalError } from '../logic/approve.ts';
import { orgRequest } from '../logic/collab.ts';
import { auditOrg, logAudit } from '../../projects/auditLog.ts';
import { readAccount } from '../../projects/account.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';
addStrings(strings);

const hex = (buf: any) => Array.from(new Uint8Array(buf), (b: any) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (bytes: any) => hex(await crypto.subtle.digest('SHA-256', bytes));
const sha256Text = (text: any) => sha256(new TextEncoder().encode(text));
const day = (iso: any) => String(iso || '').slice(0, 10);
const STATUS_KIND = { DRAFT: '', 'IN REVIEW': 'warn', RETURNED: 'bad', APPROVED: 'good' };
const CYCLE_KIND = { open: 'warn', approved: 'good', returned: 'bad', superseded: '' };
const lab = { fontSize: 10.5, letterSpacing: '.06em', color: 'var(--muted)', fontWeight: 600 };
const field = { display: 'grid', gap: 2, fontSize: 11 };
const cell = { borderBottom: '1px solid var(--line)', padding: '4px 6px', textAlign: 'left', verticalAlign: 'top', fontSize: 11.5 };

function Step({ s, last, dates }: any) {
  const col = s.state === 'done' ? 'var(--ok-ink)' : s.state === 'returned' ? 'var(--bad-ink)' : 'var(--line-2, #b9c0c7)';
  return (
    <div data-testid={'f200-step-' + s.key} data-state={s.state} style={{ display: 'grid', gridTemplateColumns: '16px 1fr', gap: 8 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: '50%', background: s.state === 'todo' ? 'transparent' : col, border: '2px solid ' + col, flex: '0 0 auto', marginTop: 3 }} />
        {last ? null : <span aria-hidden="true" style={{ width: 2, flex: '1 1 auto', minHeight: 14, background: col }} />}
      </div>
      <div style={{ paddingBottom: 8 }}>
        {s.state !== 'todo' && (dates || s.by) ? <div style={{ ...muted, fontSize: 10.5 }}>{[dates ? day(s.at) : '', s.by].filter(Boolean).join(' · ')}</div> : null}
        <div style={{ fontSize: 12.5, color: s.state === 'todo' ? 'var(--muted)' : 'inherit' }}>{s.label}{s.approve ? ' ✓' : ''}</div>
        {s.note ? <div style={{ ...muted, fontSize: 11 }}>{s.note}</div> : null}
      </div>
    </div>
  );
}

export default function F200Window({ api, props }: WinWindowProps) {
  const t = api.t, app = api.app; useAppRev(api);
  const book = api.ext('F200') || W.emptyBook(), viewer = api.role() === 'viewer';
  const today = new Date().toISOString().slice(0, 10), now = () => new Date().toISOString();
  const [tab, setTab] = React.useState((props && props.tab) || 'register');
  const [sel, setSel] = React.useState((props && props.id) || null), [err, setErr] = React.useState(''), [msg, setMsg] = React.useState('');
  const [note, setNote] = React.useState(''), [currentOnly, setCurrentOnly] = React.useState(true), [dates, setDates] = React.useState(true);
  const [acct, setAcct] = React.useState(''), [typed, setTyped] = React.useState(() => api.prefs('F200').get('by', ''));
  const files = React.useRef(new Map()); // review id + rev -> { name, bytes }: this session only
  const [form, setForm] = React.useState<any>(null), [fileNew, setFileNew] = React.useState<any>(null);
  const { versions, active } = useVersionList(api);
  React.useEffect(() => { let live = true; readAccount().then((a: any) => { if (live && a.me && a.me.user) setAcct(a.me.user.name || a.me.user.email || ''); }); return () => { live = false; }; }, []);
  const who = ((acct || typed) as any).trim(), org = auditOrg();
  const item = book.items.find((i: any) => i.id === sel) || null, cur = item && W.current(item), step = cur && W.nextStep(cur);
  const proposals = (((app as any)!.state.agent && (app as any)!.state.agent.msgs) || []).filter((m: any) => m.proposal && m.proposal.status === 'pending');

  const save = (r: any, label?: any, after?: any) => {
    if (!r.ok) { setErr(r.error); return false; }
    const w = api.setExt('F200', r.book, label);
    if (w && (w as any).ok === false) { setErr((w as any).error || 'the change was not saved'); return false; }
    setErr(''); logAudit('review', { subject: r.item.docNo + ' · Rev ' + W.current(r.item).rev, message: label, project: active && active.project ? (active.project as any).code : null });
    if (after) after(r);
    return true;
  };
  const needWho = () => { if (who) return false; setErr(t('ws.review.need_name')); return true; };
  const keyOf = (i: any) => i.id + ':' + W.current(i).rev;

  // ---- start a review
  const blank = { kind: 'document', title: '', docNo: '', discipline: '', type: '', originator: '', party: '', due: '', purpose: 'IFR', version: '', proposal: '' };
  const pickNew = async (fs: any) => {
    const f = fs[0], big = sizeProblem(f.size);
    if (big) { setErr(f.name + ': ' + big); return; }
    const bytes = new Uint8Array(await f.arrayBuffer());
    setFileNew({ name: f.name, bytes, hash: await sha256(bytes) }); setForm((x: any) => ({ ...x, title: x.title || f.name.replace(/\.[^.]+$/, '') }));
  };
  const start = async () => {
    if (needWho()) return;
    let subject = null;
    if (form.kind === 'document' && fileNew) subject = { kind: 'file', name: fileNew.name, hash: fileNew.hash };
    if (form.kind === 'baseline') { const v = (versions || []).find((x: any) => String(x.ver) === String(form.version)); if (!v) { setErr(t('ws.review.no_versions')); return; } subject = { kind: 'version', name: ((active!.project as any).code || '') + '.' + V.pad(v.ver) + (v.label ? ' · ' + v.label : ''), hash: await sha256Text(JSON.stringify(v.project)), ref: v.ver }; }
    if (form.kind === 'change') { const m = proposals.find((x: any) => String(x.proposal.id) === String(form.proposal)); if (!m) { setErr(t('ws.review.no_proposals')); return; } const p = m.proposal; subject = { kind: 'proposal', name: p.summary + (p.impact && p.impact.delta != null ? ' (' + (p.impact.delta > 0 ? '+' : '') + p.impact.delta + ' ' + (p.impact.unit || 'd') + ')' : ''), hash: await sha256Text(JSON.stringify(p.edits || p.rows || p.summary)), ref: p.id }; }
    const r = W.create(book, { ...form, subject }, who, now());
    if (save(r, 'Review ' + (r.ok ? r.item.docNo : '') + ' started')) { if (subject && subject.kind === 'file') files.current.set(keyOf((r as any).item), { name: fileNew.name, bytes: fileNew.bytes }); setSel((r as any).item.id); setForm(null); setFileNew(null); }
  };

  // ---- act on the selected review
  const signNow = async () => {
    if (needWho()) return;
    if (step.approve) { // an approval step is an approver's: the organisation on the project (F74), and the server role when signed in
      if (api.ext('F74') && api.ext('F74').org) { const no = approvalError(api, ['*']); if (no) { setErr(no); return; } }
    }
    const r = W.sign(book, item.id, who, now(), { note, hash: cur.subject.hash });
    if (!r.ok) { setErr(r.error); return; }
    let out = r;
    if (W.current(r.item).status === 'approved' && org != null) { // the approval is also written to the server's append-only audit trail
      const s = await orgRequest()('POST', '/api/orgs/' + org + '/signoff', { subject: item.docNo + ' · Rev ' + cur.rev + ' approved', project: active && active.project ? (active.project as any).code : undefined, version: cur.subject.kind === 'version' ? String(cur.subject.ref) : undefined, message: item.title, ref: item.id + '-' + cur.rev });
      if (s.status === 403 || s.status === 401) { setErr((s.body && s.body.error) || 'the server refused the sign-off'); return; }
      if (s.status === 200 && s.body) (out as any) = W.remark(r.book, item.id, who, now(), t('ws.review.server_ok', { id: s.body.id, role: s.body.role }));
    }
    if (save(out, step.label + ' signed — ' + item.docNo)) { setNote(''); api.toast(t('ws.review.signed_toast', { step: step.label, doc: item.docNo, rev: cur.rev })); }
  };
  const giveBack = () => { if (needWho()) return; if (save(W.giveBack(book, item.id, who, now(), note), 'Returned ' + item.docNo)) setNote(''); };
  const revise = () => {
    if (needWho()) return;
    const subject = fileNew ? { kind: 'file', name: fileNew.name, hash: fileNew.hash } : undefined;
    if (save(W.revise(book, item.id, who, now(), { note, subject }), 'New revision of ' + item.docNo, (r: any) => { if (fileNew) files.current.set(keyOf(r.item), { name: fileNew.name, bytes: fileNew.bytes }); })) { setNote(''); setFileNew(null); }
  };
  const verify = async (fs: any) => {
    const f = fs[0], big = sizeProblem(f.size);
    if (big) { setErr(f.name + ': ' + big); return; }
    const bytes = new Uint8Array(await f.arrayBuffer()), h = await sha256(bytes);
    const same = cur.subject.kind === 'file' && h === cur.subject.hash;
    if (same) { files.current.set(keyOf(item), { name: f.name, bytes }); setErr(''); setMsg(t('ws.review.verify_ok', { name: f.name })); }
    else if (cur.status === 'open') { setMsg(''); setErr(t('ws.review.verify_bad', { name: f.name })); } // another file cannot join a revision that is being signed
    else { setFileNew({ name: f.name, bytes, hash: h }); setErr(''); setMsg(t('ws.review.file_named', { name: f.name, hash: h.slice(0, 12) })); } // the file of the next revision
  };
  const openFiles = () => {
    const held = files.current.get(keyOf(item));
    if (cur.subject.kind === 'version') { api.open('F36', { kind: 'baseline' }); return; }
    if (!held) { setMsg(''); setErr(t('ws.review.no_file_here')); return; }
    if (/\.pdf$/i.test(held.name)) api.open('F199', { name: held.name, bytes: held.bytes, token: keyOf(item) + ':' + Date.now() }); else downloadBytes(api, held.name, held.bytes);
  };
  const applyChange = () => { const m = proposals.find((x: any) => String(x.proposal.id) === String(cur.subject.ref)); if (!m) { setErr(t('ws.review.apply_gone')); return; } app.agentDecide(m.t, true); save(W.remark(book, item.id, who || 'planner', now(), 'Approved change applied to the schedule'), 'Applied ' + item.docNo); };

  const n = W.counts(book, today);
  const toggle = (on: any, set?: any, label?: any, id?: any) => <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 11, color: 'var(--muted)' }}><input type="checkbox" checked={on} onChange={(e: any) => set(e.target.checked)} data-testid={id} />{label}</label>;
  const input = (k: any, label?: any, extra: any = {}) => <label style={field}><span>{label}</span><input value={form[k]} onChange={(e: any) => setForm({ ...form, [k]: e.target.value })} data-testid={'f200-new-' + k} {...extra} /></label>;
  const slotOf = (ver: any) => { const b = V.baselinesOf(api.project()); return V.BASELINE_SLOTS.filter((s: any) => (b as any)[s] && String((b as any)[s].version) === String(ver)); };
  const approved = W.approvedVersions(book);

  return (
    <div className="c4" data-testid="f200" data-help="F200" style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minHeight: 0, padding: 8, boxSizing: 'border-box', fontSize: 12 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Tabs tabs={[{ v: 'register', label: t('ws.review.tab_register') }, { v: 'versions', label: t('ws.review.tab_versions') }]} value={tab} onChange={setTab} />
        <span data-testid="f200-counts" style={muted}>{t('ws.review.counts', (n as any))}</span>
        <label style={{ ...field, gridAutoFlow: 'column', alignItems: 'center', gap: 6, marginLeft: 'auto' }} title={t('ws.review.signing_tip')}>
          <span>{t('ws.review.signing_as')}</span>
          <input value={acct || typed} disabled={!!acct} onChange={(e: any) => { setTyped(e.target.value); api.prefs('F200').set('by', e.target.value); }} data-testid="f200-who" style={{ width: 160 }} />
        </label>
      </div>
      {viewer ? <div role="note" style={muted}>{t('ws.review.viewer')}</div> : null}
      <Err msg={err} testid="f200-error" />
      {msg ? <div role="status" data-testid="f200-msg" style={{ fontSize: 11.5 }}>{msg}</div> : null}

      {tab === 'versions' ? (
        <div data-testid="f200-versions" style={{ overflow: 'auto', flex: '1 1 auto', minHeight: 0 }}>
          {versions == null ? <span style={muted}>{t('ws.review.v_loading')}</span> : !versions.length ? <span data-testid="f200-v-none" style={muted}>{t('ws.review.v_none')}</span> : (
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr>{['ver', 'label', 'date', 'baseline', 'approved', 'do'].map((k: any) => <th key={k} scope="col" style={{ ...cell, ...lab }}>{t('ws.review.v_' + k)}</th>)}</tr></thead>
              <tbody>{versions.slice().reverse().map((v: any) => {
                const ap = approved.filter((a: any) => a.version === String(v.ver)), open = active && active.cutoff && active.cutoff.id === v.id;
                return (
                  <tr key={v.id} data-testid={'f200-v-' + v.ver}>
                    <td style={cell}><b>{V.pad(v.ver)}</b>{open ? <span style={muted}> · {t('ws.review.v_open')}</span> : null}</td>
                    <td style={cell}>{v.label || '—'}</td>
                    <td style={cell}>{v.cutoff}</td>
                    <td style={cell}>{slotOf(v.ver).map((s: any) => <Chip key={s} kind="good">{t('ws.review.v_slot_' + s)}</Chip>)}</td>
                    <td style={cell}>{ap.length ? ap.map((a: any) => <div key={a.id + a.rev}><Chip kind="good">{t('ws.review.s_APPROVED')}</Chip> <button type="button" style={{ background: 'none', border: 0, padding: 0, color: 'var(--accent)', cursor: 'pointer', textAlign: 'left', font: 'inherit' }} onClick={() => { setSel(a.id); setTab('register'); }}>{t('ws.review.v_approved_by', { doc: a.docNo, rev: a.rev, by: a.by, date: day(a.at) })}</button></div>) : <span style={muted}>{t('ws.review.v_not_approved')}</span>}</td>
                    <td style={cell}><span style={{ display: 'inline-flex', gap: 6 }}>
                      <Btn disabled={viewer} data-testid={'f200-v-send-' + v.ver} onClick={() => { setTab('register'); setForm({ ...blank, kind: 'baseline', version: String(v.ver), title: 'Baseline ' + V.pad(v.ver) + (v.label ? ' · ' + v.label : ''), type: 'Schedule', discipline: 'Planning' }); }}>{t('ws.review.v_send')}</Btn>
                      <Btn onClick={() => api.open('F36', { kind: 'baseline' })}>{t('ws.review.v_compare')}</Btn>
                    </span></td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) minmax(380px, 520px)', gap: 10, flex: '1 1 auto', minHeight: 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0, overflow: 'auto' }}>
            {form ? (
              <section aria-label={t('ws.review.new')} data-testid="f200-form" style={{ border: '1px solid var(--line-2)', padding: 8, display: 'grid', gap: 6, gridTemplateColumns: '1fr 1fr' }}>
                <label style={field}><span>{t('ws.review.kind')}</span><select value={form.kind} onChange={(e: any) => setForm({ ...form, kind: e.target.value })} data-testid="f200-new-kind">{W.KINDS.map((k: any) => <option key={k} value={k}>{t('ws.review.kind_' + k)}</option>)}</select></label>
                <label style={field}><span>{t('ws.review.purpose')}</span><select value={form.purpose} onChange={(e: any) => setForm({ ...form, purpose: e.target.value })} data-testid="f200-new-purpose">{W.PURPOSES.map((k: any) => <option key={k} value={k}>{k}</option>)}</select></label>
                <div style={{ gridColumn: '1 / -1' }}>{input('title', t('ws.review.title'))}</div>
                {input('docNo', t('ws.review.docno'))}{input('due', t('ws.review.due'), { type: 'date' })}
                {input('discipline', t('ws.review.discipline'))}{input('type', t('ws.review.type'))}
                {input('originator', t('ws.review.originator'))}{input('party', t('ws.review.party'))}
                <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {form.kind === 'document' ? <><FilePick label={t('ws.review.file')} title={t('ws.review.file_tip')} onFiles={pickNew} testid="f200-new-file" />{fileNew ? <span data-testid="f200-new-file-name" style={muted}>{t('ws.review.file_named', { name: fileNew.name, hash: fileNew.hash.slice(0, 12) })}</span> : null}</> : null}
                  {form.kind === 'baseline' ? ((versions || []).length ? <label style={field}><span>{t('ws.review.version')}</span><select value={form.version} onChange={(e: any) => setForm({ ...form, version: e.target.value })} data-testid="f200-new-version"><option value="">—</option>{versions!.map((v: any) => <option key={v.id} value={v.ver}>{V.pad(v.ver)}{v.label ? ' · ' + v.label : ''}</option>)}</select></label> : <span style={muted}>{t('ws.review.no_versions')}</span>) : null}
                  {form.kind === 'change' ? (proposals.length ? <label style={field}><span>{t('ws.review.proposal')}</span><select value={form.proposal} onChange={(e: any) => { const m = proposals.find((x: any) => String(x.proposal.id) === e.target.value); setForm({ ...form, proposal: e.target.value, title: form.title || (m ? m.proposal.summary : '') }); }} data-testid="f200-new-proposal"><option value="">—</option>{proposals.map((m: any) => <option key={m.proposal.id} value={m.proposal.id}>{m.proposal.summary}</option>)}</select></label> : <span data-testid="f200-no-proposals" style={muted}>{t('ws.review.no_proposals')}</span>) : null}
                </div>
                <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
                  <Btn kind="primary" onClick={start} data-testid="f200-create">{t('ws.review.create')}</Btn>
                  <Btn onClick={() => { setForm(null); setFileNew(null); setErr(''); }}>{t('ws.review.cancel')}</Btn>
                </div>
              </section>
            ) : <div><Btn kind="primary" disabled={viewer} onClick={() => { setForm(blank); setFileNew(null); setErr(''); setMsg(''); }} data-testid="f200-new">{t('ws.review.new')}</Btn></div>}
            {book.items.length ? (
              <table data-testid="f200-register" style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead><tr>{['doc', 'status', 'step', 'due'].map((k: any) => <th key={k} scope="col" style={{ ...cell, ...lab }}>{t('ws.review.col_' + k)}</th>)}</tr></thead>
                <tbody>{book.items.slice().reverse().map((i: any) => {
                  const c = W.current(i), st = W.statusOf(i), nx = W.nextStep(c), late = W.overdueDays(i, today);
                  return (
                    <tr key={i.id} data-testid={'f200-row-' + i.id} aria-selected={i.id === sel} onClick={() => { setSel(i.id); setErr(''); setMsg(''); setNote(''); setFileNew(null); }} style={{ cursor: 'pointer', background: i.id === sel ? 'var(--sel, rgba(120,150,200,.14))' : undefined }}>
                      <td style={cell}><button type="button" style={{ background: 'none', border: 0, padding: 0, color: 'var(--accent)', cursor: 'pointer', fontFamily: 'var(--mono, monospace)', fontSize: 11 }}>{i.docNo} · Rev {c.rev}</button><div>{i.title}</div><div style={muted}>{t('ws.review.kind_' + i.kind)}</div></td>
                      <td style={cell}><Chip kind={STATUS_KIND[st]}>{t('ws.review.s_' + st)}</Chip></td>
                      <td style={cell}>{nx ? nx.label : st === 'APPROVED' ? t('ws.review.done') : '—'}</td>
                      <td style={cell}>{i.due || '—'}{late ? <div style={{ color: 'var(--bad-ink)', fontSize: 11 }}>{t('ws.review.overdue', { n: late })}</div> : null}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            ) : <span data-testid="f200-empty" style={muted}>{t('ws.review.empty')}</span>}
          </div>

          {item ? (
            <aside aria-label={item.docNo} data-testid="f200-inspector" style={{ border: '1px solid var(--line-2)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--line)' }}>
                <div data-testid="f200-docno" style={{ fontFamily: 'var(--mono, monospace)', fontSize: 11.5, color: 'var(--accent)' }}>{item.docNo} · Rev {cur.rev}</div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{item.title}</div>
              </div>
              <div style={{ padding: 12, overflow: 'auto', flex: '1 1 auto', display: 'grid', gap: 12, alignContent: 'start' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Chip kind={STATUS_KIND[W.statusOf(item)]} testid="f200-status">{t('ws.review.s_' + W.statusOf(item))}</Chip>
                  {W.overdueDays(item, today) ? <span data-testid="f200-overdue" style={{ color: 'var(--bad-ink)', fontSize: 11.5, fontWeight: 500 }}>{t('ws.review.overdue', { n: W.overdueDays(item, today) })}</span> : null}
                  <span style={muted}>{t('ws.review.kind_' + item.kind)} · {cur.purpose}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {[['discipline', item.discipline], ['type', item.type], ['originator', item.originator], ['step', step ? step.label : W.statusOf(item) === 'APPROVED' ? t('ws.review.done') : '—']].map(([k, v]: any) => <div key={k}><div style={lab}>{t('ws.review.m_' + k)}</div><div data-testid={'f200-m-' + k}>{v || '—'}</div></div>)}
                  {cur.subject.kind !== 'none' ? <div style={{ gridColumn: '1 / -1' }}><div style={lab}>{t('ws.review.m_subject')}</div><div data-testid="f200-subject">{cur.subject.name}{cur.subject.hash ? <span style={muted}> · {cur.subject.hash.slice(0, 12)}</span> : null}</div></div> : null}
                </div>
                <div>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 6 }}><b>{t('ws.review.workflow')}</b>{toggle(currentOnly, setCurrentOnly, t('ws.review.current_only'), 'f200-current-only')}{toggle(dates, setDates, t('ws.review.show_dates'), 'f200-show-dates')}</div>
                  {item.cycles.slice().reverse().filter((c: any, k?: any) => !currentOnly || k === 0).map((c: any, k?: any) => (
                    <div key={c.rev} data-testid={'f200-cycle-' + c.rev} style={{ border: '1px solid ' + (k === 0 ? 'var(--warn-line, #e6c08a)' : 'var(--line)'), borderRadius: 6, padding: 10, marginBottom: 8, background: k === 0 ? 'var(--warn-bg, rgba(240,200,120,.10))' : undefined }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}><b>{c.purpose} · Rev. {c.rev}</b><Chip kind={(CYCLE_KIND as any)[c.status]}>{t('ws.review.c_' + c.status)}</Chip>{k === 0 ? <span style={{ ...lab, marginLeft: 'auto', color: 'var(--warn-ink)' }}>{t('ws.review.current')}</span> : null}</div>
                      <div style={{ display: 'grid', gridTemplateColumns: item.party ? '1fr 1fr' : '1fr', gap: 12 }}>
                        {['internal', 'external'].filter((tr: any) => c.steps.some((s: any) => s.track === tr)).map((tr: any) => { const ss = c.steps.filter((s: any) => s.track === tr); return (
                          <div key={tr}><div style={{ ...lab, marginBottom: 6 }}>{tr === 'internal' ? t('ws.review.internal') : t('ws.review.external', { party: item.party })}</div>{ss.map((s: any, j?: any) => <Step key={s.key} s={s} last={j === ss.length - 1} dates={dates} />)}</div>
                        ); })}
                      </div>
                    </div>
                  ))}
                </div>
                <div>
                  <b>{t('ws.review.history')}</b>
                  <table data-testid="f200-history" style={{ borderCollapse: 'collapse', width: '100%', marginTop: 4 }}>
                    <thead><tr>{['rev', 'note', 'submit', 'return', 'rvd', 'status'].map((k: any) => <th key={k} scope="col" style={{ ...cell, ...lab }}>{t('ws.review.h_' + k)}</th>)}</tr></thead>
                    <tbody>{W.history(item).map((h: any) => <tr key={h.rev}><td style={cell}><b>{h.rev}</b></td><td style={cell}>{h.purpose}{h.current ? ' · ' + t('ws.review.current') : ''}{h.note ? ' · ' + h.note : ''}</td><td style={cell}>{h.submit || '—'}</td><td style={cell}>{h.ret || '—'}</td><td style={cell}>{h.days == null ? '—' : h.days}</td><td style={cell}>{t('ws.review.c_' + h.status)}</td></tr>)}</tbody>
                  </table>
                </div>
                <div>
                  <b>{t('ws.review.audit')}</b>
                  <ul data-testid="f200-audit" style={{ margin: '4px 0 0', paddingLeft: 0, listStyle: 'none', display: 'grid', gap: 3 }}>
                    {item.audit.slice().reverse().map((a: any, k?: any) => <li key={k} style={{ fontSize: 11.5 }}><span style={{ ...muted, fontFamily: 'var(--mono, monospace)' }}>{day(a.at)} {String(a.at).slice(11, 16)} · {a.by}</span> {a.text}</li>)}
                  </ul>
                </div>
              </div>
              <div style={{ padding: 10, borderTop: '1px solid var(--line)', display: 'grid', gap: 6 }}>
                <input value={note} onChange={(e: any) => setNote(e.target.value)} placeholder={t('ws.review.note')} aria-label={t('ws.review.note')} data-testid="f200-note" disabled={viewer} />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  {step ? <Btn kind="primary" disabled={viewer} onClick={signNow} data-testid="f200-sign" title={t('ws.review.sign_tip', { who: who || '…' })}>{t('ws.review.sign', { step: step.label })}</Btn> : null}
                  <Btn onClick={openFiles} disabled={cur.subject.kind === 'none' || cur.subject.kind === 'proposal'} data-testid="f200-open" title={t('ws.review.open_tip')}>{t('ws.review.open_files')}</Btn>
                  {step ? <Btn disabled={viewer} onClick={giveBack} data-testid="f200-return" title={t('ws.review.return_tip')}>{t('ws.review.return')}</Btn> : null}
                  {!step ? <Btn disabled={viewer} onClick={revise} data-testid="f200-revise" title={t('ws.review.revise_tip')}>{t('ws.review.revise')}</Btn> : null}
                  {item.kind === 'document' ? <FilePick label={t('ws.review.verify')} title={t('ws.review.verify_tip')} onFiles={verify} testid="f200-verify" /> : null}
                  {item.kind === 'change' && cur.status === 'approved' ? <Btn kind="primary" disabled={viewer} onClick={applyChange} data-testid="f200-apply" title={t('ws.review.apply_tip')}>{t('ws.review.apply')}</Btn> : null}
                  {fileNew && !form ? <span data-testid="f200-next-file" style={muted}>{t('ws.review.file_named', { name: fileNew.name, hash: fileNew.hash.slice(0, 12) })}</span> : null}
                </div>
              </div>
            </aside>
          ) : <div data-testid="f200-pick" style={{ ...muted, padding: 16 }}>{t('ws.review.pick')}</div>}
        </div>
      )}
    </div>
  );
}
