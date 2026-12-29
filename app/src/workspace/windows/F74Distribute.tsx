// F74 Distribution tab (E-06, GRP-002): three steps, Send (one package file per user, only the nodes that user can see), Receive (returned files, checked against that user's rights) and
// Merge (by node, one choice per conflict, a version saved first, one undo step). Transport (a persisted choice, default files by hand): files by hand, a shared folder through the browser's
// folder access (downloads where the browser has none), or FTP / SFTP upload through the server (E-06: the same client as the Targets tab, io/transportClient.js; the password is typed here and
// kept in memory only). E-mail stays locked: it needs a mail contract. Logic: logic/distPack.js and logic/access.js. Strings: i18n/ws/e8.js.
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as AC from '../logic/access.ts';
import * as DP from '../logic/distPack.ts';
import { bestEffort } from '../../util/safe.js';
import { channelsFor } from '../logic/measure.ts';
import * as X from '../../io/transportClient.ts';
import { call } from './F67Targets.jsx';
import { useXfer, xferError, SecretField, hasSecret } from './xfer.tsx';
import { Chip, Btn, Sec, Row, download } from './c11kit.tsx';
import { nodeName } from './F74Areas.tsx';
import * as TR from '../logic/transport.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

const SKIP = { 'notify is off': 'skip_notify', 'no address out': 'skip_out', 'address out is not valid': 'skip_out_bad', 'no address in': 'skip_in', 'address in is not valid': 'skip_in_bad', 'no write right': 'skip_write' };
const dirs = { out: null, in: null }; // folder handles live for the session: a handle cannot be stored in the project
const practice = TR.memoryBox(); // the practice mailbox lives for the session, like the folder handles
const canFolder = () => typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function';
const kb = (n: any) => Math.max(1, Math.round(n / 1024)) + ' KB';
const Lock = () => <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" /></svg>;
const rowKey = (name: any, i?: any) => String(i) + ':' + name;

export function Distribution({ api, org, project, actorId, save, isAdm, canSend, t, recv, setRecv, goUsers }: any) {
  const [step, setStep] = React.useState('send');
  const [transport, setTr] = React.useState(() => api.prefs('F74').get('dtransport', 'hand'));
  const [names, setNames] = React.useState({ out: dirs.out ? (dirs.out as any).name : '', in: dirs.in ? (dirs.in as any).name : '' });
  const [pick, setPick] = React.useState({ sent: null, received: null });
  const [prog, setProg] = React.useState<any>(null), [res, setRes] = React.useState<any>(null), [note, setNote] = React.useState<any>(null), [busy, setBusy] = React.useState(false);
  const [choice, setChoice] = React.useState({}), [over, setOver] = React.useState(false), [peek, setPeek] = React.useState(false);
  const cancel = React.useRef(false), fileIn = React.useRef<any>(null);
  const dist = AC.distributionPreview(org, project), cons = AC.consolidationPreview(org, project);
  const sizes = React.useMemo(() => Object.fromEntries(dist.filter((r: any) => r.status === 'send').map((r: any) => { const p = DP.buildPackage(org, project, r.id); return [r.id, p ? DP.sizeOf(p) : 0]; })), [org, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = (kind: any, rows?: any) => ((pick as any)[kind] || rows.filter((r: any) => r.status === (kind === 'sent' ? 'send' : 'receive')).map((r: any) => r.id));
  const toggle = (kind: any, rows?: any, id?: any) => { const cur = chosen(kind, rows); setPick({ ...pick, [kind]: cur.includes(id) ? cur.filter((x: any) => x !== id) : [...cur, id] }); };
  const record = (kind: any, rows?: any) => { if (save(AC.recordDistribution(org, kind, chosen(kind, rows), project, actorId), t('ws.grp002.l_record_' + kind))) setPick({ ...pick, [kind]: null }); };
  const why = (r: any) => t('ws.grp002.' + ((SKIP as any)[r.reason] || 'skip_notify'));
  const addr = (a: any) => (isAdm ? a : '***');
  const who = org.users.find((u: any) => u.id === actorId);
  const nameOf = (id: any) => (org.users.find((u: any) => u.id === id) || { name: id }).name;
  const setTransport = (v: any) => { setTr(v); api.prefs('F74').set('dtransport', v); };
  const xf = useXfer(), [tg, setTg] = React.useState<any>(null), [tid, setTid] = React.useState(''), [secret, setSecret] = React.useState({});
  React.useEffect(() => { if (xf.state === 'ok') call('GET', '/api/storage-targets').then((o: any) => setTg(o.targets.filter((x: any) => x.type === 'ftp' || x.type === 'sftp')), (e: any) => { bestEffort('distribution: the target list is unavailable')(e); setTg([]); }); }, [xf.state]);
  const targets = (tg || []).filter((x: any) => (x.type === 'ftp' ? xf.ftp : xf.sftp)), tgt = targets.find((x: any) => x.id === tid) || targets[0] || null;
  const ftpCh = channelsFor(xf).find((c: any) => c.id === 'ftp');
  const ftpOff = xf.state === 'ok' ? (ftpCh!.ok || xf.sftp ? (targets.length ? '' : t('ws.dist.tr_ftp_off')) : t('ws.xfer.xf_s_noftp')) : t('ws.xfer.' + ({ loading: 'xf_s_loading', 'no-server': 'xf_s_noserver', 'signed-out': 'xf_s_signin', 'no-org': 'xf_s_noorg' }[xf.state] || 'xf_s_denied'));
  const useFtp = transport === 'ftp' && !ftpOff, pinned = !tgt || tgt.type !== 'sftp' || !!X.fpHex(tgt.hostKey);
  const mock = transport === 'mock';
  const folder = transport === 'folder' && canFolder();   // without folder access the "shared folder" choice downloads, like files by hand

  // received files, checked against the plan and the organisation as they are now
  const items = React.useMemo(() => recv.map((r: any) => (r.pkg ? { ...r, check: DP.checkPackage(org, project, r.pkg) } : r)), [recv, org, project]);
  const good = items.filter((r: any) => r.check && !r.check.problems.length);
  const goodPkgs = good.map((r: any) => r.pkg), goodChecks = good.map((r: any) => r.check);
  const table = React.useMemo(() => DP.nodeTable(goodChecks), [recv, org, project]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { setChoice({}); }, [recv]);
  const open = DP.unresolved(table, choice);
  const result = React.useMemo(() => DP.applyChoices(project, goodPkgs, goodChecks, choice), [recv, org, project, choice]); // eslint-disable-line react-hooks/exhaustive-deps
  const refused = good.flatMap((r: any, fi?: any) => r.check.rows.filter((x: any) => x.why === 'no_write').map((x: any) => ({ ...x, who: r.pkg.user.name, fi })));

  const pickDir = async (which: any) => {
    try { const h = await (window as any).showDirectoryPicker({ mode: which === 'out' ? 'readwrite' : 'read' }); (dirs as any)[which] = h; setNames((n: any) => ({ ...n, [which]: h.name })); setRes(null); } catch (e) { bestEffort('the person closed the picker')(e); }
  };
  const write = async () => {
    const ids = chosen('sent', dist); if (!ids.length || prog) return;
    const dir = folder ? dirs.out : null;
    const box = useFtp ? TR.remoteBox(tgt.type, (fileName: any, bytes?: any) => X.send((xf as any)!.org.id, tgt, ({ secret, fileName: (fileName as any), bytes } as any))) : mock ? practice : folder ? TR.folderBox(dirs.out, dirs.in) : TR.handBox((fn: any, body?: any) => download(api, fn, body, 'application/json'));
    if (useFtp && !tgt) return;
    if (folder && !dir) { setRes({ rows: [], error: t('ws.dist.e_nofolder') }); return; }
    cancel.current = false; setRes(null); setProg({ done: 0, total: ids.length, rows: [] });
    const out = [];
    for (const id of ids) {
      if (cancel.current) break;
      const u = org.users.find((x: any) => x.id === id), pkg = DP.buildPackage(org, project, id), name = u ? DP.fileName(project, u) : id;
      try {
        if (!pkg) throw new Error(t('ws.dist.e_nopkg'));
        const body = JSON.stringify(pkg);
        await box.put(name, body);
        out.push({ id, name, ok: true });
      } catch (e) { out.push({ id, name, ok: false, error: useFtp ? xferError(t, e) : String((e && (e as any).message) || e) }); }
      setProg({ done: out.length, total: ids.length, rows: out.slice() });
    }
    const okIds = out.filter((x: any) => x.ok).map((x: any) => x.id);
    if (okIds.length) save(AC.recordDistribution((api.ext('F74') || {}).org || org, 'sent', okIds, project, actorId), t('ws.grp002.l_record_sent')); // the stamps follow what was really written
    const failed = out.length - okIds.length;
    setRes({ rows: out, cancelled: cancel.current, error: failed ? (okIds.length ? t('ws.dist.e_partial', { ok: okIds.length, total: ids.length }) : t('ws.dist.e_folder', { dir: dir ? (dir as any).name : '' })) : '' });
    setProg(null); setPick({ ...pick, sent: null });
  };

  const addFiles = async (files: any) => {
    const got: any = [];
    for (const f of files) {
      if (f.size > DP.MAX_BYTES) { got.push({ name: f.name, error: 'size' }); continue; }
      const r = DP.readPackage(await f.text()); got.push(r.ok ? { name: f.name, pkg: r.pkg } : { name: f.name, error: r.code });
    }
    setPeek(false);
    setRecv((prev: any) => { let next = prev.slice(); for (const g of got) { if (g.pkg) next = next.filter((x: any) => !(x.pkg && x.pkg.user.id === g.pkg.user.id)); next.push(g); } return next; }); // a user's newer file replaces their older one
  };
  const readDir = async () => {
    const d = dirs.in; if (!d) { setNote({ ok: false, text: t('ws.dist.e_noin') }); return; }
    try { const fs = []; for await (const h of (d as any).values()) if (h.kind === 'file' && /\.schedmate\.json$/i.test(h.name)) fs.push(await h.getFile()); setNote(null); await addFiles(fs); if (!fs.length) setNote({ ok: false, text: t('ws.dist.e_infolder_empty') }); } catch (e) { setNote({ ok: false, text: t('ws.dist.e_read', { dir: d.name }) }); }
  };
  const readPractice = async () => {
    try { const fs = await TR.inboxFiles(practice); setNote(null); await addFiles(fs); if (!fs.length) setNote({ ok: false, text: t('ws.e4.tr_mock_empty') }); } catch (e) { setNote({ ok: false, text: String((e && (e as any).message) || e) }); }
  };
  const merge = async () => {
    if (busy || !isAdm || open.length || !result.applied) return;
    setBusy(true); setNote(null);
    const cur = (api.ext('F74') || {}).org || org;
    const rec = AC.recordMerge(cur, result.files.map((i: any) => goodPkgs[i].user.id), actorId);
    if (!rec.ok) { setNote({ ok: false, text: (rec as any).error }); setBusy(false); return; }
    const a = api.app.projActive ? api.app.projActive() : null; // a version is saved first, so the merge can be gone back to
    if (a && !(await api.app.projSaveVersion(a.cutoff.id))) { setNote({ ok: false, text: t('ws.dist.e_save') }); setBusy(false); return; }
    const fresh = DP.applyChoices(api.project(), goodPkgs, goodChecks, choice), p = fresh.project;
    const c = api.commit({ ...p, ext: { ...(p.ext || {}), F74: { ...((p.ext || {}).F74 || {}), org: (rec as any).org } } }, t('ws.dist.l_merge'));
    setBusy(false);
    if (!c || !c.ok) { setNote({ ok: false, text: (c && c.error) || t('ws.dist.e_save') }); return; }
    setNote({ ok: true, text: t('ws.dist.m_done', { files: fresh.files.length, rows: fresh.applied, nodes: fresh.nodes }) + (a ? ' ' + t('ws.dist.m_done_ver') : '') });
    setRecv([]); api.toast(t('ws.dist.l_merge'));
  };

  const nSend = chosen('sent', dist).filter((id: any) => dist.find((r: any) => r.id === id && r.status === 'send')).length;
  const noUsers = !org.users.length;
  const steps = [['send', t('ws.dist.step_send')], ['receive', t('ws.dist.step_recv')], ['merge', t('ws.dist.step_merge')]];
  const mergeOff = !good.length;
  const card = (id: any, label?: any, desc?: any, badge?: any, off?: any) => (
    <label key={id} className={'dist-card' + (transport === id ? ' on' : '') + (off ? ' off' : '')} data-testid={'f74-tr-' + id}>
      <span className="dist-card-h"><input type="radio" name="f74-transport" checked={transport === id} disabled={!!off} onChange={() => setTransport(id)} aria-label={label} data-testid={'f74-trpick-' + id} />
        <b>{label}</b>{off ? <Lock /> : <Chip kind={badge === 'exists' ? 'good' : 'info'}>{t('ws.dist.badge_' + badge)}</Chip>}</span>
      <span className="dist-card-d">{off || desc}</span>
    </label>);

  return (
    <>
      <div className="c11-tabs dist-steps" role="tablist" aria-label={t('ws.dist.steps')} data-testid="f74-dist-steps">
        {steps.map(([id, label]: any, i?: any) => <button key={id} type="button" role="tab" className="c11-tab" aria-selected={step === id} disabled={id === 'merge' && mergeOff} title={id === 'merge' && mergeOff ? t('ws.dist.merge_locked') : undefined} onClick={() => setStep(id)} data-testid={'f74-dist-step-' + id}>{i + 1}. {label}</button>)}
      </div>

      {step === 'send' ? (noUsers ? (
        <Sec title={t('ws.grp002.dist')} testid="f74-dist">
          <div className="c11-note" data-testid="f74-dist-nousers">{t('ws.dist.no_users')}</div>
          <Row><Btn kind="primary" onClick={goUsers} testid="f74-dist-addusers">{t('ws.dist.add_users')}</Btn></Row>
        </Sec>
      ) : (
        <>
          <Sec title={t('ws.dist.tr_h')} testid="f74-dist-transport">
            <div className="dist-cards" role="radiogroup" aria-label={t('ws.dist.tr_h')}>
              {card('hand', t('ws.dist.tr_hand'), t('ws.dist.tr_hand_d'), 'exists')}
              {card('folder', t('ws.dist.tr_folder'), t('ws.dist.tr_folder_d') + (canFolder() ? '' : ' ' + t('ws.dist.tr_nofolder')), 'new')}
              {card('mail', t('ws.dist.tr_mail'), '', 'new', t('ws.dist.tr_mail_off'))}
              {card('ftp', t('ws.dist.tr_ftp'), t('ws.dist.tr_ftp_d'), 'new', ftpOff)}
              {card('mock', t('ws.e4.tr_mock'), t('ws.e4.tr_mock_d'), 'new')}
            </div>
            <div className="c11-note" data-testid="f74-trhelp">{t('ws.dist.tr_rec')}</div>
            {useFtp && tgt ? (
              <Row>
                <label className="dist-dir"><span className="dist-dir-l">{t('ws.dist.tr_ftp_target')}</span>
                  <select value={tgt.id} onChange={(e: any) => { setTid(e.target.value); setSecret({}); }} aria-label={t('ws.dist.tr_ftp_target')} data-testid="f74-ftp-target">{targets.map((x: any) => <option key={x.id} value={x.id}>{x.name + ' (' + x.type.toUpperCase() + ' ' + x.host + ')'}</option>)}</select></label>
                {tgt.type === 'ftp' ? <Chip kind="info" testid="f74-ftp-mode">{t('ws.xfer.mode_' + (tgt.mode === 'active' ? 'active' : 'passive'))}</Chip> : null}
                <SecretField target={tgt} value={secret} onChange={setSecret} t={t} className="dist-dir" tid="f74-ftp" />
              </Row>) : null}
            {useFtp && !pinned ? <div className="c11-note" role="alert" data-testid="f74-ftp-nopin">{t('ws.dist.tr_ftp_pin')}</div> : null}
            {canFolder() ? (
              <Row><span className="dist-dir"><span className="dist-dir-l">{t('ws.dist.out_l')}</span><input type="text" readOnly value={names.out} placeholder={t('ws.dist.folder_none')} aria-label={t('ws.dist.out_l')} data-testid="f74-dist-out" /></span>
                <Btn onClick={() => pickDir('out')} disabled={!folder} testid="f74-dist-out-choose">{t('ws.dist.choose')}</Btn>
                <span className="dist-dir"><span className="dist-dir-l">{t('ws.dist.in_l')}</span><input type="text" readOnly value={names.in} placeholder={t('ws.dist.folder_none')} aria-label={t('ws.dist.in_l')} data-testid="f74-dist-in" /></span>
                <Btn onClick={() => pickDir('in')} disabled={!folder} testid="f74-dist-in-choose">{t('ws.dist.choose')}</Btn></Row>
            ) : null}
          </Sec>
          <Sec title={t('ws.grp002.dist')} testid="f74-dist">
            <div className="c11-note">{t('ws.grp002.dist_note')}</div>
            <table className="c11-tbl" data-testid="f74-dist-table"><thead><tr><th aria-label={tr('ws.au.col_actions')} /><th>{t('ws.grp002.c_user')}</th><th>{t('ws.grp002.c_status')}</th><th>{t('ws.grp002.c_to')}</th><th>{t('ws.grp002.c_scope')}</th><th>{t('ws.grp002.c_nodes')}</th><th>{t('ws.grp002.c_acts')}</th><th>{t('ws.dist.c_file')}</th><th>{t('ws.w66.c_sent')}</th></tr></thead>
              <tbody>{dist.map((r: any) => (
                <tr key={r.id} data-testid={'f74-dist-' + r.id} data-status={r.status}>
                  <td><input type="checkbox" checked={r.status === 'send' && chosen('sent', dist).includes(r.id)} disabled={r.status !== 'send'} onChange={() => toggle('sent', dist, r.id)} aria-label={r.name} data-testid={'f74-dist-pick-' + r.id} /></td>
                  <td>{r.name}</td>
                  <td>{r.status === 'send' ? <Chip kind="good">{t('ws.grp002.would_send')}</Chip> : <Chip kind="warn" testid={'f74-dist-why-' + r.id}>{why(r)}</Chip>}</td>
                  <td className="c11-mono">{r.to ? addr(r.to) : '-'}</td>
                  <td>{r.status === 'send' ? (r.scope === 'whole' ? <>{t('ws.grp002.whole')}{r.exposes ? <Chip kind="bad" testid={'f74-dist-exp-' + r.id}>{t('ws.grp002.exposes', { n: r.exposes })}</Chip> : null}</> : t('ws.grp002.part')) : '-'}</td>
                  <td>{r.status === 'send' ? r.nodes.map((n: any) => nodeName(n, t)).join(', ') : '-'}</td><td>{r.status === 'send' ? r.activities : '-'}</td>
                  <td className="c11-mono" data-testid={'f74-dist-size-' + r.id}>{r.status === 'send' ? kb(sizes[r.id] || 0) : '-'}</td><td className="c11-mono">{DP.stamp(r.lastSent)}</td></tr>))}</tbody></table>
            {dist.filter((r: any) => r.status === 'send' && r.exposes).map((r: any) => <div key={r.id} className="dist-res bad" role="alert" data-testid={'f74-dist-warn-' + r.id}>{t('ws.dist.expose_warn', { name: r.name, n: r.exposes })}</div>)}
            <div className="dist-foot">
              <span className="c11-note" data-testid="f74-dist-count">{t('ws.dist.' + (useFtp ? 'files_ftp_' : mock ? 'files_mock_' : folder ? 'files_folder_' : 'files_hand_') + (nSend === 1 ? '1' : 'n'), { n: nSend })}{canSend ? '' : ' ' + t('ws.dist.only_plan')}</span>
              <span className="dist-sp" />
              <Btn onClick={() => record('sent', dist)} disabled={!nSend || !canSend} testid="f74-dist-record">{t('ws.dist.record_only')}</Btn>
              <Btn kind="primary" onClick={write} disabled={!nSend || !canSend || !!prog || (folder && !names.out) || (useFtp && (!tgt || !pinned || !hasSecret(tgt, secret)))} testid="f74-dist-write">{t('ws.dist.' + (nSend === 1 ? 'write_1' : 'write_n'), { n: nSend })}</Btn>
            </div>
            {prog ? (
              <div className="dist-prog" role="status" data-testid="f74-dist-prog">
                <b>{t('ws.dist.writing')}</b>
                <div className="dist-bar" role="progressbar" aria-valuemin={0} aria-valuemax={prog.total} aria-valuenow={prog.done}><i style={{ width: Math.round(100 * prog.done / prog.total) + '%' }} /></div>
                <span className="c11-note">{t('ws.dist.of', { done: prog.done, total: prog.total })}</span>
                <Btn onClick={() => { cancel.current = true; }} testid="f74-dist-cancel">{t('ws.dist.cancel')}</Btn>
                {prog.rows.length ? <ul className="c11-list dist-prog-list">{prog.rows.map((x: any, i?: any) => <li key={rowKey(x.name, i)} data-ok={x.ok ? '1' : '0'}><span className="c11-mono">{x.name}</span>: {x.ok ? t('ws.dist.res_ok') : x.error}</li>)}</ul> : null}
              </div>) : null}
            {res ? (
              <div className={'dist-res' + (res.error ? ' bad' : '')} role={res.error ? 'alert' : 'status'} data-testid="f74-dist-res">
                {res.error ? <b data-testid="f74-dist-err">{res.error}</b> : <b>{t('ws.dist.of', { done: res.rows.length, total: res.rows.length })}{res.cancelled ? ' · ' + t('ws.dist.cancelled') : ''}</b>}
                <ul className="c11-list" data-testid="f74-dist-results">{res.rows.map((x: any, i?: any) => <li key={rowKey(x.name, i)} data-ok={x.ok ? '1' : '0'}><span className="c11-mono">{x.name}</span>: {x.ok ? t('ws.dist.res_ok') : x.error}</li>)}</ul>
              </div>) : null}
          </Sec>
          <Sec title={t('ws.grp002.log')} testid="f74-dist-log">
            {(org.distributions || []).length ? <ul className="c11-list">{[...org.distributions].reverse().map((d: any, i?: any) => <li key={i} data-testid={'f74-dist-log-' + i}><span className="c11-mono">{d.at.replace('T', ' ')}</span> {t('ws.grp002.log_' + d.kind, { n: d.users.length })}</li>)}</ul>
              : <div className="c11-note" data-testid="f74-dist-log-none">{t('ws.grp002.log_none')}</div>}
          </Sec>
        </>
      )) : null}

      {step === 'receive' ? (
        <>
          <Sec title={t('ws.dist.recv_h')} testid="f74-recv">
            <div className={'dist-drop' + (over ? ' over' : '')} role="group" aria-label={t('ws.dist.drop_h')} data-testid="f74-recv-drop"
              onDragOver={(e: any) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e: any) => { e.preventDefault(); setOver(false); addFiles([...(e as any).dataTransfer.files]); }}>
              <b>{t('ws.dist.drop_h')}</b>
              <Row><Btn onClick={() => fileIn.current && fileIn.current.click()} testid="f74-recv-add">{t('ws.dist.add_file')}</Btn>
                {mock ? <Btn onClick={readPractice} testid="f74-recv-mock">{t('ws.e4.tr_mock_read', { n: practice.files.size })}</Btn> : null}
                {useFtp ? <Chip kind="warn" testid="f74-recv-notconn">{t('ws.e4.tr_notconnected', { p: tgt.type.toUpperCase() })}</Chip> : null}
                {canFolder() ? <><Btn onClick={() => pickDir('in')} disabled={!canFolder()} testid="f74-in-choose">{t('ws.dist.in_choose')}</Btn>
                  <Btn onClick={readDir} disabled={!names.in} testid="f74-recv-folder">{t('ws.dist.in_read')}</Btn>{names.in ? <span className="c11-mono" data-testid="f74-in-name">{names.in}</span> : null}</> : null}</Row>
              <input ref={fileIn} type="file" multiple accept=".json,application/json" hidden onChange={(e: any) => { addFiles([...e.target.files]); e.target.value = ''; }} aria-label={t('ws.dist.add_file')} data-testid="f74-recv-file" />
            </div>
            {note && step === 'receive' ? <div className="c11-note" role="alert" data-testid="f74-recv-note">{note.text}</div> : null}
            {items.length ? (
              <table className="c11-tbl" data-testid="f74-recv-table"><thead><tr><th>{t('ws.dist.r_file')}</th><th>{t('ws.grp002.c_user')}</th><th>{t('ws.grp002.c_status')}</th><th>{t('ws.dist.r_changes')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>{items.map((r: any, i?: any) => {
                  const bad = r.error ? t('ws.dist.e_' + r.error) : r.check.problems.length ? t('ws.dist.e_' + r.check.problems[0]) : '';
                  return (
                    <tr key={rowKey(r.name, i)} data-testid={'f74-recv-' + i} data-status={bad ? 'refused' : 'ok'}>
                      <td className="c11-mono">{r.name}</td><td>{r.pkg ? r.pkg.user.name : '-'}</td>
                      <td>{bad ? <Chip kind="bad" testid={'f74-recv-why-' + i}>{bad}</Chip> : <Chip kind="good">{t('ws.dist.accepted')}</Chip>}</td>
                      <td>{r.check && !bad ? <>{t('ws.dist.n_apply', { n: r.check.counts.applicable })}{r.check.counts.refused ? <Chip kind="bad" testid={'f74-recv-ref-' + i}>{t('ws.dist.n_refused', { n: r.check.counts.refused })}</Chip> : null}{r.check.counts.conflicts ? <Chip kind="warn">{t('ws.dist.n_conf', { n: r.check.counts.conflicts })}</Chip> : null}{r.check.counts.stale ? <Chip kind="warn" testid={'f74-recv-stale-' + i}>{t('ws.dist.n_stale', { n: r.check.counts.stale })}</Chip> : null}</> : '-'}</td>
                      <td><Btn onClick={() => setRecv(recv.filter((_: any, j?: any) => j !== i))} testid={'f74-recv-rm-' + i}>{t('ws.grp002.remove')}</Btn></td></tr>);
                })}</tbody></table>
            ) : <div className="c11-note" data-testid="f74-recv-none">{t('ws.dist.recv_none')}</div>}
            <Row><Btn kind="primary" onClick={() => { if (good.length) setStep('merge'); else setPeek(true); }} testid="f74-recv-preview">{t('ws.dist.preview')}</Btn>
              {peek && !good.length ? <span className="c11-note" role="status" data-testid="f74-recv-first">{t('ws.dist.add_first')}</span> : null}</Row>
          </Sec>
          <Sec title={t('ws.grp002.cons')} testid="f74-cons">
            <div className="c11-note">{t('ws.grp002.cons_note')}</div>
            <table className="c11-tbl" data-testid="f74-cons-table"><thead><tr><th aria-label={tr('ws.au.col_actions')} /><th>{t('ws.grp002.c_user')}</th><th>{t('ws.grp002.c_status')}</th><th>{t('ws.grp002.c_from')}</th><th>{t('ws.grp002.c_writes')}</th><th>{t('ws.w66.c_recv')}</th></tr></thead>
              <tbody>{cons.users.map((r: any) => (
                <tr key={r.id} data-testid={'f74-cons-' + r.id} data-status={r.status}>
                  <td><input type="checkbox" checked={r.status === 'receive' && chosen('received', cons.users).includes(r.id)} disabled={r.status !== 'receive'} onChange={() => toggle('received', cons.users, r.id)} aria-label={r.name} data-testid={'f74-cons-pick-' + r.id} /></td>
                  <td>{r.name}</td>
                  <td>{r.status === 'receive' ? <Chip kind="good">{t('ws.grp002.would_receive')}</Chip> : <Chip kind="warn" testid={'f74-cons-why-' + r.id}>{why(r)}</Chip>}</td>
                  <td className="c11-mono">{r.from ? addr(r.from) : '-'}</td><td>{r.nodes.map((n: any) => nodeName(n, t)).join(', ') || '-'}</td><td className="c11-mono">{DP.stamp(r.lastReceived)}</td></tr>))}</tbody></table>
            <h4>{t('ws.grp002.conflicts')}</h4>
            {cons.conflicts.length ? <ul className="c11-list" data-testid="f74-conflicts">{cons.conflicts.map((c: any) => <li key={c.node} data-testid={'f74-conflict-' + c.node}><b>{nodeName(c.node, t)}</b>: {c.users.map(nameOf).join(', ')}</li>)}</ul>
              : <div className="c11-note" data-testid="f74-conflict-none">{t('ws.grp002.no_conflicts')}</div>}
            <Row><Btn onClick={() => record('received', cons.users)} disabled={!canSend} testid="f74-cons-record">{t('ws.grp002.record_received')}</Btn></Row>
          </Sec>
        </>
      ) : null}

      {step === 'merge' ? (
        <>
          <Sec title={t('ws.dist.m_h')} testid="f74-merge">
            <div className="c11-note">{t('ws.dist.m_note')}</div>
            {table.length ? (
              <table className="c11-tbl" data-testid="f74-merge-table"><thead><tr><th>{t('ws.grp002.c_node')}</th><th>{t('ws.dist.m_files')}</th><th>{t('ws.dist.m_take')}</th></tr></thead>
                <tbody>{table.map((x: any, i?: any) => (
                  <tr key={x.node} data-testid={'f74-merge-node-' + i} data-conflict={x.conflict ? '1' : '0'}>
                    <td>{nodeName(x.node, t)}{x.conflict ? <Chip kind="warn" testid={'f74-merge-conf-' + i}>{t('ws.dist.m_conflict')}</Chip> : null}</td>
                    <td>{x.files.map((fi: any) => t('ws.dist.m_from', { name: good[fi].pkg.user.name, n: x.counts[fi] })).join(' / ')}</td>
                    <td><select value={x.node in choice ? String((choice as any)[x.node]) : (x.conflict ? '' : String(x.files[0]))} disabled={!isAdm}
                      onChange={(e: any) => setChoice({ ...choice, [x.node]: Number(e.target.value) })} aria-label={t('ws.dist.m_take') + ': ' + nodeName(x.node, t)} data-testid={'f74-merge-pick-' + i}>
                      {x.conflict && !(x.node in choice) ? <option value="">{t('ws.dist.m_choose')}</option> : null}
                      {x.files.map((fi: any) => <option key={fi} value={fi}>{x.conflict ? t('ws.dist.m_from', { name: good[fi].pkg.user.name, n: x.counts[fi] }) : t('ws.dist.m_apply')}</option>)}
                      <option value="-1">{t('ws.dist.m_skip')}</option></select></td></tr>))}</tbody></table>
            ) : <div className="c11-note" data-testid="f74-merge-none">{t('ws.dist.m_none')}</div>}
            {refused.length ? (
              <><h4>{t('ws.dist.m_refused')}</h4>
                <ul className="c11-list" data-testid="f74-merge-refused">{refused.map((x: any, i?: any) => <li key={i}><b>{x.item}</b>: {t('ws.dist.why_no_write', { who: x.who, node: nodeName(x.node, t) })}</li>)}</ul></>) : null}
            <div className="dist-foot">
              <span className="c11-note" data-testid="f74-merge-state">{!isAdm ? t('ws.dist.m_admin') : open.length ? t('ws.dist.m_open', { n: open.length }) : t(api.app.projActive && api.app.projActive() ? 'ws.dist.m_saved' : 'ws.dist.m_nosave')}</span>
              <span className="dist-sp" />
              <Btn kind="primary" onClick={merge} disabled={!isAdm || busy || !!open.length || !result.applied} testid="f74-merge-do">{!isAdm ? <Lock /> : null} {t('ws.dist.' + (result.files.length === 1 ? 'm_do_1' : 'm_do_n'), { n: result.files.length })}</Btn>
            </div>
            {note ? <div className={'dist-res' + (note.ok ? '' : ' bad')} role={note.ok ? 'status' : 'alert'} data-testid="f74-merge-note">{note.text}</div> : null}
          </Sec>
        </>
      ) : null}
      <div className="dist-sb" data-testid="f74-dist-sb">
        <span>{who ? t('ws.login.sb_in', { name: who.name, role: tr('ws.login.role_' + who.role) }) : ''}</span>
        <span>{t('ws.dist.sb_tr', { name: t('ws.dist.sb_tr_' + (useFtp ? 'ftp' : folder ? 'folder' : 'hand')) })}</span>
      </div>
    </>);
}
