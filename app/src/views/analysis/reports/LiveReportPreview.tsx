import type { ReactElement } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_PREVIEW_SETTINGS,
  PAPER_SIZES,
  PAPER_SPECS,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
  buildPaginatedPreview,
  computePreviewScale,
  type PaperOrientation,
  type PaperSize,
  type PreviewFilterMode,
  type PreviewGroupMode,
  type PreviewProjectContext,
  type PreviewSettings,
} from './reportPreviewTypes.ts';
import './live-report-preview.css';

export interface LiveReportPreviewProps {
  reportTitle: string;
  html: string;
  context?: PreviewProjectContext | null;
  initialPaper?: PaperSize;
  initialOrientation?: PaperOrientation;
  onPaperChange?: (paper: PaperSize, orientation: PaperOrientation) => void;
  onPrint?: (printHtml: string, settings: PreviewSettings) => void;
  testidPrefix?: string;
  unavailableReason?: string | null;
  exactDocument?: boolean;
  scopeSettings?: Pick<PreviewSettings, 'filterMode' | 'groupBy' | 'dateFrom' | 'dateTo' | 'showBaseline'>;
  onScopeChange?: (patch: Partial<PreviewSettings>) => void;
}

function triggerPrintHtml(printHtml: string): boolean {
  if (typeof document === 'undefined') return false;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.style.opacity = '0';
  frame.style.pointerEvents = 'none';
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument || frame.contentWindow?.document;
    if (!doc || !frame.contentWindow) {
      frame.remove();
      return false;
    }
    doc.open();
    doc.write(printHtml);
    doc.close();
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1500);
    return true;
  } catch {
    frame.remove();
    return false;
  }
}

export default function LiveReportPreview({
  reportTitle,
  html,
  context = null,
  initialPaper = DEFAULT_PREVIEW_SETTINGS.paper,
  initialOrientation = DEFAULT_PREVIEW_SETTINGS.orientation,
  onPaperChange,
  onPrint,
  testidPrefix = 'live-preview',
  unavailableReason = null,
  exactDocument = false,
  scopeSettings,
  onScopeChange,
}: LiveReportPreviewProps): ReactElement {
  const [settings, setSettings] = useState<PreviewSettings>(() => ({
    ...DEFAULT_PREVIEW_SETTINGS,
    paper: initialPaper,
    orientation: initialOrientation,
  }));
  const [pageIdx, setPageIdx] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const documentRef = useRef<HTMLIFrameElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 560, height: 520 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    sync();
    const obs = new ResizeObserver(sync);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const result = useMemo(
    () => buildPaginatedPreview(html || '', settings, reportTitle, exactDocument ? null : context),
    [html, settings, reportTitle, context, exactDocument],
  );

  const safePageIdx = Math.max(0, Math.min(pageIdx, Math.max(0, result.pageCount - 1)));
  useEffect(() => {
    if (safePageIdx !== pageIdx) setPageIdx(safePageIdx);
  }, [safePageIdx, pageIdx]);

  const pendingSettings = useRef(settings);
  const updateSettings = (patch: Partial<PreviewSettings>) => {
    const next = { ...pendingSettings.current, ...patch };
    pendingSettings.current = next;
    setSettings(next);
    if (patch.paper || patch.orientation) onPaperChange?.(next.paper, next.orientation);
  };

  const scale = computePreviewScale(
    settings.paper,
    settings.orientation,
    stageSize.width,
    stageSize.height,
    settings.fitToPage,
    settings.zoom,
  );
  const scaledW = Math.max(180, Math.round(result.dimensions.widthPx * scale));
  const scaledH = Math.max(140, Math.round(result.dimensions.heightPx * scale));
  const activeHtml = exactDocument ? html : result.pages[safePageIdx] || result.fullPrintHtml;
  const shownScope = scopeSettings || settings;
  const changeScope = onScopeChange && scopeSettings ? onScopeChange : updateSettings;
  const reportCount = exactDocument ? html.match(/data-report-count="(\d+)\/(\d+)"/)?.slice(1) : null;
  useEffect(() => {
    if (!exactDocument) return;
    const frame = documentRef.current;
    const cover = frame?.contentDocument?.querySelector('.cover');
    const firstContent = safePageIdx > 0 ? cover?.nextElementSibling?.getBoundingClientRect().top : null;
    const covered = frame?.contentWindow?.scrollY ?? 0;
    frame?.contentWindow?.scrollTo(0, firstContent == null ? safePageIdx * result.dimensions.heightPx : firstContent + covered + (safePageIdx - 1) * result.dimensions.heightPx);
  }, [exactDocument, safePageIdx, result.dimensions.heightPx]);

  const handlePrint = () => {
    if (onPrint) {
      onPrint(exactDocument ? html : result.fullPrintHtml, settings);
      return;
    }
    triggerPrintHtml(exactDocument ? html : result.fullPrintHtml);
  };

  return (
    <div
      className="lrp-root"
      data-testid={`${testidPrefix}-root`}
      data-paper={settings.paper}
      data-orientation={settings.orientation}
      data-fit={settings.fitToPage ? '1' : '0'}
      data-page-count={String(result.pageCount)}
      data-page-css={result.dimensions.cssPageRule}
    >
      <div className="lrp-toolbar" role="toolbar" aria-label="PDF page setup">
        <div className="lrp-group" role="group" aria-label="Paper size">
          <span className="lrp-lbl">Paper</span>
          <div className="lrp-seg">
            {PAPER_SIZES.map((sz) => (
              <button
                key={sz}
                type="button"
                className="lrp-seg-btn"
                data-testid={`${testidPrefix}-paper-${sz}`}
                aria-pressed={settings.paper === sz}
                title={PAPER_SPECS[sz].description}
                onClick={() => updateSettings({ paper: sz })}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        <div className="lrp-group" role="group" aria-label="Orientation">
          <div className="lrp-seg">
            <button
              type="button"
              className="lrp-seg-btn"
              data-testid={`${testidPrefix}-orient-landscape`}
              aria-pressed={settings.orientation === 'landscape'}
              onClick={() => updateSettings({ orientation: 'landscape' })}
            >
              Landscape
            </button>
            <button
              type="button"
              className="lrp-seg-btn"
              data-testid={`${testidPrefix}-orient-portrait`}
              aria-pressed={settings.orientation === 'portrait'}
              onClick={() => updateSettings({ orientation: 'portrait' })}
            >
              Portrait
            </button>
          </div>
        </div>

        <button
          type="button"
          className={`lrp-btn${settings.fitToPage ? ' on' : ''}`}
          data-testid={`${testidPrefix}-fit`}
          aria-pressed={settings.fitToPage}
          onClick={() => updateSettings({ fitToPage: !settings.fitToPage })}
        >
          Fit page
        </button>

        <div className="lrp-group" role="group" aria-label="Zoom">
          <button
            type="button"
            className="lrp-btn"
            data-testid={`${testidPrefix}-zoom-out`}
            aria-label="Zoom out"
            onClick={() =>
              updateSettings({
                fitToPage: false,
                zoom: Math.max(ZOOM_MIN, settings.zoom - ZOOM_STEP),
              })
            }
          >
            −
          </button>
          <span className="lrp-lbl" data-testid={`${testidPrefix}-zoom-value`}>
            {settings.fitToPage ? `${Math.round(scale * 100)}%` : `${settings.zoom}%`}
          </span>
          <button
            type="button"
            className="lrp-btn"
            data-testid={`${testidPrefix}-zoom-in`}
            aria-label="Zoom in"
            onClick={() =>
              updateSettings({
                fitToPage: false,
                zoom: Math.min(ZOOM_MAX, settings.zoom + ZOOM_STEP),
              })
            }
          >
            +
          </button>
        </div>

        {exactDocument && result.pageCount <= 1 ? null : <div className="lrp-group" role="group" aria-label="Pages">
          <button
            type="button"
            className="lrp-btn"
            data-testid={`${testidPrefix}-page-prev`}
            disabled={safePageIdx <= 0}
            onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
          >
            Prev
          </button>
          <span className="lrp-lbl" data-testid={`${testidPrefix}-page-info`}>
            {`Page ${safePageIdx + 1} / ${result.pageCount}`}
          </span>
          <button
            type="button"
            className="lrp-btn"
            data-testid={`${testidPrefix}-page-next`}
            disabled={safePageIdx >= result.pageCount - 1}
            onClick={() => setPageIdx((i) => Math.min(result.pageCount - 1, i + 1))}
          >
            Next
          </button>
        </div>}

        <span className="lrp-spacer" />

        <button
          type="button"
          className="lrp-btn pri"
          data-testid={`${testidPrefix}-print`}
          disabled={Boolean(unavailableReason)}
          onClick={handlePrint}
        >
          Print / Save PDF
        </button>
      </div>

      {exactDocument && !scopeSettings ? null : <div className="lrp-toolbar-sub" role="group" aria-label="Live report controls">
        <label className="lrp-group">
          <span className="lrp-lbl">Filter</span>
          <select
            className="lrp-select"
            data-testid={`${testidPrefix}-filter`}
            aria-label="Report activity filter"
            value={shownScope.filterMode}
            onChange={(e) => {
              setPageIdx(0);
              changeScope({ filterMode: e.target.value as PreviewFilterMode });
            }}
          >
            <option value="all">All activities</option>
            <option value="critical">Critical path</option>
            <option value="milestones">Milestones</option>
            <option value="incomplete">Incomplete</option>
          </select>
        </label>

        <label className="lrp-group">
          <span className="lrp-lbl">Group</span>
          <select
            className="lrp-select"
            data-testid={`${testidPrefix}-group`}
            aria-label="Report grouping"
            value={shownScope.groupBy}
            onChange={(e) => {
              setPageIdx(0);
              changeScope({ groupBy: e.target.value as PreviewGroupMode });
            }}
          >
            <option value="wbs">By WBS</option>
            <option value="none">Flat list</option>
          </select>
        </label>

        <label className="lrp-group">
          <span className="lrp-lbl">From</span>
          <input
            type="date"
            className="lrp-date"
            data-testid={`${testidPrefix}-from`}
            aria-label="Report date range start"
            value={shownScope.dateFrom}
            onChange={(e) => {
              setPageIdx(0);
              changeScope({ dateFrom: e.target.value });
            }}
          />
        </label>

        <label className="lrp-group">
          <span className="lrp-lbl">To</span>
          <input
            type="date"
            className="lrp-date"
            data-testid={`${testidPrefix}-to`}
            aria-label="Report date range end"
            value={shownScope.dateTo}
            onChange={(e) => {
              setPageIdx(0);
              changeScope({ dateTo: e.target.value });
            }}
          />
        </label>

        <label className="lrp-check">
          <input
            type="checkbox"
            data-testid={`${testidPrefix}-baseline`}
            checked={shownScope.showBaseline}
            onChange={(e) => changeScope({ showBaseline: e.target.checked })}
          />
          <span>Baseline compare</span>
        </label>
      </div>}

      <div className="lrp-meta-strip">
        <span data-testid={`${testidPrefix}-sheet-label`}>{result.dimensions.label}</span>
        <span data-testid={`${testidPrefix}-row-count`}>
          {reportCount ? `${reportCount[0]} of ${reportCount[1]} activities` : result.totalCount > 0
            ? `${result.matchedCount} of ${result.totalCount} activities · ${result.rowsPerPage}/sheet`
            : `${reportTitle} · ${result.dimensions.paper}`}
        </span>
      </div>

      <div className="lrp-stage" ref={stageRef} data-testid={`${testidPrefix}-stage`}>
        {unavailableReason ? (
          <div className="lrp-empty" data-testid={`${testidPrefix}-empty`}>
            {unavailableReason}
          </div>
        ) : (
          <div
            className="lrp-sheet-outer"
            data-testid={`${testidPrefix}-sheet`}
            style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
          >
            <iframe
              ref={documentRef}
              title={`${reportTitle} · ${result.dimensions.label}`}
              srcDoc={activeHtml}
              sandbox="allow-modals allow-same-origin"
              className="lrp-sheet-iframe solv-keep-colours"
              data-testid={`${testidPrefix}-iframe`}
              style={{
                width: `${result.dimensions.widthPx}px`,
                height: `${result.dimensions.heightPx}px`,
                transform: `scale(${scale})`,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
