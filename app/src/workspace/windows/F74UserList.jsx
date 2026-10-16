// F74 · Users list: the Table menu of the Spider User list document. "Add users from Global list" and "Add selected users to Global list" (logic/userList.js).
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as AC from '../logic/access.js';
import * as UL from '../logic/userList.js';
import { Btn, Sec, Row, Check } from './c11kit.jsx';

const t = (k, p) => tr('ws.e4.' + k, p);
export default function F74UserList({ org, save, actorId, isAdm }) {
  const [glob, setGlob] = React.useState(UL.load), [mine, setMine] = React.useState({}), [theirs, setTheirs] = React.useState({});
  const keyOf = (u) => (u.email || u.name).toLowerCase();
  const pickedMine = org.users.filter(u => mine[u.id]), pickedGlob = glob.filter(u => theirs[keyOf(u)]);
  const toGlobal = () => { const r = UL.toGlobal(glob, pickedMine); UL.save(r.list); setGlob(r.list); setMine({}); };
  const fromGlobal = () => { if (save(UL.fromGlobal(org, pickedGlob, actorId, AC.ROLES), t('ul_added', { n: pickedGlob.length }))) setTheirs({}); };
  return (
    <Sec title={t('ul_title')} testid="f74-userlist">
      <div className="c11-note">{t('ul_note')}</div>
      <Row>{org.users.map(u => <Check key={u.id} checked={!!mine[u.id]} onChange={v => setMine({ ...mine, [u.id]: v })} label={u.name} testid={'f74-ul-mine-' + u.id} />)}</Row>
      <Row><Btn onClick={toGlobal} disabled={!pickedMine.length} testid="f74-ul-to-global">{t('ul_to_global')}</Btn></Row>
      <Row>{glob.length ? glob.map(u => <Check key={keyOf(u)} checked={!!theirs[keyOf(u)]} onChange={v => setTheirs({ ...theirs, [keyOf(u)]: v })} label={u.name + (u.email ? ' <' + u.email + '>' : '')} testid={'f74-ul-glob-' + keyOf(u)} />) : <span className="c11-note" data-testid="f74-ul-empty">{t('ul_empty')}</span>}</Row>
      <Row><Btn onClick={fromGlobal} disabled={!isAdm || !pickedGlob.length} testid="f74-ul-from-global">{t('ul_from_global')}</Btn></Row>
    </Sec>
  );
}
