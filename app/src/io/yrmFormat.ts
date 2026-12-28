// Bidirectional Milestonium (.yrm) schedule importer & exporter for Solvarium.
// Maps Milestonium swimlanes (`lanes`), tasks & milestones (`items`), dependencies (`deps` + `links`),
// calendars (`workDays`, `holidays`, `worked`), progress/actuals, constraints, resources (`assignees`),
// costs (`budget` / `actualCost`), and notes onto Solvarium's day-grid project model, while carrying
// visual presentation metadata (`style`, Lucen layout, swimlane colors, baselines, custom fields) in
// `project.ext.YRM` for lossless `.yrm` <-> Solvarium round-trips. Pure, zero DOM dependencies.
import { makeCalendar, wdBetween, solveCPM } from '../engine/engine.js';

export interface YrmImportMeta {
  format: 'YRM';
  day0: string;
  dataDate: string;
  lanes: number;
  counts: {
    activities: number;
    links: number;
    resources: number;
    calendars: number;
  };
  warnings: string[];
}

export interface YrmImportResult {
  project: Record<string, any>;
  meta: YrmImportMeta;
}

const DAY_MS = 86400000;
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const PALETTE = ['#212C5F', '#FFC91B', '#39A9EA', '#1F9254', '#C0392B', '#8A6800', '#6B7294', '#B38700'];

const validIso = (s: unknown): s is string => typeof s === 'string' && ISO_RE.test(s);
const parseIsoUtc = (s: unknown): number | null => {
  if (!validIso(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const isoFromUtc = (ms: number): string => {
  const d = new Date(ms);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
};
const addCivilDays = (isoStr: string, delta: number): string => {
  const base = parseIsoUtc(isoStr);
  return base == null ? isoStr : isoFromUtc(base + Math.round(delta || 0) * DAY_MS);
};
const civilDiff = (fromIso: string, toIso: string): number => {
  const a = parseIsoUtc(fromIso), b = parseIsoUtc(toIso);
  return a == null || b == null ? 0 : Math.round((b - a) / DAY_MS);
};
const localIsoToday = (): string => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const clone = <T,>(v: T): T => (v == null ? v : JSON.parse(JSON.stringify(v)));

const YRM_TO_SOLV_CSTR: Record<string, [string, 'start' | 'end' | 'none']> = {
  snet: ['SNET', 'start'],
  snlt: ['SNLT', 'start'],
  fnet: ['FNET', 'end'],
  fnlt: ['FNLT', 'end'],
  mso: ['MSO', 'start'],
  mandstart: ['MSO', 'start'],
  mfo: ['MFO', 'end'],
  mandfin: ['MFO', 'end'],
  so: ['SO', 'start'],
  fo: ['FO', 'end'],
  alap: ['ALAP', 'none'],
};
const SOLV_TO_YRM_CSTR: Record<string, [string, 'start' | 'end' | 'none']> = {
  SNET: ['snet', 'start'],
  SNLT: ['snlt', 'start'],
  FNET: ['fnet', 'end'],
  FNLT: ['fnlt', 'end'],
  MSO: ['mso', 'start'],
  MFO: ['mfo', 'end'],
  SO: ['so', 'start'],
  FO: ['fo', 'end'],
  ALAP: ['alap', 'none'],
};

/** True when `obj` is a parsed Milestonium `.yrm` project object (`{ lanes: [...], items: [...] }`, not Spider `{ activities: [...] }`). */
export function isYrmObject(obj: unknown): obj is Record<string, any> {
  return !!obj && typeof obj === 'object' && !Array.isArray(obj)
    && Array.isArray((obj as any).lanes) && Array.isArray((obj as any).items) && !Array.isArray((obj as any).activities);
}

/** Fast byte-level sniffer for `detectFormat`: true for `.yrm` extension or JSON carrying top-level `lanes` + `items` arrays. */
export function isYrmBytes(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>, name = ''): boolean {
  const ext = ((/\.([^.]+)$/.exec(String(name || '')) || [])[1] || '').toLowerCase();
  if (ext === 'yrm') return true;
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array((bytes || 0) as ArrayBuffer);
  if (!b.length) return false;
  const limit = Math.min(b.length, 4 * 1024 * 1024);
  const text = new TextDecoder('utf-8').decode(b.subarray(0, limit)).replace(/^\uFEFF/, '').trimStart();
  if (!text.startsWith('{')) return false;
  return /"lanes"\s*:\s*\[/.test(text) && /"items"\s*:\s*\[/.test(text) && !/"activities"\s*:\s*\[/.test(text);
}

function collectAssignees(it: Record<string, any> | null | undefined): string[] {
  if (!it || it.assignees == null) return [];
  const raw: unknown[] = Array.isArray(it.assignees) ? it.assignees : String(it.assignees).split(/[,;]/);
  return [...new Set(raw.map(s => String(s == null ? '' : s).trim()).filter(Boolean))];
}

function snapWorkDay(cal: Record<string, any> | null | undefined, t: number): number {
  if (!cal || !cal.workList || !cal.workList.length) return Math.max(0, Math.round(t || 0));
  const clamped = Math.max(0, Math.min(Math.round(t || 0), cal.horizon));
  const idx = cal.firstIdxAtOrAfter[clamped];
  return idx < cal.workList.length ? cal.workList[idx] : Math.max(0, Math.round(t || 0));
}

/**
 * Convert a Milestonium `.yrm` (UTF-8 string, Uint8Array, or object) into `{ project, meta }`.
 */
export function yrmToProject(input: string | Uint8Array | ArrayBuffer | Record<string, any>, opts: { today?: string; name?: string } = {}): YrmImportResult {
  let obj: any = input;
  if (input instanceof Uint8Array || input instanceof ArrayBuffer) {
    const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
    const text = new TextDecoder('utf-8').decode(u8).replace(/^\uFEFF/, '');
    obj = JSON.parse(text);
  } else if (typeof input === 'string') {
    obj = JSON.parse(input.replace(/^\uFEFF/, ''));
  }
  if (!isYrmObject(obj)) {
    throw new Error('Not a valid Milestonium .yrm schedule (missing "lanes" and "items" arrays)');
  }

  const todayIso = validIso(obj.today) ? obj.today : (validIso(opts.today) ? opts.today : localIsoToday());
  const statusIso = validIso(obj.statusDate) ? obj.statusDate : todayIso;
  const lanes: Record<string, any>[] = Array.isArray(obj.lanes) ? obj.lanes : [];
  const rawItems: Record<string, any>[] = Array.isArray(obj.items) ? obj.items.filter(Boolean) : [];

  // Order items by lane order, then orphans
  const laneIds = new Set(lanes.map(l => l && l.id));
  const orderedItems: Record<string, any>[] = [];
  lanes.forEach(l => {
    if (!l) return;
    rawItems.forEach(it => { if (it.lane === l.id) orderedItems.push(it); });
  });
  rawItems.forEach(it => { if (!laneIds.has(it.lane)) orderedItems.push(it); });

  // Determine project day0 from earliest item/status date
  const datePool: string[] = [];
  if (validIso(obj._solvariumDay0)) datePool.push(obj._solvariumDay0);
  orderedItems.forEach(it => {
    if (validIso(it.start)) datePool.push(it.start);
    if (validIso(it.end)) datePool.push(it.end);
    if (validIso(it.actualStart)) datePool.push(it.actualStart);
    if (validIso(it.actualFinish)) datePool.push(it.actualFinish);
    if (it.constraint && validIso(it.constraint.date)) datePool.push(it.constraint.date);
  });
  if (!datePool.length) datePool.push(statusIso || todayIso);
  const day0Iso = validIso(obj._solvariumDay0)
    ? obj._solvariumDay0
    : datePool.reduce((a, b) => (a < b ? a : b));
  const latestIso = [...datePool, statusIso, todayIso].filter(validIso).reduce((a, b) => (a > b ? a : b), day0Iso);
  const horizon = Math.max(120, civilDiff(day0Iso, latestIso) + 90);
  const day0JsDow = new Date(parseIsoUtc(day0Iso)!).getUTCDay(); // 0=Sun..6=Sat
  const day0MonIdx = (day0JsDow + 6) % 7;                        // 0=Mon..6=Sun

  // Build calendar book (restoring multi-calendars when round-tripping from Solvarium, plus primary .yrm calendar)
  const calObj = (obj.calendar && typeof obj.calendar === 'object') ? obj.calendar : {};
  const lucenWd = obj.style && obj.style.lucen && obj.style.lucen.st && obj.style.lucen.st.settings && obj.style.lucen.st.settings.workDays;
  const rawWd: unknown[] = Array.isArray(calObj.workDays) ? calObj.workDays : (Array.isArray(lucenWd) ? lucenWd : [1, 2, 3, 4, 5]);
  const wdSet = new Set(rawWd.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6));
  const workSet = wdSet.size ? wdSet : new Set([1, 2, 3, 4, 5]);
  const weekMonFirst = [1, 2, 3, 4, 5, 6, 0].map(jsDow => (workSet.has(jsDow) ? 1 : 0));

  const workedIso = [...new Set(((calObj.worked || []) as unknown[]).filter(validIso))].sort();
  const workedSet = new Set(workedIso);
  const holidaysIso = [...new Set(((calObj.holidays || []) as unknown[]).filter((d): d is string => validIso(d) && !workedSet.has(d)))].sort();

  const nonWorkDays = holidaysIso.map(d => civilDiff(day0Iso, d)).filter(t => t >= 0 && t <= horizon + 1);
  const workDays = workedIso.map(d => civilDiff(day0Iso, d)).filter(t => t >= 0 && t <= horizon + 1);

  const calendars: Record<string, any> = {};
  const defaultCalId = (obj._solvariumDefaultCal && typeof obj._solvariumDefaultCal === 'string') ? obj._solvariumDefaultCal : 'wd';
  calendars[defaultCalId] = makeCalendar(defaultCalId, calObj.name || 'Standard', weekMonFirst, day0MonIdx, horizon, { nonWorkDays, workDays });
  if (obj._solvariumCalendars && typeof obj._solvariumCalendars === 'object') {
    for (const [cid, cspec] of Object.entries(obj._solvariumCalendars as Record<string, any>)) {
      if (!cspec || typeof cspec !== 'object') continue;
      const wk = Array.isArray(cspec.week) && cspec.week.length === 7 ? cspec.week : weekMonFirst;
      const h2 = Math.max(horizon, Number(cspec.horizon) || horizon);
      calendars[cid] = makeCalendar(cid, cspec.name || cid, wk, day0MonIdx, h2, {
        nonWorkDays: Array.isArray(cspec.exceptions) ? cspec.exceptions : [],
        workDays: Array.isArray(cspec.workExceptions) ? cspec.workExceptions : [],
      });
    }
  }

  // WBS mapping from lanes
  const wbsNames: Record<string, string> = {};
  const wbsOrder: string[] = [];
  const laneToWbs: Record<string, string> = Object.create(null);
  const usedWbs = new Set<string>();
  lanes.forEach((l, li) => {
    if (!l) return;
    if (l._emptyWbs) {
      laneToWbs[l.id] = '';
      return;
    }
    const baseLabel = String(l.wbsKey != null ? l.wbsKey : (l.name || l.id || ('Lane ' + (li + 1)))).trim();
    if (!baseLabel) {
      laneToWbs[l.id] = '';
      return;
    }
    let key = baseLabel;
    if (usedWbs.has(key) && l.wbsKey == null) {
      let k = 2;
      while (usedWbs.has(baseLabel + ' (' + k + ')')) k++;
      key = baseLabel + ' (' + k + ')';
    }
    usedWbs.add(key);
    laneToWbs[l.id] = key;
    wbsNames[key] = String(l.name || key);
    wbsOrder.push(key);
  });

  // Allocate activity IDs
  const actIdByItemId: Record<string, string> = Object.create(null);
  const takenIds = new Set<string>();
  orderedItems.forEach((it, idx) => {
    let base = String(it.code || it.id || ('A' + (1000 + idx * 10))).trim();
    if (!base) base = 'A' + (1000 + idx * 10);
    let cand = base;
    if (takenIds.has(cand)) {
      let k = 2;
      while (takenIds.has(base + '~' + k)) k++;
      cand = base + '~' + k;
    }
    takenIds.add(cand);
    actIdByItemId[it.id] = cand;
  });

  const projLinks: Record<string, any>[] = Array.isArray(obj.links) ? obj.links : [];
  const predsFor = (it: Record<string, any>): { id: string; type: string; lag: number }[] => {
    const seen = new Set<string>(), out: { id: string; type: string; lag: number }[] = [];
    const push = (predItemId: string, type: unknown, lag: unknown): void => {
      const pid = actIdByItemId[predItemId];
      if (!pid || pid === actIdByItemId[it.id]) return;
      const t = ['FS', 'SS', 'FF', 'SF'].includes(String(type || 'FS').toUpperCase()) ? String(type || 'FS').toUpperCase() : 'FS';
      const key = pid + ':' + t;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ id: pid, type: t, lag: Math.round(Number(lag) || 0) });
    };
    (it.deps || []).forEach((d: any) => { if (d) push(d.id || d.from, d.type, d.lag); });
    projLinks.forEach(l => { if (l && l.to === it.id) push(l.from, l.type, l.lag); });
    return out;
  };

  // Resources dictionary
  const resources: { id: string; name: string; cap: number }[] = [];
  const rsrcByKey: Record<string, string> = Object.create(null);
  const rsrcIdTaken = new Set<string>();
  const ensureResource = (rawName: unknown, cap = 1, explicitId: string | null = null): string | null => {
    const nm = String(rawName || '').trim();
    if (!nm) return null;
    const lk = (explicitId || nm).toLowerCase();
    if (rsrcByKey[lk]) return rsrcByKey[lk];
    let rid = String(explicitId || nm.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || ('R' + (resources.length + 1)));
    if (rsrcIdTaken.has(rid)) {
      let k = 2;
      while (rsrcIdTaken.has(rid + '_' + k)) k++;
      rid = rid + '_' + k;
    }
    rsrcIdTaken.add(rid);
    rsrcByKey[lk] = rid;
    resources.push({ id: rid, name: nm, cap: Math.max(1, Math.round(Number(cap) || 1)) });
    return rid;
  };
  if (Array.isArray(obj.resources)) {
    obj.resources.forEach((r: any) => { if (r && (r.id || r.name)) ensureResource(r.name || r.id, r.cap || 1, r.id); });
  }

  const parents = new Set(orderedItems.map(it => it.parent).filter(Boolean));
  const dataDate = validIso(obj.statusDate) ? Math.max(0, civilDiff(day0Iso, obj.statusDate)) : 0;
  const activities: Record<string, any>[] = [];
  const itemMeta: Record<string, Record<string, any>> = Object.create(null);
  const autoSnetIds: string[] = [];

  orderedItems.forEach((it) => {
    const id = actIdByItemId[it.id];
    const isMs = it.type === 'milestone';
    const isLoe = !isMs && (it.kind === 'LOE' || it.type === 'loe' || parents.has(it.id));
    const calId = (it.calId && calendars[it.calId]) ? it.calId : defaultCalId;
    const actCal = calendars[calId] || calendars[defaultCalId];

    const startIso = validIso(it.start) ? it.start : day0Iso;
    const endIso = isMs ? startIso : (validIso(it.end) && it.end >= startIso ? it.end : startIso);
    const startIdx = Math.max(0, civilDiff(day0Iso, startIso));
    const endExclIdx = isMs ? startIdx : Math.max(startIdx + 1, civilDiff(day0Iso, endIso) + 1);

    const datesMatchSaved = it._savedStart === startIso && it._savedEnd === endIso;
    const dur = isMs
      ? 0
      : (datesMatchSaved && Number.isInteger(it._origDur) && it._origDur >= 0
          ? it._origDur
          : Math.max(1, wdBetween(actCal, startIdx, endExclIdx)));

    const preds = predsFor(it);
    const req: Record<string, number> = {};
    if (it._req && typeof it._req === 'object') {
      for (const [rid, units] of Object.entries(it._req)) {
        const numU = Number(units) || 0;
        if (numU > 0) {
          const realRid = ensureResource(rid, numU, rid);
          if (realRid) req[realRid] = numU;
        }
      }
    } else {
      collectAssignees(it).forEach(a => {
        const rid = ensureResource(a, 1);
        if (rid) req[rid] = 1;
      });
    }

    const wbs = it.lane in laneToWbs ? laneToWbs[it.lane] : '';
    const act: Record<string, any> = {
      id,
      name: String(it.name || id),
      dur,
      preds,
      req,
      cal: calId,
      crash: null,
      wbs,
    };

    if (isMs) {
      act.msKind = it.msKind === 'start' ? 'start' : it.msKind === 'finish' ? 'finish' : (preds.length > 0 ? 'finish' : 'start');
    } else if (isLoe) {
      act.kind = 'LOE';
    }

    const pct = Math.max(0, Math.min(100, Number(it.progress) || 0));
    const rawSt = String(it.status || '').toLowerCase();
    let st = 'NotStart';
    if (rawSt === 'complete' || pct >= 100 || validIso(it.actualFinish)) st = 'Complete';
    else if (rawSt === 'active' || (pct > 0 && pct < 100) || validIso(it.actualStart)) st = 'Active';

    if (st === 'Complete' || st === 'Active') {
      act.status = st;
      act.actStart = Math.max(0, validIso(it.actualStart) ? civilDiff(day0Iso, it.actualStart) : startIdx);
      if (st === 'Complete') {
        const finIdx = validIso(it.actualFinish) ? (civilDiff(day0Iso, it.actualFinish) + (isMs ? 0 : 1)) : endExclIdx;
        act.actFinish = isMs ? act.actStart : Math.max(act.actStart + 1, finIdx);
      } else {
        act.remain = Number.isInteger(it._remain) && datesMatchSaved
          ? it._remain
          : Math.max(1, Math.round(dur * (1 - pct / 100)));
      }
    }

    if (it.constraint && it.constraint.type) {
      const ck = String(it.constraint.type).trim().toLowerCase();
      const cm = YRM_TO_SOLV_CSTR[ck];
      if (cm) {
        if (cm[1] === 'none') act.cstr = { type: cm[0], day: 0 };
        else {
          const cIso = validIso(it.constraint.date) ? it.constraint.date : (cm[1] === 'end' ? endIso : startIso);
          const cDay = Math.max(0, civilDiff(day0Iso, cIso) + (cm[1] === 'end' && !isMs ? 1 : 0));
          act.cstr = { type: cm[0], day: cDay };
        }
      }
    } else if (!obj._fromSolvarium && preds.length === 0 && st === 'NotStart' && !isLoe && startIdx > 0) {
      // Preserve visual placement of unlinked swimlane items in Solvarium CPM; stripped back on .yrm export
      act.cstr = { type: 'SNET', day: startIdx };
      autoSnetIds.push(id);
    }

    if (Number(it.budget) > 0) act.fixedCost = Number(it.budget);
    if (Number(it.actualCost) > 0) act.actualCost = Number(it.actualCost);
    if (it.notes) act.notes = String(it.notes);

    activities.push(act);

    itemMeta[id] = {
      origId: it.id,
      lane: it.lane,
      color: it.color,
      type: it.type || (isMs ? 'milestone' : 'task'),
      progress: pct,
      parent: it.parent ? (actIdByItemId[it.parent] || it.parent) : undefined,
      manual: it.manual || undefined,
      fields: it.fields ? clone(it.fields) : undefined,
      symbol: it.symbol || undefined,
      barSyms: it.barSyms ? clone(it.barSyms) : undefined,
    };
  });

  const yrmBag = {
    schema: 'milestonium-yrm/v1',
    id: obj.id || ('p-' + Date.now()),
    name: obj.name || opts.name || 'Milestonium Schedule',
    today: todayIso,
    statusDate: validIso(obj.statusDate) ? obj.statusDate : undefined,
    day0: day0Iso,
    currency: obj.currency || undefined,
    view: obj.view || undefined,
    lanes: clone(lanes),
    calendar: obj.calendar ? clone(obj.calendar) : undefined,
    style: obj.style ? clone(obj.style) : undefined,
    baselines: Array.isArray(obj.baselines) ? clone(obj.baselines) : undefined,
    fields: Array.isArray(obj.fields) ? clone(obj.fields) : undefined,
    calcs: Array.isArray(obj.calcs) ? clone(obj.calcs) : undefined,
    itemMeta,
    autoSnetIds,
  };

  const project = {
    name: String(obj.name || opts.name || 'Milestonium Schedule').replace(/\.yrm$/i, ''),
    horizon,
    defaultCal: defaultCalId,
    calendars,
    resources,
    activities,
    dataDate,
    startDate: day0Iso,
    wbsNames,
    wbsOrder,
    ext: { YRM: yrmBag },
  };

  const linkTotal = activities.reduce((acc, a) => acc + (a.preds ? a.preds.length : 0), 0);
  const meta: YrmImportMeta = {
    format: 'YRM',
    day0: day0Iso,
    dataDate: validIso(obj.statusDate) ? obj.statusDate : '',
    lanes: lanes.length,
    counts: {
      activities: activities.length,
      links: linkTotal,
      resources: resources.length,
      calendars: Object.keys(calendars).length,
    },
    warnings: [],
  };

  return { project, meta };
}

/**
 * Serialize a Solvarium day-grid `project` (+ solved `res` / `cpm`) into a Milestonium `.yrm` JSON string.
 */
export function projectToYrm(project: Record<string, any>, res: Record<string, any> | null = null, opts: Record<string, any> = {}): string {
  if (!project || !Array.isArray(project.activities)) {
    throw new Error('projectToYrm requires a valid Solvarium project');
  }
  const bag = (opts.keepVisuals !== false && project.ext && project.ext.YRM) ? project.ext.YRM : null;
  const day0Iso = validIso(opts.startISO) ? opts.startISO
    : (validIso(project.startDate) ? project.startDate
      : (bag && validIso(bag.day0) ? bag.day0 : localIsoToday()));
  const todayIso = (bag && validIso(bag.today)) ? bag.today : localIsoToday();

  const solved = (res && (res.S || res.ES)) ? res : (opts.cpm && opts.cpm.ES ? opts.cpm : solveCPM(project));
  const S: Record<string, number> = (solved && (solved.S || solved.ES)) || {};
  const F: Record<string, number> = (solved && (solved.F || solved.EF)) || {};

  const cals: Record<string, any> = project.calendars || {};
  const defCalId = project.defaultCal || Object.keys(cals)[0] || 'wd';
  const defCal = cals[defCalId];

  // Build lanes from preserved bag + project WBS
  const lanes: Record<string, any>[] = [];
  const laneIdByWbs: Record<string, string> = Object.create(null);
  if (bag && Array.isArray(bag.lanes) && bag.lanes.length) {
    bag.lanes.forEach((l: any, li: number) => {
      if (!l) return;
      const copy = clone(l);
      if (!copy.id) copy.id = 'l' + (li + 1);
      if (!copy.color) copy.color = PALETTE[li % PALETTE.length];
      lanes.push(copy);
      const wKey = copy._emptyWbs ? '' : String(copy.wbsKey != null ? copy.wbsKey : (copy.name || copy.id));
      if (!(wKey in laneIdByWbs)) laneIdByWbs[wKey] = copy.id;
    });
  }

  const wbsNames: Record<string, string> = project.wbsNames || {};
  const wbsOrder: string[] = Array.isArray(project.wbsOrder) ? project.wbsOrder : [];
  const ensureLaneForWbs = (rawWbs: unknown): string => {
    const wKey = String(rawWbs || '');
    if (wKey in laneIdByWbs) return laneIdByWbs[wKey];
    const idx = lanes.length;
    const isBlank = wKey === '';
    const displayName = isBlank ? 'General' : String(wbsNames[wKey] || wKey);
    const lid = 'l' + (idx + 1);
    const laneObj: Record<string, any> = {
      id: lid,
      name: displayName,
      color: PALETTE[idx % PALETTE.length],
      wbsKey: wKey,
    };
    if (isBlank) laneObj._emptyWbs = true;
    lanes.push(laneObj);
    laneIdByWbs[wKey] = lid;
    return lid;
  };
  wbsOrder.forEach(w => ensureLaneForWbs(w));
  project.activities.forEach((a: any) => ensureLaneForWbs(a.wbs || ''));
  if (!lanes.length) lanes.push({ id: 'l1', name: 'General', color: PALETTE[0], _emptyWbs: true });

  const rsrcNameById: Record<string, string> = Object.create(null);
  (project.resources || []).forEach((r: any) => { rsrcNameById[r.id] = r.name || r.id; });

  const autoSnetSet = new Set<string>((bag && Array.isArray(bag.autoSnetIds)) ? bag.autoSnetIds : []);
  const itemMeta: Record<string, any> = (bag && bag.itemMeta) || {};

  // Map activity IDs back to Milestonium item IDs (keeping activity.id directly when exported from Solvarium so diffProjects matches 1:1)
  const items = project.activities.map((a: Record<string, any>) => {
    const meta = itemMeta[a.id] || null;
    const actCal = (a.cal && cals[a.cal]) || defCal;
    const dur = Math.max(0, Math.round(Number(a.dur) || 0));
    const isMs = dur === 0 && a.kind !== 'LOE';
    const rawS = Number.isFinite(S[a.id]) ? S[a.id] : 0;
    const rawF = Number.isFinite(F[a.id]) ? F[a.id] : (rawS + dur);
    const snappedS = (a.status === 'Complete' || a.status === 'Active') && Number.isFinite(a.actStart)
      ? Math.max(0, Math.round(a.actStart))
      : snapWorkDay(actCal, rawS);
    const exclF = isMs ? snappedS : Math.max(snappedS + 1, Math.round(rawF));

    const startIso = addCivilDays(day0Iso, snappedS);
    const endIso = isMs ? startIso : addCivilDays(day0Iso, exclF - 1);
    const metaLane = meta && meta.lane ? lanes.find(l => l.id === meta.lane) : null;
    const laneId = (metaLane && (a.wbs || '') === (metaLane.wbsKey ?? metaLane.name ?? ''))
      ? meta.lane
      : ensureLaneForWbs(a.wbs || '');
    const laneColor = (lanes.find(l => l.id === laneId) || lanes[0]).color || PALETTE[0];

    let pct = (meta && Number.isFinite(meta.progress)) ? meta.progress : 0;
    if (a.status === 'Complete') pct = 100;
    else if (a.status === 'Active') {
      pct = (dur > 0 && Number.isFinite(a.remain))
        ? Math.max(1, Math.min(99, Math.round((1 - a.remain / dur) * 100)))
        : Math.max(1, pct || 50);
    } else if (a.status === 'NotStart') {
      pct = 0;
    }

    const it: Record<string, any> = {
      id: a.id,
      type: isMs ? 'milestone' : 'task',
      lane: laneId,
      name: String(a.name || a.id),
      start: startIso,
      end: isMs ? startIso : endIso,
      color: (meta && meta.color) || (isMs ? '#FFC91B' : laneColor),
      progress: pct,
      _origDur: dur,
      _savedStart: startIso,
      _savedEnd: isMs ? startIso : endIso,
    };
    if (a.cal && a.cal !== defCalId) it.calId = a.cal;
    if (isMs && (a.msKind === 'start' || a.msKind === 'finish')) it.msKind = a.msKind;
    if (!isMs && a.kind === 'LOE') it.kind = 'LOE';

    if (a.status === 'Complete') {
      it.status = 'complete';
      if (Number.isFinite(a.actStart)) it.actualStart = addCivilDays(day0Iso, Math.max(0, Math.round(a.actStart)));
      if (Number.isFinite(a.actFinish)) it.actualFinish = addCivilDays(day0Iso, Math.max(0, Math.round(a.actFinish) - (isMs ? 0 : 1)));
    } else if (a.status === 'Active') {
      it.status = 'active';
      if (Number.isFinite(a.actStart)) it.actualStart = addCivilDays(day0Iso, Math.max(0, Math.round(a.actStart)));
      if (Number.isFinite(a.remain)) it._remain = Math.round(a.remain);
    }

    if (a.cstr && a.cstr.type && !(autoSnetSet.has(a.id) && a.cstr.type === 'SNET')) {
      const cm = SOLV_TO_YRM_CSTR[a.cstr.type];
      if (cm) {
        it.constraint = cm[1] === 'none'
          ? { type: cm[0] }
          : { type: cm[0], date: addCivilDays(day0Iso, Math.max(0, Math.round(a.cstr.day || 0) - (cm[1] === 'end' && !isMs ? 1 : 0))) };
      }
    }

    const deps = (a.preds || []).map((pr: any) => ({
      id: pr.id,
      type: String(pr.type || 'FS').toUpperCase(),
      lag: Number(pr.lag) || 0,
    }));
    if (deps.length) it.deps = deps;

    if (a.req && typeof a.req === 'object') {
      const rids = Object.keys(a.req).filter(rid => Number(a.req[rid]) > 0);
      if (rids.length) {
        it.assignees = rids.map(rid => rsrcNameById[rid] || rid);
        it._req = Object.fromEntries(rids.map(rid => [rid, Number(a.req[rid])]));
      }
    }

    if (Number(a.fixedCost || a.cost) > 0) it.budget = Number(a.fixedCost || a.cost);
    if (Number(a.actualCost) > 0) it.actualCost = Number(a.actualCost);
    if (a.notes) it.notes = String(a.notes);
    if (meta && meta.parent && project.activities.some((x: any) => x.id === meta.parent)) it.parent = meta.parent;
    if (meta && meta.manual) it.manual = true;
    if (meta && meta.fields) it.fields = clone(meta.fields);
    if (meta && meta.symbol) it.symbol = meta.symbol;
    if (meta && meta.barSyms) it.barSyms = clone(meta.barSyms);
    return it;
  });

  // Primary calendar serialization into Milestonium { workDays (0=Sun..6=Sat), holidays, worked }
  let calendarOut: { name: string; workDays: number[]; holidays?: string[]; worked?: string[] } | undefined = undefined;
  if (defCal && Array.isArray(defCal.week) && defCal.week.length === 7) {
    const wd: number[] = [];
    for (let mIdx = 0; mIdx < 7; mIdx++) if (defCal.week[mIdx]) wd.push((mIdx + 1) % 7);
    wd.sort((a, b) => a - b);
    const holidays = Array.isArray(defCal.exceptions) ? defCal.exceptions.map((t: number) => addCivilDays(day0Iso, t)).sort() : [];
    const worked = Array.isArray(defCal.workExceptions) ? defCal.workExceptions.map((t: number) => addCivilDays(day0Iso, t)).sort() : [];
    if (holidays.length || worked.length || wd.join(',') !== '1,2,3,4,5') {
      calendarOut = { name: defCal.name || 'Standard', workDays: wd };
      if (holidays.length) calendarOut.holidays = holidays;
      if (worked.length) calendarOut.worked = worked;
    }
  }

  const solvCals: Record<string, any> = {};
  for (const [cid, c] of Object.entries(cals)) {
    if (!c) continue;
    solvCals[cid] = {
      name: c.name || cid,
      week: Array.isArray(c.week) ? [...c.week] : [1, 1, 1, 1, 1, 0, 0],
      horizon: c.horizon || project.horizon || 120,
      exceptions: Array.isArray(c.exceptions) ? [...c.exceptions] : [],
      workExceptions: Array.isArray(c.workExceptions) ? [...c.workExceptions] : [],
    };
  }

  const yrm = {
    id: (bag && bag.id) || ('p-' + Date.now()),
    name: String(project.name || (bag && bag.name) || 'Schedule'),
    today: todayIso,
    ...(Number.isFinite(project.dataDate) && project.dataDate > 0
      ? { statusDate: addCivilDays(day0Iso, Math.round(project.dataDate)) }
      : (bag && validIso(bag.statusDate) ? { statusDate: bag.statusDate } : {})),
    ...(bag && bag.currency ? { currency: bag.currency } : {}),
    view: (bag && bag.view) || 'split',
    lanes,
    items,
    ...(calendarOut ? { calendar: calendarOut } : {}),
    ...((project.resources || []).length ? { resources: project.resources.map((r: any) => ({ id: r.id, name: r.name, cap: r.cap })) } : {}),
    ...(bag && bag.style ? { style: clone(bag.style) } : {}),
    ...(bag && bag.baselines ? { baselines: clone(bag.baselines) } : {}),
    ...(bag && bag.fields ? { fields: clone(bag.fields) } : {}),
    ...(bag && bag.calcs ? { calcs: clone(bag.calcs) } : {}),
    _fromSolvarium: true,
    _solvariumDay0: day0Iso,
    _solvariumDefaultCal: defCalId,
    ...(Object.keys(solvCals).length ? { _solvariumCalendars: solvCals } : {}),
  };

  return JSON.stringify(yrm, null, 2) + '\n';
}
