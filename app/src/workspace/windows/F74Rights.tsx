// F74 Rights tab (Wave D): table rights, object rights, Document users. Logic: logic/access.js (tableRights / objectRights; rules only limit).
import React, { useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import * as AC from '../logic/access.ts';
import { Chip as RawChip, Btn as RawBtn, Sec as RawSec, Row as RawRow, Lab as RawLab } from './c11kit.tsx';

type JsxComp = (props: Record<string, unknown>) => ReactElement | null;
const Chip = RawChip as unknown as JsxComp;
const Btn = RawBtn as unknown as JsxComp;
const Sec = RawSec as unknown as JsxComp;
const Row = RawRow as unknown as JsxComp;
const Lab = RawLab as unknown as JsxComp;

interface TableRightRow {
  user: string;
  table: string;
  right: string;
}

interface ObjectRightRow {
  user: string;
  kind: string;
  id: string;
  level: string;
}

interface DocumentUserRow {
  id: string;
  name: string;
  role: string;
  groups: string[];
  tables: Record<string, string>;
  objects: number;
}

export interface RightsProps {
  api: { t: (key: string, params?: Record<string, unknown>) => string };
  org: {
    users: Array<{ id: string; name: string }>;
    groups?: Array<{ id: string; name: string }>;
    tableRights?: TableRightRow[];
    objectRights?: ObjectRightRow[];
    [key: string]: unknown;
  };
  actorId: string;
  save: (res: unknown, label: string) => boolean;
  isAdm: boolean;
}

const inp: CSSProperties = { fontFamily: 'inherit', fontSize: 'inherit', padding: '2px 6px' };

export default function Rights({ api, org, actorId, save, isAdm }: RightsProps) {
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v);
  const who: Array<[string, string]> = [
    ['*', h('ar_everyone')],
    ...org.users.map((u): [string, string] => [u.id, u.name]),
    ...(org.groups || []).map((g): [string, string] => [g.id, g.name]),
  ];
  const name = (id: string) => (who.find((w) => w[0] === id) || [id, id])[1];
  const [tf, setTf] = useState({ user: '*', table: '*', right: 'view' });
  const [of, setOf] = useState({ user: org.users[0] ? org.users[0].id : '*', kind: 'activity', id: '', level: 'read' });
  const sel = (v: string, set: (val: string) => void, opts: Array<[string, string]>, tid: string, label: string) => (
    <select style={inp} aria-label={label} value={v} onChange={(e) => set(e.target.value)} disabled={!isAdm} data-testid={tid}>
      {opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
  const acTables = AC.TABLES as string[];
  const tables: Array<[string, string]> = [['*', h('ar_all_tables')], ...acTables.map((x): [string, string] => [x, h('ar_t_' + x)])];
  const rights: Array<[string, string]> = (AC.TABLE_RIGHTS as string[]).map((x) => [x, h('ar_r_' + x)]);
  const users = AC.documentUsers(org) as DocumentUserRow[];
  const tableRights = org.tableRights || [];
  const objectRights = org.objectRights || [];
  return (
    <>
      <Sec title={h('ar_tables')} testid="f74-tablerights">
        <div className="c11-note">{h('ar_note')}</div>
        {tableRights.length ? (
          <table className="c11-tbl" data-testid="f74-tr-table">
            <thead><tr><th>{h('ar_user')}</th><th>{h('ar_table')}</th><th>{h('ar_right')}</th><th /></tr></thead>
            <tbody>
              {tableRights.map((r, i) => (
                <tr key={i} data-testid={'f74-tr-' + i}>
                  <td>{name(r.user)}</td>
                  <td>{(tables.find((x) => x[0] === r.table) || ['', r.table])[1]}</td>
                  <td>{h('ar_r_' + r.right)}</td>
                  <td><Btn disabled={!isAdm} onClick={() => save(AC.clearTableRight(org, r, actorId), h('ar_l_clear'))} testid={'f74-tr-rm-' + i}>{h('ar_remove')}</Btn></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="c11-note">{h('ar_none')}</div>}
        <Row>
          <Lab label={h('ar_user')}>{sel(tf.user, (v) => setTf({ ...tf, user: v }), who, 'f74-tr-user', h('ar_user'))}</Lab>
          <Lab label={h('ar_table')}>{sel(tf.table, (v) => setTf({ ...tf, table: v }), tables, 'f74-tr-tbl', h('ar_table'))}</Lab>
          <Lab label={h('ar_right')}>{sel(tf.right, (v) => setTf({ ...tf, right: v }), rights, 'f74-tr-right', h('ar_right'))}</Lab>
          <Btn kind="primary" disabled={!isAdm} onClick={() => save(AC.setTableRight(org, tf, actorId), h('ar_l_set'))} testid="f74-tr-set">{h('ar_set')}</Btn>
        </Row>
      </Sec>
      <Sec title={h('ar_objects')} testid="f74-or">
        {objectRights.length ? (
          <table className="c11-tbl" data-testid="f74-or-table">
            <thead><tr><th>{h('ar_user')}</th><th>{h('ar_kind')}</th><th>{h('ar_object')}</th><th>{h('ar_level')}</th><th /></tr></thead>
            <tbody>
              {objectRights.map((r, i) => (
                <tr key={i} data-testid={'f74-or-' + i}>
                  <td>{name(r.user)}</td>
                  <td>{h('ar_k_' + r.kind)}</td>
                  <td>{r.id}</td>
                  <td>{h('ar_lv_' + r.level)}</td>
                  <td><Btn disabled={!isAdm} onClick={() => save(AC.clearObjectRight(org, r, actorId), h('ar_l_oclear'))} testid={'f74-or-rm-' + i}>{h('ar_remove')}</Btn></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="c11-note">{h('ar_onone')}</div>}
        <Row>
          <Lab label={h('ar_user')}>{sel(of.user, (v) => setOf({ ...of, user: v }), who, 'f74-or-user', h('ar_user'))}</Lab>
          <Lab label={h('ar_kind')}>{sel(of.kind, (v) => setOf({ ...of, kind: v }), (AC.OBJECT_KINDS as string[]).map((k) => [k, h('ar_k_' + k)]), 'f74-or-kind', h('ar_kind'))}</Lab>
          <Lab label={h('ar_object')}><input style={{ ...inp, width: 110 }} value={of.id} onChange={(e) => setOf({ ...of, id: e.target.value })} disabled={!isAdm} data-testid="f74-or-id" /></Lab>
          <Lab label={h('ar_level')}>{sel(of.level, (v) => setOf({ ...of, level: v }), (AC.LEVELS as string[]).map((l) => [l, h('ar_lv_' + l)]), 'f74-or-level', h('ar_level'))}</Lab>
          <Btn kind="primary" disabled={!isAdm || !of.id.trim()} onClick={() => { if (save(AC.setObjectRight(org, of, actorId), h('ar_l_oset'))) setOf({ ...of, id: '' }); }} testid="f74-or-set">{h('ar_set')}</Btn>
        </Row>
        <div className="c11-note">{h('ar_o_note')}</div>
      </Sec>
      <Sec title={h('ar_docusers')} testid="f74-du">
        <table className="c11-tbl" data-testid="f74-du-table">
          <thead><tr><th>{h('ar_user')}</th><th>{h('ar_role')}</th><th>{h('ar_groups')}</th>{acTables.map((x) => <th key={x}>{h('ar_t_' + x)}</th>)}<th>{h('ar_objects_n')}</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} data-testid={'f74-du-' + u.id}>
                <td>{u.name}</td>
                <td>{u.role}</td>
                <td>{u.groups.join(', ') || '-'}</td>
                {acTables.map((x) => <td key={x}><Chip kind={u.tables[x] === 'full' ? 'good' : u.tables[x] === 'view' ? 'bad' : 'warn'}>{h('ar_r_' + u.tables[x])}</Chip></td>)}
                <td>{u.objects}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Sec>
    </>
  );
}
