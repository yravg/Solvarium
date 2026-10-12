// SCH-013 "Fill reason for delay" on the Spider minute CPM: for each activity the link that holds its start, in the text Spider writes to f_DelayReason.
//
//   spiderDelayReasons(net, res) -> per task index: { kind: 'link', pred, type, text } | null   (res = solveTimeCpm result of the plain CPM)
//   linkDelayText(rawLink, pred, projCal) -> 'Activity "Act A" (Code: A); Type: Finish-Start;  Calendar: 1;  Lag: 1 days;  Strict'
//
// The reason is the link whose required start (the lag-shifted anchor, minus the duration for FF / SF) lands exactly on the activity's early start in its working
// time; a start held by the data date or a constraint alone has none. Probes CPM01 .. CPM44 (Spider Project Academy 23.08): the text of FS / SS / FF links, negative and hour lags,
// a lag in another calendar, Strict, a double lag, a volume lag; a link that does not bind (CPM04 SF, CPM06 SS -1 d) gives an empty field; a link at the data date counts (CPM22 WORK); a link out of the automatic 00Str milestone names it ('Activity "Start" (Code: 00Str)', Thesis ALICE).
// ASSUMED (no probe): several links binding at the same instant -> the LAST link of the table (CPM25 shows the second of two); a hammock reports its finish-side driver (CPM22 H);
// a started activity reads its remaining work like the forward pass does; a volume link with no link calendar prints a blank calendar (probe CPM10 / CPM34, whose link had none).
// Real exports (1km road, FinMat, Thesis BRIDGE and ALICE: 100+ reasons): the link calendar is printed for every lag type, '% of volume' is kept as is, 'Unit of volume' reads 'volume units',
// and the export trims the text, so an empty lag ends 'Lag:' (the probe JSON kept the blank after it; inside a double lag the blank stays).
// The per-activity ALAP flag reads 'ALAP; N days' (CPM21 B). Not covered: the RSC delay (spiderRsc.js has its own driver).
const lagText = (lag, unit, type) => {
  const v = Number(lag);
  if (!Number.isFinite(v) || v === 0) return '';
  return /%/.test(unit) ? `${v} % of volume` : type === 'Volume' || /volume/i.test(unit) ? `${v} volume units` : /^day/i.test(unit) ? `${v} days` : `${v} hours`;
};

export function linkDelayText(raw, pred, projCal) {
  const r = raw || {}, unit = String(r.LagUnit || 'Hour'), volume = String(r.LagType) === 'Volume' || /volume/i.test(unit);
  const cal = String(r.Calen || '').trim() || (volume ? '' : String(projCal || ''));
  let s = `Activity "${pred.name}" (Code: ${pred.code}); Type: ${r.TypeSF || 'Finish-Start'};  Calendar: ${cal};  Lag: ${lagText(r.Lag, unit, r.LagType)}`;
  if (String(r.f_Double) === 'Yes') s += `; Lag calendar 2: ${String(r.f_Calen2 || '').trim() || cal};  Lag 2: ${lagText(r.f_Lag2, String(r.f_LagUnit2 || 'Hour'), r.f_LagType2)}`;
  if (String(r.Severity) === 'Strict' || String(r.f_Strict) === 'Yes') s += ';  Strict';
  return s.trimEnd();
}

export function spiderDelayReasons(net, res) {
  const { tasks, cals, links } = net, o = net.options, n = tasks.length, ES = res.ES, EF = res.EF, dd = net.dataDate;
  const out = new Array(n).fill(null), byTo = Array.from({ length: n }, () => []);
  for (const l of net.startLinks || []) byTo[l.to].push({ ...l, from: -1 }); // from the 00Str milestone, a milestone at the data date: first in the table
  for (const l of links) byTo[l.to].push(l);
  const lagCal = (l) => (l.cal && cals[l.cal]) || cals[o.projCal];
  const shift = (v, l) => (l.lag ? lagCal(l).add(v, l.lag, false) : v);
  const isHam = (i) => tasks[i].type === 'hammock';
  const reason = (l) => { const p = l.from < 0 ? l.pred : tasks[l.from]; return { kind: 'link', pred: p.code, type: l.type, text: linkDelayText(l.raw, p, o.projCal) }; };
  for (let i = 0; i < n; i++) {
    const t = tasks[i];
    if (ES[i] == null || t.status === 'Complete') continue;
    let best = null;
    if (isHam(i)) { // the finish side fixes a hammock: the latest shifted early finish / start of its FF / SF predecessors
      let f = null;
      for (const l of byTo[i]) {
        if ((l.type !== 'FF' && l.type !== 'SF') || isHam(l.from) || ES[l.from] == null) continue;
        const v = shift(l.type === 'FF' ? EF[l.from] : ES[l.from], l);
        if (f == null || v >= f) { f = v; best = l; }
      }
    } else {
      const c = cals[t.cal], w0 = c.idx(ES[i]), d = Math.max(0, t.dur), started = t.status === 'Active' && t.actStart != null;
      for (const l of byTo[i]) {
        if (l.from >= 0 && (isHam(l.from) || ES[l.from] == null)) continue;
        const startSide = l.type === 'FS' || l.type === 'SS';
        if (started && startSide && o.restoreBroken !== 'inProgress') continue; // the remaining work of a started activity ignores FS / SS logic
        const p = tasks[l.from] || { status: 'NotStart' }, at = (e) => (l.from < 0 ? dd : e), sAt = p.status === 'Active' && p.actStart != null && !l.fromRem ? p.actStart : at(ES[l.from]); // the start a SS / SF link anchors on
        const x = c.idx(shift(l.type === 'FS' || l.type === 'FF' ? at(EF[l.from]) : sAt, l));
        if ((startSide ? x : x - d) === w0) best = l;
      }
    }
    // ASSUMED (1km road in-progress export CPM_5, stb): an unstarted activity that sits at the data date with no link binding there (its started predecessors' links lie in the past) names the first link of the table from a started predecessor
    if (!best && !isHam(i) && t.status === 'NotStart' && cals[t.cal].idx(ES[i]) === cals[t.cal].idx(dd)) best = byTo[i].find((l) => l.from >= 0 && tasks[l.from].status !== 'NotStart') || null;
    if (best) out[i] = reason(best);
    // ALAP flag (probe CPM21 B, "ALAP; 1 days"): an activity slid late from its ASAP start (res.es0) reads the slide. ASSUMED: calendar days like the resource delay (one sample, Mon to Tue = 1), no rounding
    if (res.es0 && res.es0[i] != null && ES[i] > res.es0[i] && String(t.spider && t.spider.alap).toUpperCase() === 'ALAP') out[i] = { kind: 'alap', pred: null, type: null, text: `ALAP; ${+((ES[i] - res.es0[i]) / 86400000).toFixed(5)} days` };
  }
  return out;
}
