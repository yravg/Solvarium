// F190 New schedule: the only file of the window that touches the readers and the builder (analysis/newschedule/*, io/*), loaded on demand.
// readDrop(file) -> { ok, error?, kind, name, rows, project, partial, cites, unmapped, warnings, source }   source 'file' | 'pdf'; nothing is opened or written.
// buildNow(api, st, drop, mergeOpts) -> buildProject result plus { crit, dcma }.
// shortcut: a workbook is read as one table (first sheet with data, first row = headers); a Gantt-style layout falls back to the importer's project reader.
export const isPdfName = (n: string | null | undefined): boolean => /\.pdf$/i.test(n || '');
const isSheet = (n: string | null | undefined): boolean => /\.(xlsx|xlsm|csv|txt)$/i.test(n || '');

export interface DropFileLike {
  name?: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

export interface DropReadResult {
  ok: boolean;
  error?: string;
  detail?: string;
  kind?: string;
  name: string;
  source?: 'file' | 'pdf';
  rows?: number;
  project?: { activities?: unknown[]; ext?: { ns?: { startDate?: string } }; [key: string]: unknown } | null;
  partial?: unknown;
  cites?: unknown;
  unmapped?: unknown[];
  warnings?: unknown[];
  items?: unknown[];
}

export interface SeamMergeOpts {
  keepUnmatched?: boolean;
  realistic?: boolean;
  [key: string]: unknown;
}

export interface SeamApi {
  engine: () => { solveCPM: (project: unknown) => { critical: unknown; [key: string]: unknown }; [key: string]: unknown };
  app: {
    builderOpen: (payload: { project: unknown; problems: unknown[]; startDate?: string; code?: string }, mode: string) => Promise<unknown>;
  };
}

export interface SeamBuildResult {
  ok: boolean;
  project?: { ext?: { ns?: { startDate?: string } }; [key: string]: unknown };
  realistic?: unknown;
  warnings?: unknown[];
  crit: unknown;
  dcma: unknown;
  [key: string]: unknown;
}

const errText = (e: unknown): string => {
  const m = e && typeof e === 'object' && 'message' in e ? (e as { message?: unknown }).message : e;
  return String(m || e);
};

export async function readDrop(file: DropFileLike): Promise<DropReadResult> {
  const name = file.name || 'file';
  try {
    const { MAX_UPLOAD_BYTES } = await import('../../../io/uploadGuard.js');
    if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: 'too_large', name };
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const A = await import('../../../analysis/newschedule/adapter.js');
    if (isPdfName(name) || (bytes[0] === 0x25 && bytes[1] === 0x50)) {
      const [{ pdfToText }, { pdfToAnswers }] = await Promise.all([
        import('../../../io/pdfText.js'),
        import('../../../analysis/newschedule/pdf.js'),
      ]);
      const r = pdfToAnswers((await pdfToText(bytes)).text, { name });
      if (r.status === 'unreadable') return { ok: false, error: 'pdf_unreadable', name };
      return { ok: true, kind: 'PDF', name, source: 'pdf', rows: 0, project: null, partial: r.partial, cites: r.cites, unmapped: [], warnings: r.warnings || [], items: r.items || [] };
    }
    if (isSheet(name)) {
      const { grids } = await import('../../../io/importTemplates.js');
      const { csvToWorkbook } = await import('../../../io/xlsxGantt.js');
      const sheets = grids(/\.(csv|txt)$/i.test(name) ? csvToWorkbook(buf) : buf) as Array<{ name: string; grid: unknown[][] }>;
      const sh = sheets.find((s) => s.grid.length > 1);
      if (sh) {
        const r = A.fileToAnswers({ kind: 'rows', headers: sh.grid[0].map(String), rows: sh.grid.slice(1), sheet: sh.name, name });
        if (r.ok && r.project && r.project.activities.length) {
          return { ok: true, kind: /\.csv$/i.test(name) ? 'CSV' : 'XLSX', name, source: 'file', rows: r.project.activities.length, ...pick(r) };
        }
      }
    }
    const { readSchedule } = await import('../../../io/readSchedule.js');
    const rd = readSchedule(buf, name) as { kind: string; project?: unknown; meta?: { day0?: unknown } };
    if (rd.kind === 'SM') return { ok: false, error: 'unsupported', name };
    const r = A.fileToAnswers({ kind: 'project', project: rd.project, startDate: rd.meta && rd.meta.day0 ? String(rd.meta.day0).slice(0, 10) : undefined });
    return { ok: !!r.ok, error: r.ok ? undefined : 'no_activities', kind: rd.kind, name, source: 'file', rows: r.project ? r.project.activities.length : 0, ...pick(r) };
  } catch (e: unknown) {
    return { ok: false, error: 'read_failed', detail: errText(e), name };
  }
}

const pick = (r: { project?: DropReadResult['project']; partial?: unknown; cites?: unknown; unmapped?: unknown[]; warnings?: unknown[] }) => ({
  project: r.project,
  partial: r.partial,
  cites: r.cites,
  unmapped: r.unmapped || [],
  warnings: r.warnings || [],
});

export async function buildNow(api: SeamApi, st: unknown, drop: DropReadResult | null | undefined, mergeOpts: SeamMergeOpts = {}): Promise<SeamBuildResult> {
  const [{ buildProject }, { scheduleApi }, { preExportDcma }] = await Promise.all([
    import('../../../analysis/newschedule/build.js'),
    import('../../../agent/scheduleApi.js'),
    import('../../../analysis/quality/preExport.js'),
  ]);
  const E = api.engine();
  const res = (buildProject as (s: unknown, o: Record<string, unknown>) => unknown)(st, {
    schedule: scheduleApi({ E }),
    file: drop && drop.project ? { project: drop.project } : null,
    mergeOpts,
    today: new Date().toISOString().slice(0, 10),
  }) as SeamBuildResult;
  if (!res.ok) return { ...res, crit: null, dcma: null };
  if (mergeOpts.realistic) { // T-GEN-01: SchedGen fills what the template leaves out (types, quantities, crews, costs, ranges, fields, formulas, filters, scripts); given fields stay
    const SG = (await import('../../../schedgen/index.js')) as {
      enrich: (p: unknown, o: Record<string, unknown>) => { summary?: unknown; [key: string]: unknown };
      loadLibrary: () => Promise<unknown>;
      applyEnrichment: (p: unknown, pr: unknown) => SeamBuildResult['project'];
    };
    const pr = SG.enrich(res.project, { library: await SG.loadLibrary() });
    res.project = SG.applyEnrichment(res.project, pr);
    res.realistic = pr.summary;
  }
  let crit: unknown = null;
  let dcma: unknown = null;
  try {
    const cpm = E.solveCPM(res.project);
    crit = cpm.critical;
    dcma = preExportDcma(res.project, cpm);
  } catch (e: unknown) {
    dcma = null;
    res.warnings = [...(res.warnings || []), { kind: 'check_failed', detail: errText(e) }];
  }
  return { ...res, crit, dcma };
}

export async function accept(api: SeamApi, res: { project: { ext: { ns: { startDate?: string } }; [key: string]: unknown } }, code?: string): Promise<void> {
  await api.app.builderOpen({ project: res.project, problems: [], startDate: res.project.ext.ns.startDate, code }, 'new');
}
