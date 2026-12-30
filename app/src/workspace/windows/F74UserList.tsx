// F74 · Users list: the Table menu of the Spider User list document. "Add users from Global list" and "Add selected users to Global list" (logic/userList.js).
import React, { useState } from 'react';
import type { ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import * as AC from '../logic/access.ts';
import * as UL from '../logic/userList.ts';
import { Btn as RawBtn, Sec as RawSec, Row as RawRow, Check as RawCheck } from './c11kit.tsx';

type JsxComp = (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as JsxComp;
const Sec = RawSec as unknown as JsxComp;
const Row = RawRow as unknown as JsxComp;
const Check = RawCheck as unknown as JsxComp;

export interface F74User {
  id: string;
  name: string;
  email?: string;
}

export interface F74GlobalUser {
  name: string;
  email?: string;
}

export interface F74UserListProps {
  org: { users: F74User[]; [key: string]: unknown };
  save: (res: unknown, label: string) => boolean;
  actorId: string;
  isAdm: boolean;
}

const t = (k: string, p?: Record<string, unknown>): string => tr('ws.e4.' + k, p);

export default function F74UserList({ org, save, actorId, isAdm }: F74UserListProps) {
  const [glob, setGlob] = useState<F74GlobalUser[]>(() => UL.load() as F74GlobalUser[]);
  const [mine, setMine] = useState<Record<string, boolean>>({});
  const [theirs, setTheirs] = useState<Record<string, boolean>>({});
  const keyOf = (u: F74GlobalUser) => (u.email || u.name).toLowerCase();
  const pickedMine = org.users.filter((u) => mine[u.id]);
  const pickedGlob = glob.filter((u) => theirs[keyOf(u)]);
  const toGlobal = () => {
    const r = UL.toGlobal(glob, pickedMine) as { list: F74GlobalUser[] };
    UL.save(r.list);
    setGlob(r.list);
    setMine({});
  };
  const fromGlobal = () => {
    if (save(UL.fromGlobal(org, pickedGlob, actorId, AC.ROLES), t('ul_added', { n: pickedGlob.length }))) setTheirs({});
  };
  return (
    <Sec title={t('ul_title')} testid="f74-userlist">
      <div className="c11-note">{t('ul_note')}</div>
      <Row>{org.users.map((u) => <Check key={u.id} checked={!!mine[u.id]} onChange={(v: boolean) => setMine({ ...mine, [u.id]: v })} label={u.name} testid={'f74-ul-mine-' + u.id} />)}</Row>
      <Row><Btn onClick={toGlobal} disabled={!pickedMine.length} testid="f74-ul-to-global">{t('ul_to_global')}</Btn></Row>
      <Row>{glob.length ? glob.map((u) => <Check key={keyOf(u)} checked={!!theirs[keyOf(u)]} onChange={(v: boolean) => setTheirs({ ...theirs, [keyOf(u)]: v })} label={u.name + (u.email ? ' <' + u.email + '>' : '')} testid={'f74-ul-glob-' + keyOf(u)} />) : <span className="c11-note" data-testid="f74-ul-empty">{t('ul_empty')}</span>}</Row>
      <Row><Btn onClick={fromGlobal} disabled={!isAdm || !pickedGlob.length} testid="f74-ul-from-global">{t('ul_from_global')}</Btn></Row>
    </Sec>
  );
}
