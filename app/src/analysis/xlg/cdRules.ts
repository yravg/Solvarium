// XLG-171 / 172 / 173 contract completion date (CD) rule engine. Pure: ISO dates in, ISO dates and term lists out.
// CDs are CALENDAR days with month arithmetic, never working days (forensics/eot.js extends in working days; this does not).
//
// edate(iso, months): Excel EDATE. Same day number in the target month, clamped to the month end (31 Jan + 1 m = 28 / 29 Feb);
//   throws when the result leaves the years 0000-9999.
// catalogue: { [code]: { label, days, unit } }, days per unit. DEFAULT_ADJ is the CD book's columns O-X; a Standard passes its own
//   (a disputed reading is another catalogue, e.g. total reuse R: 14 Operator reading vs 21 Contractor reading).
// item: { code, qty, platform?, struck? ('INS-39': kept as a term, counts 0 days) }
// extension: { id ('CO-03' | 'EOT-11'), days (signed), cd ('CD1' | 'CD2'), status }; only status 'approved' moves the CD.
// cdFromNtp({ effective, months, first: [item], further: [item], extensions }, catalogue)
//   -> { base, cd1, cd2, terms: [{ cd, label, platform, code, qty, days, struck?, counted }] }
//   base = EDATE(effective, months); CD1 = base + first-platform items + CD1 extensions; CD2 = CD1 + items of platforms 2..n + CD2 extensions.
// ntpChain([{ id, stated?, interval: days | [{ label, days }] }]) in SEQUENCE order (not NTP number order):
//   computed effective of the first = its stated date; each next = previous computed + previous interval (continuous campaign).
//   -> [{ id, stated, computed, delta (stated - computed, days; null without a stated date), interval }]
// timeToCd({ start, required, dataDate, progress? (0..1), actual?, forecasts?: [{ source, finish, stamp? }] })  (XLG-175 / 176)
//   -> { left (required - dataDate, calendar days; negative = overdue), used (elapsed / (required - start), 0..1+), progress,
//        band: 'achieved' | 'overdue' | '<=30' | '31-90' | '>90', forecasts: [{ source, finish, stamp, float (required - finish) }] }
// Throws on a bad date, a non-integer month or quantity, or an unknown adjustment code (imported books are a trust boundary).

import { isoAddDays, utcOfIso, DAY_MS } from '../../util/dates.ts';
import {
  wasmCdFromNtp,
  wasmCdNtpChain,
  wasmCdTimeToCd,
} from '../../engine/analysisWasmBridge.ts';

export const DEFAULT_ADJ: Record<string, any> = {
  O: { label: 'Further platform', days: 15, unit: 'platform' },
  P: { label: 'Pipeline longer than 7 km', days: 1, unit: 'km over 7' },
  Q: { label: 'Topside reuse', days: 7, unit: 'each' },
  R: { label: 'Total reuse', days: 14, unit: 'each' },
  S: { label: 'WYE / PLEM', days: 7, unit: 'each' },
  T: { label: 'Post-installed riser', days: 4, unit: 'each' },
  U: { label: 'Tie-in spool', days: 1, unit: 'each' },
  V: { label: 'Cold cut and mechanical flange', days: 3, unit: 'location' },
  W: { label: 'Stand-alone pipeline and tie-in', days: 1, unit: 'km' },
  X: { label: 'Pipeline and tie-in testing', days: 6, unit: 'each' },
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
function checkIso(iso: any = undefined, what: any = undefined) {
  const t = ISO.test(String(iso)) ? utcOfIso(iso) : null;
  if (t == null || new Date(t).toISOString().slice(0, 10) !== iso) throw new Error(`${what}: not a date (YYYY-MM-DD): ${iso}`);
  return t;
}
const checkInt = (n: any = undefined, what: any = undefined) => { if (!Number.isInteger(n)) throw new Error(`${what}: not a whole number: ${n}`); return n; };

export function edate(iso: any = undefined, months: any = undefined): any {
  checkIso(iso, 'edate');
  checkInt(months, 'edate months');
  const [y, m, d] = iso.split('-').map(Number);
  const idx = y * 12 + (m - 1) + months, y2 = Math.floor(idx / 12), m2 = idx - y2 * 12;
  if (y2 < 0 || y2 > 9999) throw new Error(`edate: ${iso} + ${months} months is outside the years 0000-9999`);
  const leap = (y2 % 4 === 0 && y2 % 100 !== 0) || y2 % 400 === 0;
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m2];
  return `${String(y2).padStart(4, '0')}-${String(m2 + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export const daysBetween = (a: any = undefined, b: any = undefined) => Math.round((checkIso(b, 'daysBetween') - checkIso(a, 'daysBetween')) / DAY_MS);

function itemTerms(items: any = undefined, catalogue: any = undefined, cd: any = undefined) {
  return (items || []).map((it: any = undefined) => {
    const rule = catalogue[it.code];
    if (!rule) throw new Error(`unknown adjustment code: ${it.code}`);
    checkInt(it.qty, `${it.code} quantity`);
    const days = it.struck ? 0 : it.qty * rule.days;
    return { cd, label: rule.label, platform: it.platform || '', code: it.code, qty: it.qty, days, ...(it.struck ? { struck: it.struck } : {}), counted: !it.struck };
  });
}
function extTerms(exts: any = undefined, cd: any = undefined) {
  return (exts || []).filter((x: any = undefined) => x.cd === cd).map((x: any = undefined) => {
    checkInt(x.days, `${x.id} days`);
    const counted = x.status === 'approved';
    return { cd, label: x.id, platform: '', code: 'EXT', qty: 1, days: counted ? x.days : 0, status: x.status, counted };
  });
}
const sum = (terms: any = undefined) => terms.reduce((s: any = undefined, t: any = undefined) => s + t.days, 0);

const isoFromEpochDay = (d: number): string => new Date(d * DAY_MS).toISOString().slice(0, 10);

export function cdFromNtp(ntp: any = undefined, catalogue: any = DEFAULT_ADJ): any {
  const effDay = Math.round(checkIso(ntp.effective, 'edate') / DAY_MS);
  checkInt(ntp.months, 'edate months');
  const first = ntp.first || [];
  const further = ntp.further || [];
  const exts = ntp.extensions || [];
  const fQty = new Int32Array(first.length);
  const fRule = new Int32Array(first.length);
  const fStruck = new Uint8Array(first.length);
  for (let i = 0; i < first.length; i++) {
    const it = first[i], rule = catalogue[it.code];
    if (!rule) throw new Error(`unknown adjustment code: ${it.code}`);
    checkInt(it.qty, `${it.code} quantity`);
    fQty[i] = it.qty; fRule[i] = rule.days; fStruck[i] = it.struck ? 1 : 0;
  }
  const uQty = new Int32Array(further.length);
  const uRule = new Int32Array(further.length);
  const uStruck = new Uint8Array(further.length);
  for (let i = 0; i < further.length; i++) {
    const it = further[i], rule = catalogue[it.code];
    if (!rule) throw new Error(`unknown adjustment code: ${it.code}`);
    checkInt(it.qty, `${it.code} quantity`);
    uQty[i] = it.qty; uRule[i] = rule.days; uStruck[i] = it.struck ? 1 : 0;
  }
  const eDays = new Int32Array(exts.length);
  const eCd = new Uint8Array(exts.length);
  const eAppr = new Uint8Array(exts.length);
  for (let i = 0; i < exts.length; i++) {
    const x = exts[i];
    if (x.cd === 'CD1' || x.cd === 'CD2') checkInt(x.days, `${x.id} days`);
    eDays[i] = Number.isInteger(x.days) ? x.days : 0;
    eCd[i] = x.cd === 'CD1' ? 1 : x.cd === 'CD2' ? 2 : 0;
    eAppr[i] = x.status === 'approved' ? 1 : 0;
  }
  const wr = wasmCdFromNtp(effDay, ntp.months, fQty, fRule, fStruck, uQty, uRule, uStruck, eDays, eCd, eAppr);
  if (wr && wr.length >= 3) {
    if (wr[0] === -2147483648) throw new Error(`edate: ${ntp.effective} + ${ntp.months} months is outside the years 0000-9999`);
    const terms: any[] = [];
    let ti = 3;
    for (let i = 0; i < first.length; i++) {
      const it = first[i], rule = catalogue[it.code];
      terms.push({ cd: 'CD1', label: rule.label, platform: it.platform || '', code: it.code, qty: it.qty, days: wr[ti++], ...(it.struck ? { struck: it.struck } : {}), counted: !it.struck });
    }
    for (let i = 0; i < exts.length; i++) {
      const x = exts[i];
      if (x.cd !== 'CD1') continue;
      terms.push({ cd: 'CD1', label: x.id, platform: '', code: 'EXT', qty: 1, days: wr[ti++], status: x.status, counted: x.status === 'approved' });
    }
    for (let i = 0; i < further.length; i++) {
      const it = further[i], rule = catalogue[it.code];
      terms.push({ cd: 'CD2', label: rule.label, platform: it.platform || '', code: it.code, qty: it.qty, days: wr[ti++], ...(it.struck ? { struck: it.struck } : {}), counted: !it.struck });
    }
    for (let i = 0; i < exts.length; i++) {
      const x = exts[i];
      if (x.cd !== 'CD2') continue;
      terms.push({ cd: 'CD2', label: x.id, platform: '', code: 'EXT', qty: 1, days: wr[ti++], status: x.status, counted: x.status === 'approved' });
    }
    return { base: isoFromEpochDay(wr[0]), cd1: isoFromEpochDay(wr[1]), cd2: isoFromEpochDay(wr[2]), terms };
  }
  const base = edate(ntp.effective, ntp.months);
  const t1 = [...itemTerms(ntp.first, catalogue, 'CD1'), ...extTerms(ntp.extensions, 'CD1')];
  const t2 = [...itemTerms(ntp.further, catalogue, 'CD2'), ...extTerms(ntp.extensions, 'CD2')];
  const cd1 = isoAddDays(base, sum(t1));
  return { base, cd1, cd2: isoAddDays(cd1, sum(t2)), terms: [...t1, ...t2] };
}

export function ntpChain(ntps: any = undefined): any {
  if (ntps && ntps.length) {
    const statedDays = new Int32Array(ntps.length);
    const hasStated = new Uint8Array(ntps.length);
    const intervals = new Int32Array(ntps.length);
    for (let i = 0; i < ntps.length; i++) {
      const n = ntps[i];
      intervals[i] = Array.isArray(n.interval) ? sum(n.interval) : checkInt(n.interval, `${n.id} interval`);
      if (n.stated) {
        statedDays[i] = Math.round(checkIso(n.stated, `${n.id} stated`) / DAY_MS);
        hasStated[i] = 1;
      }
    }
    const wr = wasmCdNtpChain(statedDays, hasStated, intervals);
    if (wr && wr.length >= 2) {
      if (wr[0] === -2147483648) throw new Error(`${ntps[wr[1]].id}: the first NTP of a chain needs a stated effective date`);
      if (wr.length === ntps.length * 2) {
        const out: any[] = new Array(ntps.length);
        for (let i = 0; i < ntps.length; i++) {
          const n = ntps[i];
          const computed = isoFromEpochDay(wr[i * 2]);
          const delta = wr[i * 2 + 1] === -2147483648 ? null : wr[i * 2 + 1];
          out[i] = { id: n.id, stated: n.stated || null, computed, delta, interval: intervals[i] };
        }
        return out;
      }
    }
  }
  const out: any[] = [];
  let next: any = null;
  for (const n of ntps) {
    const interval = Array.isArray(n.interval) ? sum(n.interval) : checkInt(n.interval, `${n.id} interval`);
    if (n.stated) checkIso(n.stated, `${n.id} stated`);
    const computed = next || n.stated;
    if (!computed) throw new Error(`${n.id}: the first NTP of a chain needs a stated effective date`);
    out.push({ id: n.id, stated: n.stated || null, computed, delta: n.stated ? daysBetween(computed, n.stated) : null, interval });
    next = isoAddDays(computed, interval);
  }
  return out;
}

export function timeToCd({ start, required, dataDate, progress = null, actual = null, forecasts = [] }: any) {
  const sDay = Math.round(checkIso(start, 'daysBetween') / DAY_MS);
  const rDay = Math.round(checkIso(required, 'daysBetween') / DAY_MS);
  const dDay = Math.round(checkIso(dataDate, 'daysBetween') / DAY_MS);
  const fcFinish = new Int32Array(forecasts.length);
  for (let i = 0; i < forecasts.length; i++) fcFinish[i] = Math.round(checkIso(forecasts[i].finish, 'daysBetween') / DAY_MS);
  const wr = wasmCdTimeToCd(
    Int32Array.of(sDay),
    Int32Array.of(rDay),
    Int32Array.of(dDay),
    Uint8Array.of(actual ? 1 : 0),
    Uint32Array.of(0, forecasts.length),
    fcFinish,
  );
  if (wr && wr.length >= 2) {
    if (Number.isNaN(wr[0])) throw new Error(`timeToCd: required ${required} is not after start ${start}`);
    const BANDS = ['achieved', 'overdue', '<=30', '31-90', '>90'];
    return {
      left: wr[0],
      used: wr[1],
      progress,
      band: BANDS[wr[2]] ?? '>90',
      forecasts: forecasts.map((f: any, i: number) => ({ source: f.source, finish: f.finish, stamp: f.stamp || '', float: wr[3 + i] })),
    };
  }
  const left = daysBetween(dataDate, required), span = daysBetween(start, required);
  if (span <= 0) throw new Error(`timeToCd: required ${required} is not after start ${start}`);
  const band = actual ? 'achieved' : left < 0 ? 'overdue' : left <= 30 ? '<=30' : left <= 90 ? '31-90' : '>90';
  return {
    left, used: daysBetween(start, dataDate) / span, progress, band,
    forecasts: forecasts.map((f: any = undefined) => ({ source: f.source, finish: f.finish, stamp: f.stamp || '', float: daysBetween(f.finish, required) })),
  };
}
