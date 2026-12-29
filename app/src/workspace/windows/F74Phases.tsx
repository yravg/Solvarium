// F74 user properties, Phases page (help 616, 619-620): the phases a user manages and the Responsible button (first in the list = responsible).
import React, { useState } from 'react';
import type { ReactElement } from 'react';
import * as GW from '../logic/groupWork.js';
import { useRev, Btn as RawBtn, Sec as RawSec, Row as RawRow, Chip as RawChip, Lab as RawLab } from './c11kit.tsx';

type JsxComp = (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as JsxComp;
const Sec = RawSec as unknown as JsxComp;
const Row = RawRow as unknown as JsxComp;
const Chip = RawChip as unknown as JsxComp;
const Lab = RawLab as unknown as JsxComp;

export interface UserPhasesApi {
  t: (key: string, params?: Record<string, unknown>) => string;
  ext: (fid: string) => { prog?: { managers?: Record<string, string[]> }; [key: string]: unknown } | null | undefined;
  setExt: (fid: string, next: Record<string, unknown>, label?: string) => unknown;
}

export interface UserPhasesProps {
  api: UserPhasesApi;
  org: { users: Array<{ id: string; name: string }>; [key: string]: unknown };
  project: unknown;
  canEdit: boolean;
}

interface PhaseNode {
  node: string;
  level: number;
}

export default function UserPhases({ api, org, project, canEdit }: UserPhasesProps) {
  useRev(api);
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v);
  const ext = api.ext('F75') || {};
  const prog = ext.prog || null;
  const [uid, setUid] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const user = org.users.find((u) => u.id === uid) || org.users[0] || null;
  if (!user) return null;
  const phases = GW.nodesOf(project) as PhaseNode[];
  const put = (phase: string, ids: string[]) => {
    const r = GW.assignManagers(prog, org, phase, ids) as { ok: boolean; error?: string; prog?: unknown };
    if (!r.ok) return setMsg(r.error || '');
    setMsg(null);
    api.setExt('F75', { ...ext, prog: r.prog }, h('gw_l_mgr'));
  };
  const mine = (ph: string): string[] => ((prog && prog.managers) || {})[ph] || [];
  return (
    <Sec title={h('up_title')} testid="f74-userphases">
      <Row>
        <Lab label={h('up_user')}>
          <select value={user.id} onChange={(e) => setUid(e.target.value)} data-testid="f74-up-user">
            {org.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Lab>
      </Row>
      {!prog ? <div className="c11-note" data-testid="f74-up-noprog">{h('up_noprog')}</div> : (
        <table className="c11-tbl" data-testid="f74-up-table">
          <thead><tr><th /><th>{h('gw_phase')}</th><th>{h('gw_managers')}</th><th /></tr></thead>
          <tbody>
            {phases.map((p) => {
              const ids = mine(p.node);
              const on = ids.includes(user.id);
              const first = ids[0] === user.id;
              return (
                <tr key={p.node} data-testid={'f74-up-' + p.node}>
                  <td><input type="checkbox" aria-label={p.node} checked={on} disabled={!canEdit} onChange={(e) => put(p.node, e.target.checked ? [...ids, user.id] : ids.filter((i) => i !== user.id))} data-testid={'f74-up-tick-' + p.node} /></td>
                  <td style={{ paddingLeft: 6 + 14 * (p.level - 1) }}>{p.node.split(' / ').pop()}</td>
                  <td>{ids.map((i) => (org.users.find((u) => u.id === i) || { name: i }).name).join(', ') || '-'}</td>
                  <td>{first ? <Chip kind="good" testid={'f74-up-resp-' + p.node}>{h('up_responsible')}</Chip> : <Btn disabled={!canEdit || !on} onClick={() => put(p.node, [user.id, ...ids.filter((i) => i !== user.id)])} testid={'f74-up-make-' + p.node}>{h('up_make')}</Btn>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {msg ? <div className="c11-note" data-testid="f74-up-msg">{msg}</div> : null}
    </Sec>
  );
}
