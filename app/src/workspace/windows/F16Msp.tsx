// I-04 (IMP-002): the MS Project step of the F16 import wizard asks how a file task finds its open activity (Activity ID, MSP UID, name + WBS),
// whether the UID is stored in a field, and whether the WBS path becomes an activity code. A preview and the re-import summary show what happens before Import.
// The window owns the choices (mspMatch.js defaults); this card renders them. Nothing is written here.
import React, { useMemo, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import * as M from '../logic/mspMatch.js';
import { Chip, Btn, Sec, Check, Kpi, Callout } from './c07kit.tsx';
import { tipProps } from './c10kit.tsx';

export type MspMatchKey = 'id' | 'uid' | 'name';

export interface MspState {
  key: MspMatchKey;
  keepNames: boolean;
  uid: string;
  wbsOn: boolean;
  set: string;
  sep: string;
  levels: number;
}

export const MSP_DEFAULTS: MspState = { key: 'id', keepNames: false, uid: 'off', wbsOn: false, set: M.NEW_SET, sep: '.', levels: 0 };
/** the options mspMatch.applyMatch takes, from the card's choices */
export const mspOpts = (s: MspState) => ({ keepNames: s.keepNames, uid: { on: s.uid !== 'off', code: s.uid === 'off' ? M.UID_FIELD : s.uid }, wbs: { on: s.wbsOn, set: s.set, sep: s.sep, levels: s.levels } });
const WHY: Record<string, string> = { name: 'mm_why_name', id: 'mm_why_id', 'dup-file': 'mm_why_dup_file', 'dup-open': 'mm_why_dup_open' };
const KEY_LABEL: Record<MspMatchKey, string> = { id: 'mm_k_id', uid: 'mm_k_uid_short', name: 'mm_k_name' };

interface MatchRow {
  act: string;
  uid?: string | number;
  name: string;
  state: 'matched' | 'new' | string;
  reason?: string;
  target?: string;
  curName?: string;
}

interface MatchPlan {
  rows: MatchRow[];
  counts: { matched: number; new: number; absent: number; conflicts: number };
}

export interface F16MspAnalysis {
  name: string;
  counts: { activities: number };
  userData?: { uids?: Record<string, unknown> };
  uidCheck?: { missing: { id: string; name: string }[]; dups: { uid: string | number; names: string[] }[] };
  project: {
    activities: { id: string; [k: string]: unknown }[];
    resources?: unknown[];
    wbsNames?: Record<string, string>;
  };
}

export interface F16MspProps {
  api: {
    t: (k: string, v?: Record<string, unknown>) => string;
    project: () => {
      name?: string;
      ext?: {
        F49?: { fields?: { type: string; code: string; name?: string }[] };
        F16?: { codeTypes?: { name: string }[] };
      };
      [k: string]: unknown;
    };
  };
  A: F16MspAnalysis;
  st: MspState;
  setSt: Dispatch<SetStateAction<MspState>>;
  onImport: () => void;
  onCancel: () => void;
  importOff?: boolean;
  viewer?: boolean;
}

export default function F16Msp({ api, A, st, setSt, onImport, onCancel, importOff, viewer }: F16MspProps) {
  const t = (k: string, v?: Record<string, unknown>) => api.t('ws.imx.' + k, v), cur = api.project(), [more, setMore] = useState(false);
  const fileUids = (A.userData && A.userData.uids) || {}, haveOpen = Object.keys(M.openUids(cur)).length > 0;
  const set = (patch: Partial<MspState>) => setSt(s => ({ ...s, ...patch }));
  const plan = useMemo(() => M.matchPlan(cur, A.project, st.key, fileUids) as MatchPlan, [cur, A, st.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const depth = M.wbsDepth(A.project.activities) as number, byAct = useMemo(() => new Map(A.project.activities.map(a => [a.id, a])), [A]);
  const f49 = (cur.ext && cur.ext.F49 && cur.ext.F49.fields) || [], textFields = f49.filter(f => f.type === 'text' && f.code !== M.UID_FIELD);
  const codeSets = ((cur.ext && cur.ext.F16 && cur.ext.F16.codeTypes) || []).map(c => c.name).filter(n => n !== M.NEW_SET);
  const shown = plan.rows.slice(0, more ? 200 : 4), renumber = st.key !== 'id', nameRows = plan.rows.filter(r => r.reason === 'name');
  const radio = (k: MspMatchKey, sub: string, off?: boolean, why?: string) => (
    <label className={'c7-check' + (off ? ' off' : '')} title={off ? why : undefined}>
      <input type="radio" name="f16-mm-key" checked={st.key === k} disabled={off} onChange={() => set({ key: k })} data-testid={'mm-key-' + k} />
      <span>{t('mm_k_' + k)}{k === 'uid' ? <> <Chip kind="info" testid="mm-new-tag">{t('mm_new_tag')}</Chip></> : null}<small data-testid={off ? 'mm-no-uid' : undefined}>{off ? why : sub}</small></span>
    </label>);
  const uc = A.uidCheck || { missing: [], dups: [] }, dupBlock = st.key === 'uid' && uc.dups.length > 0, off = importOff || viewer || dupBlock;
  const quoted = (names: string[]) => names.map(n => '"' + n + '"').join(' ' + t('mm_and') + ' ');
  const codeLabel = (a: Record<string, unknown>) => { const c = M.wbsCode(a, st.levels, st.sep) as string, n = M.wbsPath(a, A.project.wbsNames, st.levels) as string[]; return n.length ? c + ' ' + n.join(' › ') : c; };
  const nRes = ((A.project.resources) || []).length, nAct = A.counts.activities;
  return (
    <div data-testid="f16-msp-card">
      <div className="imx-mm-head"><span className="imx-ell">{t('mm_head', { file: A.name, n: nAct, r: nRes, p: cur.name || '' })}</span><Chip kind="info" testid="mm-chip">{'i ' + t('mm_chip')}</Chip></div>
      <Sec title={'1 · ' + t('mm_h1')} testid="mm-s1">
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="sr" style={{ position: 'absolute', left: -9999 }}>{t('mm_legend')}</legend>
          {radio('id', t('mm_k_id_s'))}
          {radio('uid', t('mm_k_uid_s'), !haveOpen, t('mm_no_uid_now'))}
          {radio('name', t('mm_k_name_s'))}
        </fieldset>
        {uc.missing.length ? <Callout kind="info" testid="mm-uid-missing">{t('mm_uid_missing', { n: uc.missing.length, list: uc.missing.slice(0, 5).map(m => m.id + ' ' + m.name).join(', ') + (uc.missing.length > 5 ? ', ...' : '') })}</Callout> : null}
        {uc.dups.length ? <Callout kind="bad" testid="mm-uid-twice">{uc.dups.map(d => <div key={d.uid}>{t('mm_uid_twice', { uid: d.uid, names: quoted(d.names) })}</div>)}</Callout> : null}
        <div className="c7-row" style={{ paddingLeft: 22 }}>
          <label className="c7-lab">{t('mm_store')}
            <select value={st.uid} onChange={e => set({ uid: e.target.value })} data-testid="mm-uid-field" {...tipProps('ws.imx.tip_mm_store')}>
              <option value="off">{t('mm_store_off')}</option><option value={M.UID_FIELD}>{t('mm_store_new')}</option>
              {textFields.map(f => <option key={f.code} value={f.code}>{t('mm_store_old', { name: f.name || f.code })}</option>)}
            </select></label>
          <Chip kind="warn" testid="mm-field-assumed">{t('mm_field_assumed')}</Chip>
        </div>
      </Sec>
      <Sec title={'2 · ' + t('mm_h2')} testid="mm-s2">
        <Check checked={st.wbsOn} onChange={v => set({ wbsOn: v })} label={t('mm_wbs_on')} sub={t('mm_wbs_on_s')} testid="mm-wbs-on" />
        <div className="c7-row" style={{ paddingLeft: 22 }}>
          <label className="c7-lab">{t('mm_set')}
            <select value={st.set} onChange={e => set({ set: e.target.value })} disabled={!st.wbsOn} data-testid="mm-set" {...tipProps('ws.imx.tip_mm_set')}>
              <option value={M.NEW_SET}>{t('mm_set_new', { name: M.NEW_SET })}</option>
              {codeSets.map(n => <option key={n} value={n}>{t('mm_set_old', { name: n })}</option>)}
            </select></label>
          <label className="c7-lab">{t('mm_sep')}
            <input type="text" size={3} value={st.sep} onChange={e => set({ sep: e.target.value })} disabled={!st.wbsOn} data-testid="mm-sep" /></label>
          <label className="c7-lab">{t('mm_levels')}
            <select value={st.levels} onChange={e => set({ levels: +e.target.value })} disabled={!st.wbsOn || depth < 2} data-testid="mm-levels">
              <option value={0}>{t('mm_levels_all', { n: depth })}</option>
              {Array.from({ length: Math.max(0, depth - 1) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select></label>
        </div>
        <div className="imx-box c7-scroll"><div className="c4-muted imx-box-h">{t('mm_cap', { a: shown.length, b: plan.rows.length })}</div><table className="c7-tbl" data-testid="mm-preview">
          <thead><tr><th>{t('mm_c_uid')}</th><th>{t('mm_c_wbs')}</th><th>{t('mm_c_task')}</th><th>{t('mm_c_match')}</th><th>{t('mm_c_id')}</th><th>{t('mm_c_code')}</th></tr></thead>
          <tbody>{shown.map(r => (
            <tr key={r.act} data-testid={'mm-row-' + r.act}>
              <td className="c7-mono">{r.uid}</td><td className="c7-mono">{r.act}</td><td>{r.name}</td>
              <td>{r.state === 'matched' ? <Chip kind={r.reason ? 'warn' : 'good'}>{(r.reason ? '! ' : '✓ ') + t(KEY_LABEL[st.key]) + (st.key === 'uid' ? ' ' + r.uid : '') + (r.reason === 'name' ? ', ' + t('mm_renamed') : '')}</Chip>
                : <Chip kind={r.reason ? 'warn' : 'info'}>{(r.reason ? '! ' : 'i ') + t('mm_new_row') + (r.reason ? ': ' + t(WHY[r.reason]) : '')}</Chip>}</td>
              <td className="c7-mono">{renumber || r.state !== 'matched' ? r.target : r.act}{r.state !== 'matched' && renumber ? ' ' + t('mm_assigned') : ''}</td>
              <td className="c7-mono">{st.wbsOn ? codeLabel(byAct.get(r.act) || {}) : '-'}</td>
            </tr>))}</tbody>
        </table></div>
      </Sec>
      <Sec title={'3 · ' + t('mm_h3')} kind={plan.counts.conflicts ? 'warn' : ''} testid="mm-s3">
        <div className="c7-kpis imx-mm-tiles">
          <Kpi label={t('mm_matched', { key: t(KEY_LABEL[st.key]) })} value={plan.counts.matched} testid="mm-n-matched" />
          <Kpi label={t('mm_new')} value={plan.counts.new} testid="mm-n-new" />
          <Kpi label={t('mm_absent')} value={plan.counts.absent} sub={t('mm_absent_sub')} testid="mm-n-absent" />
          <Kpi label={t('mm_conflicts')} value={plan.counts.conflicts} testid="mm-n-conflicts" />
        </div>
        <div className="c7-note" data-testid="mm-absent-note">{renumber ? t('mm_absent_kept') : t('mm_absent_replaced')}</div>
        {nameRows.length ? (
          <div className="c7-note" data-testid="mm-name-conflict"><Chip kind="warn">{nameRows[0].uid ? 'UID ' + nameRows[0].uid : nameRows[0].act}</Chip> {t('mm_name_diff', { id: nameRows[0].target, name: nameRows[0].curName, n: nameRows.length })}
            <Check checked={st.keepNames} onChange={v => set({ keepNames: v })} label={t('mm_keep_names')} testid="mm-keep-names" /></div>) : null}
        {plan.rows.some(r => r.reason && r.reason !== 'name') ? <div className="c7-note" data-testid="mm-other-conflicts">{t('mm_other', { n: plan.rows.filter(r => r.reason && r.reason !== 'name').length })}</div> : null}
      </Sec>
      <div className="imx-foot3" data-testid="mm-foot">
        <div className="imx-acts">
          <Btn kind="primary" onClick={onImport} disabled={off} title={viewer ? t('mm_viewer') : dupBlock ? t('mm_uid_twice_off') : importOff ? t('mm_import_off') : undefined} data-testid="mm-import">{t('mm_import', { n: nAct })}</Btn>
          <Btn onClick={() => setMore(m => !m)} disabled={plan.rows.length <= 4} data-testid="mm-more" {...tipProps('ws.imx.tip_mm_more')}>{more ? t('mm_fewer') : t('mm_preview')}</Btn>
          <Btn onClick={onCancel} data-testid="mm-cancel">{t('cancel')}</Btn>
        </div>
        {viewer ? <Callout kind="warn lock" testid="mm-viewer"><Chip kind="warn">{api.t('ws.imx.assumed')}</Chip> {t('mm_viewer')}</Callout> : null}
      </div>
    </div>);
}
