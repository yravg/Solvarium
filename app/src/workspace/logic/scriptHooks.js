// Wave D / scripts (Spider help: Script properties, Scripts Table, Scripts window, Script history window, Script library). Pure.
//   hookScripts(list, trigger) / runHooks(list, trigger, runOne, { guard })   scripts flagged "Execute after ..." (perf | cost | sched), in table order
//   addHistory / historyRepeat                                              the repeat-scripts list of this session (Time + Script), newest first
//   groupsOf / inGroup / putInGroup / executeGroup                          the Scripts window: groups, Put into group, Execute group, multi-select
//   insertAt / loadFrom / sameCode                                          Insert from file, Load from file, unique Code
//   fileListText / readFileList / loadFileList                              the Script library as a list of name + file path
// ASSUMED (the help does not say): a hook that ends with exit 2 stops the hooks after it; a hook never starts hooks of its own trigger again; history keeps 200 rows.
export const TRIGGERS = ['perf', 'cost', 'sched'];
export const HISTORY_MAX = 200;

export const hookScripts = (list, trigger) => (TRIGGERS.includes(trigger) ? (list || []).filter(s => s.hooks && s.hooks[trigger]) : []);

const safe = (runOne, s) => { try { return runOne(s) || { exit: 0 }; } catch (e) { return { exit: 2, error: String((e && e.message) || e) }; } };

/** Runs the scripts of one trigger in table order; rows [{ id, name, trigger, exit }]. guard = { busy } shared by the caller: a hook run inside a hook run is skipped. */
export function runHooks(list, trigger, runOne, o = {}) {
  const g = o.guard;
  if (g && g.busy) return [];
  if (g) g.busy = true;
  const rows = [];
  try {
    for (const s of hookScripts(list, trigger)) {
      const r = safe(runOne, s);
      rows.push({ id: s.id, name: s.name, trigger, exit: r.exit, ...(r.error ? { error: r.error } : {}) });
      if (r.exit === 2) break;
    }
  } finally { if (g) g.busy = false; }
  return rows;
}

// ---------------------------------------------------------------- history
/** entry { name, text, at, exit } */
export const addHistory = (hist, e) => [e, ...(hist || [])].slice(0, HISTORY_MAX);
export const historyRepeat = (hist, i) => (hist && hist[i]) || null;

// ---------------------------------------------------------------- groups
export const groupsOf = (list) => [...new Set((list || []).map(s => (s.group || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
export const inGroup = (list, g) => (!g ? [...(list || [])] : (list || []).filter(s => (s.group || '').trim() === g));
export function putInGroup(list, ids, g) {
  const name = String(g || '').trim(), set = new Set(ids);
  return list.map(s => {
    if (!set.has(s.id)) return s;
    if (name) return { ...s, group: name };
    const { group, ...rest } = s; // eslint-disable-line no-unused-vars
    return rest;
  });
}
/** group name, or ids (the selected rows) when group is null; always in table order. Stops at the first exit 2. -> { rows, exit } */
export function executeGroup(list, group, runOne, o = {}) {
  const pick = o.ids ? (list || []).filter(s => o.ids.includes(s.id)) : inGroup(list, group);
  const rows = []; let exit = 0;
  for (const s of pick) {
    const r = safe(runOne, s);
    rows.push({ id: s.id, name: s.name, exit: r.exit });
    exit = Math.max(exit, r.exit | 0);
    if (r.exit === 2) break;
  }
  return { rows, exit };
}

// ---------------------------------------------------------------- files
export const insertAt = (text, add, at) => { const i = Math.max(0, Math.min(String(text).length, at | 0)); return String(text).slice(0, i) + add + String(text).slice(i); };
export const loadFrom = (script, text, filePath) => ({ ...script, text: String(text), filePath: filePath || script.filePath });
export const sameCode = (list, id, code) => !!code && (list || []).some(s => s.id !== id && String(s.code || '').toLowerCase() === String(code).toLowerCase());

const cell = (v) => String(v).replace(/[\t\r\n]+/g, ' ');
export const fileListText = (list) => (list || []).filter(s => s.filePath).map(s => cell(s.name) + '\t' + cell(s.filePath) + '\n').join('');
export const readFileList = (text) => String(text || '').split(/\r?\n/).filter(l => l.includes('\t')).map(l => { const i = l.indexOf('\t'); return { name: l.slice(0, i), filePath: l.slice(i + 1) }; });
/** readFile(path) -> text | null. Readable files become scripts ({ name, text, filePath }); the names of the others come back in `missing`. */
export function loadFileList(text, readFile) {
  const scripts = [], missing = [];
  for (const r of readFileList(text)) { const t = readFile(r.filePath); if (t == null) missing.push(r.name); else scripts.push({ name: r.name, text: t, filePath: r.filePath }); }
  return { scripts, missing };
}
