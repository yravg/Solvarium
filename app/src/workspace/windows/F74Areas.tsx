// F74 tabs for the areas (F74 area: areas, areasParams, per-node grants) (the Distribution tab moved to F74Distribute.jsx, E-06). Logic: logic/access.js. Strings: i18n/ws/grp002.js.
import React, { useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import * as AC from '../logic/access.js';
import { Chip as RawChip, Btn as RawBtn, Sec as RawSec, Row as RawRow, Lab as RawLab } from './c11kit.jsx';

type JsxComp = (props: Record<string, unknown>) => ReactElement | null;
const Chip = RawChip as unknown as JsxComp;
const Btn = RawBtn as unknown as JsxComp;
const Sec = RawSec as unknown as JsxComp;
const Row = RawRow as unknown as JsxComp;
const Lab = RawLab as unknown as JsxComp;

export type TranslateFn = (key: string, params?: Record<string, unknown>) => string;

export const nodeName = (n: string, t: TranslateFn): string =>
  n === '' ? t('ws.grp002.no_node') : n === '*' ? t('ws.grp002.all_nodes') : n;

interface AreaReportRow {
  code: string;
  name: string;
  conds: Array<{ field: string; cond: string; bound: unknown }>;
  unknown: string[];
  activities: number;
  nodes: string[];
  users: Array<{ name: string; sees: number }>;
}

interface NodeGrantRow {
  node: string;
  grants: Array<{ user: string; group: string; level: string }>;
}

export interface AreasProps {
  org: { users: Array<{ id: string; name: string }>; [key: string]: unknown };
  project: unknown;
  actorId: string;
  save: (res: unknown, label: string) => boolean;
  isAdm: boolean;
  t: TranslateFn;
}

export function Areas({ org, project, actorId, save, isAdm, t }: AreasProps) {
  const [f, setF] = useState({ code: '', name: '', field: 'dur', cond: '>=', bound: '' });
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const rep = AC.areaReport(org, project) as AreaReportRow[];
  const grants = AC.nodeGrants(org) as NodeGrantRow[];
  const nameOf = (id: string) => (org.users.find((u) => u.id === id) || { name: id }).name;
  const add = () => {
    if (save(AC.setArea(org, { code: f.code, name: f.name, conds: f.field ? [{ field: f.field, cond: f.cond, bound: f.bound }] : [] }, actorId), t('ws.grp002.l_area'))) {
      setF({ ...f, code: '', name: '', bound: '' });
    }
  };
  return (
    <>
      <Sec title={t('ws.grp002.areas')} testid="f74-areas">
        <div className="c11-note">{t('ws.grp002.areas_note')}</div>
        {rep.length ? (
          <table className="c11-tbl" data-testid="f74-area-table">
            <thead>
              <tr>
                <th>{t('ws.grp002.c_code')}</th>
                <th>{t('ws.grp002.c_name')}</th>
                <th>{t('ws.grp002.c_conds')}</th>
                <th>{t('ws.grp002.c_acts')}</th>
                <th>{t('ws.grp002.c_nodes')}</th>
                <th>{t('ws.grp002.c_sees')}</th>
                <th aria-label={tr('ws.au.col_actions')} />
              </tr>
            </thead>
            <tbody>
              {rep.map((r) => (
                <tr key={r.code} data-testid={'f74-area-' + r.code}>
                  <td className="c11-mono">{r.code}</td>
                  <td>{r.name}</td>
                  <td>
                    {r.conds.map((c, i) => <div key={i} className="c11-mono">{c.field} {c.cond} {String(c.bound)}</div>)}
                    {r.unknown.length ? <Chip kind="warn" testid={'f74-area-unk-' + r.code}>{t('ws.grp002.unknown', { f: r.unknown.join(', ') })}</Chip> : null}
                  </td>
                  <td data-testid={'f74-area-n-' + r.code}>{r.activities}</td>
                  <td>{r.nodes.map((n) => nodeName(n, t)).join(', ') || '-'}</td>
                  <td>{r.users.filter((u) => u.sees > 0).map((u) => u.name + ' (' + u.sees + ')').join(', ') || '-'}</td>
                  <td><Btn onClick={() => save(AC.removeArea(org, r.code, actorId), t('ws.grp002.l_area_rm'))} disabled={!isAdm} testid={'f74-area-rm-' + r.code}>{t('ws.grp002.remove')}</Btn></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="c11-note" data-testid="f74-area-none">{t('ws.grp002.no_areas')}</div>}
        <Row>
          <Lab label={t('ws.grp002.c_code')}><input type="text" value={f.code} onChange={set('code')} style={{ width: 80 }} disabled={!isAdm} data-testid="f74-area-code" /></Lab>
          <Lab label={t('ws.grp002.c_name')}><input type="text" value={f.name} onChange={set('name')} style={{ width: 130 }} disabled={!isAdm} data-testid="f74-area-name" /></Lab>
          <Lab label={t('ws.grp002.field')}><input type="text" value={f.field} onChange={set('field')} style={{ width: 90 }} disabled={!isAdm} data-testid="f74-area-field" /></Lab>
          <Lab label={t('ws.grp002.cond')}><select value={f.cond} onChange={set('cond')} disabled={!isAdm} data-testid="f74-area-cond">{(AC.AREA_CONDS as string[]).map((c) => <option key={c} value={c}>{c}</option>)}</select></Lab>
          <Lab label={t('ws.grp002.bound')}><input type="text" value={f.bound} onChange={set('bound')} style={{ width: 90 }} disabled={!isAdm} data-testid="f74-area-bound" /></Lab>
          <Btn kind="primary" onClick={add} disabled={!isAdm} testid="f74-area-add">{t('ws.grp002.add')}</Btn>
        </Row>
      </Sec>
      <Sec title={t('ws.grp002.grants')} testid="f74-nodegrants">
        <div className="c11-note">{t('ws.grp002.grants_note')}</div>
        {grants.length ? (
          <table className="c11-tbl" data-testid="f74-grant-table">
            <thead><tr><th>{t('ws.grp002.c_node')}</th><th>{t('ws.grp002.c_grants')}</th></tr></thead>
            <tbody>
              {grants.map((g) => (
                <tr key={g.node} data-testid={'f74-grant-' + g.node}>
                  <td>{nodeName(g.node, t)}</td>
                  <td>{g.grants.map((x, i) => <div key={i}>{nameOf(x.user)}: {x.group === '*' ? t('ws.grp002.all_groups') : x.group} = {x.level}</div>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="c11-note" data-testid="f74-grant-none">{t('ws.grp002.no_grants')}</div>}
      </Sec>
    </>
  );
}
