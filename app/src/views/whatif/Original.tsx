import React, { lazy, Suspense, useState } from 'react';
import { labels } from './labels.ts';
const SheetCanvas = lazy(() => import('./SheetCanvas.tsx'));

export interface WhatIfRowRef {
  id: string;
  start: string;
  end: string;
}

export interface WhatIfOriginalRun {
  index: Map<string, WhatIfRowRef>;
  rows: WhatIfRowRef[];
  project: { resources: Array<{ id: string; name: string }> };
}

export interface WhatIfOriginalSource {
  base: WhatIfOriginalRun;
  meta: {
    sheetName: string;
    asPlanned: Record<string, { row?: number; vessel?: string } | undefined>;
  };
}

export interface WhatIfTemplateCopy {
  bytes?: Uint8Array;
  error?: string;
  verified?: number;
  rows?: unknown[];
  locations?: Record<string, number | undefined>;
}

export interface OriginalProps {
  src: WhatIfOriginalSource;
  run: WhatIfOriginalRun;
  book: { bytes: Uint8Array; name?: string };
  copy: WhatIfTemplateCopy;
  pick: (id: string) => void;
  selected: string;
  spare: Record<string, string>;
  mapRow: (next: Record<string, string>) => void;
  see: (view: string) => void;
}

export default function Original({ src, run, book, copy, pick, selected, spare, mapRow, see }: OriginalProps) {
  const L = labels(), [base, toggle] = useState(false);
  const current = base ? src.base : run;
  const buffer = base ? book.bytes : copy.bytes;
  const row = (id: string) => (!base && copy.locations?.[id]) || src.meta.asPlanned[id]?.row;
  const active = current.index.get(selected);
  const extra = run.project.resources.filter(r => !src.base.project.resources.some(b => b.id === r.id));
  const match = (number: number, date: string) => {
    const found = current.rows.find(r => row(r.id) === number && r.start <= date && date <= r.end);
    if (found) pick(found.id);
  };
  return <section className="wi-template" data-testid="wi-original">
    <div className="wi-pair"><button data-testid="wi-source" aria-pressed={base} onClick={() => toggle(true)}>{L.source}</button><button data-testid="wi-result" aria-pressed={!base} onClick={() => toggle(false)}>{L.scenario}</button>
      <span>{base ? L.untouched : copy.error ? L.notPlaced : `${copy.verified} ${L.placed} · ${copy.rows?.length || 0} ${L.touched}`}</span>
      <button className="wi-link" onClick={() => see('edit')}>{L.findRow}</button>
    </div>
    {!base && !!extra.length && <div className="wi-pair">{extra.map(t => <label key={t.id}>{t.name} · {L.spare} <input type="number" min="1" max="1048575" value={spare[t.id] || ''} onChange={e => mapRow({ ...spare, [t.id]: e.target.value })} /></label>)}<small>{L.spareHint}</small></div>}
    {!base && copy.error ? <div className="wi-notplaced"><h2>{L.notPlaced}</h2><p role="alert">{copy.error}</p><p>{L.noFallback}</p><button onClick={() => see('edit')}>{L.returnLab}</button></div> :
      <Suspense fallback={<p role="status">{L.loading}</p>}><SheetCanvas bytes={buffer} sheet={src.meta.sheetName} focusRow={row(selected)} focusDate={active?.start} pick={match} /></Suspense>}
  </section>;
}
