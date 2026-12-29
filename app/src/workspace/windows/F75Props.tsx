// Wave D / portfolio windows inside F75: Portfolio properties, Add project from file, Multi-project and Project-in-portfolio properties (tab 'props'),
// Resource assignments to projects (tab 'resources') and the Projects Hierarchy as a tree diagram (tab 'diagram'). Logic and its tests: logic/portfolioProps.js.
import React, { useState } from 'react';
import type { ChangeEvent, CSSProperties } from 'react';
import { Btn, Sec, Row, Chip, Lab, download } from './c11kit.tsx';
import type { C11Api } from './c11kit.tsx';
import * as PP from '../logic/portfolioProps.js';
import { readSchedule } from '../../io/readSchedule.js';

const inp: CSSProperties = { fontSize: 12, padding: '2px 4px' };

interface PortfolioMember {
  id: string;
  name: string;
  [k: string]: unknown;
}

interface PortfolioProg {
  members: PortfolioMember[];
  [k: string]: unknown;
}

interface StorageRef {
  kind: string;
  ref: string;
}

interface MemberPropsData {
  type: string;
  code: string;
  color: string;
  shortName: string;
  calendar: string;
  asap: string;
  alap: string;
  manager: string;
  responsible: string;
  storage: StorageRef;
  [k: string]: unknown;
}

export interface PortfolioPropsComponentProps {
  api: C11Api;
  E: { buildFromSMText: (text: string, name: string) => unknown; [k: string]: unknown };
  prog: PortfolioProg;
  facts?: unknown;
  loader: unknown;
  save?: unknown;
  res: (result: { ok: boolean; prog?: PortfolioProg; error?: string }, label?: string) => boolean;
  psel: string[];
  setPsel: (ids: string[]) => void;
  canEdit: boolean;
}

export function PortfolioProps({ api, E, prog, loader, res, psel, setPsel, canEdit }: PortfolioPropsComponentProps) {
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v);
  const pp = PP.portfolioProps(prog) as Record<string, unknown> & { storage: StorageRef };
  const [d, setD] = useState<Record<string, unknown> & { storage?: StorageRef }>({}); // the fields touched in the portfolio form
  const val = (k: string): string => String(k in d ? d[k] : pp[k] ?? '');
  const [md, setMd] = useState<Record<string, string>>({}); // the fields touched in the project form: only these are applied
  const one = psel.length === 1 ? (PP.memberProps(prog.members.find(m => m.id === psel[0])) as MemberPropsData) : null;
  const mval = (k: string): string => (k in md ? md[k] : one ? String(one[k] ?? '') : '');
  const mset = (k: string, v: string) => setMd(x => ({ ...x, [k]: v }));
  const toggle = (id: string) => setPsel(psel.includes(id) ? psel.filter(x => x !== id) : [...psel, id]);
  const applyProject = () => {
    const patch: Record<string, unknown> = { ...md };
    if (patch.type === '') delete patch.type;
    if ('storageKind' in patch || 'storageRef' in patch) {
      const cur = one ? one.storage : { kind: 'document', ref: '' };
      patch.storage = { kind: md.storageKind || cur.kind, ref: 'storageRef' in md ? md.storageRef : cur.ref };
      delete patch.storageKind; delete patch.storageRef;
    }
    if (res(PP.setMemberProps(prog, psel, patch), h('pf_l_props'))) setMd({});
  };
  const addFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const r = readSchedule(await f.arrayBuffer(), f.name) as { kind: string; text?: string; project?: unknown };
      const project = r.kind === 'SM' ? E.buildFromSMText(r.text || '', f.name) : r.project;
      res(PP.addProjectFromFile(E, prog, { name: f.name, project } as Parameters<typeof PP.addProjectFromFile>[2]), h('pf_l_file'));
    } catch (err) { res({ ok: false, error: f.name + ': ' + (err instanceof Error ? err.message : String(err)) }); }
  };
  const exportXer = () => {
    const m = prog.members.find(x => x.id === psel[0]);
    if (!m) return;
    try { download(api, m.id + '.xer', PP.memberXer(E, m, loader) as string, 'text/plain'); } catch (err) { res({ ok: false, error: err instanceof Error ? err.message : String(err) }); }
  };
  const remove = () => { if (res({ ok: true, prog: psel.reduce((p, id) => PP.removeMember(p, id) as PortfolioProg, prog) }, h('pf_l_remove'))) setPsel([]); };
  return (
    <>
      <Sec title={h('pf_portfolio')} testid="f75-pprops" right={<Chip kind="warn">{h('pf_labels_note')}</Chip>}>
        <Row>
          <Lab label={h('pf_code')}><input style={inp} value={val('code')} onChange={e => setD({ ...d, code: e.target.value })} data-testid="f75-pp-code" /></Lab>
          <Lab label={h('pf_version')}><input style={inp} value={val('version')} onChange={e => setD({ ...d, version: e.target.value })} data-testid="f75-pp-version" /></Lab>
          <Lab label={h('pf_storage')}><select style={inp} value={(d.storage || pp.storage).kind} onChange={e => setD({ ...d, storage: { ...(d.storage || pp.storage), kind: e.target.value } })} data-testid="f75-pp-storage">{(PP.STORAGE_KINDS as string[]).map(k => <option key={k} value={k}>{h('pf_st_' + k)}</option>)}</select></Lab>
          <Lab label={h('pf_ref')}><input style={inp} value={(d.storage || pp.storage).ref} onChange={e => setD({ ...d, storage: { ...(d.storage || pp.storage), ref: e.target.value } })} data-testid="f75-pp-ref" /></Lab>
          <Lab label={h('pf_rate')}><input type="number" style={{ ...inp, width: 64 }} value={val('rate')} onChange={e => setD({ ...d, rate: e.target.value })} data-testid="f75-pp-rate" /></Lab>
          <Lab label={h('pf_target')}><input type="date" style={inp} value={val('targetFinish')} onChange={e => setD({ ...d, targetFinish: e.target.value })} data-testid="f75-pp-target" /></Lab>
          <Lab label={h('pf_note')}><input style={inp} value={val('note')} onChange={e => setD({ ...d, note: e.target.value })} data-testid="f75-pp-note" /></Lab>
          <Btn kind="primary" disabled={!canEdit || !Object.keys(d).length} onClick={() => { if (res(PP.setPortfolioProps(prog, d), h('pf_l_pprops'))) setD({}); }} testid="f75-pp-apply">{h('pf_apply')}</Btn>
        </Row>
        <div className="c11-note">{h('pf_rate_note')}</div>
      </Sec>

      <Sec title={h('pf_file')} testid="f75-addfile">
        <Row><input type="file" accept=".xer,.xlsx,.xml,.json,.sm,.sprj,.csv" onChange={addFile} disabled={!canEdit} aria-label={h('pf_file')} data-testid="f75-file-input" /></Row>
        <div className="c11-note">{h('pf_file_note')}</div>
      </Sec>

      <Sec title={h('pf_projects')} testid="f75-mprops">
        <table className="c11-tbl" data-testid="f75-mprops-table"><thead><tr><th aria-label={h('pf_choose')} /><th>{h('pf_c_project')}</th><th>{h('pf_type')}</th><th>{h('pf_short')}</th><th>{h('pf_asap')}</th><th>{h('pf_alap')}</th><th>{h('pf_manager')}</th><th>{h('pf_responsible')}</th></tr></thead>
          <tbody>{prog.members.map(m => { const p = PP.memberProps(m) as MemberPropsData; return (
            <tr key={m.id} data-testid={'f75-mp-' + m.id} data-id={m.id} data-name={m.name}>
              <td><input type="checkbox" checked={psel.includes(m.id)} onChange={() => toggle(m.id)} aria-label={m.name} data-testid={'f75-mp-sel-' + m.id} /></td>
              <td>{m.name}</td><td>{h('pf_ty_' + p.type)}</td><td>{p.shortName || '-'}</td><td className="c11-mono">{p.asap || '-'}</td><td className="c11-mono">{p.alap || '-'}</td><td>{p.manager || '-'}</td><td>{p.responsible || '-'}</td></tr>); })}</tbody></table>
        <Row>
          <Btn onClick={() => setPsel(psel.length === prog.members.length ? [] : prog.members.map(m => m.id))} testid="f75-mp-all">{h('pf_select_all')}</Btn>
          <Chip kind="info" testid="f75-mp-count">{h(psel.length > 1 ? 'pf_multi' : 'pf_single', { n: psel.length })}</Chip>
        </Row>
        {psel.length ? (
          <>
            <Row>
              <Lab label={h('pf_type')}><select style={inp} value={mval('type')} onChange={e => mset('type', e.target.value)} data-testid="f75-mp-type"><option value="">{h('pf_unchanged')}</option>{(PP.PROJECT_TYPES as string[]).map(k => <option key={k} value={k}>{h('pf_ty_' + k)}</option>)}</select></Lab>
              <Lab label={h('pf_pcode')}><input style={{ ...inp, width: 100 }} disabled={psel.length > 1} value={mval('code')} onChange={e => mset('code', e.target.value)} data-testid="f75-mp-code" /></Lab>
              <Lab label={h('pf_color')}><input type="color" value={mval('color') || '#4f7f6a'} onChange={e => mset('color', e.target.value)} data-testid="f75-mp-color" /></Lab>
              <Lab label={h('pf_short')}><input style={{ ...inp, width: 100 }} maxLength={12} value={mval('shortName')} onChange={e => mset('shortName', e.target.value)} data-testid="f75-mp-short" /></Lab>
              <Lab label={h('pf_calendar')}><input style={inp} value={mval('calendar')} onChange={e => mset('calendar', e.target.value)} data-testid="f75-mp-cal" /></Lab>
              <Lab label={h('pf_asap')}><input type="date" style={inp} value={mval('asap')} onChange={e => mset('asap', e.target.value)} data-testid="f75-mp-asap" /></Lab>
              <Lab label={h('pf_alap')}><input type="date" style={inp} value={mval('alap')} onChange={e => mset('alap', e.target.value)} data-testid="f75-mp-alap" /></Lab>
            </Row>
            <Row>
              <Lab label={h('pf_manager')}><input style={inp} value={mval('manager')} onChange={e => mset('manager', e.target.value)} data-testid="f75-mp-manager" /></Lab>
              <Lab label={h('pf_responsible')}><input style={inp} value={mval('responsible')} onChange={e => mset('responsible', e.target.value)} data-testid="f75-mp-resp" /></Lab>
              <Lab label={h('pf_storage')}><select style={inp} value={'storageKind' in md ? md.storageKind : one ? one.storage.kind : ''} onChange={e => mset('storageKind', e.target.value)} data-testid="f75-mp-storage"><option value="">{h('pf_unchanged')}</option>{(PP.STORAGE_KINDS as string[]).map(k => <option key={k} value={k}>{h('pf_st_' + k)}</option>)}</select></Lab>
              <Lab label={h('pf_ref')}><input style={inp} value={'storageRef' in md ? md.storageRef : one ? one.storage.ref : ''} onChange={e => mset('storageRef', e.target.value)} data-testid="f75-mp-ref" /></Lab>
            </Row>
            <Row>
              <Btn kind="primary" disabled={!canEdit || !Object.keys(md).length} onClick={applyProject} testid="f75-mp-apply">{h('pf_apply')}</Btn>
              <Btn disabled={psel.length !== 1} onClick={exportXer} testid="f75-mp-xer">{h('pf_export_xer')}</Btn>
              <Btn disabled={!canEdit} onClick={remove} testid="f75-mp-remove">{h('pf_remove')}</Btn>
            </Row>
          </>) : null}
        <div className="c11-note">{h('pf_mprops_note')}</div>
      </Sec>
    </>
  );
}

interface ResourceAssignmentTable {
  failed: unknown[];
  members: PortfolioMember[];
  rows: {
    id: string;
    name: string;
    cap: number;
    total: number;
    peakSum: number;
    over: boolean;
    cells: Record<string, { peak: number; total: number; from?: string; to?: string }>;
  }[];
}

export function ResourceAssignments({ api, prog, facts }: { api: C11Api; prog: PortfolioProg; facts: unknown }) {
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v), t = PP.resourceAssignments(prog, facts) as ResourceAssignmentTable;
  return (
    <Sec title={h('pf_resources')} testid="f75-resassign" right={<Btn onClick={() => download(api, 'resource-assignments.csv', PP.resourceAssignmentsCsv(t) as string, 'text/csv')} testid="f75-ra-csv">{h('pf_csv')}</Btn>}>
      {t.failed.length ? <Chip kind="warn" testid="f75-ra-failed">{h('pf_ra_failed', { n: t.failed.length })}</Chip> : null}
      <table className="c11-tbl" data-testid="f75-ra-table"><thead><tr><th>{h('pf_c_resource')}</th><th>{h('pf_c_cap')}</th><th>{h('pf_c_unitdays')}</th><th>{h('pf_c_peaksum')}</th>{t.members.map(m => <th key={m.id}>{m.name}</th>)}</tr></thead>
        <tbody>{t.rows.map(r => (
          <tr key={r.id} data-testid={'f75-ra-' + r.id} data-over={r.over ? 1 : 0}><td>{r.name}</td><td>{r.cap}</td><td>{r.total}</td><td><Chip kind={r.over ? 'bad' : 'good'}>{r.peakSum}</Chip></td>
            {t.members.map(m => <td key={m.id} data-testid={'f75-ra-' + r.id + '-' + m.id}>{r.cells[m.id] ? <>{h('pf_ra_cell', { p: r.cells[m.id].peak, t: r.cells[m.id].total })}{r.cells[m.id].from ? <div className="c11-note">{h('pf_ra_dates', r.cells[m.id])}</div> : null}</> : '-'}</td>)}</tr>))}</tbody></table>
      <div className="c11-note">{h('pf_ra_note')}</div>
    </Sec>
  );
}

interface DiagramBox { id: string; kind: string; name: string; col: number; row: number; failed?: boolean; }
interface DiagramData { cols: number; rows: number; boxes: DiagramBox[]; edges: { from: string; to: string }[]; }

const BW = 150, BH = 26, GX = 40, GY = 14;
export function TreeDiagram({ api, prog, facts }: { api: C11Api; prog: PortfolioProg; facts?: Record<string, unknown> }) {
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v), d = PP.treeDiagram(prog, facts as Record<string, unknown> | undefined) as DiagramData;
  const at = new Map(d.boxes.map(b => [b.id, b])), px = (b: DiagramBox) => 8 + b.col * (BW + GX), py = (b: DiagramBox) => 8 + b.row * (BH + GY);
  return (
    <Sec title={h('pf_diagram')} testid="f75-diagram">
      {d.boxes.length ? (
        <div style={{ overflow: 'auto' }}>
          <svg width={d.cols * (BW + GX) + 16} height={Math.max(1, d.rows) * (BH + GY) + 16} role="img" aria-label={h('pf_diagram')} data-testid="f75-diagram-svg" style={{ fontSize: 11 }}>
            {d.edges.map((e, i) => { const a = at.get(e.from), b = at.get(e.to); if (!a || !b) return null; return <path key={i} d={'M' + (px(a) + BW) + ' ' + (py(a) + BH / 2) + ' H' + (px(a) + BW + GX / 2) + ' V' + (py(b) + BH / 2) + ' H' + px(b)} fill="none" stroke="#9AA39B" />; })}
            {d.boxes.map(b => (
              <g key={b.kind + b.id} data-testid={'f75-box-' + b.id} data-id={b.id} data-name={b.name} data-kind={b.kind}>
                <rect x={px(b)} y={py(b)} width={BW} height={BH} rx={4} fill={b.kind === 'node' ? '#E8F0E4' : '#fff'} stroke={b.failed ? '#B5432F' : '#171717'} />
                <text x={px(b) + 6} y={py(b) + 17} fontWeight={b.kind === 'node' ? 700 : 400}>{b.name.length > 22 ? b.name.slice(0, 21) + '…' : b.name}</text>
              </g>))}
          </svg>
        </div>) : <div className="c11-note">{h('pf_diagram_empty')}</div>}
      <div className="c11-note">{h('pf_diagram_note')}</div>
    </Sec>
  );
}
