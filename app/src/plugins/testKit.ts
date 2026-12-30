// PLG-024 / PLG-023: the core of the extension test kit, shared by the command line (scripts/solvarium-ext.mjs test) and the Test kit tab of
// Dev Tools (F170). Every command of an extension runs on fixture projects through the real scope guard and host (plugins/guard.js +
// host.js) on a stub app, twice, and the two hashes are compared: the sol call transcript, the result, the proposals and the project after.
// Equal hashes pass; any difference (a random number, the clock) or a failed command fails. Windows run only when the caller gives
// `runWindow` (Dev Tools mounts the frame); engine rules are listed as not run (their runtime is the engine point host). Calendars and check
// sets a pack ships run on the fixture projects too (runData), twice, hashed the same way. No node imports.
//
//   stubApp(project, E)                       -> the mocked app behind the bridge (also the Dev Tools sandbox app): writes recorded, no screen
//   testExtension({ manifest, files }, o)     -> Promise<{ ok, rows: [{ kind, id, project, status: 'pass'|'fail'|'not run', hash, note }] }>
//     o = { E, projects: [{ name, project }], spawn, budgetMs, strict, runWindow(ext, window) -> Promise<{ ok, note }>, storage }
//   hash16(text)                              -> 16 hex chars (two 32-bit FNV-1a lanes): the same in node and the browser
import { createHost } from './host.ts';
import { guardHost, resetRateLimits } from './guard.ts';
import { runJsCommand } from './jsCommand.ts';

export interface TestExtensionRow {
  kind: string;
  id: string;
  project: string;
  status: 'pass' | 'fail' | 'not run';
  hash: string;
  note: string;
}

export interface TestExtensionOptions {
  E?: any;
  projects?: Array<{ name: string; project: any }>;
  spawn?: any;
  budgetMs?: number;
  strict?: boolean;
  runWindow?: (ext: any, w: any) => Promise<{ ok: boolean; note?: string }>;
  storage?: Storage | null;
}

export function stubApp(project: any, E: any) {
  return {
    E, project, baseline: E.solveCPM(project), order: E.makeOrder(project, 'LST'), commits: [] as string[], replies: [] as any[], toasts: [] as string[], opened: [] as any[],
    state: { startDate: '2024-07-15', tab: 'gantt', role: 'planner', selection: null as any },
    setState(p: any) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); },
    toastUndo(t: unknown) { this.toasts.push(String(t)); },
    wsCommit(p: any, label: string) { this.project = p; this.baseline = E.solveCPM(p); this.commits.push(label); return { ok: true }; },
    wsSetExt(id: string, data: any, label: string) { this.project = { ...this.project, ext: { ...(this.project.ext || {}), [id]: data } }; this.commits.push(label); return { ok: true }; },
    dragTable(mode?: string) { return E.computeDragTable(this.project, { mode }); },
    attachProposalImpact: (p: any) => p,
    agentReply(m: any) { this.replies.push(m); },
    wsOpen(id: string, props?: any, mode?: any) { this.opened.push([id, props || null, mode || null]); return { ok: true }; },
    wsFeature: () => null,
  };
}

export function hash16(text: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c ^ (i & 0xff), 0x01000193); }
  return ((a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'));
}

// shortcut: timing keys of the host's own logs (cmd.script reports) are dropped by name; an extension result that uses these names loses them from the hash
const HOST_TIMES = new Set(['ms', 'elapsedMs']);
// key-sorted JSON, so the hash does not depend on property order; functions and typed arrays become plain values
const stable = (x: unknown): string => JSON.stringify(x, (_k, v) => (typeof v === 'function' ? '[fn]' : ArrayBuffer.isView(v) ? Array.from(v as unknown as ArrayLike<number>) : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().filter((n) => !HOST_TIMES.has(n)).map((n) => [n, (v as Record<string, any>)[n]])) : v));
const textOf = (b: Uint8Array | string | null | undefined): string | null => (b == null ? null : typeof b === 'string' ? b : new TextDecoder().decode(b));

// the extension's own device / user / collection values (prefix airl.ws.x:<key>) start empty on every run and come back afterwards
function isolate(storage: Storage | null | undefined, key: string) {
  if (!storage) return { clear() {}, restore() {} };
  const pre = 'airl.ws.x:' + key, mine = () => { const out: string[] = []; for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(pre)) out.push(k); } return out; };
  const saved = Object.fromEntries(mine().map((k) => [k, storage.getItem(k)]));
  return { clear() { for (const k of mine()) storage.removeItem(k); }, restore() { this.clear(); for (const [k, v] of Object.entries(saved)) if (v != null) storage.setItem(k, v); } };
}

async function runOnce(ext: any, cmd: any, project: any, o: TestExtensionOptions) {
  resetRateLimits(); // the per-extension rate window: the second run must not meet the first run's calls
  const app = stubApp(structuredClone(project), o.E), record = { key: ext.manifest.key, version: ext.manifest.version, enabled: true, manifest: ext.manifest, files: ext.files };
  const transcript: any[] = [], confirm = async () => true, prompt = async () => '';
  let out: any;
  if (cmd.kind === 'js') {
    out = await runJsCommand(app, record, cmd.id, { spawn: o.spawn, budgetMs: o.budgetMs, audit: () => {}, confirm, prompt, onCall: (msg, a) => transcript.push([msg.method, msg.args || [], a.ok ? a.data : a.error]) }).promise;
    out = { ok: out.ok, status: out.status, result: out.result, error: out.error };
  } else { // spider-script: the file through cmd.script, a dry run (PRD 6.4), behind the same guard
    const guard = guardHost(createHost(app, record, { confirm, prompt }), record, { app, by: 'planner', audit: () => {} });
    // a row-menu command (PLG-011) opens on an activity: <<ACT>> = the first activity with a duration of the fixture, as the row menu would pass it
    const row = (cmd.placements || []).some((p: any) => p.at === 'gantt.rowMenu') ? (app.project.activities.find((x: any) => x.dur > 0) || {}).id : null;
    const text = textOf(ext.files[cmd.file]) || '';
    const a = await guard.call({ v: 1, id: 1, method: 'cmd.script', args: [row ? text.split('<<ACT>>').join(String(row)) : text, { dryRun: true }] });
    transcript.push(['cmd.script', [cmd.file], a.ok ? a.data : a.error]);
    out = { ok: a.ok && a.data.exit < 2, status: a.ok ? 'exit ' + a.data.exit : 'error', result: a.ok ? a.data : null, error: a.ok ? (a.data.exit < 2 ? null : 'the script stopped with exit ' + a.data.exit) : a.error.code + ': ' + a.error.message };
  }
  const digest = { out, transcript, replies: app.replies, commits: app.commits, toasts: app.toasts, opened: app.opened, activities: app.project.activities, ext: app.project.ext || null };
  // proposal ids are the host's (random), not the extension's: each becomes its place in the run wherever it shows (reply, call answer, result)
  let text = stable(digest);
  app.replies.forEach((r, i) => { const id = r && r.proposal && r.proposal.id; if (id) text = text.split(JSON.stringify(id)).join('"proposal-' + (i + 1) + '"'); });
  return { out, hash: hash16(text) };
}

// the data a pack ships is exercised too, so a pack without commands is tested, not skipped. Calendars: installed on the fixture project by
// the real path (assets.js installProject) and the CPM solved with every activity on each of them; at least one must move the finish.
// A check set: installed in a scratch store (assets.js installLocal) and run as the health checks on the fixture (agent/dcma.js runHealth).
// Loaded only for such a pack, so Dev Tools does not carry them otherwise.
const DATA_KINDS = ['calendars', 'checks'];
async function runData(ext: any, kind: string, project: any, E: any) {
  const [A, S, D] = await Promise.all([import('./assets.ts'), import('../analysis/quality/schemeStore.ts'), import('../agent/dcma.js')]);
  const record = { key: ext.manifest.key, version: ext.manifest.version, enabled: true, manifest: ext.manifest, files: ext.files };
  const bad = (error: string) => ({ out: { ok: false, status: 'error', error }, hash: '' });
  const { errors } = A.readAssets(record);
  if (errors.length) return bad(errors.join('; '));
  let result: any, status: string;
  if (kind === 'calendars') {
    const r = A.installProject(structuredClone(project), record, { E, startDate: '2024-07-15', now: 1 });
    if (!r || !r.added.calendars || r.skipped.length) return bad('the calendars did not install: ' + ((r && r.skipped.join('; ')) || 'nothing added'));
    const base = E.solveCPM(r.project);
    const finish: Array<[string, number | null]> = r.added.calendars.map((id: string) => { const c = E.solveCPM({ ...r.project, activities: r.project.activities.map((a: any) => ({ ...a, cal: id })) }); return [id, c && c.ok !== false ? c.makespan : null]; });
    if (finish.some(([, f]) => f == null)) return bad('the CPM cannot be solved on ' + finish.filter(([, f]) => f == null).map(([id]) => id).join(', '));
    if (finish.every(([, f]) => f === base.makespan)) return bad('no calendar of the pack changes the finish (' + base.makespan + ' d)');
    result = { base: base.makespan, finish };
    status = 'finish ' + base.makespan + ' d -> ' + finish.map(([id, f]) => id + ' ' + f + ' d').join(', ');
  } else {
    const mem: Record<string, string> = {}, st = { getItem: (k: string) => (k in mem ? mem[k] : null), setItem: (k: string, v: string) => { mem[k] = String(v); }, removeItem: (k: string) => { delete mem[k]; } };
    const ids = A.installLocal(st, record, { user: 'kit', project: 'kit', now: 1 }).added.checks || [];
    const sets = S.loadSchemes(st).sets.filter((s: any) => ids.includes(s.id));
    if (!sets.length) return bad('the check set did not install');
    const cpm = E.solveCPM(project);
    result = sets.map((s: any) => ({ id: s.id, checks: D.runHealth(project, cpm, { ...S.schemeOfSet(s), name: s.name }).map((c: any) => ({ code: c.code, status: c.status, ids: c.ids || [], text: c.text })) }));
    if (result.some((r: any) => !r.checks.length)) return bad('a check set runs no check');
    status = result.map((r: any) => r.id + ': ' + r.checks.length + ' checks, ' + r.checks.filter((c: any) => c.status !== 'pass').length + ' not passed').join('; ');
  }
  return { out: { ok: true, status, result }, hash: hash16(stable(result)) };
}

export async function testExtension(ext: any, o: TestExtensionOptions = {}): Promise<{ ok: boolean; rows: TestExtensionRow[] }> {
  const m = ext.manifest, rows: TestExtensionRow[] = [], storage = o.storage !== undefined ? o.storage : (typeof localStorage !== 'undefined' ? localStorage : null);
  const opts = { E: o.E, spawn: o.spawn, budgetMs: o.budgetMs || 30000 }, iso = isolate(storage, m.key);
  try {
    for (const cmd of m.commands || []) {
      for (const { name, project } of o.projects || []) {
        iso.clear(); const a = await runOnce(ext, cmd, project, opts);
        iso.clear(); const b = await runOnce(ext, cmd, project, opts);
        const det = a.hash === b.hash;
        const note = !a.out.ok ? 'failed: ' + (a.out.error || a.out.status) : !det ? 'not deterministic: two runs on the same project differ (' + a.hash + ' / ' + b.hash + ')' : (a.out.status || 'done');
        rows.push({ kind: 'command ' + cmd.kind, id: cmd.id, project: name, status: a.out.ok && det ? 'pass' : 'fail', hash: a.hash, note });
      }
    }
  } finally { iso.restore(); }
  for (const kind of DATA_KINDS) {
    if (!((m.assets || {})[kind] || []).length) continue;
    for (const { name, project } of o.projects || []) {
      const a = await runData(ext, kind, project, o.E), b = await runData(ext, kind, project, o.E), det = a.hash === b.hash;
      const note = !a.out.ok ? 'failed: ' + (a.out as any).error : !det ? 'not deterministic: two runs on the same project differ (' + a.hash + ' / ' + b.hash + ')' : a.out.status;
      rows.push({ kind: kind === 'checks' ? 'check set' : 'calendars', id: m.assets[kind].join(','), project: name, status: a.out.ok && det ? 'pass' : 'fail', hash: a.hash, note });
    }
  }
  for (const w of m.windows || []) {
    if (!o.runWindow) { rows.push({ kind: 'window', id: w.id, project: '', status: 'not run', hash: '', note: 'a window needs a browser (Dev Tools Test kit, scripts/test-plg-sandbox.mjs)' }); continue; }
    let r: { ok: boolean; note?: string }; try { r = await o.runWindow(ext, w); } catch (e: any) { r = { ok: false, note: String((e && e.message) || e) }; }
    rows.push({ kind: 'window', id: w.id, project: 'sandbox', status: r.ok ? 'pass' : 'fail', hash: '', note: r.note || (r.ok ? 'opened, no error' : 'failed') });
  }
  for (const r of m.engine || []) rows.push({ kind: 'engine rule ' + r.point, id: r.id, project: '', status: 'not run', hash: '', note: 'engine rules run in the engine point runtime' });
  // strict: a package where nothing ran (only windows or engine rules) fails instead of passing with nothing exercised
  return { ok: rows.every((r) => r.status !== 'fail') && (!o.strict || rows.some((r) => r.status === 'pass')), rows };
}
