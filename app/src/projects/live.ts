// Live co-editing of one open version (COL-001), signed in to an organisation. Loaded by App after the organisation storage opens.
//   What travels: the activities that differ from the stored version, as one record beside it (storage key airl.projects.v1.l.<version>,
//   server record scenario/live.<version>): { rows: [activity | { ...activity, added } | { id, gone }] }. The stored version is not rewritten.
//   Save version writes a new version, whose rows start empty; the old version's rows are emptied and marked { moved: <new version> }, so
//   a saved version opens as it was stored. A colleague still on the old one keeps their screen, is told, and shares nothing more from it.
//   Until Save version the rows are kept: whoever opens the version gets them on top of it (unsaved work is no longer lost on a reload).
//   Mine out: after every schedule edit (App.componentDidUpdate -> sync) the rows are saved on the revision this browser last applied; the
//   storage merges them with a colleague's rows field by field (remoteStorage.js, merge3.js).
//   Theirs in: the organisation's event stream (logic/collab.js liveChannel, polling as the fallback) says the record moved; it is read
//   again, merged three ways with the schedule on screen and installed through app.wsCommit: one undo step named after the colleague.
//   A field both changed: nothing is shared or overwritten, the storage lists it (conflicts()) and Team lets the planner pick (resolve()).
//   Undo of a colleague's step removes their change for everyone: it is an edit like any other.
// ponytail: activities only (resources, calendars and project fields travel with Save version), and every round serialises every activity;
// send per-activity deltas keyed by the touched ids if a large schedule makes typing lag.
import { tr, addStrings } from '../i18n/index.js';
import strings from '../i18n/ws/pl3c.json' with { type: 'json' };
import { collabClient, orgRequest, liveChannel } from '../workspace/logic/collab.js';
import { mergeText } from './merge3.ts';
addStrings(strings);

export interface LiveActivity {
  id: string | number;
  added?: boolean;
  gone?: boolean;
  [key: string]: unknown;
}

export interface LiveStorageLike {
  org: string;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string, base?: string | null) => void;
  flush: () => Promise<unknown>;
  pull: (key: string, at?: unknown) => Promise<unknown>;
  conflicts: () => Array<{ key: string; conflicts: Array<{ path: string; base: unknown; mine: unknown; theirs: unknown }> }>;
  resolve: (key: string, picks: Record<string, 'mine' | 'theirs'>) => Promise<unknown>;
  takeNotice: () => { key: string; mine: unknown[]; theirs: unknown[] } | null;
}

export interface StartLiveOpts {
  EventSourceImpl?: typeof globalThis.EventSource;
  fetchImpl?: typeof globalThis.fetch;
  pollMs?: number;
}

export interface LiveController {
  stop: () => void;
  sync: () => void;
  conflicts: () => ReturnType<LiveStorageLike['conflicts']>;
  resolve: (k: string, p: Record<string, 'mine' | 'theirs'>) => Promise<unknown>;
}

const ser = (v: unknown): string => JSON.stringify(v, (_k, x) => (x instanceof Set ? { __set: [...x] } : x));
const revive = (text: string): any => JSON.parse(text, (_k, v) => (v && typeof v === 'object' && Array.isArray(v.__set) ? new Set(v.__set) : v));
const EMPTY = '{"rows":[]}';
export const liveKey = (cid: string | number): string => 'airl.projects.v1.l.' + cid;

/** base: Map(id -> serialised activity) of the stored version. -> the text of the rows that turn it into `acts`. */
export function liveText(base: Map<string, string>, acts: LiveActivity[]): string {
  const rows: string[] = [], here = new Set<string>();
  for (const a of acts) { const id = String(a.id), s = ser(a); here.add(id); if (base.get(id) !== s) rows.push(base.has(id) ? s : ser({ ...a, added: true })); }
  for (const [id, s] of base) if (!here.has(id)) rows.push(ser({ id: JSON.parse(s).id, gone: true }));
  return '{"rows":[' + rows.join(',') + ']}';
}

/** The stored version's activities with the rows applied, in the order of `acts` (the schedule on screen), new ones at the end. */
export function applyRows(base: Map<string, string>, text: string, acts: LiveActivity[]): LiveActivity[] {
  const parsed = revive(text) as { rows: LiveActivity[] };
  const rows = new Map<string, LiveActivity>(parsed.rows.map(r => [String(r.id), r]));
  const out: LiveActivity[] = [], done = new Set<string>();
  const put = (id: string, cur?: LiveActivity): void => {
    if (done.has(id)) return; done.add(id);
    const r = rows.get(id);
    if (r) { if (!r.gone) { const { added: _added, ...a } = r; out.push(a); } }
    else if (base.has(id)) out.push(cur && ser(cur) === base.get(id) ? cur : revive(base.get(id)!));
  };
  for (const a of acts) put(String(a.id), a);
  for (const id of base.keys()) put(id);
  for (const id of rows.keys()) put(id);
  return out;
}

/** app: the App instance (project, _custom.proj, state.editRev / draft / datasetKey, wsCommit, toastUndo). -> { sync, conflicts, resolve, stop } */
export function startLive(app: Record<string, any>, storage: LiveStorageLike, { EventSourceImpl = globalThis.EventSource, fetchImpl, pollMs }: StartLiveOpts = {}): LiveController {
  const client = collabClient(orgRequest(fetchImpl), storage.org), t = (k: string, v?: Record<string, unknown>) => tr('ws.pl3c.' + k, v);
  // ref / cid: the open version; base: its activities as stored; seen: the server rows the schedule on screen already holds
  let ref: any = null, cid: string | null = null, key: string | null = null, base: Map<string, string> | null = null, seen = EMPTY, ch: { close: () => void } | null = null, by: string | null = null, told: string | null = null, rev = -1, held = false, busy = false, over = false, stuck: string | null = null, picks: Record<string, 'mine' | 'theirs'> = {};
  const acts = (): LiveActivity[] => app.project.activities;
  const norm = (text: string): string => liveText(base!, applyRows(base!, text, acts()));
  const open = (): boolean => storage.conflicts().some(c => c.key === key);
  const say = (text: string, what: string): void => { if (told !== what) { told = what; app.toastUndo(text, 8000); } };
  // their rows into the schedule on screen
  const take = (): void => {
    const cur = base && key ? storage.getItem(key) : null;
    if (busy || over || cur == null || cur === seen || !base) return; // busy: the storage holds my own unsaved rows, the save ends with a round
    if (JSON.parse(cur).moved != null) { over = true; if (by || seen !== EMPTY) app.toastUndo(t('live_moved', { u: by || t('live_team') }), 8000); return; }
    const mine = liveText(base, acts()), m = mergeText(seen, mine, cur, picks);
    if (m.conflicts.length) return say(t('live_conflict'), 'c' + cur);
    const next = applyRows(base, m.text, acts());
    if (liveText(base, next) !== mine) {
      if (app.state.draft) { held = true; return; } // an edit form is open and a commit would discard it: after it closes
      const r = app.wsCommit({ ...app.project, activities: next }, t('live_by', { u: by || t('live_team') }));
      if (!r.ok) return say(t('live_failed', { e: r.error }), 'f' + cur);
    }
    seen = cur; held = false; picks = {};
  };
  // my rows to the server, one save at a time
  const push = (): void => {
    if (busy || over || !base || !key) return;
    const mine = liveText(base, acts()), sig = mine + storage.getItem(key);
    if (mine === norm(seen) || sig === stuck) return;
    busy = true; storage.setItem(key, mine, seen);
    storage.flush().then(() => { busy = false; stuck = open() ? mine + storage.getItem(key!) : null; round(); });
  };
  const round = (): void => { take(); push(); };
  const stop = (): void => { if (ch) ch.close(); ch = null; };
  return {
    stop,
    /** After every App update: another version open starts over; a schedule edit (editRev) is sent. */
    sync() {
      for (let n; (n = storage.takeNotice());) if (n.key !== key) app.toastUndo(t('merged', { m: n.mine.length, t: n.theirs.length }), 8000); // a Save that merged
      const p = (app.state.datasetKey === 'custom' && app._custom && app._custom.proj) || null;
      if (p !== ref || (p && p.cutoffId !== cid)) {
        // Save version (the same open project under a new number): what was shared on the old version is in the new one
        // ponytail: a colleague's row saved in the same moment is a conflict left on the old version (listed in Team)
        if (p && p === ref && base && !over && key && storage.getItem(key) != null) storage.setItem(key, JSON.stringify({ rows: [], moved: p.cutoffId }), storage.getItem(key));
        stop(); ref = p; cid = p && p.cutoffId; base = null; rev = app.state.editRev;
        if (!p || !app.project) return;
        key = liveKey(cid!); base = new Map(acts().map(a => [String(a.id), ser(a)])); seen = EMPTY; by = told = stuck = null; held = busy = over = false; picks = {};
        const k = key, pull = (at?: unknown) => storage.pull(k, at).then(() => { if (k === key) round(); });
        // the stream of the schedule: holding it open is being present (the server lists its holders); polling also says so
        ch = liveChannel({
          url: client.streamUrl(p.code), EventSourceImpl, pollMs, poll: () => { client.beat(p.code, 'schedule'); pull(); },
          on: (type: string, d: Record<string, any>) => { if (type === 'record' && d.kind === 'scenario' && d.id === 'live.' + cid) { by = d.by; pull(d.updatedAt); } },
        });
      } else if (base && (app.state.editRev !== rev || (held && !app.state.draft))) { rev = app.state.editRev; round(); }
    },
    /** The saves that wait for the planner's choice: [{ key, conflicts: [{ path, base, mine, theirs }] }] (Team lists them). */
    conflicts: () => storage.conflicts(),
    /** picks = { [path]: 'mine' | 'theirs' } -> the conflicts still open. */
    resolve: (k, p) => { if (k === key) picks = p; return storage.resolve(k, p).then((left) => { if (k === key) { stuck = null; round(); } return left; }); },
  };
}
