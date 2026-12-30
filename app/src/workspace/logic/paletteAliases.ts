// Planner vocabulary for the Ctrl+K palette (strict review 2026-10-05, UX-20 / UX-07 / UX-15). The palette search matches labels and
// keywords; the words planners type ("DCMA", "14 point", "what-if", "longest path", "export xer", and their Indonesian forms) are not in
// any label, so each row here adds them as keywords to the commands that do that job. Pure: withAliases(cmds) returns new command objects.
// To grow the list: add the term to the row of the command it should reach (ids: built-in id, 'open:<feature>' or 'tab:<key>').
export interface PaletteAliasGroup {
  ids: string[];
  terms: string[];
}

export interface ForensicAliasGroup {
  to: string[];
  terms: string[];
}

export interface PaletteCommandLike {
  id: string;
  aliases?: string[];
  [key: string]: unknown;
}

export const ALIASES: PaletteAliasGroup[] = [
  { ids: ['open:F85', 'tab:valid'], terms: ['dcma', 'dcma 14', '14 point', '14-point', '14 poin', 'schedule quality', 'quality check', 'health check', 'kualitas jadwal', 'pemeriksaan kesehatan', 'acumen'] },
  { ids: ['open:F80'], terms: ['what-if', 'what if', 'whatif', 'scenario', 'skenario', 'bagaimana jika', 'andai'] },
  { ids: ['critical-path'], terms: ['critical path', 'longest path', 'driving path', 'jalur kritis', 'lintasan kritis', 'jalur terpanjang', 'cpm path'] },
  { ids: ['open:F12'], terms: ['export xer', 'xer', 'p6 export', 'export p6', 'ekspor xer', 'ekspor', 'export xml', 'ms project xml', 'msp xml', 'spider export', 'spider json', 'export sprj', 'sprj'] },
  { ids: ['open:F16'], terms: ['import xml', 'import mpp', 'ms project', 'ms project xml', 'msp xml', 'sprj', '.sprj', 'spider import', 'import xer'] },
  { ids: ['open:F11'], terms: ['task usage', 'resource usage', 'assignments'] },
  { ids: ['open:F17'], terms: ['resource sheet', 'resource master'] },
  { ids: ['open:F14'], terms: ['resource graph', 'resource usage', 'overallocated', 'peak workload'] },
  { ids: ['open:F51'], terms: ['multi-resource', 'multi-resources', 'crews'] },
  { ids: ['open:F06'], terms: ['slack', 'total slack', 'free slack'] },
  { ids: ['open:F209', 'open:F36'], terms: ['tracking gantt', 'baseline bars', 'finish variance'] },
  { ids: ['open:F218', 'open:F34'], terms: ['status date', '% complete', 'percent complete', 'update progress', 'volumes'] },
  { ids: ['open:F44'], terms: ['spider rsc', 'resource critical path', 'levelling summary'] },
  { ids: ['tab:data'], terms: ['task sheet', 'operations'] },
  { ids: ['level'], terms: ['level', 'resource level', 'levelling', 'leveling', 'ratakan', 'perataan', 'tingkatkan sumber daya'] },
  { ids: ['optimize'], terms: ['optimise', 'optimize', 'optimasi', 'optimalkan', 'accelerate', 'percepat'] },
  { ids: ['open:F36'], terms: ['compare', 'baseline', 'variance', 'bandingkan', 'perbandingan'] },
  { ids: ['open:F66'], terms: ['monte carlo', 'p80', 'p50', 'risk analysis', 'qsra', 'analisis risiko'] },
  { ids: ['close-all-windows'], terms: ['close all', 'close windows', 'tutup semua', 'tutup jendela'] },
  { ids: ['tab:dash'], terms: ['dashboard', 'kpi', 'overview', 'dasbor', 'ringkasan'] },
  // AUD2-D5: weather and portfolio; the forensic words are in FORENSIC below
  { ids: ['sub:risk.weather'], terms: ['weather', 'weather window', 'wow', 'waiting on weather', 'cuaca'] },
  { ids: ['sub:projects.portfolio'], terms: ['portfolio', 'portofolio'] },
];

// AUD2-D5: forensic / P6 words keyed by the command that does the job (aud2-forensic F110..F113). A row whose command is not in this build
// falls back to the next id of `to`, the closest existing screen, so the words land somewhere before and after those screens merge.
export const FORENSIC: ForensicAliasGroup[] = [
  { to: ['open:F110', 'open:F19'], terms: ['retained logic', 'retained', 'progress override', 'actual dates', 'calculation options', 'calc options', 'scheduling options'] },
  { to: ['open:F110', 'critical-path'], terms: ['longest path', 'float path', 'float paths', 'multiple float paths'] },
  { to: ['open:F111', 'sub:assurance.quality'], terms: ['oos', 'out-of-sequence', 'out of sequence'] },
  { to: ['open:F112', 'sub:forensics.compare'], terms: ['as-built', 'as built', 'as-planned', 'as planned'] },
  { to: ['open:F113', 'sub:forensics.tia'], terms: ['tia', 'time impact', 'time impact analysis', 'fragnet', '29r-03', 'mip 3.7', 'analisis dampak waktu'] },
  { to: ['open:F113', 'sub:forensics.windows'], terms: ['window analysis', 'windows analysis', 'windows', 'contemporaneous', 'analisis jendela'] },
  { to: ['open:F113', 'sub:forensics.eot'], terms: ['claim', 'claims', 'eot', 'extension of time', 'delay claim', 'klaim', 'perpanjangan waktu'] },
];

const index = (): Map<string, string[]> => {
  const m = new Map<string, string[]>();
  for (const a of ALIASES) for (const id of a.ids) m.set(id, [...(m.get(id) || []), ...a.terms]);
  return m;
};
let IDX: Map<string, string[]> | null = null;
export function withAliases<T extends PaletteCommandLike>(cmds: T[]): T[] {
  IDX = IDX || index();
  const have = new Set(cmds.map(c => c.id)), m = new Map(IDX);
  for (const r of FORENSIC) { const id = r.to.find(x => have.has(x)); if (id) m.set(id, [...(m.get(id) || []), ...r.terms]); }
  return cmds.map(c => (m.has(c.id) ? { ...c, aliases: m.get(c.id) } : c)); // searchCommands ranks an alias hit just under a label word hit
}
