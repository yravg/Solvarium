import { readDiveCycle } from '../../workspace/logic/diveCycle.ts';
import LiftCycle from './LiftCycle.tsx';
import { readLiftCycle } from '../../workspace/logic/liftCycle.ts';
import type { ChangeEvent, ReactNode } from 'react';
import React, { useState } from 'react';
import { Select } from '../../design/ui/index.jsx';
import { addDays, daysBetween } from '../../io/xlsxGantt.js';
import { describeEdit } from '../../workspace/logic/whatIfFile.js';
import { labels, pretty, signed } from './labels.ts';
import type { WhatIfEdit, WhatIfRow, WhatIfRun, WhatIfSource } from './Inspector.tsx';

export interface SavedWhatIfCase {
  name: string;
  edits: WhatIfEdit[];
  run: WhatIfRun;
  spare?: Record<string, string>;
  reviewed?: boolean;
}

function ResourceFilter({ run, value, onChange }: { run: WhatIfRun; value: string; onChange: (v: string) => void }) {
  const L = labels();
  return <Select aria-label={L.resource} value={value} onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}><option value="">{L.allRes}</option>
    {run.project.resources.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
  </Select>;
}

export interface ActivityGridProps {
  src: WhatIfSource;
  run: WhatIfRun;
  selected: string;
  pick: (id: string) => void;
  target: string;
  resource: string;
  filter: (res: string) => void;
}

export function ActivityGrid({ src, run, selected, pick, target, resource, filter }: ActivityGridProps) {
  const L = labels(), [query, search] = useState(''), [mode, set] = useState('all'), [count, more] = useState(180);
  const term = query.trim().toLowerCase(), names = new Map(run.project.resources.map(r => [r.id, r.name]));
  const rows = run.rows.filter(r => (!resource || r.a.req?.[resource]) && (mode === 'all' || (mode === 'changedOnly' ? r.moved : r.critical)) && [r.id, r.a.name, r.a.wbs, ...Object.keys(r.a.req || {}).map(id => names.get(id))].join(' ').toLowerCase().includes(term));
  const total = Math.max(src.base.res.makespan, run.res.makespan, 1) + 1;
  const pos = (f: WhatIfRun['res'], id: string) => ({ insetInlineStart: `${100 * f.S[id] / total}%`, width: `${100 * Math.max(1, f.F[id] - f.S[id]) / total}%` });
  const ticks = Array.from({ length: 4 }, (_, i) => addDays(src.day0, Math.floor(i * (total - 1) / 3)));
  return <div className="wi-tablepane"><div className="wi-filter"><input type="search" aria-label={L.search} data-testid="wi-search" value={query} onChange={e => search(e.target.value)} placeholder={L.search} />
    <ResourceFilter run={run} value={resource} onChange={filter} /><Select aria-label={L.rows} value={mode} onChange={(e: ChangeEvent<HTMLSelectElement>) => set(e.target.value)}>{(['all', 'changedOnly', 'critical'] as const).map(k => <option key={k} value={k}>{L[k]}</option>)}</Select><span>{rows.length} / {run.rows.length}</span></div>
    <div className="wi-scroll"><table className="wi-gantt"><colgroup><col className="wi-activitycol" /><col /><col /><col className="wi-shiftcol" /><col className="wi-axiscol" /></colgroup>
      <thead><tr><th>{L.task}</th><th>{L.from}</th><th>{L.until}</th><th>{L.delta}</th><th><div className="wi-axis">{ticks.map((d, i) => <span key={i}>{pretty(d)}</span>)}</div></th></tr></thead>
      <tbody>{rows.slice(0, count).map(r => {
        const b = src.base.index.get(r.id), id = r.id, a = r.a;
        const role = Object.keys(a.req || {}).map(k => names.get(k) || k).join(' + ') || a.wbs;
        const title = `${id} · ${a.name}\n${role || ''}\n${L.original}: ${b?.start} / ${b?.end}\n${L.scenario}: ${r.start} / ${r.end}`;
        const d = r.delta || 0;
        return <tr key={id} data-current={id === selected} data-moved={r.moved} data-testid={'wi-row-' + id} title={title} onClick={() => pick(id)}>
          <td><button type="button" aria-pressed={id === selected} onClick={() => pick(id)}><span>{a.name}</span><small>{id === target ? '◎ ' : ''}{role || id} · {a.dur} d</small></button></td>
          <td>{pretty(r.start)}</td><td>{pretty(r.end)}</td><td className={d > 0 ? 'wi-late' : d < 0 ? 'wi-early' : ''}>{d ? signed(d) : r.moved ? '↔' : '·'}</td>
          <td><div className="wi-track"><i style={pos(src.base.res, id)} /><b data-testid={'wi-bar-' + id} style={pos(run.res, id)} data-milestone={!a.dur} /></div></td>
        </tr>;
      })}</tbody>
    </table>{!rows.length && <p>{L.noRows}</p>}{rows.length > count && <button onClick={() => more(count + 180)}>{L.more}</button>}</div>
    <div className="wi-legend"><span>{L.original}</span><span>{L.scenario}</span><small>{L.calendar} · {src.day0} / {addDays(src.day0, total - 1)}</small></div>
  </div>;
}

export interface CheckListProps {
  src: WhatIfSource;
  run: WhatIfRun;
  ack: boolean;
  confirm: (checked: boolean) => void;
}

export function CheckList({ src, run, ack, confirm }: CheckListProps) {
  const L = labels();
  const checks: Array<[string, ReactNode]> = [[L.dayZero, src.day0], [L.matched, src.matched + src.mismatches.length + src.unchecked.length ? `${src.matched} / ${src.matched + src.mismatches.length + src.unchecked.length}` : L.noDate], [L.links, run.audit.checkedLinks], [L.resourceDays, run.audit.checkedResDays], [L.methods, run.engine === 'wasm' ? L.both : L.single]];
  const sections: Array<[string, string[]]> = [[L.conflicts, run.blockers], [L.dateRisk, src.mismatches], [L.assumptions, [...src.notes, ...run.warnings]]];
  return <div className="wi-page wi-review" data-testid="wi-audit"><section><h2>{L.engine}</h2><dl>{checks.map(([key, v]) => <div key={key}><dt>{key}</dt><dd>{v}</dd></div>)}</dl><p>{L.help}</p><p>{L.scope}</p></section>
    <section>{sections.map(([title, items]) => items.length > 0 && <div key={title}><h2>{title} · {items.length}</h2><ul>{items.slice(0, 50).map((m, i) => <li key={i}>{m}</li>)}</ul>{items.length > 50 && <p>{L.visible} 50 / {items.length}</p>}</div>)}
      {run.blockers.length || src.mismatches.length ? <p className="wi-error">{L.protect}</p> : <><h2>{L.clear}</h2><label className="wi-check"><input data-testid="wi-ack" type="checkbox" checked={ack} onChange={e => confirm(e.target.checked)} />{L.confirmReview}</label></>}
    </section>{src.layout === 'gantt' && <LiftCycle dive={readDiveCycle(run.rows) as never} model={readLiftCycle(run.rows) as never} />}</div>;
}

export interface CasesProps {
  src: WhatIfSource;
  run: WhatIfRun;
  cases: SavedWhatIfCase[];
  restore: (c: SavedWhatIfCase) => void;
  remove: (idx: number) => void;
  edits: WhatIfEdit[];
  target: string;
  deadline: string;
  present: (c: SavedWhatIfCase, idx: number) => ReactNode;
  bulk?: ReactNode;
}

export function Cases({ src, run, cases, restore, remove, edits, target, deadline, present, bulk }: CasesProps) {
  const L = labels();
  const list: Array<{ name: string; run: WhatIfRun; edits: WhatIfEdit[] }> = [{ name: L.original, run: src.base, edits: [] }, { name: L.current, run, edits }, ...cases];
  return <section className="wi-page" data-testid="wi-cases"><h2>{L.pinned} · {cases.length}</h2><p>{cases.length ? L.sourceNote : L.noCases}</p>{bulk}
    <div className="wi-wide"><table><thead><tr>{[L.scenario, L.finish, L.delta, target || L.watch, L.margin, L.moved, L.conflicts, L.changes, ''].map((v, i) => <th key={i}>{v}</th>)}</tr></thead>
      <tbody>{list.map(({ name, run: f, edits: ops }, i) => {
        const focus = f.index.get(target)?.end;
        return <tr key={i} data-best={i === 1}><td><b>{name}</b></td><td>{pretty(f.finish, true)}</td><td>{signed(f.delta)}</td><td>{pretty(focus, true)}</td><td>{deadline ? signed(daysBetween(focus || f.finish, deadline)) : '·'}</td><td>{f.changed}</td><td>{f.blockers.length}</td><td>{ops.map((e, j) => <div key={j}>{describeEdit(e)}</div>)}</td><td>{i >= 2 && <div className="wi-line">{present(cases[i - 2], i - 2)}<button onClick={() => restore(cases[i - 2])}>{L.restore}</button><button onClick={() => remove(i - 2)}>{L.removeCase}</button></div>}</td></tr>;
      })}</tbody></table></div></section>;
}

interface IdleWindow {
  res: string;
  from: string;
  to: string;
  days: number;
  before: WhatIfRow;
  after: WhatIfRow;
}

function windows(run: WhatIfRun, resource: string): IdleWindow[] {
  const rows: IdleWindow[] = [];
  for (const unit of run.project.resources.filter(r => !resource || resource === r.id)) {
    const acts = run.rows.filter(r => r.a.req?.[unit.id] && r.a.dur > 0).sort((a, b) => a.start.localeCompare(b.start));
    let last: WhatIfRow | undefined;
    for (const r of acts) {
      if (last && daysBetween(last.end, r.start) > 1) rows.push({ res: unit.name, from: addDays(last.end, 1), to: addDays(r.start, -1), days: daysBetween(last.end, r.start) - 1, before: r, after: last });
      if (!last || last.end < r.end) last = r;
    }
  }
  return rows.sort((a, b) => b.days - a.days || a.from.localeCompare(b.from));
}

export interface IdleProps {
  src: WhatIfSource;
  run: WhatIfRun;
  resource: string;
  filter: (res: string) => void;
  go: (id: string) => void;
}

export function Idle({ src, run, resource, filter, go }: IdleProps) {
  const L = labels();
  const list = windows(run, resource), total = (l: IdleWindow[]) => l.reduce((n, w) => n + w.days, 0);
  return <section className="wi-page" data-testid="wi-idle"><div className="wi-line"><h2>{L.waits}</h2><ResourceFilter run={run} value={resource} onChange={filter} /><b>{L.original}: {total(windows(src.base, resource))} d · {L.scenario}: {total(list)} d</b></div>
    <p>{L.gaps}</p><div className="wi-wide"><table><thead><tr>{[L.resource, L.idle, L.from, L.until, L.after, L.before].map(k => <th key={k}>{k}</th>)}</tr></thead><tbody>
      {list.map((w, i) => <tr key={i}><td>{w.res}</td><td><b>{w.days} d</b></td><td>{pretty(w.from, true)}</td><td>{pretty(w.to, true)}</td><td>{w.after.a.name}</td><td><button onClick={() => go(w.before.id)}>{w.before.a.name}</button></td></tr>)}
    </tbody></table></div>{!list.length && <p>{L.noWait}</p>}</section>;
}
