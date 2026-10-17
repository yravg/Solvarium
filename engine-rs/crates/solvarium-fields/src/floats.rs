//! The Spider Project float set (`app/src/analysis/parity/spiderFloats.js`): `spiderFloatSet` ([`float_set`]),
//! `spiderExportFields` ([`export_fields`]), `spiderSummary` ([`summary`]) and `wbsSummaries` ([`wbs_summaries`]).
//! Every definition and its evidence is in the JS header; this port keeps its order of operations, its nulls and its
//! key order. The incremental path of `spiderFloatSet` (SCH-014, `inc`) stays in JavaScript.
//!
//! Input = [`FloatNet`]: the network as `engineApi.js` `floatInput` serializes it (calendar keys resolved to indices,
//! `durOf`, `dir(i, 'CS_MEOB')` and the Spider DPH read on the JS side).

use serde::{Deserialize, Serialize, Serializer, ser::SerializeMap};
use serde_json::Value;

use crate::calendar::{DAY, FloatCal};

const CRIT_H: f64 = 0.01;

/// Why an input cannot be solved here (the JS family answers instead).
#[derive(Debug, Clone, PartialEq)]
pub enum FloatsError {
    /// An index, a length or a date set the JS family would read differently.
    Input(String),
}

impl std::fmt::Display for FloatsError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            FloatsError::Input(s) => write!(f, "float set input: {s}"),
        }
    }
}

impl std::error::Error for FloatsError {}

/// A calendar key of the network: its calendar in the store the request runs against, and the MeanWorkDay of the key (`meanDay`, hours).
#[derive(Debug, Clone, Deserialize)]
pub struct CalRef {
    /// Index into the calendar store (segments cross into WASM once per network, `engineApi.js`).
    pub cal: usize,
    /// MeanWorkDay in hours (`net.calMeta[key].hoursPerDay`, 8 when unset).
    pub day: f64,
}

/// A task of the network.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInput {
    /// Activity code.
    pub code: String,
    /// Activity name.
    pub name: String,
    /// Effective calendar (index into `cals`).
    pub cal: usize,
    /// Own (plain) calendar.
    pub plain: usize,
    /// A hammock.
    pub ham: bool,
    /// `durOf(i)` (`base.dur` override or the task duration, `|| 0`).
    pub dur: f64,
    /// The Spider DPH is 'Duration' (a zero-length Duration activity keeps its reserves).
    pub dur_type: bool,
    /// The first FinDir (CS_MEOB) moment.
    pub fin_dir: Option<f64>,
    /// Status 'Complete'.
    pub done: bool,
}

/// Link type.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub enum LinkType {
    /// Finish-to-start.
    FS,
    /// Start-to-start.
    SS,
    /// Finish-to-finish.
    FF,
    /// Start-to-finish.
    SF,
}

/// A link of the network.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkInput {
    /// Predecessor index.
    pub from: usize,
    /// Successor index.
    pub to: usize,
    /// Link type.
    #[serde(rename = "type")]
    pub kind: LinkType,
    /// Lag in working units.
    pub lag: f64,
    /// Lag calendar (`lagCal(l)`).
    pub cal: usize,
    /// Volume-lag factor.
    pub vol_k: Option<f64>,
}

/// The dates a float set is a function of (`base`).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Base {
    /// Early starts (ms, null = not scheduled).
    #[serde(rename = "ES")]
    pub es: Vec<Option<f64>>,
    /// Early finishes.
    #[serde(rename = "EF")]
    pub ef: Vec<Option<f64>>,
    /// Late starts.
    #[serde(rename = "LS")]
    pub ls: Vec<Option<f64>>,
    /// Late finishes.
    #[serde(rename = "LF")]
    pub lf: Vec<Option<f64>>,
    /// The latest early finish.
    pub finish: Option<f64>,
    /// ASAP starts of an ALAP solve (`base.es0`).
    pub es0: Option<Vec<Option<f64>>>,
}

/// The network `spiderFloatSet` reads.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloatNet {
    /// `net.unit` (ms per working unit).
    pub unit: f64,
    /// `net.options.withoutFloat === true`.
    pub lite: bool,
    /// `net.options.criticalUnits`.
    pub critical_units: Option<f64>,
    /// `net.options.hammockCritical !== false`.
    pub hammock_critical: bool,
    /// `net.dataDate`.
    pub data_date: Option<f64>,
    /// `net.options.projCal` (index), when that calendar exists.
    pub proj_cal: Option<usize>,
    /// MeanWorkDay of the project calendar key.
    pub proj_day: f64,
    /// Calendars.
    pub cals: Vec<CalRef>,
    /// Tasks.
    pub tasks: Vec<TaskInput>,
    /// Links (`net.links`).
    pub links: Vec<LinkInput>,
}

/// A network with its calendars looked up in a store.
#[derive(Debug, Clone)]
pub struct Net<'a> {
    /// The serialized network.
    pub net: FloatNet,
    /// One calendar per calendar key.
    pub cals: Vec<&'a FloatCal>,
    /// MeanWorkDay (hours) per calendar key.
    pub days: Vec<f64>,
}

impl<'a> Net<'a> {
    /// Resolves the calendar keys in `store` and checks every index.
    pub fn new(net: FloatNet, store: &'a [FloatCal]) -> Result<Self, FloatsError> {
        let bad = |s: String| Err(FloatsError::Input(s));
        let Some(cals) = net
            .cals
            .iter()
            .map(|c| store.get(c.cal))
            .collect::<Option<Vec<_>>>()
        else {
            return bad("calendar not in the store".into());
        };
        let days = net.cals.iter().map(|c| c.day).collect();
        let (nc, n) = (cals.len(), net.tasks.len());
        if net.unit <= 0.0 {
            return bad("unit is not positive".into());
        }
        if net.proj_cal.is_some_and(|c| c >= nc) {
            return bad("project calendar out of range".into());
        }
        if let Some(t) = net.tasks.iter().find(|t| t.cal >= nc || t.plain >= nc) {
            return bad(format!("task {}: calendar out of range", t.code));
        }
        if net
            .links
            .iter()
            .any(|l| l.from >= n || l.to >= n || l.cal >= nc)
        {
            return bad("link index out of range".into());
        }
        Ok(Self { net, cals, days })
    }
}

/// Which branch set the super / flex reserves (it fixes the JS key order too).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shape {
    /// A hammock: every reserve = project finish - EF.
    Hammock,
    /// A Milestone-type zero-duration activity.
    Milestone,
    /// Any other activity.
    Task,
}

/// Free float per link type, in hours (`row.freeBy`).
#[derive(Debug, Clone, Copy, PartialEq, Default, Serialize)]
pub struct FreeBy {
    /// Over FS links.
    #[serde(rename = "FS")]
    pub fs: Option<f64>,
    /// Over SS links.
    #[serde(rename = "SS")]
    pub ss: Option<f64>,
    /// Over FF links.
    #[serde(rename = "FF")]
    pub ff: Option<f64>,
    /// Over SF links.
    #[serde(rename = "SF")]
    pub sf: Option<f64>,
}

/// The reserves of a full (not "without floats") row: working units, then hours and days.
#[derive(Debug, Clone, PartialEq)]
pub struct Reserves {
    /// The branch that set super / flex.
    pub shape: Shape,
    /// Free float.
    pub free: f64,
    /// Free float per link type (hours).
    pub free_by: FreeBy,
    /// Super reserve.
    pub sup: f64,
    /// Super reserve over the successors' own late finish (SuperNeg).
    pub sup_own: f64,
    /// Flex finish.
    pub flex_fin: f64,
    /// Flex start.
    pub flex_start: f64,
    /// [hours, days] of free, flex start, flex finish, super, super own.
    pub hd: [[f64; 2]; 5],
    /// Working days in [ES, LS).
    pub reserv_num_days: i64,
    /// Working days in [EF, LF).
    pub reserv_fin_num_days: i64,
}

/// One row of `spiderFloatSet`.
#[derive(Debug, Clone, PartialEq)]
pub struct FloatRow {
    /// Task index.
    pub i: usize,
    /// Activity code.
    pub code: String,
    /// Activity name.
    pub name: String,
    /// A hammock.
    pub hammock: bool,
    /// A zero-duration activity.
    pub milestone: bool,
    /// Total float (units, signed).
    pub tf: f64,
    /// Finish float (units, signed).
    pub fin_float: f64,
    /// [hours, days] of total float and finish float.
    pub tf_fin_hd: [[f64; 2]; 2],
    /// Critical.
    pub critical: bool,
    /// 'P' (logic) or 'M' (negative float).
    pub crit_type: Option<&'static str>,
    /// Working days in [ES, EF).
    pub num_days: i64,
    /// None for a "without floats" row (`row.lite`).
    pub reserves: Option<Reserves>,
}

const RES_KEYS: [&str; 5] = ["free", "flexStart", "flexFin", "super", "superOwn"];

impl Serialize for FloatRow {
    /// The JS row key for key, in its insertion order (it differs for a hammock, a milestone and a lite row).
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut m = s.serialize_map(None)?;
        m.serialize_entry("i", &self.i)?;
        m.serialize_entry("code", &self.code)?;
        m.serialize_entry("name", &self.name)?;
        m.serialize_entry("hammock", &self.hammock)?;
        m.serialize_entry("milestone", &self.milestone)?;
        m.serialize_entry("tf", &self.tf)?;
        m.serialize_entry("finFloat", &self.fin_float)?;
        let [[tf_h, tf_d], [ff_h, ff_d]] = self.tf_fin_hd;
        let hd4 = [
            ("tfH", tf_h),
            ("tfD", tf_d),
            ("finFloatH", ff_h),
            ("finFloatD", ff_d),
        ];
        let Some(r) = &self.reserves else {
            for (k, v) in hd4 {
                m.serialize_entry(k, &v)?;
            }
            m.serialize_entry("critical", &self.critical)?;
            m.serialize_entry("critType", &self.crit_type)?;
            m.serialize_entry("lite", &true)?;
            for k in RES_KEYS {
                for key in [format!("{k}D"), format!("{k}H"), k.to_string()] {
                    m.serialize_entry(&key, &Value::Null)?;
                }
            }
            m.serialize_entry("numDays", &self.num_days)?;
            m.serialize_entry("reservFinNumDays", &Value::Null)?;
            m.serialize_entry("reservNumDays", &Value::Null)?;
            return m.end();
        };
        m.serialize_entry("free", &r.free)?;
        m.serialize_entry("freeBy", &r.free_by)?;
        // a chained assignment (row.a = row.b = v) creates its keys right to left
        let (fs, ff, so, su) = (
            ("flexStart", r.flex_start),
            ("flexFin", r.flex_fin),
            ("superOwn", r.sup_own),
            ("super", r.sup),
        );
        let order = match r.shape {
            Shape::Hammock => [fs, ff, so, su],
            Shape::Milestone => [ff, so, su, fs],
            Shape::Task => [su, so, ff, fs],
        };
        for (k, v) in order.into_iter().chain(hd4) {
            m.serialize_entry(k, &v)?;
        }
        for (k, [h, d]) in RES_KEYS.into_iter().zip(r.hd) {
            m.serialize_entry(&format!("{k}H"), &h)?;
            m.serialize_entry(&format!("{k}D"), &d)?;
        }
        m.serialize_entry("critical", &self.critical)?;
        m.serialize_entry("critType", &self.crit_type)?;
        m.serialize_entry("numDays", &self.num_days)?;
        m.serialize_entry("reservNumDays", &r.reserv_num_days)?;
        m.serialize_entry("reservFinNumDays", &r.reserv_fin_num_days)?;
        m.end()
    }
}

/// `spiderFloatSet` without `inc`: one row per task (None without dates), and the super-reserve pass (`out.st`).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FloatSet {
    /// One row per task.
    pub rows: Vec<Option<FloatRow>>,
    /// The project finish.
    pub finish: f64,
    /// SuperLF per task (`st.SLF`); None for a "without floats" set, which keeps no `st`.
    pub slf: Option<Vec<Option<f64>>>,
    /// The own late-finish bound per task (`st.NLF`).
    pub nlf: Option<Vec<Option<f64>>>,
}

fn at(v: &[Option<f64>], i: usize) -> Option<f64> {
    v.get(i).copied().flatten()
}

/// A date read where the JS reads one (a missing date coerces to 0 there; the input checks keep that path unreachable).
fn val(x: Option<f64>) -> f64 {
    x.unwrap_or(0.0)
}

/// Kahn's order on the given links (`orderOf`); None on a loop.
fn order_of(n: usize, links: &[&LinkInput]) -> Option<Vec<usize>> {
    let mut indeg = vec![0usize; n];
    let mut succ = vec![Vec::new(); n];
    for l in links {
        succ[l.from].push(l.to);
        indeg[l.to] += 1;
    }
    let mut q: Vec<usize> = (0..n).filter(|&i| indeg[i] == 0).collect();
    let mut h = 0;
    while h < q.len() {
        let x = q[h];
        h += 1;
        for &s in &succ[x] {
            indeg[s] -= 1;
            if indeg[s] == 0 {
                q.push(s);
            }
        }
    }
    (q.len() == n).then_some(q)
}

fn min_opt(m: Option<f64>, v: f64) -> Option<f64> {
    Some(m.map_or(v, |m| m.min(v)))
}

/// `spiderFloatSet(net, base)` (the full path).
pub fn float_set(net: &Net, base: &Base) -> Result<FloatSet, FloatsError> {
    let (t, cals, o) = (&net.net.tasks, &net.cals, &net.net);
    let n = t.len();
    let finish = base
        .finish
        .ok_or_else(|| FloatsError::Input("no project finish".into()))?;
    if let Some(i) = (0..n).find(|&i| at(&base.es, i).is_some() != at(&base.ef, i).is_some()) {
        return Err(FloatsError::Input(format!(
            "task {}: an early start without an early finish",
            t[i].code
        )));
    }
    let lite = o.lite;
    let u = 3_600_000.0 / o.unit;
    let es = |i: usize| at(&base.es, i);
    let ef = |i: usize| at(&base.ef, i);
    let ls = |i: usize| at(&base.ls, i);
    let lf = |i: usize| at(&base.lf, i);
    let has = |i: usize| es(i).is_some() && ef(i).is_some() && ls(i).is_some() && lf(i).is_some();
    let ham = |i: usize| t[i].ham;
    let shift = |v: f64, lag: f64, c: &FloatCal| if lag != 0.0 { c.add(v, lag) } else { v };
    let live: Vec<&LinkInput> = o
        .links
        .iter()
        .filter(|l| !ham(l.from) && !ham(l.to) && es(l.from).is_some() && es(l.to).is_some())
        .collect();
    let mut succ: Vec<Vec<&LinkInput>> = vec![Vec::new(); n];
    let mut pred: Vec<Vec<&LinkInput>> = vec![Vec::new(); n];
    for l in &live {
        succ[l.from].push(l);
        pred[l.to].push(l);
    }
    let crit_units = o
        .critical_units
        .unwrap_or_else(|| (CRIT_H * u + 1e-9).floor());

    // super reserve: backward pass in the plain calendar, SS / SF links ignored
    let mut slf: Vec<Option<f64>> = vec![None; n];
    let mut nlf: Vec<Option<f64>> = vec![None; n];
    if !lite {
        let order = order_of(n, &live).unwrap_or_else(|| (0..n).collect());
        for &i in order.iter().rev() {
            if ham(i) || !has(i) {
                slf[i] = None;
                nlf[i] = None;
                continue;
            }
            let pc = &cals[t[i].plain];
            let (mut a, mut b) = (finish, finish);
            if let Some(fd) = t[i].fin_dir {
                a = a.min(fd);
                b = b.min(fd);
            }
            for l in &succ[i] {
                let s = l.to;
                let Some(slf_s) = slf[s] else { continue };
                let lc = cals[l.cal];
                match l.kind {
                    LinkType::FS => {
                        let v = pc.snap_finish(shift(val(ls(s)), -l.lag, lc));
                        a = a.min(v);
                        b = b.min(v);
                    }
                    LinkType::FF => {
                        a = a.min(pc.snap_finish(shift(slf_s, -l.lag, lc)));
                        b = b.min(pc.snap_finish(shift(val(lf(s)), -l.lag, lc)));
                    }
                    LinkType::SS | LinkType::SF => {}
                }
            }
            slf[i] = Some(a);
            nlf[i] = Some(b);
        }
    }

    // a start-to-start VOLUME lag bounds the stretch by the successor's room / k (only when every successor link is SS)
    let vol_stretch =
        |i: usize, pc: &FloatCal, at_d: &dyn Fn(usize) -> Option<f64>| -> Option<f64> {
            if succ[i].is_empty() || succ[i].iter().any(|l| l.kind != LinkType::SS) {
                return None;
            }
            let mut m = None;
            for l in &succ[i] {
                let Some(k) = l.vol_k.filter(|k| *k > 0.0) else {
                    continue;
                };
                let Some(x) = at_d(l.to) else { continue };
                let v = (pc.idx(x) - pc.idx(shift(val(es(i)), l.lag, cals[l.cal]))) / k;
                m = min_opt(m, v);
            }
            m
        };
    let cap_by = |v: f64, m: Option<f64>| m.map_or(v, |m| v.min(m));

    let mut rows = Vec::with_capacity(n);
    for i in 0..n {
        if !has(i) {
            rows.push(None);
            continue;
        }
        let ti = &t[i];
        let (ec, pc) = (&cals[ti.cal], &cals[ti.plain]);
        let (es_i, ef_i, ls_i, lf_i) = (val(es(i)), val(ef(i)), val(ls(i)), val(lf(i)));
        let is_ham = ti.ham;
        let is_ms = !is_ham && ti.dur <= 0.0;
        let (eff_day, plain_day) = (net.days[ti.cal], net.days[ti.plain]);
        let tf = ec.idx(ls_i) - ec.idx(es_i);
        let fin_float = ec.idx(lf_i) - ec.idx(ef_i);
        let h = |x: f64| x / u;
        let tf_fin_hd = [
            [h(tf), h(tf) / eff_day],
            [h(fin_float), h(fin_float) / eff_day],
        ];
        let num_days = if is_ms { 0 } else { ec.work_days(es_i, ef_i) };
        if lite {
            rows.push(Some(FloatRow {
                i,
                code: ti.code.clone(),
                name: ti.name.clone(),
                hammock: is_ham,
                milestone: is_ms,
                tf,
                fin_float,
                tf_fin_hd,
                critical: tf <= crit_units,
                crit_type: None,
                num_days,
                reserves: None,
            }));
            continue;
        }
        // free float: own calendar, never above the total float; no successor = project finish - EF
        let mut by = [None; 4];
        let mut free = None;
        if !is_ham {
            for l in &succ[i] {
                let fin_type = matches!(l.kind, LinkType::FS | LinkType::FF);
                let req = shift(if fin_type { ef_i } else { es_i }, l.lag, cals[l.cal]);
                let start_type = matches!(l.kind, LinkType::FS | LinkType::SS);
                let v = pc.idx(val(if start_type { es(l.to) } else { ef(l.to) })) - pc.idx(req);
                let k = l.kind as usize;
                by[k] = min_opt(by[k], v);
                free = min_opt(free, v);
            }
        }
        let mut free = free.unwrap_or_else(|| pc.idx(finish) - pc.idx(ef_i));
        if let Some(fd) = ti.fin_dir {
            free = free.min(pc.idx(fd) - pc.idx(ef_i));
        }
        let free = 0f64.max(free.min(tf));
        let free_by = FreeBy {
            fs: by[0].map(h),
            ss: by[1].map(h),
            ff: by[2].map(h),
            sf: by[3].map(h),
        };
        let (shape, sup, sup_own, flex_fin, flex_start);
        if is_ham {
            let v = pc.idx(finish) - pc.idx(ef_i);
            (shape, sup, sup_own, flex_fin, flex_start) = (Shape::Hammock, v, v, v, v);
        } else if is_ms && !ti.dur_type {
            // an isolated milestone (no link at all) reserves up to the project finish; one with a link keeps 0
            let v = if !succ[i].is_empty() || !pred[i].is_empty() {
                0.0
            } else {
                pc.idx(finish) - pc.idx(ef_i)
            };
            (shape, sup, sup_own, flex_fin, flex_start) = (Shape::Milestone, v, v, v, 0.0);
        } else {
            shape = Shape::Task;
            let late_room = vol_stretch(i, pc, &ls);
            sup = cap_by(pc.idx(val(slf[i])) - pc.idx(ef_i), late_room);
            sup_own = cap_by(pc.idx(val(nlf[i])) - pc.idx(ef_i), late_room);
            let mut f = None;
            for l in &succ[i] {
                let target = match l.kind {
                    LinkType::FS => es(l.to),
                    LinkType::FF => ef(l.to),
                    LinkType::SS | LinkType::SF => continue,
                };
                f = min_opt(
                    f,
                    pc.idx(val(target)) - pc.idx(shift(ef_i, l.lag, cals[l.cal])),
                );
            }
            flex_fin = cap_by(
                f.unwrap_or_else(|| pc.idx(finish) - pc.idx(ef_i)),
                vol_stretch(i, pc, &es),
            );
            let mut g: Option<f64> = None;
            for l in &pred[i] {
                let from = match l.kind {
                    LinkType::FS => ef(l.from),
                    LinkType::SS => es(l.from),
                    LinkType::FF | LinkType::SF => continue,
                };
                let v = shift(val(from), l.lag, cals[l.cal]);
                g = Some(g.map_or(v, |g| g.max(v)));
            }
            // no FS / SS predecessor: 0 without any predecessor, else the distance to the data date; an ALAP slide measures from its ASAP start
            if g.is_none() && !pred[i].is_empty() {
                g = o.data_date;
            }
            if g.is_none() {
                g = base.es0.as_ref().and_then(|e| at(e, i));
            }
            flex_start = g.map_or(0.0, |g| 0f64.max(pc.idx(es_i) - pc.idx(g)));
        }
        let hd = [free, flex_start, flex_fin, sup, sup_own].map(|x| [h(x), h(x) / plain_day]);
        let critical = tf <= crit_units && !(is_ham && !o.hammock_critical);
        rows.push(Some(FloatRow {
            i,
            code: ti.code.clone(),
            name: ti.name.clone(),
            hammock: is_ham,
            milestone: is_ms,
            tf,
            fin_float,
            tf_fin_hd,
            critical,
            crit_type: (critical && !is_ham).then_some(if tf < 0.0 { "M" } else { "P" }),
            num_days,
            reserves: Some(Reserves {
                shape,
                free,
                free_by,
                sup,
                sup_own,
                flex_fin,
                flex_start,
                hd,
                reserv_num_days: if tf > 0.0 {
                    ec.work_days(es_i, ls_i)
                } else {
                    0
                },
                reserv_fin_num_days: if fin_float > 0.0 {
                    ec.work_days(ef_i, lf_i)
                } else {
                    0
                },
            }),
        }));
    }
    let (slf, nlf) = if lite {
        (None, None)
    } else {
        (Some(slf), Some(nlf))
    };
    Ok(FloatSet {
        rows,
        finish,
        slf,
        nlf,
    })
}

/// The row fields `spiderExportFields` reads (a row of [`float_set`] as JSON, plus the flags `timeCpm.js` sets on it).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ExportRow {
    /// `row.lite`.
    pub lite: bool,
    /// A hammock.
    pub hammock: bool,
    /// `row.backward` (a backward solve).
    pub backward: bool,
    /// `row.withoutFloat`.
    pub without_float: bool,
    /// Critical.
    pub critical: bool,
    /// Critical type.
    pub crit_type: Option<String>,
    /// Working days in [ES, EF).
    pub num_days: Option<f64>,
    /// Working days in [ES, LS).
    pub reserv_num_days: Option<f64>,
    /// Working days in [EF, LF).
    pub reserv_fin_num_days: Option<f64>,
    #[serde(rename = "tfH")]
    tf_h: Option<f64>,
    #[serde(rename = "tfD")]
    tf_d: Option<f64>,
    #[serde(rename = "finFloatH")]
    fin_float_h: Option<f64>,
    #[serde(rename = "finFloatD")]
    fin_float_d: Option<f64>,
    #[serde(rename = "superH")]
    super_h: Option<f64>,
    #[serde(rename = "superD")]
    super_d: Option<f64>,
    #[serde(rename = "superOwnH")]
    super_own_h: Option<f64>,
    #[serde(rename = "superOwnD")]
    super_own_d: Option<f64>,
    #[serde(rename = "freeH")]
    free_h: Option<f64>,
    #[serde(rename = "freeD")]
    free_d: Option<f64>,
    #[serde(rename = "flexFinH")]
    flex_fin_h: Option<f64>,
    #[serde(rename = "flexFinD")]
    flex_fin_d: Option<f64>,
    #[serde(rename = "flexStartH")]
    flex_start_h: Option<f64>,
    #[serde(rename = "flexStartD")]
    flex_start_d: Option<f64>,
}

/// Spider field name -> value, in the JS key order.
#[derive(Debug, Clone, PartialEq)]
pub struct Fields(pub Vec<(&'static str, Value)>);

impl Serialize for Fields {
    /// A JSON object in the stored order.
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut m = s.serialize_map(Some(self.0.len()))?;
        for (k, v) in &self.0 {
            m.serialize_entry(k, v)?;
        }
        m.end()
    }
}

const LITE_BLANK: [&str; 17] = [
    "f_ReservNumDays",
    "f_ReservFinNumDays",
    "ReservSuperH",
    "ReservSuperD",
    "f_ReservSuperNegH",
    "f_ReservSuperNegD",
    "f_ReservNegFinH",
    "f_ReservNegFinD",
    "f_ReservNegStartH",
    "f_ReservNegStartD",
    "f_FreeReservH",
    "f_FreeReservD",
    "f_FlexFinH",
    "f_FlexFinD",
    "f_FlexStartH",
    "f_FlexStartD",
    "f_CritType",
];

/// `spiderExportFields(row)`: the numbers under the names of Spider's ProjTabJSONExport.
pub fn export_fields(r: &ExportRow) -> Fields {
    let opt = |x: Option<f64>| x.map_or(Value::Null, Value::from);
    // Math.max(0, x): null reads as 0
    let pos = |x: Option<f64>| Value::from(0f64.max(x.unwrap_or(0.0)));
    let sg = |x: Option<f64>| {
        if r.backward && x.unwrap_or(0.0) >= 0.0 {
            Value::from(0)
        } else {
            opt(x)
        }
    };
    let crit = Value::from(if r.critical { "1" } else { "" });
    if r.lite {
        let mut x: Vec<(&'static str, Value)> =
            LITE_BLANK.iter().map(|k| (*k, Value::from(""))).collect();
        x.extend([
            ("Reserv", pos(r.tf_h)),
            ("ReservD", pos(r.tf_d)),
            ("ReservFinH", pos(r.fin_float_h)),
            ("ReservFinD", pos(r.fin_float_d)),
            ("f_Critical", crit),
            ("NumDays", opt(r.num_days)),
        ]);
        return Fields(x);
    }
    let ham_zero = |x: Value| if r.hammock { Value::from(0) } else { x };
    let mut x = vec![
        ("Reserv", pos(r.tf_h)),
        ("ReservD", pos(r.tf_d)),
        ("f_ReservNumDays", opt(r.reserv_num_days)),
        ("ReservFinH", pos(r.fin_float_h)),
        ("ReservFinD", pos(r.fin_float_d)),
        ("f_ReservFinNumDays", opt(r.reserv_fin_num_days)),
        ("ReservSuperH", pos(r.super_h)),
        ("ReservSuperD", pos(r.super_d)),
        ("f_ReservSuperNegH", opt(r.super_own_h)),
        ("f_ReservSuperNegD", opt(r.super_own_d)),
        ("f_ReservNegFinH", sg(r.fin_float_h)),
        ("f_ReservNegFinD", sg(r.fin_float_d)),
        ("f_ReservNegStartH", ham_zero(sg(r.tf_h))),
        ("f_ReservNegStartD", ham_zero(sg(r.tf_d))),
        ("f_FreeReservH", opt(r.free_h)),
        ("f_FreeReservD", opt(r.free_d)),
        ("f_FlexFinH", pos(r.flex_fin_h)),
        ("f_FlexFinD", pos(r.flex_fin_d)),
        ("f_FlexStartH", pos(r.flex_start_h)),
        ("f_FlexStartD", pos(r.flex_start_d)),
        ("f_Critical", crit),
        (
            "f_CritType",
            Value::from(r.crit_type.clone().unwrap_or_default()),
        ),
        ("NumDays", opt(r.num_days)),
    ];
    for (k, v) in &mut x {
        // a hammock: super / flex days blank; WITHOUTFLOAT Y: the extended families and the type blank (null)
        if r.hammock
            && matches!(
                *k,
                "ReservSuperD" | "f_ReservSuperNegD" | "f_FlexStartD" | "f_FlexFinD"
            )
        {
            *v = Value::from("");
        }
        let ext = [
            "ReservSuper",
            "f_ReservSuperNeg",
            "f_ReservNeg",
            "f_FreeReserv",
            "f_Flex",
        ];
        if r.without_float && (ext.iter().any(|p| k.starts_with(p)) || *k == "f_CritType") {
            *v = Value::Null;
        }
    }
    Fields(x)
}

/// Duration, days, dates and reserve of a set of activities (`spiderSummary`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    /// Members still to do.
    pub n: usize,
    /// Earliest early start.
    #[serde(rename = "ES")]
    pub es: f64,
    /// Latest early finish.
    #[serde(rename = "EF")]
    pub ef: f64,
    /// Earliest late start.
    #[serde(rename = "LS")]
    pub ls: Option<f64>,
    /// Latest late finish.
    #[serde(rename = "LF")]
    pub lf: Option<f64>,
    /// Union of working time (units).
    pub dur_plan: f64,
    /// The same in hours.
    pub dur_plan_h: f64,
    /// The same in project days.
    pub dur_plan_d: f64,
    /// Days that hold such time (plus the day of a zero-duration member).
    pub num_days: usize,
    /// Project-calendar time between the earliest early and the earliest late start (hours).
    pub reserv_h: Option<f64>,
    /// The same in project days.
    pub reserv_d: Option<f64>,
}

/// `spiderSummary(net, base, idxs)`; `idxs` None = every task.
pub fn summary(net: &Net, base: &Base, idxs: Option<&[usize]>) -> Option<Summary> {
    let (t, o) = (&net.net.tasks, &net.net);
    let u = 3_600_000.0 / o.unit;
    let all: Vec<usize>;
    let idxs = match idxs {
        Some(x) => x,
        None => {
            all = (0..t.len()).collect();
            &all
        }
    };
    let list: Vec<usize> = idxs
        .iter()
        .copied()
        .filter(|&i| {
            i < t.len() && at(&base.es, i).is_some() && at(&base.ef, i).is_some() && !t[i].done
        })
        .collect();
    if list.is_empty() {
        return None;
    }
    let (es, ef) = (
        |i: usize| val(at(&base.es, i)),
        |i: usize| val(at(&base.ef, i)),
    );
    let mut segs = Vec::new();
    let mut days = std::collections::BTreeSet::new();
    for &i in &list {
        if ef(i) > es(i) {
            net.cals[t[i].cal].segments_in(es(i), ef(i), &mut segs);
        } else {
            days.insert((es(i) / DAY).floor() as i64);
        }
    }
    segs.sort_by(|x, y| x.0.total_cmp(&y.0));
    let mut total = 0.0;
    let mut cur: Option<(f64, f64)> = None;
    let mut flush = |c: Option<(f64, f64)>, total: &mut f64| {
        if let Some((cs, ce)) = c {
            *total += ce - cs;
            let (d1, d2) = ((cs / DAY).floor() as i64, ((ce - 1.0) / DAY).floor() as i64);
            days.extend(d1..=d2);
        }
    };
    for &(s, e) in &segs {
        cur = match cur {
            Some((cs, ce)) if s <= ce => Some((cs, ce.max(e))),
            c => {
                flush(c, &mut total);
                Some((s, e))
            }
        };
    }
    flush(cur, &mut total);
    let es_min = list.iter().map(|&i| es(i)).fold(f64::INFINITY, f64::min);
    let ef_max = list
        .iter()
        .map(|&i| ef(i))
        .fold(f64::NEG_INFINITY, f64::max);
    let late: Vec<usize> = list
        .iter()
        .copied()
        .filter(|&i| at(&base.ls, i).is_some() && at(&base.lf, i).is_some())
        .collect();
    let ls = (!late.is_empty()).then(|| {
        late.iter()
            .map(|&i| val(at(&base.ls, i)))
            .fold(f64::INFINITY, f64::min)
    });
    let lf = (!late.is_empty()).then(|| {
        late.iter()
            .map(|&i| val(at(&base.lf, i)))
            .fold(f64::NEG_INFINITY, f64::max)
    });
    let dur_plan_h = total / 3_600_000.0;
    let reserv_h = match (ls, o.proj_cal) {
        (Some(ls), Some(pc)) => Some((net.cals[pc].idx(ls) - net.cals[pc].idx(es_min)) / u),
        _ => None,
    };
    Some(Summary {
        n: list.len(),
        es: es_min,
        ef: ef_max,
        ls,
        lf,
        dur_plan: total / o.unit,
        dur_plan_h,
        dur_plan_d: dur_plan_h / o.proj_day,
        num_days: days.len(),
        reserv_h,
        reserv_d: reserv_h.map(|r| r / o.proj_day),
    })
}

/// A WBS node of the retained Spider source, as `engineApi.js` serializes it (the main structure's rows, in order).
#[derive(Debug, Clone, Deserialize)]
pub struct WbsInput {
    /// `String(w.Code)`.
    pub code: String,
    /// `String(w.Name || w.Code)`.
    pub name: String,
    /// `+w.Level` (None = NaN).
    pub level: Option<f64>,
    /// `String(w.BSC)`, None when the row has no BSC.
    pub bsc: Option<String>,
    /// Task indices of the activities placed directly under the node.
    pub objs: Vec<usize>,
}

/// One WBS node with its summary (`wbsSummaries`).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct WbsSummary {
    /// Node code.
    pub code: String,
    /// Node name.
    pub name: String,
    /// Level (`+w.Level || 1`).
    pub level: f64,
    /// BSC path.
    pub bsc: Option<String>,
    /// Summary of its activities and its sub-nodes' (None without members).
    pub summary: Option<Summary>,
}

/// `wbsSummaries(net, base, source)`: BSC path prefix when every row has a BSC, else the Level order of the rows.
pub fn wbs_summaries(net: &Net, base: &Base, rows: &[WbsInput]) -> Vec<WbsSummary> {
    let by_bsc = rows
        .iter()
        .all(|w| w.bsc.as_deref().is_some_and(|b| !b.is_empty()));
    let mut out = Vec::with_capacity(rows.len());
    for (j, w) in rows.iter().enumerate() {
        let nodes: Vec<&WbsInput> = if by_bsc {
            let b = w.bsc.as_deref().unwrap_or_default();
            let pre = format!("{b}.");
            rows.iter()
                .enumerate()
                .filter(|(k, x)| {
                    *k == j || b == "0" || x.bsc.as_deref().unwrap_or_default().starts_with(&pre)
                })
                .map(|(_, x)| x)
                .collect()
        } else {
            let deeper = |x: &WbsInput| matches!((x.level, w.level), (Some(a), Some(b)) if a > b);
            std::iter::once(w)
                .chain(rows[j + 1..].iter().take_while(|x| deeper(x)))
                .collect()
        };
        let mut seen = std::collections::BTreeSet::new();
        let members: Vec<usize> = nodes
            .iter()
            .flat_map(|x| x.objs.iter().copied())
            .filter(|&i| seen.insert(i))
            .collect();
        let s = if members.is_empty() {
            None
        } else {
            summary(net, base, Some(&members))
        };
        out.push(WbsSummary {
            code: w.code.clone(),
            name: w.name.clone(),
            level: w.level.filter(|l| *l != 0.0).unwrap_or(1.0),
            bsc: w.bsc.clone(),
            summary: s,
        });
    }
    out
}

/// A float request (`FloatCals.run` in `solvarium-wasm`, from `engineApi.js`): the field `op` names it.
#[derive(Debug, Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Request {
    Set {
        net: FloatNet,
        base: Base,
    },
    Wbs {
        net: FloatNet,
        base: Base,
        wbs: Vec<WbsInput>,
    },
    Export {
        rows: Vec<Option<ExportRow>>,
    },
}

#[derive(Serialize)]
struct SetOut {
    #[serde(flatten)]
    set: FloatSet,
    project: Option<Summary>,
}

/// One JSON request against a calendar store -> its JSON answer: `{op: "set", net, base}` -> `{rows, finish, slf, nlf, project}`
/// (`spiderFloatSet` + `spiderSummary`), `{op: "wbs", net, base, wbs}` -> `{wbs}`, `{op: "export", rows}` -> `{fields}`
/// (`spiderExportFields` per row).
pub fn run(input: &str, store: &[FloatCal]) -> Result<String, FloatsError> {
    let req: Request =
        serde_json::from_str(input).map_err(|e| FloatsError::Input(e.to_string()))?;
    let out = match req {
        Request::Set { net, base } => {
            let net = Net::new(net, store)?;
            let set = float_set(&net, &base)?;
            serde_json::to_string(&SetOut {
                set,
                project: summary(&net, &base, None),
            })
        }
        Request::Wbs { net, base, wbs } => {
            let net = Net::new(net, store)?;
            #[derive(Serialize)]
            struct Out {
                wbs: Vec<WbsSummary>,
            }
            serde_json::to_string(&Out {
                wbs: wbs_summaries(&net, &base, &wbs),
            })
        }
        Request::Export { rows } => {
            #[derive(Serialize)]
            struct Out {
                fields: Vec<Option<Fields>>,
            }
            serde_json::to_string(&Out {
                fields: rows.iter().map(|r| r.as_ref().map(export_fields)).collect(),
            })
        }
    };
    out.map_err(|e| FloatsError::Input(e.to_string()))
}
