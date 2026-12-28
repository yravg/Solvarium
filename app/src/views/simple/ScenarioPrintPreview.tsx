import { tr, useLocale } from '../../i18n/index.js';
import { Select } from '../../design/ui';
import PrintStudio from './PrintStudio.jsx';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { packetHtml, printLabel } from './scenarioPrint.ts';
import type { PrintResultInput } from './scenarioPrintModel.ts';
import './scenarioPreview.css';

export type PrintResultSource = PrintResultInput | (() => PrintResultInput);

export interface ScenarioPrintPreviewProps {
  result: PrintResultSource;
  testId?: string;
}

interface PreviewDialogProps {
  html: string;
  close: () => void;
  result: PrintResultSource;
}

const labels = {
  format: 'A3 landscape', print: 'Print / Save PDF', close: 'Close',
  back: 'Previous sheet', next: 'Next sheet', fit: 'Fit page', actual: '100%',
  sheet: 'Sheet', error: 'Unable to prepare the report. Check the schedule and retry.',
};

const PrintStudioView = PrintStudio as (props: { source: PrintResultSource; initial?: unknown; testId?: string }) => React.ReactElement | null;

function Printer() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8V3h12v5M6 18H3V8h18v10h-3M6 14h12v7H6zM16 11h2" />
    </svg>
  );
}

function Preview({ html, close, result }: PreviewDialogProps) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [pages, setPages] = useState<HTMLElement[]>([]);
  const [index, select] = useState<number>(0);
  const [fit, setFit] = useState<boolean>(true);
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    if (!pages.length) return;
    const el = frame.current;
    const doc = el?.contentDocument;
    if (!el || !doc) return;
    const resize = (): void => {
      const scale = fit ? Math.min((el.clientWidth - 32) / 1497, (el.clientHeight - 32) / 1029) : 1;
      doc.documentElement.style.setProperty('--preview-scale', String(Math.max(0.1, scale)));
    };
    pages.forEach((p, i) => p.classList.toggle('active', i === index));
    resize();
    el.contentWindow?.scrollTo(0, 0);
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [pages, index, fit]);
  return createPortal(
    <dialog
      ref={dialog}
      className="scenario-preview"
      aria-label={tr('ws.studio.preview')}
      onCancel={close}
      onKeyDown={(e: React.KeyboardEvent<HTMLDialogElement>) => {
        if ((e.target as HTMLElement | null)?.closest?.('.ps-dialog')) return;
        if (e.key === 'ArrowLeft' && index > 0) select(index - 1);
        if (e.key === 'ArrowRight' && index + 1 < pages.length) select(index + 1);
      }}
    >
      <div className="sp-toolbar">
        <div><b>{tr('ws.studio.preview')}</b><small>{labels.format}</small></div>
        <PrintStudioView source={result} testId="open-scenario-studio" />
        <button className="smw-btn pri" data-testid="packet-print" disabled={!pages.length} onClick={() => frame.current?.contentWindow?.print()}>
          <Printer />{labels.print}
        </button>
        <button className="smw-btn" data-testid="packet-close" onClick={close}>{labels.close}</button>
      </div>
      {html ? (
        <iframe
          ref={frame}
          title={tr('ws.studio.preview')}
          srcDoc={html}
          onLoad={() => setPages(Array.from(frame.current?.contentDocument?.querySelectorAll<HTMLElement>('.sheet') || []))}
        />
      ) : (
        <p role="alert">{labels.error}</p>
      )}
      <div className="sp-toolbar">
        <button className="smw-btn" disabled={!index} aria-label={labels.back} onClick={() => select(index - 1)}>‹</button>
        <Select aria-label={labels.sheet} value={index} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => select(Number(e.target.value))}>
          {pages.map((p, i) => <option key={i} value={i}>{`${i + 1} / ${pages.length}   ·   ${p.dataset.label}`}</option>)}
        </Select>
        <button className="smw-btn" data-testid="packet-next" disabled={index + 1 >= pages.length} aria-label={labels.next} onClick={() => select(index + 1)}>›</button>
        <button className="smw-btn" onClick={() => setFit(!fit)}>{fit ? labels.actual : labels.fit}</button>
      </div>
    </dialog>,
    document.body,
  );
}

export default function ScenarioPrintPreview({ result, testId }: ScenarioPrintPreviewProps) {
  useLocale();
  const [html, setHtml] = useState<string | null>(null);
  const open = (): void => {
    try {
      setHtml(packetHtml(typeof result === 'function' ? result() : result));
    } catch {
      setHtml('');
    }
  };
  return (
    <>
      <button className="smw-btn sp-open" data-testid={testId} onClick={open} title={tr('ws.studio.preview')}>
        <Printer />{printLabel}
      </button>
      {html !== null && <Preview result={result} html={html} close={() => setHtml(null)} />}
    </>
  );
}
