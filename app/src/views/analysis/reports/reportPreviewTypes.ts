export type PaperSize = 'A4' | 'A3' | 'A2' | 'A1';
export type PaperOrientation = 'landscape' | 'portrait';
export type PreviewFilterMode = 'all' | 'critical' | 'milestones' | 'incomplete';
export type PreviewGroupMode = 'wbs' | 'none';

export interface PaperSpec {
  id: PaperSize;
  label: string;
  shortMm: number;
  longMm: number;
  description: string;
}

export interface PageDimensions {
  paper: PaperSize;
  orientation: PaperOrientation;
  widthMm: number;
  heightMm: number;
  widthPx: number;
  heightPx: number;
  aspectRatio: number;
  cssPageRule: string;
  label: string;
}

export interface PreviewSettings {
  paper: PaperSize;
  orientation: PaperOrientation;
  fitToPage: boolean;
  zoom: number;
  filterMode: PreviewFilterMode;
  groupBy: PreviewGroupMode;
  dateFrom: string;
  dateTo: string;
  showBaseline: boolean;
}

export interface PreviewActivityRow {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  pct: number;
  startISO: string;
  finishISO: string;
  blFinishISO: string;
  varianceDays: number | null;
  tf: number | null;
  critical: boolean;
  milestone: boolean;
  resources: string;
}

export interface PreviewProjectContext {
  projectName?: string;
  revision?: string;
  dataDate?: string;
  startISO?: string;
  activities?: Array<{
    id: string;
    name?: string;
    wbs?: string;
    dur?: number;
    pct?: number;
    pctComplete?: number;
    percentComplete?: number;
    blFinish?: number | null;
    req?: Record<string, number>;
  }>;
  cpm?: {
    S?: Record<string, number>;
    F?: Record<string, number>;
    ES?: Record<string, number>;
    EF?: Record<string, number>;
    TF?: Record<string, number>;
    makespan?: number;
  } | null;
}

export interface PaginatedPreviewResult {
  pages: string[];
  fullPrintHtml: string;
  pageCount: number;
  rowsPerPage: number;
  matchedCount: number;
  totalCount: number;
  pageCss: string;
  dimensions: PageDimensions;
}

export const PAPER_SIZES: readonly PaperSize[] = ['A4', 'A3', 'A2', 'A1'];

export const PAPER_SPECS: Record<PaperSize, PaperSpec> = {
  A4: { id: 'A4', label: 'A4', shortMm: 210, longMm: 297, description: 'Office letter/brief (210 × 297 mm)' },
  A3: { id: 'A3', label: 'A3', shortMm: 297, longMm: 420, description: 'Schedule plot (297 × 420 mm)' },
  A2: { id: 'A2', label: 'A2', shortMm: 420, longMm: 594, description: 'Wall review sheet (420 × 594 mm)' },
  A1: { id: 'A1', label: 'A1', shortMm: 594, longMm: 841, description: 'Full wall plotter (594 × 841 mm)' },
};

export const DEFAULT_PREVIEW_SETTINGS: PreviewSettings = {
  paper: 'A3',
  orientation: 'landscape',
  fitToPage: true,
  zoom: 100,
  filterMode: 'all',
  groupBy: 'wbs',
  dateFrom: '',
  dateTo: '',
  showBaseline: true,
};

export const ZOOM_MIN = 40;
export const ZOOM_MAX = 200;
export const ZOOM_STEP = 15;

const MM_TO_PX = 96 / 25.4;

export function getPaperDimensions(paper: PaperSize, orientation: PaperOrientation): PageDimensions {
  const spec = PAPER_SPECS[paper] || PAPER_SPECS.A3;
  const widthMm = orientation === 'landscape' ? spec.longMm : spec.shortMm;
  const heightMm = orientation === 'landscape' ? spec.shortMm : spec.longMm;
  const widthPx = Math.round(widthMm * MM_TO_PX);
  const heightPx = Math.round(heightMm * MM_TO_PX);
  const cssPageRule = `@page { size: ${spec.id} ${orientation}; margin: 10mm; }`;
  return {
    paper: spec.id,
    orientation,
    widthMm,
    heightMm,
    widthPx,
    heightPx,
    aspectRatio: widthMm / heightMm,
    cssPageRule,
    label: `${spec.id} ${orientation === 'landscape' ? 'Landscape' : 'Portrait'} · ${widthMm} × ${heightMm} mm`,
  };
}

export function estimateRowsPerSheet(paper: PaperSize, orientation: PaperOrientation): number {
  const table: Record<PaperSize, { landscape: number; portrait: number }> = {
    A4: { landscape: 10, portrait: 16 },
    A3: { landscape: 18, portrait: 28 },
    A2: { landscape: 28, portrait: 44 },
    A1: { landscape: 42, portrait: 64 },
  };
  return (table[paper] || table.A3)[orientation];
}

export function computePreviewScale(
  paper: PaperSize,
  orientation: PaperOrientation,
  containerWidthPx: number,
  containerHeightPx: number,
  fitToPage: boolean,
  zoomPct: number,
): number {
  const dims = getPaperDimensions(paper, orientation);
  if (!fitToPage) {
    const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoomPct));
    const baseFit = containerWidthPx > 0 ? Math.min(1, (containerWidthPx - 24) / dims.widthPx) : 0.5;
    return Math.max(0.15, Math.min(2, baseFit * (clamped / 100)));
  }
  const availW = Math.max(220, containerWidthPx - 28);
  const availH = Math.max(200, containerHeightPx - 28);
  const scaleW = availW / dims.widthPx;
  const scaleH = availH / dims.heightPx;
  return Math.max(0.14, Math.min(1, Math.min(scaleW, scaleH)));
}

export function buildPageCss(paper: PaperSize, orientation: PaperOrientation, fitToPage: boolean): string {
  const dims = getPaperDimensions(paper, orientation);
  const fitRule = fitToPage
    ? 'html,body{max-width:100%;overflow-x:hidden;}table{width:100%;table-layout:auto;word-break:break-word;}'
    : 'html,body{overflow-x:auto;}';
  return `${dims.cssPageRule}
@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;margin:0;}.lrp-sheet-break{break-after:page;page-break-after:always;}.lrp-sheet-break:last-child{break-after:auto;page-break-after:auto;}}
${fitRule}`;
}

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function addIsoDays(baseIso: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(baseIso || '');
  if (!m) return baseIso || '—';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Math.round(deltaDays)));
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

export function extractFilteredRows(
  context: PreviewProjectContext | null | undefined,
  settings: PreviewSettings,
): { rows: PreviewActivityRow[]; totalCount: number } {
  const acts = context?.activities || [];
  if (!acts.length) return { rows: [], totalCount: 0 };
  const cpm = context?.cpm || null;
  const startIso = context?.startISO || '2026-06-15';

  const mapped: PreviewActivityRow[] = acts.map((a) => {
    const sDay = cpm?.S?.[a.id] ?? cpm?.ES?.[a.id] ?? 0;
    const fDay = cpm?.F?.[a.id] ?? cpm?.EF?.[a.id] ?? sDay + Number(a.dur || 0);
    const tfVal = cpm?.TF && typeof cpm.TF[a.id] === 'number' ? cpm.TF[a.id] : null;
    const dur = Number(a.dur || 0);
    const pctRaw = a.pctComplete ?? a.percentComplete ?? a.pct ?? 0;
    const pct = Number.isFinite(Number(pctRaw)) ? Math.max(0, Math.min(100, Math.round(Number(pctRaw)))) : 0;
    const blFinishDay = typeof a.blFinish === 'number' && Number.isFinite(a.blFinish) ? a.blFinish : null;
    const varianceDays = blFinishDay != null ? Math.round(fDay - blFinishDay) : null;
    return {
      id: String(a.id),
      name: String(a.name || a.id),
      wbs: String(a.wbs || 'General'),
      dur,
      pct,
      startISO: addIsoDays(startIso, sDay),
      finishISO: addIsoDays(startIso, Math.max(sDay, fDay - (dur > 0 ? 1 : 0))),
      blFinishISO: blFinishDay != null ? addIsoDays(startIso, blFinishDay) : '—',
      varianceDays,
      tf: tfVal,
      critical: tfVal != null && tfVal <= 0,
      milestone: dur <= 0,
      resources: Object.entries(a.req || {})
        .filter(([, v]) => Number(v) > 0)
        .map(([k]) => k)
        .join(', ') || '—',
    };
  });

  const filtered = mapped.filter((row) => {
    if (settings.filterMode === 'critical' && !row.critical) return false;
    if (settings.filterMode === 'milestones' && !row.milestone) return false;
    if (settings.filterMode === 'incomplete' && row.pct >= 100) return false;
    if (settings.dateFrom && row.finishISO < settings.dateFrom) return false;
    if (settings.dateTo && row.startISO > settings.dateTo) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (settings.groupBy === 'wbs') {
      const w = a.wbs.localeCompare(b.wbs);
      if (w !== 0) return w;
    }
    return a.startISO.localeCompare(b.startISO) || a.id.localeCompare(b.id);
  });

  return { rows: filtered, totalCount: mapped.length };
}

export function injectPageSetupHtml(
  rawHtml: string,
  settings: Pick<PreviewSettings, 'paper' | 'orientation' | 'fitToPage'>,
): string {
  const pageCss = buildPageCss(settings.paper, settings.orientation, settings.fitToPage);
  const stripped = String(rawHtml || '').replace(/@page\s*\{[^}]*\}/gi, '');
  const styleTag = `<style data-lrp-page="1">${pageCss}</style>`;
  if (/<\/head>/i.test(stripped)) {
    return stripped.replace(/<\/head>/i, `${styleTag}</head>`);
  }
  return `<!doctype html><html><head><meta charset="utf-8">${styleTag}</head><body>${stripped}</body></html>`;
}

function renderActivityOverlayTable(
  rows: PreviewActivityRow[],
  settings: PreviewSettings,
  pageIdx: number,
  pageCount: number,
  metaTitle: string,
  metaSub: string,
): string {
  const showBl = settings.showBaseline;
  const headCols = [
    '<th>ID</th>',
    '<th>Activity</th>',
    settings.groupBy === 'wbs' ? '<th>WBS</th>' : '',
    '<th style="text-align:right">Dur</th>',
    '<th style="text-align:right">%</th>',
    '<th>Start</th>',
    '<th>Finish</th>',
    showBl ? '<th>BL Finish</th><th style="text-align:right">Var</th>' : '',
    '<th style="text-align:right">TF</th>',
  ].filter(Boolean).join('');

  let lastWbs = '';
  const colSpan = 7 + (settings.groupBy === 'wbs' ? 1 : 0) + (showBl ? 2 : 0);
  const bodyHtml = rows.length
    ? rows
        .map((r) => {
          const grp =
            settings.groupBy === 'wbs' && r.wbs !== lastWbs
              ? `<tr style="background:#f3f4f6;font-weight:700"><td colspan="${colSpan}">${escapeHtml(r.wbs)}</td></tr>`
              : '';
          lastWbs = r.wbs;
          const critStyle = r.critical ? 'color:#b42318;font-weight:600;' : '';
          const varTxt =
            r.varianceDays == null ? '—' : `${r.varianceDays > 0 ? '+' : ''}${r.varianceDays}d`;
          return `${grp}<tr style="${critStyle}"><td>${escapeHtml(r.id)}</td><td>${escapeHtml(r.name)}</td>${
            settings.groupBy === 'wbs' ? `<td>${escapeHtml(r.wbs)}</td>` : ''
          }<td style="text-align:right">${r.dur}d</td><td style="text-align:right">${r.pct}%</td><td>${escapeHtml(
            r.startISO,
          )}</td><td>${escapeHtml(r.finishISO)}</td>${
            showBl
              ? `<td>${escapeHtml(r.blFinishISO)}</td><td style="text-align:right">${escapeHtml(varTxt)}</td>`
              : ''
          }<td style="text-align:right">${r.tf == null ? '—' : `${r.tf}d`}</td></tr>`;
        })
        .join('')
    : `<tr><td colspan="${colSpan}" style="text-align:center;color:#6b7280;padding:12px">No activities match current filter/date range.</td></tr>`;

  return `<section class="lrp-sheet-break" style="padding:14px 16px;font-family:system-ui,-apple-system,sans-serif;font-size:11px;color:#171717;line-height:1.35">
    <header style="display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid #0f5132;padding-bottom:6px;margin-bottom:10px">
      <div><strong style="font-size:14px">${escapeHtml(metaTitle)}</strong><div style="font-size:10px;color:#525252">${escapeHtml(metaSub)}</div></div>
      <div style="font-size:10px;color:#525252;text-align:right"><div>${escapeHtml(settings.paper)} ${escapeHtml(settings.orientation)}</div><div>Page ${pageIdx + 1} of ${pageCount}</div></div>
    </header>
    <table style="width:100%;border-collapse:collapse;font-size:10.5px">
      <thead><tr style="background:#f3f4f6;border-bottom:1px solid #d4d4d4">${headCols}</tr></thead>
      <tbody>${bodyHtml}</tbody>
    </table>
    <footer style="display:flex;justify-content:space-between;border-top:1px solid #d4d4d4;margin-top:10px;padding-top:4px;font-size:9.5px;color:#6b7280">
      <span>Filter: ${escapeHtml(settings.filterMode)} · Group: ${escapeHtml(settings.groupBy)}${settings.showBaseline ? ' · Baseline ON' : ' · Baseline OFF'}</span>
      <span>Sheet ${pageIdx + 1} / ${pageCount}</span>
    </footer>
  </section>`;
}

export function buildPaginatedPreview(
  baseHtml: string,
  settings: PreviewSettings,
  reportTitle: string,
  context?: PreviewProjectContext | null,
): PaginatedPreviewResult {
  const dims = getPaperDimensions(settings.paper, settings.orientation);
  const rowsPerPage = estimateRowsPerSheet(settings.paper, settings.orientation);
  const pageCss = buildPageCss(settings.paper, settings.orientation, settings.fitToPage);
  const { rows, totalCount } = extractFilteredRows(context, settings);

  const hasCustomFilter =
    settings.filterMode !== 'all' ||
    settings.groupBy !== 'wbs' ||
    Boolean(settings.dateFrom) ||
    Boolean(settings.dateTo) ||
    !settings.showBaseline;

  const styleBlock = `<style data-lrp-page="1">${pageCss}
table{border-collapse:collapse}th,td{padding:4px 6px;border-bottom:1px solid #e5e7eb;text-align:left}</style>`;

  if (rows.length > 0 && (hasCustomFilter || !baseHtml.trim())) {
    const chunks: PreviewActivityRow[][] = [];
    for (let i = 0; i < rows.length; i += rowsPerPage) {
      chunks.push(rows.slice(i, i + rowsPerPage));
    }
    if (!chunks.length) chunks.push([]);
    const sub = [
      context?.projectName || reportTitle,
      context?.revision ? `Rev ${context.revision}` : '',
      context?.dataDate ? `DD ${context.dataDate}` : '',
      `${rows.length}/${totalCount} activities`,
    ]
      .filter(Boolean)
      .join(' · ');
    const sections = chunks.map((chunk, idx) =>
      renderActivityOverlayTable(chunk, settings, idx, chunks.length, reportTitle, sub),
    );
    const pages = sections.map(
      (sec) => `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(reportTitle)}</title>${styleBlock}</head><body style="margin:0;background:#ffffff">${sec}</body></html>`,
    );
    const fullPrintHtml = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(reportTitle)}</title>${styleBlock}</head><body style="margin:0;background:#ffffff">${sections.join('')}</body></html>`;
    return {
      pages,
      fullPrintHtml,
      pageCount: pages.length,
      rowsPerPage,
      matchedCount: rows.length,
      totalCount,
      pageCss,
      dimensions: dims,
    };
  }

  const styledBase = injectPageSetupHtml(baseHtml, settings);
  const headMatch = styledBase.match(/^[\s\S]*?<body[^>]*>/i);
  const headPrefix = headMatch ? headMatch[0] : `<!doctype html><html><head><meta charset="utf-8">${styleBlock}</head><body>`;
  const coverMatch = styledBase.match(/<section\s+class="cover"[\s\S]*?<\/section>/i);
  const bodyWithoutCover = coverMatch ? styledBase.replace(coverMatch[0], '') : styledBase;
  const pgMatches = bodyWithoutCover.match(/<section\s+class="pg"[\s\S]*?<\/section>/gi);

  if (coverMatch || (pgMatches && pgMatches.length > 1)) {
    const pages: string[] = [];
    if (coverMatch) {
      pages.push(`${headPrefix}${coverMatch[0]}</body></html>`);
    }
    if (pgMatches && pgMatches.length > 0) {
      for (const sec of pgMatches) {
        pages.push(`${headPrefix}${sec}</body></html>`);
      }
    } else {
      const innerMatch = bodyWithoutCover.match(/<body[^>]*>([\s\S]*)<\/body>/i);
      const inner = innerMatch ? innerMatch[1].trim() : '';
      if (inner) pages.push(`${headPrefix}${inner}</body></html>`);
    }
    if (rows.length > rowsPerPage && (!pgMatches || pgMatches.length <= 1)) {
      const chunks: PreviewActivityRow[][] = [];
      for (let i = 0; i < rows.length; i += rowsPerPage) {
        chunks.push(rows.slice(i, i + rowsPerPage));
      }
      const sub = [
        context?.projectName || reportTitle,
        context?.dataDate ? `DD ${context.dataDate}` : '',
        `${rows.length} activities · ${dims.label}`,
      ]
        .filter(Boolean)
        .join(' · ');
      const totalSheets = pages.length + chunks.length;
      chunks.forEach((chunk, idx) => {
        const sec = renderActivityOverlayTable(
          chunk,
          settings,
          pages.length + idx,
          totalSheets,
          `${reportTitle} · Schedule Sheet`,
          sub,
        );
        pages.push(
          `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(reportTitle)}</title>${styleBlock}</head><body style="margin:0;background:#ffffff">${sec}</body></html>`,
        );
      });
    }
    if (pages.length > 0) {
      return {
        pages,
        fullPrintHtml: styledBase,
        pageCount: pages.length,
        rowsPerPage,
        matchedCount: rows.length || totalCount,
        totalCount,
        pageCss,
        dimensions: dims,
      };
    }
  }

  if (rows.length > rowsPerPage) {
    const extraPages: string[] = [styledBase];
    const chunks: PreviewActivityRow[][] = [];
    for (let i = 0; i < rows.length; i += rowsPerPage) {
      chunks.push(rows.slice(i, i + rowsPerPage));
    }
    const sub = [
      context?.projectName || reportTitle,
      context?.dataDate ? `DD ${context.dataDate}` : '',
      `${rows.length} activities · ${dims.label}`,
    ]
      .filter(Boolean)
      .join(' · ');
    const totalSheets = 1 + chunks.length;
    const extraSections = chunks.map((chunk, idx) =>
      renderActivityOverlayTable(chunk, settings, idx + 1, totalSheets, `${reportTitle} · Activity Schedule`, sub),
    );
    for (const sec of extraSections) {
      extraPages.push(
        `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(reportTitle)}</title>${styleBlock}</head><body style="margin:0;background:#ffffff">${sec}</body></html>`,
      );
    }
    const fullPrintHtml = styledBase.replace(
      /<\/body>/i,
      `<div style="break-before:page;page-break-before:always">${extraSections.join('')}</div></body>`,
    );
    return {
      pages: extraPages,
      fullPrintHtml,
      pageCount: extraPages.length,
      rowsPerPage,
      matchedCount: rows.length,
      totalCount,
      pageCss,
      dimensions: dims,
    };
  }

  return {
    pages: [styledBase],
    fullPrintHtml: styledBase,
    pageCount: 1,
    rowsPerPage,
    matchedCount: rows.length || totalCount,
    totalCount,
    pageCss,
    dimensions: dims,
  };
}
