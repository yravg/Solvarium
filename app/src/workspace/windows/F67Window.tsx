// F67 Measurement round: distribute a form per manager, take the returns back (CSV, JSON, Excel or the WEB entry client), consolidate them into the
// Performance Input draft, review, and Apply; plus the sub-file split and three-way merge with a conflict report. Logic: workspace/logic/measure.js.
// The round record lives on the project (ext.F67), so it is saved with every version; the schedule changes only through F34's Apply (perfApply.js).
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as M from '../logic/measure.js';
import * as P from '../logic/perfInput.js';
import { applyPeriod } from '../logic/perfApply.ts';
import { nextPeriod, fmtDate } from '../../projects/store.ts';
import { writeXlsx, download } from '../../analysis/forensics/xlsx.ts';
import F67Targets from './F67Targets.tsx';
import F67Viewer from './F67Viewer.tsx';
import { useAppRev, useRun, Btn, Chip, Sec, Tabs, Kpi, downloadText, stamp, copyToClipboard } from './c08kit.tsx';
import { keyActivate } from '../../util/keyActivate.ts';
import type { WinWindowProps } from './winApi.ts';

const dmy: any = (iso: any) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—');
const readF67: any = (p: any) => { const r = (p && p.ext && p.ext.F67) || {}; return { rounds: r.rounds || [] }; };
const DEC_KIND: any = { accept: 'good', reject: 'bad', ignored: 'na' };

export default function F67Window({ api, props }: WinWindowProps) {
  const t: any = api.t, app: any = api.app, store: any = app.projApi, E: any = app.E;
  useAppRev(api);
  const project: any = api.project(), startDate: any = app.state.startDate, rec: any = readF67(project), active: any = app.projActive ? app.projActive() : null;
  const [tab, setTab] = React.useState((props && props.tab) || 'dist');
  const [run, err, setErr] = useRun();
  const [ok, setOk] = React.useState('');
  const [sel, setSel] = React.useState<any>(null);        // round id
  const [mgr, setMgr] = React.useState<any>(null);        // manager id in the Distribute tab
  const [newDd, setNewDd] = React.useState('');
  const [intake, setIntake] = React.useState<any[]>([]);    // messages from the last return per manager
  const [node, setNode] = React.useState('');
  const [mergeSrc, setMergeSrc] = React.useState<any>(null);
  const [asMgr, setAsMgr] = React.useState('');
  const [web, setWeb] = React.useState<any>({});
  const round: any = rec.rounds.find((r: any) => r.id === sel) || rec.rounds[rec.rounds.length - 1] || null;
  const baseDd: any = active ? active.cutoff.cutoff_date : startDate;
  const plan: any = P.readRecord(project).plan;
  const phases: any = [...new Set(project.activities.map(M.phaseOf).filter(Boolean))];

  const mutate: any = (fn: any, label: any) => { const cur = readF67(api.project()); api.setExt('F67', fn(cur), label || t('ws.round.label')); };
  const patchRound: any = (id: any, fn: any, label: any) => mutate((c: any) => ({ ...c, rounds: c.rounds.map((r: any) => (r.id === id ? fn(r) : r)) }), label);
  const newRound: any = () => run(async () => {
    const dd: any = newDd || nextPeriod(baseDd), id: any = M.nextRoundId(rec.rounds);
    if (rec.rounds.some((r: any) => r.dataDate === dd)) throw new Error(t('ws.round.dup_date', { date: dd }));
    mutate((c: any) => ({ ...c, rounds: [...c.rounds, { id, dataDate: dd, createdAt: Date.now(), managers: M.defaultManagers(project), returns: {}, decisions: {}, status: 'open' }] }), t('ws.round.new_label', { id }));
    setSel(id); setOk(t('ws.round.opened', { id, date: fmtDate(dd) }));
  });
  const setManager: any = (mid: any, patch: any) => patchRound(round.id, (r: any) => ({ ...r, managers: r.managers.map((m: any) => (m.id === mid ? { ...m, ...patch } : m)) }), t('ws.round.managers_label'));
  const mgrs: any = round ? round.managers : [];
  const curMgr: any = mgrs.find((m: any) => m.id === mgr) || mgrs[0] || null;

  // ---- forms out
  const formOf: any = (m: any) => M.buildForm(project, round, m, ({ startDate, plan } as any));
  const downloadForm: any = (m: any, kind: any) => {
    const f: any = formOf(m), base: any = round.id + '_' + (m.name || m.id).replace(/[^\w]+/g, '_');
    if (kind === 'xlsx') download(base + '.xlsx', writeXlsx(M.formSheets(f)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    else if (kind === 'json') downloadText(api, base + '.json', M.formJson(f), 'application/json');
    else downloadText(api, base + '.csv', M.formCsv(f), 'text/csv');
  };
  const sendAll: any = () => run(async () => {
    const targets: any = mgrs.filter((m: any) => m.access === 'enter' && (M.CHANNELS.find((c: any) => c.id === m.channel) || {}).ok);
    patchRound(round.id, (r: any) => ({ ...r, managers: r.managers.map((m: any) => (targets.some((x: any) => x.id === m.id) ? { ...m, sentAt: Date.now() } : m)) }), t('ws.round.send_label'));
    for (const m of targets) { if (m.channel === 'json') downloadForm(m, 'json'); else if (m.channel === 'files') downloadForm(m, 'xlsx'); }
    setOk(t('ws.round.sent', { n: targets.length }));
  });

  // ---- returns in
  const stage: any = (m: any, parsed: any, channel: any) => {
    const msgs: any = parsed.errors.map((e: any) => (e.id ? e.id + ': ' : '') + e.text);
    setIntake([{ mid: m.id, errors: parsed.errors, text: msgs.join('; ') }]);
    if (parsed.errors.some((e: any) => ['file', 'round', 'project', 'manager', 'access', 'columns'].includes(e.code))) return false;
    patchRound(round.id, (r: any) => ({
      ...r, returns: { ...r.returns, [m.id]: { entries: parsed.entries, at: Date.now(), channel, rejected: parsed.errors.length } },
      managers: r.managers.map((x: any) => (x.id === m.id ? { ...x, returnedAt: Date.now() } : x)),
      decisions: Object.fromEntries(Object.entries(r.decisions).filter(([k]: any) => !k.startsWith(m.id + ':'))),
    }), t('ws.round.return_label', { name: m.name || m.id }));
    return true;
  };
  const onFile: any = (m: any) => (e: any) => run(async () => {
    const f: any = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    const ctx: any = { project, round, manager: m };
    const text: any = /\.xlsx$/i.test(f.name) ? M.readFormXlsx(await f.arrayBuffer()) : await f.text();
    const parsed: any = M.parseReturn(text, ctx);
    if (stage(m, parsed, /\.json$/i.test(f.name) ? 'json' : 'files')) setOk(t('ws.round.returned', { name: m.name || m.id, n: parsed.entries.length }));
  });

  // ---- consolidation
  const returns: any = round ? mgrs.filter((m: any) => round.returns[m.id]).map((m: any) => ({ managerId: m.id, name: m.name || m.id, entries: round.returns[m.id].entries })) : [];
  const baseRows: any = round ? M.consolidate(project, round, returns, ({ startDate, plan } as any)) : [];
  const rows: any = baseRows.map((r: any) => ({ ...r, decision: round.decisions[r.key] || r.decision }));
  const acc: any = M.accepted(rows), mgrBack: any = round ? mgrs.filter((m: any) => round.returns[m.id]).length : 0;
  const decide: any = (key: any, d: any) => patchRound(round.id, (r: any) => ({ ...r, decisions: { ...r.decisions, [key]: d } }), t('ws.round.decide_label'));
  const decideAll: any = (d: any) => patchRound(round.id, (r: any) => ({ ...r, decisions: { ...r.decisions, ...Object.fromEntries(baseRows.filter((b: any) => !(b.decision === 'ignored')).map((b: any) => [b.key, d])) } }), t('ws.round.decide_label'));
  const mergeInput: any = () => run(async () => {
    const next: any = M.inputFrom(P.readRecord(api.project()), rows, round.dataDate);
    api.setExt('F34', { plan: next.plan, input: next.input, archive: next.archive }, t('ws.round.merge_label', { n: acc.length }));
    setOk(t('ws.round.merged', { n: acc.length }));
  });
  const ids: any = [...new Set(acc.map((r: any) => r.id))];
  const draftRec: any = M.inputFrom(P.readRecord(project), rows, round ? round.dataDate : '');
  const preview: any = React.useMemo(() => {
    if (!round || !ids.length) return null;
    const out: any = P.applyInput(P.withRecord(project, draftRec), draftRec, { startDate, startIso: baseDd, endIso: round.dataDate, ids });
    const after: any = out.errors.length ? null : E.solveCPM(out.project), wd: any = project.defaultCal === 'wd5';
    return { out, finish: after && after.ok ? (wd ? after.makespanWd : after.makespan) : null, wd, errors: out.errors };
  }, [project, round && round.id, JSON.stringify(rows.map((r: any) => r.key + r.decision)), startDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const applyRound: any = () => run(async () => {
    if (!preview || preview.errors.length) throw new Error(preview ? preview.errors.map((e: any) => (e.id ? e.id + ': ' : '') + e.text).join('; ') : t('ws.round.nothing'));
    const done: any = { ...round, status: 'applied', appliedAt: Date.now(), result: { accepted: acc.length, periodTo: round.dataDate, finish: preview.finish, unit: preview.wd ? 'wd' : 'd' } };
    const withRound: any = { ...P.withRecord(project, draftRec), ext: { ...P.withRecord(project, draftRec).ext, F67: { rounds: rec.rounds.map((r: any) => (r.id === round.id ? done : r)) } } };
    if (active) {
      const res: any = await applyPeriod(store, E, { cid: active.cutoff.id, project: withRound, startDate, endIso: round.dataDate, ids });
      app.pushUpdate('version', 'Saved ' + res.row.code + ' · ' + res.cutoff.label, 'measurement round ' + round.id);
      await app.projLoad(); await app.projOpen((await store.projects()).find((p: any) => p.id === res.row.id), res.cutoff.id);
      setOk(t('ws.round.applied', { n: acc.length, file: res.file, date: fmtDate(res.cutoff.cutoff_date) }));
    } else {
      const out: any = P.applyInput(withRound, P.readRecord(withRound), { startDate, startIso: baseDd, endIso: round.dataDate, ids });
      const r: any = api.commit(out.project, t('ws.round.apply_label', { id: round.id })); if (!r.ok) throw new Error(r.error);
      setOk(t('ws.round.applied_open', { n: acc.length }));
    }
  });

  // ---- reminders: the text for a manager whose return has not come back, copied to the clipboard
  const copyReminder: any = async (m: any) => { const r = M.reminderText(project, round, m); const ok = await copyToClipboard(r.subject + '\n\n' + r.body); api.toast(ok ? t('ws.round.reminder_copied', { who: m.name || m.id }) : t('ws.round.reminder_failed')); };
  // ---- notices
  const noticeFor: any = (m: any) => M.noticeText(m, round, M.notices(project, round, m, ({ startDate, days: 1, plan } as any)));
  const [notice, setNotice] = React.useState<any>(null);

  // ---- sub-file split / merge
  const doSplit: any = () => run(async () => {
    const n: any = node || phases[0]; if (!n) throw new Error(t('ws.round.no_phase'));
    const s: any = M.splitPhase(project, n, { baseVersion: active ? active.project.code + ' ' + active.cutoff.label : null } as any);
    downloadText(api, 'subfile_' + n.replace(/[^\w]+/g, '_') + '.json', JSON.stringify(s, null, 1), 'application/json');
    setOk(t('ws.round.split_done', { node: n, n: s.carries.activities, links: s.carries.links, id: s.baseId }));
  });
  const onMerge: any = (e: any) => run(async () => {
    const f: any = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    let j; try { j = JSON.parse(await f.text()); } catch { throw new Error(t('ws.round.not_subfile')); }
    if (!j || j.kind !== 'schedmate-subfile' || !j.project || !j.base) throw new Error(t('ws.round.not_subfile'));
    setMergeSrc(j);
  });
  const mp: any = mergeSrc ? M.mergePreview(project, mergeSrc) : null;
  const acceptMerge: any = () => run(async () => {
    const next: any = M.applyMerge(project, mergeSrc, mp);
    const r: any = api.commit(next, t('ws.round.merge_commit', { node: mergeSrc.node })); if (!r.ok) throw new Error(r.error);
    setMergeSrc(null); setOk(t('ws.round.merge_done', { changed: mp.changed, added: mp.added, removed: mp.removed, conflicts: mp.conflicts }));
  });

  // ---- WEB client
  const webMgr: any = mgrs.find((m: any) => m.id === asMgr) || mgrs.find((m: any) => m.channel === 'web') || mgrs[0] || null;
  const webActs: any = webMgr ? M.openActivities(project, webMgr) : [];
  const webEntries: any = webActs.map((a: any) => ({ id: a.id, ...(web[a.id] || {}) })).map((e: any) => { const o: any = { id: e.id }; if (e.pct !== '' && e.pct != null) o.pct = +e.pct; if (e.actStart) o.actStart = e.actStart; if (e.actFinish) o.actFinish = e.actFinish; return o; }).filter((e: any) => Object.keys(e).length > 1);
  const submitWeb: any = () => run(async () => {
    if (!webMgr) return;
    const parsed: any = { entries: webEntries, errors: webMgr.access === 'view' ? [{ code: 'access', text: (webMgr.name || webMgr.id) + ' has view-only access: a return cannot be taken' }] : [] };
    if (stage(webMgr, parsed, 'web')) { setWeb({}); setOk(t('ws.round.returned', { name: webMgr.name || webMgr.id, n: webEntries.length })); }
  });

  const sent: any = mgrs.filter((m: any) => m.sentAt).length;
  const steps: any = [['dist', sent, mgrs.length, t('ws.round.s_dist')], ['ret', mgrBack, mgrs.length, t('ws.round.s_ret')], ['cons', acc.length, rows.length, t('ws.round.s_cons')], ['apply', round && round.status === 'applied' ? 1 : 0, 1, t('ws.round.s_apply')]];

  return (
    <div className="c4" data-testid="f67">
      <div className="c4-head">
        <span className="c4-title">{t('ws.round.title')}</span>
        <select value={round ? round.id : ''} onChange={(e: any) => setSel(e.target.value)} aria-label={t('ws.round.round')} data-testid="f67-round-sel">{rec.rounds.map((r: any) => <option key={r.id} value={r.id}>{r.id} {'·'} {fmtDate(r.dataDate)}</option>)}</select>
        {round ? <Chip kind={round.status === 'applied' ? 'good' : 'warn'} testid="f67-status">{t('ws.round.st_' + round.status)}</Chip> : null}
        <span className="c4-grow" />
        <input type="date" value={newDd || nextPeriod(baseDd)} onChange={(e: any) => setNewDd(e.target.value)} aria-label={t('ws.round.data_date')} data-testid="f67-new-dd" style={{ font: 'inherit', padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 5 }} />
        <Btn kind="primary" onClick={newRound} data-testid="f67-new">{t('ws.round.new')}</Btn>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={['dist', 'cons', 'sub', 'web', 'targets'].map((k: any) => ({ v: k, label: k === 'targets' ? t('ws.imx.tg_tab') : t('ws.round.tab_' + k) }))} />
      <div className="c4-body">
        {err ? <div className="c8-banner bad" role="alert" data-testid="f67-error"><span>{err}</span><span className="c4-grow" /><Btn onClick={() => setErr('')}>{t('ws.ver.dismiss')}</Btn></div> : null}
        {ok ? <div className="c8-banner good" data-testid="f67-ok"><span>{ok}</span><span className="c4-grow" /><Btn onClick={() => setOk('')}>{t('ws.ver.dismiss')}</Btn></div> : null}
        {round ? <div className="c4-flow" data-testid="f67-steps">{steps.map(([k, n, of, label]: any, i: any) => <span key={k} className={n ? 'on' : ''} data-testid={'f67-step-' + k}>{i + 1} {label}: {n}/{of}</span>)}</div> : null}
        {!round && tab !== 'sub' && tab !== 'targets' ? <Sec><div className="c4-note" data-testid="f67-noround">{t('ws.round.no_round')}</div></Sec> : null}

        {tab === 'targets' ? <F67Targets api={api} /> : null}
        {round && tab === 'dist' ? (
          <>
            <div className="c8-scroll" style={{ flexShrink: 0 }}>
              <table className="c4-tbl" data-testid="f67-managers">
                <thead><tr><th>{t('ws.round.manager')}</th><th>{t('ws.round.phase')}</th><th>{t('ws.round.address')}</th><th>{t('ws.round.access')}</th><th>{t('ws.round.channel')}</th><th>{t('ws.round.state')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>
                  {mgrs.map((m: any) => {
                    const back: any = round.returns[m.id];
                    return (
                      <tr key={m.id} className={curMgr && curMgr.id === m.id ? 'c8-sel' : ''} data-testid={'f67-mgr-' + m.id} onClick={() => setMgr(m.id)} tabIndex={0} onKeyDown={keyActivate(() => setMgr(m.id))} aria-selected={curMgr && curMgr.id === m.id}>
                        <td><input value={m.name} placeholder={m.id} onChange={(e: any) => setManager(m.id, { name: e.target.value })} aria-label={t('ws.round.manager')} data-testid={'f67-name-' + m.id} style={{ width: 100 }} /></td>
                        <td>{m.phase}</td>
                        <td><input value={m.address} onChange={(e: any) => setManager(m.id, { address: e.target.value })} aria-label={t('ws.round.address')} data-testid={'f67-addr-' + m.id} style={{ width: 140 }} /></td>
                        <td><select value={m.access} onChange={(e: any) => setManager(m.id, { access: e.target.value })} aria-label={t('ws.round.access')} data-testid={'f67-access-' + m.id}>{M.ACCESS.map((a: any) => <option key={a} value={a}>{t('ws.round.a_' + a)}</option>)}</select></td>
                        <td><select value={m.channel} onChange={(e: any) => setManager(m.id, { channel: e.target.value })} aria-label={t('ws.round.channel')} data-testid={'f67-channel-' + m.id}>{M.CHANNELS.map((c: any) => <option key={c.id} value={c.id} disabled={!c.ok} title={c.reason || ''}>{c.label}{c.ok ? '' : ' (' + t('ws.round.gated') + ')'}</option>)}</select></td>
                        <td><Chip kind={back ? 'good' : m.sentAt ? 'warn' : 'na'} testid={'f67-state-' + m.id}>{back ? t('ws.round.returned_n', { n: back.entries.length }) : m.sentAt ? t('ws.round.awaiting') : t('ws.round.not_sent')}</Chip></td>
                        <td style={{ minWidth: 190 }} onClick={(e: any) => e.stopPropagation()}>
                          <Btn kind="link" onClick={() => downloadForm(m, 'csv')} data-testid={'f67-form-csv-' + m.id}>CSV</Btn><Btn kind="link" onClick={() => downloadForm(m, 'xlsx')} data-testid={'f67-form-xlsx-' + m.id}>.xlsx</Btn><Btn kind="link" onClick={() => downloadForm(m, 'json')} data-testid={'f67-form-json-' + m.id}>JSON</Btn>
                          <label className="c4-btn link" style={{ cursor: 'pointer' }}>{t('ws.round.return_btn')}<input type="file" accept=".csv,.json,.xlsx,.txt" style={{ display: 'none' }} onChange={onFile(m)} data-testid={'f67-file-' + m.id} /></label>
                          <Btn kind="link" onClick={() => setNotice({ mid: m.id, ...noticeFor(m) })} data-testid={'f67-notice-' + m.id}>{t('ws.round.notice_btn')}</Btn>
                          {m.access === 'enter' && !back ? <Btn kind="link" onClick={() => copyReminder(m)} data-testid={'f67-remind-' + m.id}>{t('ws.round.remind_btn')}</Btn> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="c8-bar"><Btn kind="primary" onClick={sendAll} data-testid="f67-send">{t('ws.round.send_all')}</Btn><span className="c4-note">{t('ws.round.send_note')}</span></div>
            {intake.some((x: any) => x.text) ? <div className="c8-banner bad" data-testid="f67-intake">{intake.filter((x: any) => x.text).map((x: any) => <div key={x.mid}>{x.mid}: {x.text}</div>)}</div> : null}
            {notice ? (
              <Sec title={t('ws.round.notice_title')} testid="f67-notice-card">
                <div className="c4-note"><b>{t('ws.round.to')}:</b> {notice.to || t('ws.round.no_address')}<br /><b>{notice.subject}</b></div>
                <pre className="c4-stamp" data-testid="f67-notice-body">{notice.body || t('ws.round.no_notices')}</pre>
                <div className="c8-bar" style={{ marginTop: 6 }}>{notice.to && notice.body ? <a className="c4-btn" href={'mailto:' + notice.to + '?subject=' + encodeURIComponent(notice.subject) + '&body=' + encodeURIComponent(notice.body)} data-testid="f67-mailto">{t('ws.round.open_mail')}</a> : null}<Btn onClick={() => { try { navigator.clipboard.writeText(notice.body); } catch { /* clipboard blocked */ } }}>{t('ws.round.copy')}</Btn><Btn onClick={() => setNotice(null)}>{t('ws.ver.dismiss')}</Btn></div>
              </Sec>
            ) : null}
            {curMgr ? (
              <Sec title={t('ws.round.form_preview', { name: curMgr.name || curMgr.id, n: formOf(curMgr).rows.length })} testid="f67-preview">
                <table className="c4-tbl"><thead><tr><th>ID</th><th>{t('ws.round.activity')}</th><th>{t('ws.round.plan_start')}</th><th>{t('ws.round.plan_finish')}</th></tr></thead>
                  <tbody>{formOf(curMgr).rows.map((r: any) => <tr key={r.id}><td className="c4-mono">{r.id}</td><td>{r.name}</td><td className="c8-nw">{dmy(r.planStart)}</td><td className="c8-nw">{dmy(r.planFinish)}</td></tr>)}</tbody></table>
              </Sec>
            ) : null}
          </>
        ) : null}

        {round && tab === 'cons' ? (
          <>
            <div className="c8-bar"><Btn onClick={() => decideAll('accept')} data-testid="f67-accept-all">{t('ws.round.accept_all')}</Btn><Btn onClick={() => decideAll('reject')} data-testid="f67-reject-all">{t('ws.round.reject_all')}</Btn><span className="c4-grow" /><Btn onClick={mergeInput} disabled={!acc.length} data-testid="f67-merge">{t('ws.round.merge_btn', { n: acc.length })}</Btn></div>
            <div className="c8-scroll" style={{ maxHeight: 300, minHeight: 100, flexShrink: 0 }}>
              <table className="c4-tbl" data-testid="f67-rows">
                <thead><tr><th>{t('ws.round.from')}</th><th>{t('ws.round.act')}</th><th>{t('ws.round.field')}</th><th>{t('ws.round.returned_col')}</th><th>{t('ws.round.now')}</th><th>{t('ws.round.flag')}</th><th>{t('ws.round.decision')}</th></tr></thead>
                <tbody>
                  {rows.map((r: any) => (
                    <tr key={r.key} data-testid={'f67-row-' + r.id + '-' + r.field}>
                      <td>{r.from}</td><td className="c4-mono">{r.id}</td><td>{r.label}</td><td><b>{String(r.returned)}</b></td><td className="c4-muted">{r.now}</td><td className={r.flag ? 'c8-flag' : ''}>{r.flag}</td>
                      <td><select value={r.decision} onChange={(e: any) => decide(r.key, e.target.value)} aria-label={t('ws.round.decision')} data-testid={'f67-dec-' + r.id + '-' + r.field}><option value="accept">{t('ws.round.d_accept')}</option><option value="reject">{t('ws.round.d_reject')}</option><option value="ignored">{t('ws.round.d_ignored')}</option></select> <Chip kind={(DEC_KIND as any)[r.decision]}>{t('ws.round.d_' + r.decision)}</Chip></td>
                    </tr>
                  ))}
                  {!rows.length ? <tr><td colSpan={7} className="c4-muted" data-testid="f67-norows">{t('ws.round.no_returns')}</td></tr> : null}
                </tbody>
              </table>
            </div>
            <div className="c4-note">{t('ws.round.cons_note')}</div>
            {M.outstanding(round, mgrs).length ? (
              <div className="c4-note" data-testid="f67-outstanding">
                {t('ws.round.no_return')}:{' '}
                {M.outstanding(round, mgrs).map((m: any) => (
                  <span key={m.id}>{m.name || m.id}{' '}
                    <Btn kind="link" onClick={() => copyReminder(m)} data-testid={'f67-remind2-' + m.id}>{t('ws.round.remind_btn')}</Btn>{' '}</span>
                ))}
              </div>
            ) : null}
            <Sec title={t('ws.round.result')} testid="f67-result">
              <div className="c4-kpis">
                <Kpi label={t('ws.round.period_to')} value={fmtDate(round.dataDate)} testid="f67-period-to" />
                <Kpi label={t('ws.round.accepted')} value={acc.length + ' / ' + rows.length} testid="f67-accepted" />
                <Kpi label={t('ws.round.finish_after')} value={preview && preview.finish != null ? preview.finish + (preview.wd ? ' wd' : ' d') : '—'} testid="f67-finish-after" />
              </div>
              {preview && preview.out.flags.length ? <div className="c4-note" data-testid="f67-result-flags">{preview.out.flags.map((f: any) => f.id + ': ' + f.text).join(' · ')}</div> : null}
              {preview && preview.errors.length ? <div className="c4-bad" role="alert">{preview.errors.map((e: any) => e.id + ': ' + e.text).join('; ')}</div> : null}
              <div className="c8-bar" style={{ marginTop: 8 }}>
                <Btn kind="primary" onClick={applyRound} disabled={!preview || preview.errors.length > 0 || round.status === 'applied'} data-testid="f67-apply">{t('ws.round.apply', { n: acc.length })}</Btn>
                <Btn onClick={() => api.open('F34')} data-testid="f67-open-f34">{t('ws.round.open_f34')}</Btn>
              </div>
              {round.status === 'applied' && round.result ? <div className="c4-note" data-testid="f67-applied">{t('ws.round.applied_card', { n: round.result.accepted, date: fmtDate(round.result.periodTo), finish: round.result.finish + ' ' + round.result.unit, when: stamp(round.appliedAt) })}</div> : null}
            </Sec>
          </>
        ) : null}

        {tab === 'sub' ? (
          <div className="c8-cols">
            <Sec title={t('ws.round.split_title')} testid="f67-split">
              <div className="c8-bar"><select value={node || phases[0] || ''} onChange={(e: any) => setNode(e.target.value)} aria-label={t('ws.round.wbs_node')} data-testid="f67-node">{phases.map((p: any) => <option key={p} value={p}>{p}</option>)}</select><Btn kind="primary" onClick={doSplit} data-testid="f67-split-go">{t('ws.round.split_go')}</Btn></div>
              <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.round.split_note')}</div>
            </Sec>
            <Sec title={t('ws.round.merge_title')} testid="f67-mergecard">
              <label className="c4-btn" style={{ cursor: 'pointer' }}>{t('ws.round.merge_open')}<input type="file" accept=".json" style={{ display: 'none' }} onChange={onMerge} data-testid="f67-merge-file" /></label>
              {mp ? (
                <div data-testid="f67-merge-preview" style={{ marginTop: 8 }}>
                  <div className="c4-kpis"><Kpi label={t('ws.round.m_changed')} value={mp.changed} testid="f67-m-changed" /><Kpi label={t('ws.round.m_added')} value={mp.added} testid="f67-m-added" /><Kpi label={t('ws.round.m_removed')} value={mp.removed} testid="f67-m-removed" /><Kpi label={t('ws.round.m_links')} value={'+' + mp.linksAdded + ' −' + mp.linksRemoved} /><Kpi label={t('ws.round.m_conflicts')} value={mp.conflicts} testid="f67-m-conflicts" /></div>
                  {mp.stale ? <div className="c4-note">{t('ws.round.m_stale', { id: mergeSrc.baseId })}</div> : null}
                  <div className="c8-scroll" style={{ maxHeight: 220, marginTop: 6 }}>
                    <table className="c4-tbl"><thead><tr><th>{t('ws.round.m_kind')}</th><th>{t('ws.round.m_item')}</th><th>{t('ws.round.m_base')}</th><th>{t('ws.round.m_sub')}</th><th>{t('ws.round.m_master')}</th><th>{t('ws.round.m_result')}</th></tr></thead>
                      <tbody>{mp.rows.map((r: any, i: any) => <tr key={i} data-testid={'f67-mrow-' + r.kind}><td><Chip kind={r.kind === 'conflict' ? 'bad' : r.kind === 'added' || r.kind === 'link+' ? 'good' : 'warn'}>{r.kind}</Chip></td><td>{r.item}</td><td className="c4-muted">{r.base == null ? '' : String(r.base)}</td><td>{r.sub == null ? '' : String(r.sub)}</td><td>{r.master == null ? '' : String(r.master)}</td><td className="c4-muted">{r.result}</td></tr>)}
                        {!mp.rows.length ? <tr><td colSpan={6} className="c4-muted">{t('ws.round.m_none')}</td></tr> : null}</tbody></table>
                  </div>
                  <div className="c8-bar" style={{ marginTop: 8 }}><Btn kind="primary" onClick={acceptMerge} data-testid="f67-merge-accept">{t('ws.round.m_accept')}</Btn><Btn onClick={() => setMergeSrc(null)} data-testid="f67-merge-reject">{t('ws.round.m_reject')}</Btn></div>
                </div>
              ) : <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.round.merge_note')}</div>}
            </Sec>
          </div>
        ) : null}

        {round && tab === 'web' ? (
          <Sec title={t('ws.round.web_title')} testid="f67-web">
            <div className="c8-bar"><label className="c4-sub" htmlFor="f67-as">{t('ws.round.signed_in')}</label><select id="f67-as" value={webMgr ? webMgr.id : ''} onChange={(e: any) => { setAsMgr(e.target.value); setWeb({}); }} data-testid="f67-as">{mgrs.map((m: any) => <option key={m.id} value={m.id}>{m.name || m.id} ({m.phase})</option>)}</select>
              {webMgr && webMgr.access === 'view' ? <Chip kind="warn">{t('ws.round.a_view')}</Chip> : null}</div>
            <div style={{ maxWidth: 420, margin: '8px 0', display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="f67-web-list">
              <div className="c4-note">{t('ws.round.web_only', { phase: webMgr ? webMgr.phase : '', n: webActs.length })}</div>
              {webActs.map((a: any) => (
                <div key={a.id} className="c4-sec" data-testid={'f67-web-act-' + a.id}>
                  <b>{a.id} {a.name}</b>
                  <div className="c8-bar" style={{ marginTop: 6 }}>
                    <label className="c4-sub">{t('ws.round.done')} <input type="number" min="0" max="100" style={{ width: 64 }} value={(web[a.id] || {}).pct ?? ''} onChange={(e: any) => setWeb({ ...web, [a.id]: { ...(web[a.id] || {}), pct: e.target.value } })} data-testid={'f67-web-pct-' + a.id} /></label>
                    <label className="c4-sub">{t('ws.round.act_finish')} <input type="date" value={(web[a.id] || {}).actFinish || ''} onChange={(e: any) => setWeb({ ...web, [a.id]: { ...(web[a.id] || {}), actFinish: e.target.value } })} data-testid={'f67-web-fin-' + a.id} /></label>
                  </div>
                </div>
              ))}
              <Btn kind="primary" onClick={submitWeb} disabled={!webEntries.length} data-testid="f67-web-submit">{t('ws.round.submit', { n: webEntries.length })}</Btn>
            </div>
            <div className="c4-note">{t('ws.round.web_note')}</div>
          </Sec>
        ) : null}
        {round && tab === 'web' ? <F67Viewer api={api} project={project} round={round} mgrs={mgrs} startDate={startDate} plan={plan} stage={stage} setOk={setOk} /> : null}
      </div>
    </div>
  );
}
