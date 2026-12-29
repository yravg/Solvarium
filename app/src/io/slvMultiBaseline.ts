import { engineApi } from '../engine/engineApi.js';
import { readBaselines } from '../analysis/baselines/baselines.js';
import { encodeSlvDocument, decodeSlvDocument, buildSlvDocument, SLV_MIME } from './slvFormat.js';

export interface PickedBaseline {
  slot: string;
  baseline: Record<string, any>;
}

export type MultiBaselineExportResult =
  | {
      ok: true;
      format: string;
      name: string;
      mime: string;
      bytes: Uint8Array;
      text?: string;
      baselineCount: number;
      slots: Record<string, string>;
      engine: string;
    }
  | { ok: false; error: string };

export type MultiBaselineImportResult =
  | {
      ok: true;
      project?: Record<string, any>;
      baselines: { list: Record<string, any>[]; slots: Record<string, string>; evmSlot: string };
    }
  | { ok: false; error: string };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v == null ? null : v));

function assignedBaselines(project: any): { bl: any; picked: PickedBaseline[] } {
  const bl = readBaselines(project);
  const byId = new Map<string, any>((bl.list || []).map((b: any) => [b.id, b]));
  const slots: Record<string, any> = bl.slots || {};
  const orderedSlots = ['project', 'primary', 'secondary', 'tertiary'];
  const picked: PickedBaseline[] = [];
  const seen = new Set<string>();
  for (const slot of orderedSlots) {
    const id = slots[slot];
    if (id && byId.has(id) && !seen.has(id)) {
      seen.add(id);
      picked.push({ slot, baseline: byId.get(id) });
    }
  }
  for (const b of bl.list || []) {
    if (!seen.has(b.id)) picked.push({ slot: 'unassigned', baseline: b });
  }
  return { bl, picked };
}

const XML_ESC_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
function xmlEsc(s: unknown): string {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => XML_ESC_MAP[c] || c);
}

function buildMultiBaselineXer(project: any, picked: PickedBaseline[]): string {
  const lines = [
    'ERMHDR\t20.12\t2026-12-17\tProject\tSolvarium\tSolvarium\tdbxDatabaseNoName\tProject Management\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\torig_proj_id\tbase_type_id\tproj_short_name\tplan_start_date\tsum_base_proj_id\tslv_slot',
  ];
  const baseProjId = 1000;
  lines.push(`%R\t${baseProjId}\t\t\t${String(project.name || 'PROJ').replace(/\t/g, ' ')}\t2026-01-01 08:00\t${picked[0] ? baseProjId + 1 : ''}\tcurrent`);
  picked.forEach(({ slot, baseline }, idx) => {
    const pid = baseProjId + idx + 1;
    lines.push(`%R\t${pid}\t${baseProjId}\t${baseline.type || 'Initial Planning Baseline'}\t${String(baseline.name || baseline.id).replace(/\t/g, ' ')}\t2026-01-01 08:00\t\t${slot}`);
  });
  lines.push('%T\tTASK');
  lines.push('%F\ttask_id\tproj_id\ttask_code\ttask_name\ttarget_drtn_hr_cnt');
  let tid = 1;
  for (const a of project.activities || []) {
    lines.push(`%R\t${tid++}\t${baseProjId}\t${a.id}\t${String(a.name || a.id).replace(/\t/g, ' ')}\t${Number(a.dur || 0) * 8}`);
  }
  picked.forEach(({ baseline }, idx) => {
    const pid = baseProjId + idx + 1;
    const snapActs = (baseline.snapshot && baseline.snapshot.activities) || baseline.activities || [];
    for (const a of snapActs) {
      lines.push(`%R\t${tid++}\t${pid}\t${a.id}\t${String(a.name || a.id).replace(/\t/g, ' ')}\t${Number(a.dur || 0) * 8}`);
    }
  });
  lines.push('%E');
  return lines.join('\r\n');
}

function buildMultiBaselineP6Xml(project: any, picked: PickedBaseline[]): string {
  const projXml = (id: number, name: string, slot: string, acts: any[], isBaseline: boolean) => {
    const actsXml = (acts || []).map((a) => `      <Activity><Id>${xmlEsc(a.id)}</Id><Name>${xmlEsc(a.name || a.id)}</Name><PlannedDuration>${Number(a.dur || 0) * 8}</PlannedDuration></Activity>`).join('\n');
    const tag = isBaseline ? 'BaselineProject' : 'Project';
    return `  <${tag} ObjectId="${id}" Slot="${xmlEsc(slot)}">\n    <Name>${xmlEsc(name)}</Name>\n    <Activities>\n${actsXml}\n    </Activities>\n  </${tag}>`;
  };
  const blocks = [projXml(1000, project.name || 'Project', 'current', project.activities || [], false)];
  picked.forEach(({ slot, baseline }, idx) => {
    const acts = (baseline.snapshot && baseline.snapshot.activities) || baseline.activities || [];
    blocks.push(projXml(1001 + idx, baseline.name || baseline.id, slot, acts, true));
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<APIBusinessObjects xmlns="http://xmlns.oracle.com/Primavera/P6/V20.12/API/BusinessObjects">\n${blocks.join('\n')}\n</APIBusinessObjects>\n`;
}

export function exportMultiBaseline(project: any, format = 'slv'): MultiBaselineExportResult {
  const fmt = String(format || 'slv').toLowerCase();
  const { bl, picked } = assignedBaselines(project);
  const baseName = String((project && project.name) || 'schedule').replace(/[^a-z0-9._-]+/gi, '_');

  if (fmt === 'slv') {
    const res = encodeSlvDocument(project, { baselines: bl });
    return {
      ok: true,
      format: 'slv',
      name: `${baseName}.slv`,
      mime: SLV_MIME,
      bytes: res.bytes,
      baselineCount: picked.length,
      slots: bl.slots || {},
      engine: res.engine,
    };
  }
  if (fmt === 'json') {
    const payload = { format: 'SLV_MULTI_BASELINE_JSON', project: clone(project), baselines: clone(bl) };
    const text = JSON.stringify(payload, null, 2);
    return {
      ok: true,
      format: 'json',
      name: `${baseName}.baselines.json`,
      mime: 'application/json',
      bytes: new TextEncoder().encode(text),
      text,
      baselineCount: picked.length,
      slots: bl.slots || {},
      engine: 'js',
    };
  }
  if (fmt === 'xer') {
    const wasmOut: any = engineApi.slvExportForeign(buildSlvDocument(project, { baselines: bl }), 'xer', () => null);
    const text = (wasmOut && wasmOut.ok && typeof wasmOut.text === 'string' && wasmOut.text.includes('%T\tPROJECT'))
      ? wasmOut.text
      : buildMultiBaselineXer(project, picked);
    return {
      ok: true,
      format: 'xer',
      name: `${baseName}.multibaseline.xer`,
      mime: 'text/plain;charset=utf-8',
      bytes: new TextEncoder().encode(text),
      text,
      baselineCount: picked.length,
      slots: bl.slots || {},
      engine: wasmOut && wasmOut.ok ? (engineApi.lastEngine || 'wasm') : 'js',
    };
  }
  if (fmt === 'p6xml') {
    const text = buildMultiBaselineP6Xml(project, picked);
    return {
      ok: true,
      format: 'p6xml',
      name: `${baseName}.multibaseline.xml`,
      mime: 'application/xml;charset=utf-8',
      bytes: new TextEncoder().encode(text),
      text,
      baselineCount: picked.length,
      slots: bl.slots || {},
      engine: 'js',
    };
  }
  return { ok: false, error: `Unsupported multi-baseline format: ${fmt}` };
}

export function importMultiBaseline(format: string, data: string | Uint8Array | ArrayBuffer): MultiBaselineImportResult {
  const fmt = String(format || 'slv').toLowerCase();
  if (fmt === 'slv') {
    const res = decodeSlvDocument(data);
    return { ok: true, project: res.project, baselines: res.project.baselines || { list: [], slots: {}, evmSlot: 'project' } };
  }
  const text = typeof data === 'string' ? data : new TextDecoder('utf-8').decode(data);
  if (fmt === 'json') {
    const obj = JSON.parse(text);
    const proj = obj.project || obj;
    const baselines = obj.baselines || proj.baselines || { list: [], slots: {}, evmSlot: 'project' };
    proj.baselines = baselines;
    return { ok: true, project: proj, baselines };
  }
  if (fmt === 'xer') {
    const lines = text.split(/\r?\n/);
    let tbl = '';
    let fields: string[] = [];
    const projRows: Record<string, string>[] = [];
    const taskRows: Record<string, string>[] = [];
    for (const line of lines) {
      if (line.startsWith('%T\t')) { tbl = line.slice(3).trim(); fields = []; }
      else if (line.startsWith('%F\t')) { fields = line.slice(3).split('\t'); }
      else if (line.startsWith('%R\t')) {
        const vals = line.slice(3).split('\t');
        const row: Record<string, string> = {};
        fields.forEach((f, i) => { row[f] = vals[i] ?? ''; });
        if (tbl === 'PROJECT') projRows.push(row);
        else if (tbl === 'TASK') taskRows.push(row);
      }
    }
    const list: Record<string, any>[] = [];
    const slots: Record<string, string> = {};
    for (const pr of projRows) {
      if (!pr.orig_proj_id) continue;
      const bid = `BL-${pr.proj_id}`;
      const acts = taskRows.filter((t) => t.proj_id === pr.proj_id).map((t) => ({
        id: t.task_code,
        name: t.task_name,
        dur: Math.round(Number(t.target_drtn_hr_cnt || 0) / 8),
      }));
      list.push({ id: bid, name: pr.proj_short_name || bid, type: pr.base_type_id || 'Initial Planning Baseline', snapshot: { activities: acts } });
      if (pr.slv_slot && ['project', 'primary', 'secondary', 'tertiary'].includes(pr.slv_slot)) slots[pr.slv_slot] = bid;
    }
    return { ok: true, baselines: { list, slots, evmSlot: 'project' } };
  }
  if (fmt === 'p6xml') {
    const list: Record<string, any>[] = [];
    const slots: Record<string, string> = {};
    const re = /<BaselineProject\b[^>]*ObjectId="([^"]+)"[^>]*Slot="([^"]*)"[^>]*>([\s\S]*?)<\/BaselineProject>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const bid = `BL-${m[1]}`;
      const slot = m[2];
      const nameM = m[3].match(/<Name>([\s\S]*?)<\/Name>/);
      const acts: Array<{ id: string; name: string; dur: number }> = [];
      const are = /<Activity>[\s\S]*?<Id>([\s\S]*?)<\/Id>[\s\S]*?<Name>([\s\S]*?)<\/Name>[\s\S]*?<PlannedDuration>([\s\S]*?)<\/PlannedDuration>[\s\S]*?<\/Activity>/g;
      let am: RegExpExecArray | null;
      while ((am = are.exec(m[3]))) acts.push({ id: am[1], name: am[2], dur: Math.round(Number(am[3] || 0) / 8) });
      list.push({ id: bid, name: nameM ? nameM[1] : bid, type: 'Initial Planning Baseline', snapshot: { activities: acts } });
      if (slot && ['project', 'primary', 'secondary', 'tertiary'].includes(slot)) slots[slot] = bid;
    }
    return { ok: true, baselines: { list, slots, evmSlot: 'project' } };
  }
  return { ok: false, error: `Unsupported multi-baseline import format: ${fmt}` };
}
