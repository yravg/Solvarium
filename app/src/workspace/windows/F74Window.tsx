// F74 Users, access rights, notifications & chat: the organisation of the open project (users and roles, the access matrix user x WBS node x field group,
// viewer mode with the 404 / 403 the hosted API gives, invitations by e-mail, a notification preview that needs a confirmation before anything is logged as
// sent, a security card, chat threads that are off by default, the audit log and the commands that stay disabled until their contract exists).
// The organisation lives in ext.F74.org of the project (api.setExt), so it travels with every saved version. All rules are in logic/access.js.
import React from 'react';
import { spiderOpt } from '../../util/userPrefs.ts';
import { tr } from '../../i18n/index.js';
import F74UserList from './F74UserList.tsx';
import { createSession, logLine } from '../logic/cmdSession.js';
import { demoFs } from '../logic/cmdDemo.ts';
import { entryOf } from '../logic/cmdRegistry.js';
import { TOKEN_RULES } from '../logic/hostedApi.ts';
import { dayOfIso, isoOfDay } from '../logic/projectEdit.ts';
import * as AC from '../logic/access.js';
import * as XC from '../logic/exportCrypt.ts';
import * as LG from '../logic/loginGate.ts';
import UserPhases from './F74Phases.tsx';
import * as VM from '../logic/viewerMode.ts';
import { useViewOnly } from '../shell/ViewerBanner.jsx';
import { Groups, Team } from './F74Team.tsx';
import { Fld, Notices } from './F74Notices.tsx';
import { Areas } from './F74Areas.tsx';
import Rights from './F74Rights.tsx';
import { Distribution } from './F74Distribute.tsx';
import { GrantImport } from './F74Grants.tsx';
import { G as GGlyph } from '../shell/glyphs.jsx';
const G: any = GGlyph;
import { useT, useRev, useTips, Chip, Btn, Sec, Tabs, Row, Lab, Check, download, copyText } from './c11kit.tsx';
import type { WinWindowProps } from './winApi.ts';

const DAY0: any = Date.UTC(2024, 6, 15);
const TABS: any = ['users', 'access', 'groups', 'viewer', 'invites', 'notify', 'dist', 'areas', 'rights', 'security', 'chat', 'audit', 'commands', 'team'];
const OWN_TAB: any = { groups: 'ws.pl3c.groups', team: 'ws.pl3c.tab', dist: 'ws.grp002.tab_dist', areas: 'ws.grp002.tab_areas', rights: 'ws.hwd.ar_tab' }; // labels of the collaboration wave (i18n/ws/pl3c.js)
const LV_KIND: any = { none: 'bad', read: 'info', write: 'good' };
const lastOf: any = (rows: any, pick: any) => { const r = rows.filter(pick).map((x: any) => x.at).sort().pop(); return r ? r.slice(0, 16).replace('T', ' ') : '-'; };

export default function F74Window({ api, props }: WinWindowProps) {
  const t: any = useT(api); useRev(api);
  const root: any = React.useRef(null);
  const E: any = api.engine(), project: any = api.project(), ext: any = api.ext('F74') || {}, org: any = ext.org || null;
  const [tab, setTab] = React.useState((props && props.notice) ? 'notify' : (props && props.tab) || 'users');
  // the person at this browser, kept per user: the approval screens ask it too (logic/approve.js)
  const [by, setByState] = React.useState(() => api.prefs('F74').get('by', ''));
  const setBy: any = (v: any) => { setByState(v); api.prefs('F74').set('by', v); };
  const [msg, setMsg] = React.useState<any>(null);
  const [node, setNode] = React.useState('*');
  const [orgName, setOrgName] = React.useState('Riverside');
  const nodes: any = React.useMemo(() => [...new Set((project.activities || []).map((a: any) => a.wbs || '').filter(Boolean))], [project]);
  const day0: any = api.app.startUTC ? api.app.startUTC() : DAY0;
  const fmtDay: any = (d: any) => (api.app.fmtDate ? api.app.fmtDate(d) : isoOfDay(d, day0));
  const actor: any = org ? (org.users.find((u: any) => u.id === by) || org.users.find((u: any) => u.role === 'admin') || org.users[0] || null) : null;
  const actorId: any = actor ? actor.id : '';
  const viewing: any = useViewOnly();
  const [passIn, setPassIn] = React.useState(''), [passRev, setPassRev] = React.useState(0), [passMsg, setPassMsg] = React.useState<any>(null);
  const [recv, setRecv] = React.useState<any[]>([]); // E-06: returned files read on the Distribution tab, kept while you look at other tabs
  const [grantOpen, setGrantOpen] = React.useState(false); // E-08: grants from a CSV file
  const [pwUser, setPwUser] = React.useState(''), [pwIn, setPwIn] = React.useState(''); // E-05: the sign-in passphrase of a user (Admin only)

  const save: any = (r: any, label: any) => {
    if (!r.ok) { setMsg({ ok: false, status: r.status, text: r.error || r.reason }); return false; }
    api.setExt('F74', { ...(api.ext('F74') || {}), org: r.org }, label); setMsg({ ok: true, status: 200, text: label }); return true;
  };
  const isAdm: any = !!actor && actor.role === 'admin';
  const edit: any = (uid: any, patch: any) => save(AC.setUserField(org, uid, patch, actorId), t('ws.w66.l_field'));
  const store: any = (o: any, label: any) => save({ ok: true, org: o }, label);
  const pwTarget: any = org ? (org.users.find((u: any) => u.id === pwUser) || org.users[0] || {}).id : '';
  const setPw: any = async () => {
    if (pwIn.length < LG.MIN_PASS) { setMsg({ ok: false, status: 400, text: api.t('ws.login.e_short', { n: LG.MIN_PASS }) }); return; }
    const rec: any = await LG.makePass(pwIn), cur: any = (api.ext('F74') || {}).org || org; // hashing is async: write on the organisation as it is now
    if (save(AC.setUserPass(cur, pwTarget, rec, actorId), api.t('ws.login.l_set'))) setPwIn('');
  };
  const clearPw: any = () => save(AC.setUserPass((api.ext('F74') || {}).org || org, pwTarget, null, actorId), api.t('ws.login.l_clear'));
  const loadDemo: any = () => { store(AC.demoOrg(), t('f74_l_demo')); setBy('u1'); };
  const createOrg: any = () => { const o: any = AC.newOrg(orgName); o.users = [{ id: 'u1', name: 'Me', email: '', role: 'admin' }] as any; store(o, t('f74_l_create')); setBy('u1'); };

  // ---- viewer mode
  const [vUser, setVUser] = React.useState('u3'), [vAct, setVAct] = React.useState(''), [vGrp, setVGrp] = React.useState('schedule'), [vRes, setVRes] = React.useState<any>(null), [vDur, setVDur] = React.useState('9');
  const acts: any = project.activities || [];
  const vActId: any = vAct || (acts.find((a: any) => a.wbs === 'Envelope') || acts[0] || {}).id || '';
  const vNode: any = (acts.find((a: any) => a.id === vActId) || {}).wbs || '';
  const vLevel: any = org ? AC.levelOf(org, vUser, vNode, vGrp) : 'none';
  const tryAccess: any = (write: any) => { if (org) setVRes({ ...AC.checkAccess(org, vUser, project, { activityId: vActId, group: vGrp, write }), write }); };
  const tryScript: any = () => {
    if (!org) return;
    const u: any = org.users.find((x: any) => x.id === vUser), proj: any = { ...project, startDate: api.app.state.startDate };
    const r: any = createSession({ E, fs: demoFs(), user: u.id, role: u.role, project: proj, dryRun: true, hidden: AC.hiddenFor(org, u.id, proj), guard: AC.guardFor(org, u.id, proj) }).run('SM_SETDUR (' + vActId + ', ' + (parseInt(vDur, 10) || 1) + ');\n', { file: 'script' });
    const e: any = r.log[0] || {}; setVRes({ script: true, exit: r.exit, status: e.code || (r.exit === 0 ? 200 : 0), text: logLine(e).split('\n')[0] });
  };

  // ---- access matrix
  const setCell: any = (uid: any, group: any, level: any) => save(AC.setGrant(org, { user: uid, node, group, level }, actorId), t('f74_l_grant'));
  const resetRow: any = (uid: any) => {
    let o: any = org, bad: any = null;
    for (const g of org.grants.filter((x: any) => x.user === uid && x.node === node)) { const r = AC.clearGrant(o, g, actorId); if (!r.ok) { bad = r; break; } o = (r as any).org; }
    if (bad) setMsg({ ok: false, status: bad.status, text: bad.error }); else store(o, t('f74_l_reset'));
  };
  const mx: any = org ? AC.matrix(org, [node]) : [];

  // ---- invitations
  const [invEmail, setInvEmail] = React.useState(''), [invRole, setInvRole] = React.useState('viewer'), [invName, setInvName] = React.useState('Fay');

  // ---- notifications
  const notice: any = props && props.notice;
  const dayOfA: any = (id: any) => { const c = api.cpm(); return c && c.S && c.S[id] != null ? c.S[id] : 0; };
  const a14: any = dayOfA('A14');
  const [subject, setSubject] = React.useState((notice && notice.subject) || '');
  const [body, setBody] = React.useState((notice && notice.body) || t('f74_intro'));
  const [useList, setUseList] = React.useState(!notice);
  const [mode, setMode] = React.useState('both');
  const [from, setFrom] = React.useState(isoOfDay(a14, day0)), [to, setTo] = React.useState(isoOfDay(a14 + 6, day0));
  const [picked, setPicked] = React.useState<any>(() => (notice && notice.to ? { byEmail: String(notice.to).toLowerCase() } : null));
  const [confirmed, setConfirmed] = React.useState(false), [sentInfo, setSentInfo] = React.useState<any>(null);
  const isPicked: any = (u: any) => (picked == null ? true : picked.byEmail ? (u.email || '').toLowerCase() === picked.byEmail : !!(picked as any)[u.id]);
  const togglePick: any = (u: any, v: any) => setPicked((p: any) => { const base = {}; if (org) for (const x of org.users) (base as any)[x.id] = isPicked(x); (base as any)[u.id] = v; return base; });
  const fd: any = dayOfIso(from, day0), td: any = dayOfIso(to, day0);
  const events: any = React.useMemo(() => (useList && fd != null && td != null && api.cpm() ? AC.periodEvents(project, api.cpm(), fd, td, mode) : []), [project, useList, fd, td, mode, api.cpm()]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview: any = React.useMemo(() => {
    if (!org) return null;
    const base: any = AC.previewNotification(org, { to: org.users.filter(isPicked).map((u: any) => u.id), subject, body }), send: any = [], skipped: any = [...base.skipped];
    for (const r of base.send) {
      if (!useList) { send.push({ ...r, message: body }); continue; }
      const p: any = AC.personalNotice(org, r.id, body, events, fmtDay);
      if (p.body == null) skipped.push({ id: r.id, name: r.name, reason: t('f74_nothing') }); else send.push({ ...r, message: p.body, count: p.count });
    }
    return { send, skipped, subject };
  }, [org, subject, body, useList, events, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const doSend: any = () => {
    if (!org || !preview) return;
    let o: any = org, sent: any = 0, last: any = null;
    const sign: any = String(spiderOpt('notifText', '') || '').trim(); // Workspace options: the signature and greeting of standard notifications
    for (const r of preview.send) {
      const res: any = AC.sendNotifications(o, { send: [r], skipped: [], subject: preview.subject, body: r.message + (sign ? '\n\n' + sign : '') }, { by: actorId, confirmed });
      if (!res.ok) { last = res; break; } o = res.org; sent += res.sent.length;
    }
    if (last) { setMsg({ ok: false, status: last.status, text: last.error }); return; }
    store(o, t('f74_l_notify')); setConfirmed(false); setSentInfo({ sent, skipped: preview.skipped.length });
  };

  // ---- chat
  const [chatAct, setChatAct] = React.useState(''), [chatText, setChatText] = React.useState(''), [chatImg, setChatImg] = React.useState(''), [chatScope, setChatScope] = React.useState('activity'), [chatNode, setChatNode] = React.useState('');
  const chatActId: any = chatAct || (acts.find((a: any) => a.wbs === 'Envelope') || acts[0] || {}).id || '';
  const post: any = () => { const m = chatScope === 'project' ? { scope: 'project' } : chatScope === 'node' ? { node: chatNode || nodes[0] } : { activityId: chatActId }; if (save(AC.postMessage(org, { user: actorId, text: chatText, image: chatImg, ...m }, project), t('f74_l_post'))) { setChatText(''); setChatImg(''); } };
  const pickImage: any = (f: any) => { if (!f) return; const r = new FileReader(); r.onload = () => { if (AC.imageOk(String(r.result))) setChatImg(String(r.result)); else api.toast(api.t('ws.hwd.ch_image_big')); }; r.readAsDataURL(f); };

  const spec: any = React.useMemo(() => ({
    ctx: { '': ['copyaudit'], f74_user: ['copyname', 'asuser', 'viewas'], f74_cell: ['resetrow', 'copyname'], f74_audit: ['copyaudit', 'csv'], f74_mail: ['copyaudit'], f74_inv: ['copyname'] },
    act: { copyaudit: () => copyText(api, org ? AC.auditCsv(org) : ''), csv: () => org && download(api, 'audit.csv', AC.auditCsv(org), 'text/csv'), copyname: (el: any) => copyText(api, el.getAttribute('data-name') || el.innerText),
      asuser: (el: any) => setBy(el.getAttribute('data-id')), viewas: (el: any) => { setVUser(el.getAttribute('data-id')); setTab('viewer'); }, resetrow: (el: any) => resetRow(el.getAttribute('data-user')) },
  }), [api, org, node, actorId]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctxMenu: any = useTips(root, api, spec);

  const gated: any = AC.GATED.map(([name, label]: any) => ({ name, label, status: (entryOf(name) || {}).status || 'unsupported' }));
  const sec: any = org ? AC.securityCard(org, { exportEncrypted: XC.hasPassphrase() }) : [];
  const setPass: any = () => { const r = XC.setPassphrase(passIn); if (r.ok) setPassIn(''); setPassMsg(r.ok ? { ok: true, text: t('f74_pass_set') } : { ok: false, text: r.error }); setPassRev((n: any) => n + 1); };
  const clearPass: any = () => { XC.clearPassphrase(); setPassIn(''); setPassMsg({ ok: true, text: t('f74_pass_cleared') }); setPassRev((n: any) => n + 1); };
  const encAudit: any = async () => { const env = await XC.encryptWithSession(AC.auditCsv(org)); if (!env) { setPassMsg({ ok: false, text: t('f74_pass_none') }); return; } download(api, 'audit.csv.enc.json', JSON.stringify(env), 'application/json'); setPassMsg({ ok: true, text: t('f74_pass_exported') }); };
  const verifyEnc: any = async (file: any) => { if (!file) return; try { const env = JSON.parse(await file.text()); const txt = await XC.decryptEnvelope(passIn || '', env); setPassMsg({ ok: true, text: t('f74_pass_verified', { n: txt.split(/\r?\n/).filter(Boolean).length }) }); } catch (e: any) { setPassMsg({ ok: false, text: e.message }); } };

  return (
    <div className="c11" data-testid="f74" ref={root}>
      <div className="c11-head"><span className="c11-title">{t('f74_title')}</span><span className="c11-sub">{org ? org.name + ': ' + t('f74_n_users', { n: org.users.length }) : t('f74_sub')}</span><span className="c11-grow" />
        {org ? <label className="c11-lab" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><span>{t('f74_acting')}</span>
          <select value={actorId} onChange={(e: any) => setBy(e.target.value)} data-testid="f74-by">{org.users.map((u: any) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}</select></label> : null}</div>
      {!org ? (
        <div className="c11-body">
          <Sec title={t('f74_none')} testid="f74-empty">
            <div className="c11-note">{t('f74_none_note')}</div>
            <Row><Btn kind="primary" onClick={loadDemo} testid="f74-demo">{t('f74_demo')}</Btn>
              <input type="text" value={orgName} onChange={(e: any) => setOrgName(e.target.value)} aria-label={t('f74_org_name')} data-testid="f74-org-name" />
              <Btn onClick={createOrg} testid="f74-new">{t('f74_new')}</Btn></Row>
            {notice ? <div className="c11-note" data-testid="f74-notice-wait">{t('f74_notice_wait')}</div> : null}
          </Sec>
          <Team api={api} init={props} />
        </div>) : (
        <>
          <Tabs tabs={TABS.map((id: any) => [id, (OWN_TAB as any)[id] ? api.t((OWN_TAB as any)[id]) : t('f74_tab_' + id)])} value={tab} onChange={setTab} testid="f74-tab" />
          <div className="c11-body">
            {msg ? <Row><Chip kind={msg.ok ? 'good' : 'bad'} testid="f74-msg">{msg.ok ? msg.text : msg.status + ' ' + msg.text}</Chip></Row> : null}

            {tab === 'users' ? (
              <Sec title={t('f74_users')} testid="f74-users">
                <table className="c11-tbl" data-testid="f74-user-table"><thead><tr><th>{t('f74_c_code')}</th><th>{t('f74_c_name')}</th><th>{t('f74_c_role')}</th><th>{t('f74_c_email')}</th><th>{t('f74_c_addr')}</th><th>{t('f74_c_notify')}</th><th>{t('ws.w66.c_whole')}</th><th>{t('f74_c_openport')}</th><th>{t('ws.w66.c_in')}</th><th>{t('ws.w66.c_out')}</th><th>{t('f74_c_folder')}</th><th>{t('ws.w66.c_sent')}</th><th>{t('ws.w66.c_recv')}</th><th>{t('f74_c_dist')}</th><th>{t('f74_c_access')}</th><th>{api.t('ws.login.c_pass')}</th></tr></thead>
                  <tbody>{org.users.map((u: any) => {
                    const dom: any = (org.security.allowedDomains || []), inn: any = u.email && dom.length ? dom.includes(u.email.split('@')[1].toLowerCase()) : null;
                    return (
                      <tr key={u.id} data-testid={'f74-user-' + u.id} data-id={u.id} data-name={u.name}>
                        <td className="c11-mono">{u.id}</td><td>{u.name}</td>
                        <td><select value={u.role} onChange={(e: any) => save(AC.setRole(org, u.id, e.target.value, actorId), t('f74_l_role'))} data-testid={'f74-role-' + u.id}>{AC.ROLES.map((r: any) => <option key={r} value={r}>{r}</option>)}</select></td>
                        <td><Fld value={u.email} commit={(v: any) => edit(u.id, { email: v })} disabled={!isAdm} label={t('f74_c_email')} testid={'f74-email-' + u.id} width={150} /></td>
                        <td>{!u.email ? <Chip kind="bad">{t('f74_none_addr')}</Chip> : inn == null ? <Chip kind="na">-</Chip> : <Chip kind={inn ? 'good' : 'warn'}>{inn ? t('f74_in') : t('f74_out')}</Chip>}</td>
                        <td><input type="checkbox" checked={u.notify !== false} disabled={!isAdm} onChange={(e: any) => edit(u.id, { notify: e.target.checked })} aria-label={t('f74_c_notify')} data-testid={'f74-notify-' + u.id} /></td>
                        <td><input type="checkbox" checked={!!u.sendWhole} disabled={!isAdm} onChange={(e: any) => edit(u.id, { sendWhole: e.target.checked })} aria-label={t('ws.w66.c_whole')} data-testid={'f74-whole-' + u.id} /></td>
                        <td><input type="checkbox" checked={u.openPortfolio !== false} disabled={!isAdm} onChange={(e: any) => edit(u.id, { openPortfolio: e.target.checked })} aria-label={t('f74_c_openport')} data-testid={'f74-openport-' + u.id} /></td>
                        <td><Fld value={u.addressIn} commit={(v: any) => edit(u.id, { addressIn: v })} disabled={!isAdm} label={t('ws.w66.c_in')} testid={'f74-addrin-' + u.id} width={150} /></td>
                        <td><Fld value={u.addressOut} commit={(v: any) => edit(u.id, { addressOut: v })} disabled={!isAdm} label={t('ws.w66.c_out')} testid={'f74-addrout-' + u.id} width={150} /></td>
                        <td><Fld value={u.folder} commit={(v: any) => edit(u.id, { folder: v })} disabled={!isAdm} label={t('f74_c_folder')} testid={'f74-folder-' + u.id} width={120} /></td>
                        <td><Fld value={u.lastSent} commit={(v: any) => edit(u.id, { lastSent: v })} disabled={!isAdm} label={t('ws.w66.c_sent')} testid={'f74-lastsent-' + u.id} width={130} placeholder={t('ws.w66.stamp_ph')} /></td>
                        <td><Fld value={u.lastReceived} commit={(v: any) => edit(u.id, { lastReceived: v })} disabled={!isAdm} label={t('ws.w66.c_recv')} testid={'f74-lastrecv-' + u.id} width={130} placeholder={t('ws.w66.stamp_ph')} /></td>
                        <td className="c11-mono">{lastOf(org.mail, (m: any) => m.user === u.id)}</td>
                        <td className="c11-mono">{lastOf(org.audit, (r: any) => r.user === u.id)}</td>
                        <td><Chip kind={u.pass ? 'good' : 'na'} testid={'f74-pass-' + u.id}>{api.t(u.pass ? 'ws.login.p_set' : 'ws.login.p_none')}</Chip></td>
                      </tr>);
                  })}</tbody></table>
                <div className="c11-note">{t('f74_users_note')}</div>
                <UserPhases api={api} org={org} project={project} canEdit={isAdm} />
                <F74UserList org={org} save={save} actorId={actorId} isAdm={isAdm} />
                <Sec title={api.t('ws.login.pw_h')} testid="f74-pw">
                  <Row><label className="c11-lab"><input type="checkbox" checked={LG.loginRequired(org)} disabled={!isAdm || (org.users.some((u: any) => u.pass) || org.grants.length > 0)} onChange={(e: any) => save(AC.setLoginRequired((api.ext('F74') || {}).org || org, e.target.checked, actorId), api.t('ws.login.l_req'))} aria-describedby="f74-req-help" data-testid="f74-login-req" /> <span>{api.t('ws.login.req')}</span></label></Row>
                  <div className="c11-note" id="f74-req-help">{api.t('ws.login.req_help')}</div>
                  <Row><Lab label={api.t('ws.login.pw_user')}><select value={pwTarget} onChange={(e: any) => setPwUser(e.target.value)} disabled={!isAdm} data-testid="f74-pw-user">{org.users.map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Lab>
                    <Lab label={api.t('ws.login.pw_in')}><input type="password" value={pwIn} onChange={(e: any) => setPwIn(e.target.value)} autoComplete="new-password" disabled={!isAdm} data-testid="f74-pw-in" /></Lab>
                    <Btn kind="primary" onClick={setPw} disabled={!isAdm || !pwIn} testid="f74-pw-set">{api.t('ws.login.pw_set')}</Btn>
                    <Btn onClick={clearPw} disabled={!isAdm || !((org.users.find((u: any) => u.id === pwTarget) || {}).pass)} testid="f74-pw-clear">{api.t('ws.login.pw_clear')}</Btn></Row>
                  <div className="c11-note">{api.t('ws.login.pw_note')}</div>
                  {org.users.filter((u: any) => u.role === 'admin').length < org.security.minAdmins ? <div className="c11-note" data-testid="f74-pw-admins">{api.t('ws.login.pw_admins', { n: org.users.filter((u: any) => u.role === 'admin').length, min: org.security.minAdmins })}</div> : null}
                </Sec>
                <div className="c11-note">{t('ws.w66.users_note')}</div>
              </Sec>) : null}

            {tab === 'access' ? (
              <Sec title={t('f74_access')} testid="f74-access" right={<label className="c11-lab" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><span>{t('f74_node')}</span>
                <select value={node} onChange={(e: any) => setNode(e.target.value)} data-testid="f74-node"><option value="*">{t('f74_all_nodes')}</option>{nodes.map((n: any) => <option key={n} value={n}>{n}</option>)}</select>
                <Btn onClick={() => setGrantOpen((o: any) => !o)} disabled={!isAdm} testid="f74-grant-open" aria-expanded={grantOpen} title={isAdm ? api.t('ws.grant.open_tip') : api.t('ws.grant.admin_only')} style={isAdm ? undefined : { borderStyle: 'dashed' }}><G n={isAdm ? 'folder' : 'lock'} s={12} /> {api.t('ws.grant.open')}</Btn></label>}>
                <div className="c11-note">{t('f74_access_note')}</div>
                {!isAdm ? <div className="c11-note" data-testid="f74-grant-lock-note">{api.t('ws.grant.admin_only')}</div> : null}
                {grantOpen ? <GrantImport api={api} org={org} nodes={nodes} actorId={actorId} isAdm={isAdm} store={store} onClose={() => setGrantOpen(false)} /> : null}
                <table className="c11-tbl" data-testid="f74-matrix"><thead><tr><th>{t('f74_c_name')}</th>{AC.GROUPS.map((g: any) => <th key={g}>{t('f74_g_' + g)}</th>)}<th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                  <tbody>{mx.map((r: any) => (
                    <tr key={r.user} data-testid={'f74-mrow-' + r.user}><td>{r.name} <span className="c11-note">({r.role})</span></td>
                      {r.cells.map((c: any) => <td key={c.group}><select value={c.level} onChange={(e: any) => setCell(r.user, c.group, e.target.value)} data-source={c.source} data-level={c.level} data-testid={'f74-cell-' + r.user + '-' + c.group} data-user={r.user}
                        style={{ background: c.level === 'none' ? '#F7E3DC' : c.level === 'read' ? '#E1EAF3' : '#DFEDE3', fontWeight: c.source === 'grant' ? 700 : 400 }}>{AC.LEVELS.map((l: any) => <option key={l} value={l}>{t('f74_lv_' + l)}</option>)}</select></td>)}
                      <td><Btn onClick={() => resetRow(r.user)} disabled={!org.grants.some((g: any) => g.user === r.user && g.node === node)} testid={'f74-reset-' + r.user}>{t('f74_reset')}</Btn></td></tr>))}</tbody></table>
                <div className="c11-note" data-testid="f74-legend">{t('f74_legend')}</div>
                <div className="c11-note" data-testid="f74-access-foot">{api.t('ws.grant.foot', { users: org.users.length, nodes: nodes.length })}</div>
              </Sec>) : null}

            {tab === 'groups' ? <Groups api={api} org={org} actorId={actorId} save={save} nodes={nodes} /> : null}
            {tab === 'dist' ? <Distribution api={api} org={org} project={project} actorId={actorId} save={save} isAdm={isAdm} canSend={isAdm || (!!actor && actor.role === 'planner')} t={api.t} recv={recv} setRecv={setRecv} goUsers={() => setTab('users')} /> : null}
            {tab === 'areas' ? <Areas org={org} project={project} actorId={actorId} save={save} isAdm={isAdm} t={api.t} /> : null}
            {tab === 'rights' ? <Rights api={api} org={org} actorId={actorId} save={save} isAdm={isAdm} /> : null}
            {tab === 'team' ? <Team api={api} init={props} /> : null}

            {tab === 'viewer' ? (
              <>
                <Sec title={t('f74_viewer')} testid="f74-viewer">
                  <div className="c11-note">{t('f74_viewer_note')}</div>
                  <Row><Lab label={t('f74_as')}><select value={vUser} onChange={(e: any) => { setVUser(e.target.value); setVRes(null); }} data-testid="f74-as">{org.users.map((u: any) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}</select></Lab>
                    <Lab label={t('f74_activity')}><select value={vActId} onChange={(e: any) => { setVAct(e.target.value); setVRes(null); }} data-testid="f74-act">{acts.map((a: any) => <option key={a.id} value={a.id}>{a.id} {a.name} ({a.wbs})</option>)}</select></Lab>
                    <Lab label={t('f74_group')}><select value={vGrp} onChange={(e: any) => { setVGrp(e.target.value); setVRes(null); }} data-testid="f74-grp">{AC.GROUPS.map((g: any) => <option key={g} value={g}>{t('f74_g_' + g)}</option>)}</select></Lab>
                    <Chip kind={(LV_KIND as any)[vLevel]} testid="f74-level">{t('f74_lv_' + vLevel)}</Chip></Row>
                  <Row><Btn onClick={() => tryAccess(true)} testid="f74-try-write">{t('f74_try_write')}</Btn><Btn onClick={() => tryAccess(false)} testid="f74-try-read">{t('f74_try_read')}</Btn><Btn onClick={tryScript} testid="f74-try-script">{t('f74_try_script')}</Btn>
                    <input type="number" min="1" value={vDur} onChange={(e: any) => setVDur(e.target.value)} aria-label={t('f74_dur')} style={{ width: 70 }} data-testid="f74-script-dur" /></Row>
                  {vRes ? (
                    <Row><Chip kind={vRes.script ? (vRes.exit === 0 ? 'good' : 'bad') : vRes.ok ? 'good' : 'bad'} testid="f74-verdict">
                      {(vRes.script ? vRes.status : vRes.ok ? 200 : vRes.status) + ' ' + (vRes.script ? vRes.text : vRes.ok ? t('f74_allowed') : vRes.reason)}</Chip></Row>) : null}
                  <Row><Btn kind="primary" onClick={() => VM.viewAs((org.users.find((u: any) => u.id === vUser) || {}).name)} disabled={viewing} testid="f74-viewas-app">{t('f74_viewas_app', { n: (org.users.find((u: any) => u.id === vUser) || {}).name })}</Btn>
                    {viewing ? <Btn onClick={VM.leaveViewer} testid="f74-viewas-back">{t('f74_viewas_back')}</Btn> : null}<span className="c11-note">{t('f74_viewas_note')}</span></Row>
                  <div className="c11-note" data-testid="f74-visible">{t('f74_visible', { n: AC.visibleNodes(org, vUser, nodes).length, m: nodes.length })}: {AC.visibleNodes(org, vUser, nodes).join(', ') || '-'}</div>
                </Sec>
                <Sec title={t('f74_surface')} testid="f74-surface">
                  <Row><Lab label={t('f74_dur')}><input type="number" defaultValue={(acts.find((a: any) => a.id === vActId) || {}).dur} disabled={vLevel !== 'write'} title={vLevel !== 'write' ? t('f74_why_ro') : undefined} data-testid="f74-edit-dur" style={{ width: 80 }} /></Lab>
                    <Btn disabled={vLevel !== 'write'} title={vLevel !== 'write' ? t('f74_why_ro') : undefined} testid="f74-edit-apply">{t('f74_apply')}</Btn>
                    {vLevel !== 'write' ? <Chip kind="warn" testid="f74-edit-reason">{t('f74_why_ro')}</Chip> : <Chip kind="good" testid="f74-edit-reason">{t('f74_can_edit')}</Chip>}</Row>
                </Sec>
              </>) : null}

            {tab === 'invites' ? (
              <Sec title={t('f74_invites')} testid="f74-invites">
                <Row><Lab label={t('f74_c_email')}><input type="email" value={invEmail} onChange={(e: any) => setInvEmail(e.target.value)} placeholder="name@riverside.example" data-testid="f74-inv-email" /></Lab>
                  <Lab label={t('f74_c_role')}><select value={invRole} onChange={(e: any) => setInvRole(e.target.value)} data-testid="f74-inv-role">{AC.ROLES.map((r: any) => <option key={r} value={r}>{r}</option>)}</select></Lab>
                  <Btn kind="primary" onClick={() => { if (save(AC.invite(org, { email: invEmail, role: invRole }, actorId), t('f74_l_invite'))) setInvEmail(''); }} testid="f74-inv-send">{t('f74_invite')}</Btn></Row>
                <div className="c11-note">{t('f74_invite_note')}</div>
                <table className="c11-tbl" data-testid="f74-inv-table"><thead><tr><th>{t('f74_c_email')}</th><th>{t('f74_c_role')}</th><th>{t('f74_status')}</th><th>{t('f74_link')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                  <tbody>{org.invites.map((i: any, k: any) => (
                    <tr key={i.token} data-testid={'f74-inv-' + k} data-name={i.email} data-status={i.status}><td>{i.email}</td><td>{i.role}</td><td><Chip kind={i.status === 'pending' ? 'warn' : i.status === 'accepted' ? 'good' : 'na'}>{t('f74_s_' + i.status)}</Chip></td><td className="c11-mono">/invite/{i.token}</td>
                      <td>{i.status === 'pending' ? <><input type="text" value={invName} onChange={(e: any) => setInvName(e.target.value)} aria-label={t('f74_c_name')} style={{ width: 80 }} data-testid={'f74-inv-name-' + k} />
                        <Btn onClick={() => save(AC.acceptInvite(org, i.token, invName), t('f74_l_accept'))} testid={'f74-inv-accept-' + k}>{t('f74_accept')}</Btn>
                        <Btn onClick={() => save(AC.revokeInvite(org, i.token, actorId), t('f74_l_revoke'))} testid={'f74-inv-revoke-' + k}>{t('f74_revoke')}</Btn></> : null}</td></tr>))}</tbody></table>
              </Sec>) : null}

            {tab === 'notify' ? (
              <>
                <Sec title={t('f74_notify')} testid="f74-notify">
                  <div className="c11-note">{t('f74_notify_note')}</div>
                  <Row><Lab label={t('f74_subject')}><input type="text" value={subject} onChange={(e: any) => { setSubject(e.target.value); setConfirmed(false); }} style={{ width: 380 }} data-testid="f74-subject" /></Lab>
                    <Check checked={useList} onChange={(v: any) => { setUseList(v); setConfirmed(false); }} label={t('f74_use_list')} testid="f74-use-list" /></Row>
                  <Lab label={t('f74_intro_l')}><textarea value={body} rows={3} onChange={(e: any) => { setBody(e.target.value); setConfirmed(false); }} style={{ width: '100%' }} data-testid="f74-body" /></Lab>
                  {useList ? <Row><Lab label={t('f74_from')}><input type="date" value={from} onChange={(e: any) => setFrom(e.target.value)} data-testid="f74-from" /></Lab><Lab label={t('f74_until')}><input type="date" value={to} onChange={(e: any) => setTo(e.target.value)} data-testid="f74-until" /></Lab>
                    <Lab label={t('f74_mode')}><select value={mode} onChange={(e: any) => { setMode(e.target.value); setConfirmed(false); }} data-testid="f74-mode">{['both', 'starts', 'finishes'].map((m: any) => <option key={m} value={m}>{t('f74_mode_' + m)}</option>)}</select></Lab>
                    <Btn onClick={() => { setSubject(t('f74_subj_period', { a: from, b: to })); setConfirmed(false); }} testid="f74-fill-subject">{t('f74_fill')}</Btn></Row> : null}
                  <Row>{org.users.map((u: any) => <Check key={u.id} checked={isPicked(u)} onChange={(v: any) => togglePick(u, v)} label={u.name + (u.email ? '' : ' (' + t('f74_none_addr') + ')')} testid={'f74-to-' + u.id} />)}</Row>
                </Sec>
                <Sec title={t('f74_preview')} testid="f74-preview-box">
                  <div className="c11-note" data-testid="f74-preview-sum">{t('f74_prev_sum', { n: preview.send.length, m: preview.skipped.length })}</div>
                  {preview.send.map((r: any) => (
                    <div key={r.id} data-testid={'f74-prev-' + r.id} style={{ margin: '6px 0' }}><b>{r.name}</b> <span className="c11-note">&lt;{r.email}&gt;</span>
                      <pre className="c11-code" data-testid={'f74-text-' + r.id}>{t('f74_subject')}: {preview.subject}{'\n\n'}{r.message}</pre></div>))}
                  {preview.skipped.length ? <ul className="c11-list" data-testid="f74-skipped">{preview.skipped.map((s: any) => <li key={s.id} data-testid={'f74-skip-' + s.id}><b>{s.name}</b>: {s.reason}</li>)}</ul> : null}
                  <Row><Check checked={confirmed} onChange={setConfirmed} label={t('f74_confirm', { n: preview.send.length })} off={!preview.send.length || !subject.trim()} testid="f74-confirm" />
                    <Btn kind="primary" onClick={doSend} disabled={!confirmed || !preview.send.length || !subject.trim()} testid="f74-send">{t('f74_send')}</Btn>
                    <Btn onClick={() => { setSubject((notice && notice.subject) || ''); setBody((notice && notice.body) || t('f74_intro')); setPicked(null); setConfirmed(false); setSentInfo(null); }} testid="f74-cancel">{t('f74_cancel')}</Btn></Row>
                  {sentInfo ? <div className="c11-note" data-testid="f74-sent">{t('f74_sent', { n: sentInfo.sent, m: sentInfo.skipped })}</div> : null}
                </Sec>
                <Notices api={api} org={org} project={project} actorId={actorId} save={save} t={t} fmtDay={fmtDay} />
                <Sec title={t('f74_maillog')} testid="f74-maillog">
                  {org.mail.length ? <table className="c11-tbl" data-testid="f74-mail-table"><thead><tr><th>{t('f74_c_when')}</th><th>{t('f74_to')}</th><th>{t('f74_subject')}</th><th>{t('f74_c_by')}</th><th>{t('f74_c_delivery')}</th></tr></thead>
                    <tbody>{org.mail.map((m: any, i: any) => <tr key={i} data-testid={'f74-mail-' + i}><td className="c11-mono">{m.at.slice(0, 16).replace('T', ' ')}</td><td>{m.to}</td><td>{m.subject}</td><td>{m.by}</td><td><Chip kind={m.delivered ? 'good' : 'warn'}>{m.delivered ? t('f74_delivered') : t('f74_not_sent')}</Chip></td></tr>)}</tbody></table> : <div className="c11-note" data-testid="f74-mail-none">{t('f74_mail_none')}</div>}
                </Sec>
              </>) : null}

            {tab === 'security' ? (
              <>
                <Sec title={t('f74_security')} testid="f74-security">
                  <ul className="c11-list" data-testid="f74-sec-list">{sec.map((s: any) => <li key={s.id} data-testid={'f74-sec-' + s.id} data-ok={s.ok}><Chip kind={s.ok ? 'good' : 'warn'}>{s.ok ? t('f74_ok') : t('f74_check')}</Chip> {s.text}</li>)}</ul>
                </Sec>
                <Sec title={t('f74_exportenc')} testid="f74-exportenc" key={passRev}>
                  <div className="c11-note">{t('f74_exportenc_note')}</div>
                  <Row><Chip kind={XC.hasPassphrase() ? 'good' : 'na'} testid="f74-pass-status">{XC.hasPassphrase() ? t('f74_pass_state_set') : t('f74_pass_state_none')}</Chip>
                    <Lab label={t('f74_pass')}><input type="password" autoComplete="new-password" value={passIn} onChange={(e: any) => setPassIn(e.target.value)} style={{ width: 220 }} data-testid="f74-pass" /></Lab>
                    <Btn kind="primary" onClick={setPass} disabled={!passIn} testid="f74-pass-set">{t('f74_pass_do_set')}</Btn><Btn onClick={clearPass} disabled={!XC.hasPassphrase()} testid="f74-pass-clear">{t('f74_pass_do_clear')}</Btn></Row>
                  <Row><Btn onClick={encAudit} disabled={!XC.hasPassphrase()} testid="f74-pass-export">{t('f74_pass_export')}</Btn>
                    <label className="c11-lab"><span>{t('f74_pass_verify')}</span><input type="file" accept=".json" onChange={(e: any) => { verifyEnc(e.target.files && e.target.files[0]); e.target.value = ''; }} data-testid="f74-pass-verify" /></label></Row>
                  {passMsg ? <Chip kind={passMsg.ok ? 'good' : 'bad'} testid="f74-pass-msg">{passMsg.text}</Chip> : null}
                </Sec>
                <Sec title={t('f74_transport')} testid="f74-transport">
                  <ul className="c11-list">
                    <li data-testid="f74-tr-token"><Chip kind="good">{t('f74_ok')}</Chip> {(TOKEN_RULES as any)[3]}</li>
                    <li data-testid="f74-tr-local"><Chip kind={/^(localhost|127\.|\[::1\])/.test(location.hostname) ? 'good' : 'info'}>{/^(localhost|127\.|\[::1\])/.test(location.hostname) ? t('f74_local') : t('f74_remote')}</Chip> {t('f74_tr_local')}</li>
                    <li data-testid="f74-tr-tls"><Chip kind={location.protocol === 'https:' ? 'good' : 'warn'}>{location.protocol === 'https:' ? 'TLS' : t('f74_no_tls')}</Chip> {t('f74_tr_tls')}</li>
                    <li data-testid="f74-tr-enc"><Chip kind={XC.hasPassphrase() ? 'good' : 'na'}>{XC.hasPassphrase() ? t('f74_pass_state_set') : t('f74_open')}</Chip> {t('f74_tr_enc')}</li>
                  </ul>
                </Sec>
              </>) : null}

            {tab === 'chat' ? (
              <Sec title={t('f74_chat')} testid="f74-chat">
                <Row><Check checked={org.chat.enabled} onChange={(v: any) => save(AC.setChat(org, v, actorId), t('f74_l_chat'))} label={t('f74_chat_on')} testid="f74-chat-on" /><span className="c11-note">{t('f74_chat_note')}</span></Row>
                {org.chat.enabled ? (
                  <>
                    <Row><Lab label={t('f74_scope')}><select value={chatScope} onChange={(e: any) => setChatScope(e.target.value)} data-testid="f74-chat-scope">{['activity', 'node', 'project'].map((x: any) => <option key={x} value={x}>{t('f74_scope_' + x)}</option>)}</select></Lab>
                      {chatScope === 'activity' ? <Lab label={t('f74_activity')}><select value={chatActId} onChange={(e: any) => setChatAct(e.target.value)} data-testid="f74-chat-act">{acts.map((a: any) => <option key={a.id} value={a.id}>{a.id} {a.name} ({a.wbs})</option>)}</select></Lab> : null}
                      {chatScope === 'node' ? <Lab label={t('f74_node')}><select value={chatNode || nodes[0] || ''} onChange={(e: any) => setChatNode(e.target.value)} data-testid="f74-chat-node">{nodes.map((n: any) => <option key={n} value={n}>{n}</option>)}</select></Lab> : null}
                      <Lab label={t('f74_message')}><input type="text" value={chatText} onChange={(e: any) => setChatText(e.target.value)} style={{ width: 320 }} data-testid="f74-chat-text" /></Lab>
                      <Lab label={api.t('ws.hwd.ch_image')}><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e: any) => { pickImage(e.target.files && e.target.files[0]); e.target.value = ''; }} data-testid="f74-chat-image" /></Lab>
                      {chatImg ? <><img src={chatImg} alt="" style={{ maxHeight: 48 }} data-testid="f74-chat-image-preview" /><Btn onClick={() => setChatImg('')} testid="f74-chat-image-clear">{api.t('ws.hwd.ch_image_clear')}</Btn></> : null}
                      <Btn kind="primary" onClick={post} disabled={!chatText.trim()} testid="f74-chat-post">{t('f74_post')}</Btn></Row>
                    {AC.visibleThreads(org, actorId).map((th: any) => (
                      <div key={th.id} className="c11-kpi" style={{ margin: '6px 0' }} data-testid={'f74-thread-' + th.id}><b style={{ fontSize: 13 }}>{th.scope === 'project' ? t('f74_scope_project') : th.scope === 'node' ? th.node : th.activityId} <span className="c11-note">{th.scope === 'activity' || !th.scope ? th.node : t('f74_scope_' + th.scope)}</span></b>
                        {th.messages.map((m: any, i: any) => <div key={i} data-testid={'f74-thread-' + th.id + '-msg-' + i}><b>{(org.users.find((u: any) => u.id === m.user) || {}).name || m.user}</b> <span className="c11-note">{m.at.slice(0, 16).replace('T', ' ')}</span><div>{m.text}</div>{m.image && AC.imageOk(m.image) ? <img src={m.image} alt="" style={{ maxWidth: 240, maxHeight: 180 }} data-testid={'f74-thread-' + th.id + '-img-' + i} /> : null}</div>)}</div>))}
                    {!AC.visibleThreads(org, actorId).length ? <div className="c11-note" data-testid="f74-no-threads">{t('f74_no_threads')}</div> : null}
                  </>) : <div className="c11-note" data-testid="f74-chat-off">{t('f74_chat_off')}</div>}
              </Sec>) : null}

            {tab === 'audit' ? (
              <Sec title={t('f74_audit')} testid="f74-audit" right={<Btn onClick={() => download(api, 'audit.csv', AC.auditCsv(org), 'text/csv')} testid="f74-audit-csv">{t('f74_csv')}</Btn>}>
                <table className="c11-tbl" data-testid="f74-audit-table"><thead><tr><th>{t('f74_c_when')}</th><th>{t('f74_c_by')}</th><th>{t('f74_c_action')}</th><th>{t('f74_c_target')}</th><th>{t('f74_c_detail')}</th></tr></thead>
                  <tbody>{[...org.audit].reverse().map((r: any, i: any) => <tr key={i} data-testid={'f74-audit-' + i} data-action={r.action}><td className="c11-mono">{r.at.slice(0, 16).replace('T', ' ')}</td><td>{r.user}</td><td>{r.action}</td><td>{r.target}</td><td>{r.detail}</td></tr>)}</tbody></table>
              </Sec>) : null}

            {tab === 'commands' ? (
              <Sec title={t('f74_commands')} testid="f74-commands">
                <div className="c11-note">{t('f74_cmd_note')}</div>
                <table className="c11-tbl" data-testid="f74-cmd-table"><tbody>{gated.map((g: any) => (
                  <tr key={g.name} data-testid={'f74-cmdrow-' + g.name}><td><Btn disabled title={t('f74_why_' + g.name.toLowerCase())} testid={'f74-cmd-' + g.name}>{g.label}</Btn></td><td className="c11-mono">{g.name}</td><td><Chip kind="na">{g.status}</Chip></td><td className="c11-note">{t('f74_why_' + g.name.toLowerCase())}</td></tr>))}</tbody></table>
              </Sec>) : null}
          </div>
        </>)}
      {ctxMenu}
    </div>
  );
}
