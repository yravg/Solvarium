import { readMetricXml } from './acumenMetricsXml.ts';
import { readAfwTree, readAfwMetrics, readRiskOutputs, storedRisk } from './afw.ts';
import { readActivityUncertainty, readBook, readRiskRegister, parseUncertaintyTemplate, parseEventTemplate, sniffAcumen } from './acumenRisk.ts';
import { safeUnzip } from './safeZip.ts';

export type HistogramEntry = readonly [number, number];

export interface AcumenProjectImportResult {
  name: string;
  rows: Record<string, any>[];
  iterations: number;
  finish: HistogramEntry[];
  p50: number | null;
  p80: number | null;
  unc: { rows: Record<string, any>[] } | null;
  register: Record<string, any> | null;
  skipped: number;
  uncSkipped: number;
  registerSkipped: number;
  links: number;
}

const limit = 256 * 1024 * 1024;
async function unpack(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes[0] !== 31 || bytes[1] !== 139) return bytes;
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of stream as any) {
    size += chunk.length;
    if (size > limit) throw new Error('File exceeds 256 MiB');
    chunks.push(chunk);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}

export function quantile(table: readonly HistogramEntry[] | null | undefined, fraction: number): number | null {
  if (!table?.length) return null;
  let rank = Math.ceil(table.reduce((n, [, count]) => n + count, 0) * fraction);
  for (const [v, n] of [...table].sort((a, b) => a[0] - b[0])) if ((rank -= n) <= 0) return v;
  return null;
}

export function projectImport(tree: { root: Record<string, any>; objs: Map<any, any> }, index: number): AcumenProjectImportResult {
  const resolve = (v: any) => (v?.ref != null ? tree.objs.get(v.ref) : v);
  const project = resolve(tree.root.Projects[index]);
  const result = storedRisk(tree, index);
  const finish: HistogramEntry[] = result.project?.finish || [];
  const iterations = project.RiskAnalysis?.Outputs?.IterationsRun ?? finish.reduce((n, [, count]) => n + count, 0);
  const unc: Record<string, any>[] = [], rows: Record<string, any>[] = [], ids = new Set<string>();
  let skipped = 0;
  for (const entry of project.ActivityList || []) {
    const a = resolve(entry), id = resolve(a.Id), name = resolve(a.Description);
    if (typeof id !== 'string' || !id) throw new Error('AFW: invalid activity ID');
    if (ids.has(id)) throw new Error('AFW: duplicate activity ID');
    ids.add(id);
    const hist = result.activities.get(id)?.finish;
    rows.push({ id, name: typeof name === 'string' ? name : '', start: a.EarlyStart, finish: a.EarlyFinish, p50: quantile(hist, .5), p80: quantile(hist, .8) });
    const u = resolve(a.DurationUncertainty), rem = a.RemainingDuration;
    if (!u?.UseUncertainty || !(rem > 0)) continue;
    if (u.Type !== 0 || ![rem, u.Min, u.Mode, u.Max].every(Number.isFinite) || !(u.Max > 0 && u.Min >= 0 && u.Min <= u.Mode && u.Mode <= u.Max)) { skipped++; continue; }
    unc.push({ id, shape: 'tri', rem, minPct: u.Min / rem, mlPct: u.Mode / rem, maxPct: u.Max / rem, poe: a.ExistancePct ?? 1 });
  }
  const uncSkipped = skipped;
  const events: any[] = resolve(project.RiskRegister)?.Events || [];
  const unsupported = events.some(e => resolve(e).DistributionType !== 0 || ![0, 1].includes(resolve(e).Type));
  const register: Record<string, any> | null = result.register?.events.length ? result.register : null;
  if (unsupported) skipped += events.length;
  if (register) {
    const byId = new Map<any, Record<string, any>>(register.events.map((e: Record<string, any>) => [e.id, e]));
    if (byId.size !== register.events.length) skipped++;
    const pairs = new Set<string>(), mapped = new Map<any, Record<string, any>[]>();
    const valid = (v: Record<string, any>) => [v.minProb, v.maxProb, v.minDur, v.mlDur, v.maxDur].every(Number.isFinite) && v.minProb >= 0 && v.minProb <= v.maxProb && v.maxProb <= 1 && v.minDur <= v.mlDur && v.mlDur <= v.maxDur;
    for (const l of register.links) {
      const e = byId.get(l.risk);
      const pair = JSON.stringify([l.risk, l.act]);
      if (pairs.has(pair)) skipped++;
      pairs.add(pair);
      if (!mapped.has(l.risk)) mapped.set(l.risk, []);
      mapped.get(l.risk)!.push(l);
      if (!e || !ids.has(l.act) || !valid(l.cur) || (e.mitigation.enabled && !valid(l.post))) skipped++;
    }
    for (const e of register.events) if (e.enabled) {
      const links = mapped.get(e.id) || [];
      if (links.length && links.every(l => !l.cur.maxDur) && links.some(l => l.cur.maxProb > 0)) skipped++;
      if (e.mitigation.enabled && links.length && links.every(l => !l.post.maxDur) && links.some(l => l.post.maxProb > 0)) skipped++;
    }
  }
  const label = resolve(project.OriginalName) || resolve(project.Description);
  return { name: typeof label === 'string' ? label : String(index + 1), rows, iterations, finish, p50: quantile(finish, .5), p80: quantile(finish, .8),
    unc: unc.length ? { rows: unc } : null, register, skipped, uncSkipped, registerSkipped: skipped - uncSkipped, links: project.Links?.length || 0 };
}

export async function importAcumen(name: string, bytes: Uint8Array, mode = 'risk'): Promise<Record<string, any>> {
  if (!bytes.length || bytes.length > limit) throw new Error('Choose a nonempty file of at most 256 MiB');
  if (/\.riskoutputs$/i.test(name)) {
    const { iterations, activities, critical: flags, records } = readRiskOutputs(bytes, { summary: true });
    const critical = new Uint32Array(activities);
    for (let i = 0; i < flags.length; i++) critical[i % activities] += flags[i];
    const order = Uint32Array.from(critical, (_, i) => i).sort((a, b) => critical[b] - critical[a]);
    return { name, iterations, activities, critical, order, driving: records };
  }
  let b: Uint8Array;
  try { b = await unpack(bytes); } catch { throw new Error('Invalid, incomplete or oversized gzip stream'); }
  if (mode === 'metrics' && b[0] !== 2 && /\.(xml|aft)$/i.test(name) && b.length <= 4194304) {
    const encoding = b[0] === 255 ? 'utf-16le' : b[0] === 254 ? 'utf-16be' : 'utf-8';
    return { name, ...readMetricXml(new TextDecoder(encoding, { fatal: true }).decode(b)) };
  }
  if (/\.(afw|aft)$/i.test(name) || mode === 'metrics') {
    if (b[0] !== 2 || b.length < 10) throw new Error('Unsupported workbook encoding');
    const groups = readAfwMetrics(b).groups.filter((g: Record<string, any>) => g.name && g.metrics.length);
    if (mode === 'metrics') {
      if (!groups.length) throw new Error('No readable metric groups');
      return { name, groups };
    }
    const tree = readAfwTree(b) as { root: Record<string, any>; objs: Map<any, any> };
    if (!tree.root.Projects?.length) throw new Error('AFW: no projects');
    const projects: AcumenProjectImportResult[] = [];
    for (const [i, item] of tree.root.Projects.entries()) {
      projects.push(projectImport(tree, i));
      const base = item?.ref == null ? item : tree.objs.get(item.ref);
      for (const [j, scenario] of (base.VirtualProjects || []).entries()) {
        const virtual = projectImport({ root: { Projects: [scenario] }, objs: tree.objs }, 0);
        projects.push({ ...virtual, name: virtual.name + ' · ' + (j + 1) });
      }
    }
    return { name, groups, projects };
  }
  if (/\.zip$/i.test(name)) {
    const entries = Object.entries(safeUnzip(b, { filter: (f: Record<string, any>) => /\.(uncertaintytemplate|eventtemplate)$/i.test(f.name) && !f.name.startsWith('__MACOSX/') }));
    if (!entries.length || entries.length > 2) throw new Error('Expected one uncertainty or event template per type');
    const files: Record<string, any> = {};
    for (const [p, content] of entries) {
      const item = await importAcumen(p.split('/').pop()!, content as Uint8Array);
      if (Object.keys(item.files).some(k => k in files)) throw new Error('Duplicate risk templates');
      Object.assign(files, item.files);
    }
    return { files };
  }
  const kind = sniffAcumen(b);
  if (kind === 'eventtemplate') {
    const tpl = parseEventTemplate(b);
    if (!tpl.probs.length || !tpl.impacts.length) throw new Error('Empty risk matrix');
    return { files: { matrix: { name, tpl } } };
  }
  if (kind === 'uncertaintytemplate') {
    const tpl = parseUncertaintyTemplate(b);
    if (!tpl.items.length) throw new Error('Empty uncertainty template');
    return { files: { utpl: { name, ...tpl } } };
  }
  if (kind === 'xlsx') {
    const book: Record<string, any> = readBook(b);
    if (book.Events && book.Links) {
      const register = readRiskRegister(book);
      if (!register.events.length) throw new Error('Empty risk register');
      return { files: { register: { name, ...register } } };
    }
    const rows = readActivityUncertainty(book);
    if (!rows.length) throw new Error('Empty activity uncertainty export');
    return { files: { unc: { name, rows } } };
  }
  throw new Error('Unsupported risk input file');
}
