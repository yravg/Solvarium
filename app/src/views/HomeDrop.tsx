// Home drop and import (docs/requirements/home-tab.prd.md HOM-020 to 027, HOM-073, HOM-080; boards HM02, HM03). The B1 Dropzone, vendored in
// app/vendor/yravg-b1/components/dropzone.t1.jsx, under the composer. A file dropped anywhere on the page, dropped on the Dropzone or picked
// goes into the Dropzone (one row with progress) and from there to app.importFile(file, { preview: true }): the same importer, upload guard
// and import preview as everywhere else, so Cancel leaves the open project as it was. Several files (D.planBatch): the schedule imports, table files
// (.xlsx .csv) become chat references, a second schedule waits as the compare chip (WF-T01), any further one is left out and the page says how many (HOM-025). The accept list, the limit, the first-of-many rule and the text keys come from workspace/logic/homeDrop.js.
// Below 1100 px the Dropzone is hidden by CSS (HOM-080); a drop still imports through its input.
import type { DragEvent, ReactElement } from 'react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { tr, useLocale } from '../i18n/index.js';
import * as D from '../workspace/logic/homeDrop.js';
import { homeView } from '../workspace/logic/homeImport.js';
import { MAX_UPLOAD_MB } from '../io/uploadGuard.js';
import { Dropzone as RawDropzone } from '../../vendor/yravg-b1/components/dropzone.t1.jsx';

const Dropzone = RawDropzone as unknown as (props: Record<string, unknown>) => ReactElement | null;

interface DropzoneItem {
  id: string;
  status: string;
  name: string;
  size: number;
  error?: string;
  file?: File;
}

interface BatchItem {
  file: File;
  onProgress: (p: number) => void;
  res: () => void;
  rej: (err: unknown) => void;
}

export interface HomeDropProps {
  app: {
    state: { homeImport?: { phase?: string } | null };
    setState: (patch: Record<string, unknown>) => void;
    importFile: (file: File, opts: { preview: boolean }) => Promise<unknown>;
    chatRefAdd: (file: File) => Promise<unknown>;
  };
  v?: { dropOver?: boolean };
}

const say = (key: string, vals?: Record<string, unknown>): string | undefined => {
  const m = D.dzText(key, vals) as { key: string; vals?: Record<string, unknown> } | null;
  return m ? tr(m.key, m.vals) : undefined;
};

export default function HomeDrop({ app, v }: HomeDropProps) {
  useLocale();
  const ref = useRef<HTMLElement | null>(null);
  const batch = useRef<BatchItem[] | null>(null);
  const [note, setNote] = useState<{ key: string; vals?: Record<string, unknown> } | null>(null);
  const count = (files: FileList | File[] | null | undefined) =>
    setNote(D.dropNote(files && files.length ? D.planBatch(Array.from(files, f => f.name)).left.length + 1 : 0) as { key: string; vals?: Record<string, unknown> } | null); // only the files left out
  const seen = useRef(new Set<string>());
  // HOM-061: a file the Dropzone refuses itself (too large, wrong type) never reaches importFile; on Home its guard message goes to the
  // composer's error panel as a failed import does. Only the first new row of a drop counts (first of many, HOM-025).
  const onChange = useCallback((items: DropzoneItem[]) => {
    const fresh = items.filter(i => !seen.current.has(i.id));
    fresh.forEach(i => seen.current.add(i.id));
    const r = fresh[0];
    if (r && r.status === 'error') app.setState({ homeImport: { phase: 'failed', name: r.name, size: r.size, message: r.error, file: r.file, opts: { preview: true } } });
  }, [app]);
  const imp = app.state.homeImport, shown = homeView({ phase: imp && imp.phase ? (imp.phase as never) : null }).drop; // HOM-060: the Dropzone folds while the error panel shows

  // one drop or pick = one batch: the Dropzone calls onUpload once per file in the same tick. D.planBatch: the schedule imports, the table
  // files (.xlsx .csv …) become chat references (app.chatRefAdd), another schedule file is left out (one at a time)
  const onUpload = useCallback((file: File, onProgress: (p: number) => void) => new Promise<void>((res, rej) => {
    if (!batch.current) {
      const b: BatchItem[] = (batch.current = []);
      Promise.resolve().then(() => {
        if (batch.current === b) batch.current = null;
        const plan = D.planBatch(b.map(x => x.file.name)) as { schedule: number; refs: number[]; compare: number };
        b.forEach((x, i) => {
          const run = i === plan.schedule ? () => app.importFile(x.file, { preview: true }) : plan.refs.includes(i) ? () => app.chatRefAdd(x.file)
            : i === plan.compare ? () => Promise.resolve(app.setState({ homeCompare: D.compareEntry(x.file) })) : null; // WF-T01: a second schedule waits as the compare chip
          if (!run) { x.rej(new Error(tr('ws.home.dz_one_at_a_time'))); return; }
          x.onProgress(0.05);
          run().then(err => (err ? x.rej(new Error(String(err))) : x.res()), x.rej);
        });
      });
    }
    batch.current.push({ file, onProgress, res, rej });
  }), [app]);

  // HOM-020: a drop anywhere on the Home page counts. Outside the Dropzone area the files go into its input; the area handles its own drop.
  useEffect(() => {
    const box = ref.current, page = box && box.closest('.home');
    if (!page) return undefined;
    const onDrop = (ev: Event) => {
      const e = ev as unknown as globalThis.DragEvent;
      const files = e.dataTransfer && e.dataTransfer.files;
      const area = box.querySelector('.ui-dzc__area'), input = box.querySelector<HTMLInputElement>('.ui-dzc__input');
      if (!files || !files.length || !input || (area && area.contains(e.target as Node | null))) return;
      e.preventDefault(); e.stopPropagation(); // the App's own drop would import the first file a second time
      app.setState({ dropOver: false });
      const dt = new DataTransfer(); Array.from(files).forEach(f => dt.items.add(f));
      input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    page.addEventListener('drop', onDrop);
    return () => page.removeEventListener('drop', onDrop);
  }, [app]);

  const dzBoxProps = {
    onDrop: (e: DragEvent<HTMLElement>) => { e.stopPropagation(); app.setState({ dropOver: false }); count(e.dataTransfer && e.dataTransfer.files); },
    onChangeCapture: (e: React.SyntheticEvent<HTMLElement>) => { const el = e.target as HTMLInputElement | null; if (el && el.type === 'file') count(el.files); },
  } as Record<string, unknown>;

  return (
    <section ref={ref} className="home-drop" hidden={!shown} data-over={(v && v.dropOver) || undefined} aria-label={tr('ws.home.dz_region')} data-testid="home-drop" {...dzBoxProps}>
      <Dropzone accept={D.ACCEPT} maxSize={D.MAX_BYTES} onUpload={onUpload} onChange={onChange} say={say} hint={tr('ws.home.dz_hint', { max: MAX_UPLOAD_MB })} />
      {note ? <p className="home-drop-note" role="status" data-testid="home-drop-note">{tr(note.key, note.vals)}</p> : null}
    </section>
  );
}
