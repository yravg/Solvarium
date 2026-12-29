// Wave D / scripts (Spider help: Script properties, Scripts Table, Scripts window, Script history window, Script library). Pure.
//   hookScripts(list, trigger) / runHooks(list, trigger, runOne, { guard })   scripts flagged "Execute after ..." (perf | cost | sched), in table order
//   addHistory / historyRepeat                                              the repeat-scripts list of this session (Time + Script), newest first
//   groupsOf / inGroup / putInGroup / executeGroup                          the Scripts window: groups, Put into group, Execute group, multi-select
//   insertAt / loadFrom / sameCode                                          Insert from file, Load from file, unique Code
//   fileListText / readFileList / loadFileList                              the Script library as a list of name + file path
// ASSUMED (the help does not say): a hook that ends with exit 2 stops the hooks after it; a hook never starts hooks of its own trigger again; history keeps 200 rows.
export const TRIGGERS: string[] = ['perf', 'cost', 'sched'];
export type ScriptHookTrigger = 'perf' | 'cost' | 'sched';
export const HISTORY_MAX = 200;

export interface ScriptEntry {
  id?: string;
  name: string;
  code?: string;
  group?: string;
  text?: string;
  filePath?: string;
  hooks?: Partial<Record<ScriptHookTrigger, boolean>>;
}

export interface ScriptRunResult {
  exit: number;
  error?: string;
}

export interface ScriptHookRow {
  id?: string;
  name: string;
  trigger: string;
  exit: number;
  error?: string;
  [key: string]: unknown;
}

export interface ScriptHistoryEntry {
  name: string;
  text: string;
  at: number;
  exit: number;
}

export const hookScripts = (list: ScriptEntry[] | null | undefined, trigger: string): ScriptEntry[] =>
  ((TRIGGERS as readonly string[]).includes(trigger) ? (list || []).filter(s => s.hooks && s.hooks[trigger as ScriptHookTrigger]) : []);

const safe = (runOne: (s: ScriptEntry) => ScriptRunResult | null | undefined, s: ScriptEntry): ScriptRunResult => {
  try {
    return runOne(s) || { exit: 0 };
  } catch (e: unknown) {
    const msg = e && typeof e === 'object' && 'message' in e ? (e as { message?: unknown }).message : e;
    return { exit: 2, error: String(msg || e) };
  }
};

/** Runs the scripts of one trigger in table order; rows [{ id, name, trigger, exit }]. guard = { busy } shared by the caller: a hook run inside a hook run is skipped. */
export function runHooks<S extends ScriptEntry>(
  list: S[] | null | undefined,
  trigger: string,
  runOne: (s: S) => ScriptRunResult | null | undefined,
  o: { guard?: { busy: boolean } } = {},
): ScriptHookRow[] {
  const g = o.guard;
  if (g && g.busy) return [];
  if (g) g.busy = true;
  const rows: ScriptHookRow[] = [];
  try {
    for (const s of hookScripts(list, trigger) as S[]) {
      const r = safe(runOne as (s: ScriptEntry) => ScriptRunResult | null | undefined, s);
      rows.push({ id: s.id, name: s.name, trigger, exit: r.exit, ...(r.error ? { error: r.error } : {}) });
      if (r.exit === 2) break;
    }
  } finally { if (g) g.busy = false; }
  return rows;
}

// ---------------------------------------------------------------- history
/** entry { name, text, at, exit } */
export const addHistory = <T = ScriptHistoryEntry>(hist: T[] | null | undefined, e: T): T[] => [e, ...(hist || [])].slice(0, HISTORY_MAX);
export const historyRepeat = <T = ScriptHistoryEntry>(hist: T[] | null | undefined, i: number): T | null => (hist && hist[i]) || null;

// ---------------------------------------------------------------- groups
export const groupsOf = (list: ScriptEntry[] | null | undefined): string[] =>
  [...new Set((list || []).map(s => (s.group || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
export const inGroup = (list: ScriptEntry[] | null | undefined, g: string | null | undefined): ScriptEntry[] =>
  (!g ? [...(list || [])] : (list || []).filter(s => (s.group || '').trim() === g));

export function putInGroup<S extends ScriptEntry>(list: S[], ids: string[], g: unknown): S[] {
  const name = String(g || '').trim(), set = new Set(ids);
  return list.map(s => {
    if (!s.id || !set.has(s.id)) return s;
    if (name) return { ...s, group: name };
    const { group, ...rest } = s; // eslint-disable-line no-unused-vars
    return rest as S;
  });
}
/** group name, or ids (the selected rows) when group is null; always in table order. Stops at the first exit 2. -> { rows, exit } */
export function executeGroup(
  list: ScriptEntry[] | null | undefined,
  group: string | null | undefined,
  runOne: (s: ScriptEntry) => ScriptRunResult | null | undefined,
  o: { ids?: string[] } = {},
): { rows: Array<{ id?: string; name: string; exit: number }>; exit: number } {
  const pick = o.ids ? (list || []).filter(s => !!s.id && o.ids!.includes(s.id)) : inGroup(list, group);
  const rows: Array<{ id?: string; name: string; exit: number }> = []; let exit = 0;
  for (const s of pick) {
    const r = safe(runOne, s);
    rows.push({ id: s.id, name: s.name, exit: r.exit });
    exit = Math.max(exit, r.exit | 0);
    if (r.exit === 2) break;
  }
  return { rows, exit };
}

// ---------------------------------------------------------------- files
export const insertAt = (text: unknown, add: string, at: number): string => { const i = Math.max(0, Math.min(String(text).length, at | 0)); return String(text).slice(0, i) + add + String(text).slice(i); };
export const loadFrom = <S extends { filePath?: string }>(script: S, text: unknown, filePath?: string): S & { text: string; filePath?: string } => ({ ...script, text: String(text), filePath: filePath || script.filePath });
export const sameCode = (list: ScriptEntry[] | null | undefined, id: string, code: unknown): boolean =>
  !!code && (list || []).some(s => s.id !== id && String(s.code || '').toLowerCase() === String(code).toLowerCase());

const cell = (v: unknown): string => String(v).replace(/[\t\r\n]+/g, ' ');
export const fileListText = (list: ScriptEntry[] | null | undefined): string =>
  (list || []).filter(s => s.filePath).map(s => cell(s.name) + '\t' + cell(s.filePath) + '\n').join('');
export const readFileList = (text: unknown): Array<{ name: string; filePath: string }> =>
  String(text || '').split(/\r?\n/).filter(l => l.includes('\t')).map(l => { const i = l.indexOf('\t'); return { name: l.slice(0, i), filePath: l.slice(i + 1) }; });
/** readFile(path) -> text | null. Readable files become scripts ({ name, text, filePath }); the names of the others come back in `missing`. */
export function loadFileList(text: unknown, readFile: (path: string) => string | null | undefined): { scripts: Array<{ name: string; text: string; filePath: string }>; missing: string[] } {
  const scripts: Array<{ name: string; text: string; filePath: string }> = [], missing: string[] = [];
  for (const r of readFileList(text)) { const t = readFile(r.filePath); if (t == null) missing.push(r.name); else scripts.push({ name: r.name, text: t, filePath: r.filePath }); }
  return { scripts, missing };
}
