// F150 Trace (XLG-233, design board 10): props.cmd 'precedents' | 'dependents', props.cell 'Sheet!A1' (from F149). The Solvarium side of
// Excel's Trace precedents / dependents, which stop at INDIRECT and the merged bar: precedents = every step evaluating the milestone cell reads,
// in Excel's Evaluate Formula order (io/xlsxNtp.js traceNtp: name, merged range and its column, address text, Gantt cell, other cells), the
// names Solvarium rewrote marked as moved; dependents = the formula cells that read it, directly or through another dependent (ntpDependents).
import React, { useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { Btn as RawBtn } from './c08kit.tsx';
import { useLinked, useFacts, gate, useView, Tabs as RawTabs, val } from './xlgbookkit.tsx';
import { stepKind } from '../logic/xlgBook.ts';
import { traceNtp, ntpDependents } from '../../io/xlsxNtp.ts';

const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Tabs = RawTabs as unknown as (props: Record<string, unknown>) => ReactElement | null;

const VIEWS = ['precedents', 'dependents'];

interface NtpCell {
  sheet: string;
  ref: string;
  label?: string;
}

interface TraceStep {
  k: string;
  depth: number;
  ref?: string;
  f?: string;
  value?: unknown;
}

interface TraceDependent {
  ref: string;
  f: string;
  value: unknown;
  how?: string;
  through?: string;
}

interface TraceFacts {
  now: {
    ntp: NtpCell[];
    inputs: Array<{ sheet: string; [key: string]: unknown }>;
    fmt: Map<string, string>;
  };
  diff: {
    names: Array<{ name: string; status: string; before?: string }>;
  };
}

export interface F150WindowProps {
  api: { open: (id: string, props?: Record<string, unknown>) => void; [key: string]: unknown };
  props?: { cmd?: string; cell?: string };
}

export default function F150Window({ api, props }: F150WindowProps) {
  const L = useLinked(api) as { t: (key: string, vars?: Record<string, unknown>) => string };
  const t = L.t;
  const F = useFacts(L) as TraceFacts | null;
  const [view, setView] = useView(props, VIEWS) as [string, (v: string) => void];
  const [cell, setCell] = useState<string | null>(props && props.cell ? props.cell : null);
  const g = (gate as (a: unknown, l: unknown, id: string, need: boolean, f: unknown) => ReactElement | null)(api, L, 'F150', true, F);
  if (g || !F) return g;
  const cells = F.now.ntp;
  if (!cells.length) return <div className="c4" data-testid="f150" data-help="F150" role="status" style={{ padding: 16 }}>{t('ws.xlgbook.no_ntp')}</div>;
  const cur = cells.find((c) => c.sheet + '!' + c.ref === cell) || cells[0];
  const input = F.now.inputs.find((i) => i.sheet === cur.sheet) || {};
  const moved = new Map(F.diff.names.filter((n) => n.status === 'follows').map((n) => [n.name.toLowerCase(), n]));
  const tr = traceNtp({ ...input, ref: cur.ref }) as { f: string; value: unknown; how: string; steps: TraceStep[] };
  const kindOf = (ref: string) => F.now.fmt.get(cur.sheet + '!' + ref);
  const deps = (view === 'dependents' ? (ntpDependents({ ...input, ref: cur.ref }) as { dependents: TraceDependent[] }).dependents : []);
  return (
    <div className="c4" data-testid="f150" data-help="F150">
      <Tabs t={t} views={VIEWS} view={view} setView={setView} testid="f150" />
      <div className="c4-body">
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>{t('ws.xlgbook.cell')}
          <select value={cur.sheet + '!' + cur.ref} onChange={(e: ChangeEvent<HTMLSelectElement>) => setCell(e.target.value)} data-testid="f150-cell">
            {cells.map((c) => <option key={c.sheet + c.ref} value={c.sheet + '!' + c.ref}>{c.sheet}!{c.ref}{c.label ? ' ' + c.label : ''}</option>)}
          </select>
        </label>
        <div data-testid="f150-head" style={{ display: 'grid', gap: 2 }}>
          <span className="c4-mono" style={{ wordBreak: 'break-all' }}>={tr.f}</span>
          <b role="status">{t('ws.xlgbook.result_is', { value: val(tr.value, kindOf(cur.ref)) })} · {t('ws.xlgbook.how_' + tr.how)}</b>
        </div>
        {view === 'precedents' ? (
          <table className="c4-tbl" data-testid="f150-steps">
            <thead><tr><th className="n">#</th><th>{t('ws.xlgbook.step')}</th><th>{t('ws.xlgbook.result')}</th></tr></thead>
            <tbody>{tr.steps.map((s, i) => {
              const m = s.k === 'name' && moved.get(String(s.f).toLowerCase());
              return (
                <tr key={i} data-testid="f150-step" data-kind={s.k}>
                  <td className="n">{i + 1}</td>
                  <td style={{ paddingLeft: 6 + s.depth * 14 }}>{t('ws.xlgbook.tk_' + s.k, { ref: s.ref || '-', f: s.f || '-', value: val(s.value, stepKind(F.now, cur.sheet, s)) })}
                    {m ? <> <span className="c4-tag" data-testid="f150-moved">{t('ws.xlgbook.name_moved', { was: m.before })}</span></> : null}</td>
                  <td className="c4-mono">{s.k === 'name' ? s.ref || '#NAME?' : s.k === 'merge' ? (s.f || '-') + ' -> ' + s.value : val(s.value, stepKind(F.now, cur.sheet, s))}</td>
                </tr>
              );
            })}</tbody>
          </table>
        ) : (
          <div data-testid="f150-deps" style={{ display: 'grid', gap: 4 }}>
            {deps.length ? deps.map((d) => (
              <div key={d.ref} data-testid="f150-dep" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', borderBottom: '1px solid var(--line)', padding: '2px 0' }}>
                <Btn onClick={() => { setCell(cur.sheet + '!' + d.ref); }} data-testid={'f150-dep-' + d.ref}>{cur.sheet}!{d.ref}</Btn>
                <span className="c4-mono">={d.f}</span><b>{val(d.value, kindOf(d.ref))}</b>
                <span className="c4-muted">{d.how === 'via' ? t('ws.xlgbook.dep_via', { ref: d.through }) : d.through ? t('ws.xlgbook.dep_name', { name: d.through }) : t('ws.xlgbook.dep_direct')}</span>
              </div>
            )) : <span className="c4-muted" role="status">{t('ws.xlgbook.no_deps')}</span>}
          </div>
        )}
        <span className="c4-muted">{t('ws.xlgbook.trace_note')}</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn onClick={() => api.open('F148', { cmd: 'map' })} data-testid="f150-names">{t('ws.xlgbook.open_names')}</Btn>
          <Btn onClick={() => api.open('F149', { cmd: 'ntp' })} data-testid="f150-ntp">{t('ws.xlgbook.open_ntp')}</Btn>
        </div>
      </div>
    </div>
  );
}
