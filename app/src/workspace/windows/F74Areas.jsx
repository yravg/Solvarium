// F74 tabs for the areas (F74 area: areas, areasParams, per-node grants) and for GRP-002 distribution / consolidation. Stored data and previews only:
// the app has no mail transport, so nothing is sent or merged here; "Record" stamps what you did yourself. Logic: logic/access.js. Strings: i18n/ws/grp002.js.
import React from 'react';
import * as AC from '../logic/access.js';
import { Chip, Btn, Sec, Row, Lab } from './c11kit.jsx';

const SKIP = { 'notify is off': 'skip_notify', 'no address out': 'skip_out', 'address out is not valid': 'skip_out_bad', 'no address in': 'skip_in', 'address in is not valid': 'skip_in_bad', 'no write right': 'skip_write' };
const nodeName = (n, t) => (n === '' ? t('ws.grp002.no_node') : n === '*' ? t('ws.grp002.all_nodes') : n);

export function Areas({ org, project, actorId, save, isAdm, t }) {
  const [f, setF] = React.useState({ code: '', name: '', field: 'dur', cond: '>=', bound: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const rep = AC.areaReport(org, project), grants = AC.nodeGrants(org), nameOf = (id) => (org.users.find(u => u.id === id) || { name: id }).name;
  const add = () => { if (save(AC.setArea(org, { code: f.code, name: f.name, conds: f.field ? [{ field: f.field, cond: f.cond, bound: f.bound }] : [] }, actorId), t('ws.grp002.l_area'))) setF({ ...f, code: '', name: '', bound: '' }); };
  return (
    <>
      <Sec title={t('ws.grp002.areas')} testid="f74-areas">
        <div className="c11-note">{t('ws.grp002.areas_note')}</div>
        {rep.length ? <table className="c11-tbl" data-testid="f74-area-table"><thead><tr><th>{t('ws.grp002.c_code')}</th><th>{t('ws.grp002.c_name')}</th><th>{t('ws.grp002.c_conds')}</th><th>{t('ws.grp002.c_acts')}</th><th>{t('ws.grp002.c_nodes')}</th><th>{t('ws.grp002.c_sees')}</th><th /></tr></thead>
          <tbody>{rep.map(r => (
            <tr key={r.code} data-testid={'f74-area-' + r.code}>
              <td className="c11-mono">{r.code}</td><td>{r.name}</td>
              <td>{r.conds.map((c, i) => <div key={i} className="c11-mono">{c.field} {c.cond} {String(c.bound)}</div>)}{r.unknown.length ? <Chip kind="warn" testid={'f74-area-unk-' + r.code}>{t('ws.grp002.unknown', { f: r.unknown.join(', ') })}</Chip> : null}</td>
              <td data-testid={'f74-area-n-' + r.code}>{r.activities}</td><td>{r.nodes.map(n => nodeName(n, t)).join(', ') || '-'}</td>
              <td>{r.users.filter(u => u.sees > 0).map(u => u.name + ' (' + u.sees + ')').join(', ') || '-'}</td>
              <td><Btn onClick={() => save(AC.removeArea(org, r.code, actorId), t('ws.grp002.l_area_rm'))} disabled={!isAdm} testid={'f74-area-rm-' + r.code}>{t('ws.grp002.remove')}</Btn></td></tr>))}</tbody></table>
          : <div className="c11-note" data-testid="f74-area-none">{t('ws.grp002.no_areas')}</div>}
        <Row><Lab label={t('ws.grp002.c_code')}><input type="text" value={f.code} onChange={set('code')} style={{ width: 80 }} disabled={!isAdm} data-testid="f74-area-code" /></Lab>
          <Lab label={t('ws.grp002.c_name')}><input type="text" value={f.name} onChange={set('name')} style={{ width: 130 }} disabled={!isAdm} data-testid="f74-area-name" /></Lab>
          <Lab label={t('ws.grp002.field')}><input type="text" value={f.field} onChange={set('field')} style={{ width: 90 }} disabled={!isAdm} data-testid="f74-area-field" /></Lab>
          <Lab label={t('ws.grp002.cond')}><select value={f.cond} onChange={set('cond')} disabled={!isAdm} data-testid="f74-area-cond">{AC.AREA_CONDS.map(c => <option key={c} value={c}>{c}</option>)}</select></Lab>
          <Lab label={t('ws.grp002.bound')}><input type="text" value={f.bound} onChange={set('bound')} style={{ width: 90 }} disabled={!isAdm} data-testid="f74-area-bound" /></Lab>
          <Btn kind="primary" onClick={add} disabled={!isAdm} testid="f74-area-add">{t('ws.grp002.add')}</Btn></Row>
      </Sec>
      <Sec title={t('ws.grp002.grants')} testid="f74-nodegrants">
        <div className="c11-note">{t('ws.grp002.grants_note')}</div>
        {grants.length ? <table className="c11-tbl" data-testid="f74-grant-table"><thead><tr><th>{t('ws.grp002.c_node')}</th><th>{t('ws.grp002.c_grants')}</th></tr></thead>
          <tbody>{grants.map(g => <tr key={g.node} data-testid={'f74-grant-' + g.node}><td>{nodeName(g.node, t)}</td><td>{g.grants.map((x, i) => <div key={i}>{nameOf(x.user)}: {x.group === '*' ? t('ws.grp002.all_groups') : x.group} = {x.level}</div>)}</td></tr>)}</tbody></table>
          : <div className="c11-note" data-testid="f74-grant-none">{t('ws.grp002.no_grants')}</div>}
      </Sec>
    </>);
}

export function Distribution({ org, project, actorId, save, isAdm, t }) {
  const dist = AC.distributionPreview(org, project), cons = AC.consolidationPreview(org, project);
  const [pick, setPick] = React.useState({ sent: null, received: null });
  const chosen = (kind, rows) => (pick[kind] || rows.filter(r => r.status === (kind === 'sent' ? 'send' : 'receive')).map(r => r.id));
  const toggle = (kind, rows, id) => { const cur = chosen(kind, rows); setPick({ ...pick, [kind]: cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id] }); };
  const record = (kind, rows) => { if (save(AC.recordDistribution(org, kind, chosen(kind, rows), project, actorId), t('ws.grp002.l_record_' + kind))) setPick({ ...pick, [kind]: null }); };
  const why = (r) => t('ws.grp002.' + (SKIP[r.reason] || 'skip_notify'));
  const addr = (a) => (isAdm ? a : '***');
  return (
    <>
      <Sec title={t('ws.grp002.dist')} testid="f74-dist">
        <div className="c11-note">{t('ws.grp002.dist_note')}</div>
        <table className="c11-tbl" data-testid="f74-dist-table"><thead><tr><th /><th>{t('ws.grp002.c_user')}</th><th>{t('ws.grp002.c_status')}</th><th>{t('ws.grp002.c_to')}</th><th>{t('ws.grp002.c_scope')}</th><th>{t('ws.grp002.c_nodes')}</th><th>{t('ws.grp002.c_acts')}</th><th>{t('ws.w66.c_sent')}</th></tr></thead>
          <tbody>{dist.map(r => (
            <tr key={r.id} data-testid={'f74-dist-' + r.id} data-status={r.status}>
              <td><input type="checkbox" checked={r.status === 'send' && chosen('sent', dist).includes(r.id)} disabled={r.status !== 'send'} onChange={() => toggle('sent', dist, r.id)} aria-label={r.name} data-testid={'f74-dist-pick-' + r.id} /></td>
              <td>{r.name}</td>
              <td>{r.status === 'send' ? <Chip kind="good">{t('ws.grp002.would_send')}</Chip> : <Chip kind="warn" testid={'f74-dist-why-' + r.id}>{why(r)}</Chip>}</td>
              <td className="c11-mono">{r.to ? addr(r.to) : '-'}</td>
              <td>{r.status === 'send' ? (r.scope === 'whole' ? <>{t('ws.grp002.whole')}{r.exposes ? <Chip kind="bad" testid={'f74-dist-exp-' + r.id}>{t('ws.grp002.exposes', { n: r.exposes })}</Chip> : null}</> : t('ws.grp002.part')) : '-'}</td>
              <td>{r.status === 'send' ? r.nodes.map(n => nodeName(n, t)).join(', ') : '-'}</td><td>{r.status === 'send' ? r.activities : '-'}</td><td className="c11-mono">{r.lastSent || '-'}</td></tr>))}</tbody></table>
        <Row><Btn kind="primary" onClick={() => record('sent', dist)} testid="f74-dist-record">{t('ws.grp002.record_sent')}</Btn></Row>
      </Sec>
      <Sec title={t('ws.grp002.cons')} testid="f74-cons">
        <div className="c11-note">{t('ws.grp002.cons_note')}</div>
        <table className="c11-tbl" data-testid="f74-cons-table"><thead><tr><th /><th>{t('ws.grp002.c_user')}</th><th>{t('ws.grp002.c_status')}</th><th>{t('ws.grp002.c_from')}</th><th>{t('ws.grp002.c_writes')}</th><th>{t('ws.w66.c_recv')}</th></tr></thead>
          <tbody>{cons.users.map(r => (
            <tr key={r.id} data-testid={'f74-cons-' + r.id} data-status={r.status}>
              <td><input type="checkbox" checked={r.status === 'receive' && chosen('received', cons.users).includes(r.id)} disabled={r.status !== 'receive'} onChange={() => toggle('received', cons.users, r.id)} aria-label={r.name} data-testid={'f74-cons-pick-' + r.id} /></td>
              <td>{r.name}</td>
              <td>{r.status === 'receive' ? <Chip kind="good">{t('ws.grp002.would_receive')}</Chip> : <Chip kind="warn" testid={'f74-cons-why-' + r.id}>{why(r)}</Chip>}</td>
              <td className="c11-mono">{r.from ? addr(r.from) : '-'}</td><td>{r.nodes.map(n => nodeName(n, t)).join(', ') || '-'}</td><td className="c11-mono">{r.lastReceived || '-'}</td></tr>))}</tbody></table>
        <h4>{t('ws.grp002.conflicts')}</h4>
        {cons.conflicts.length ? <ul className="c11-list" data-testid="f74-conflicts">{cons.conflicts.map(c => <li key={c.node} data-testid={'f74-conflict-' + c.node}><b>{nodeName(c.node, t)}</b>: {c.users.map(id => (org.users.find(u => u.id === id) || { name: id }).name).join(', ')}</li>)}</ul>
          : <div className="c11-note" data-testid="f74-conflict-none">{t('ws.grp002.no_conflicts')}</div>}
        <Row><Btn kind="primary" onClick={() => record('received', cons.users)} testid="f74-cons-record">{t('ws.grp002.record_received')}</Btn></Row>
      </Sec>
      <Sec title={t('ws.grp002.log')} testid="f74-dist-log">
        {(org.distributions || []).length ? <ul className="c11-list">{[...org.distributions].reverse().map((d, i) => <li key={i} data-testid={'f74-dist-log-' + i}><span className="c11-mono">{d.at.replace('T', ' ')}</span> {t('ws.grp002.log_' + d.kind, { n: d.users.length })}</li>)}</ul>
          : <div className="c11-note" data-testid="f74-dist-log-none">{t('ws.grp002.log_none')}</div>}
      </Sec>
    </>);
}
