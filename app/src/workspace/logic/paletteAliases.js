// Planner vocabulary for the Ctrl+K palette (strict review 2026-10-05, UX-20 / UX-07 / UX-15). The palette search matches labels and
// keywords; the words planners type ("DCMA", "14 point", "what-if", "longest path", "export xer", and their Indonesian forms) are not in
// any label, so each row here adds them as keywords to the commands that do that job. Pure: withAliases(cmds) returns new command objects.
// To grow the list: add the term to the row of the command it should reach (ids: built-in id, 'open:<feature>' or 'tab:<key>').
export const ALIASES = [
  { ids: ['open:F85', 'tab:valid'], terms: ['dcma', 'dcma 14', '14 point', '14-point', '14 poin', 'schedule quality', 'quality check', 'health check', 'kualitas jadwal', 'pemeriksaan kesehatan', 'acumen'] },
  { ids: ['open:F80'], terms: ['what-if', 'what if', 'whatif', 'scenario', 'skenario', 'bagaimana jika', 'andai'] },
  { ids: ['critical-path'], terms: ['critical path', 'longest path', 'driving path', 'jalur kritis', 'lintasan kritis', 'jalur terpanjang', 'cpm path'] },
  { ids: ['open:F12'], terms: ['export xer', 'xer', 'p6 export', 'export p6', 'ekspor xer', 'ekspor'] },
  { ids: ['level'], terms: ['level', 'resource level', 'levelling', 'leveling', 'ratakan', 'perataan', 'tingkatkan sumber daya'] },
  { ids: ['optimize'], terms: ['optimise', 'optimize', 'optimasi', 'optimalkan', 'accelerate', 'percepat'] },
  { ids: ['open:F36'], terms: ['compare', 'baseline', 'variance', 'bandingkan', 'perbandingan'] },
  { ids: ['open:F66'], terms: ['monte carlo', 'p80', 'p50', 'risk analysis', 'qsra', 'analisis risiko'] },
  { ids: ['close-all-windows'], terms: ['close all', 'close windows', 'tutup semua', 'tutup jendela'] },
  { ids: ['tab:dash'], terms: ['dashboard', 'kpi', 'overview', 'dasbor', 'ringkasan'] },
];

const index = () => { const m = new Map(); for (const a of ALIASES) for (const id of a.ids) m.set(id, [...(m.get(id) || []), ...a.terms]); return m; };
let IDX = null;
export function withAliases(cmds) {
  IDX = IDX || index();
  return cmds.map(c => (IDX.has(c.id) ? { ...c, aliases: IDX.get(c.id) } : c)); // searchCommands ranks an alias hit just under a label word hit
}
