//! Vessel tracks, ported from `app/src/analysis/xlg/tracks.js` (`utmToLatLon`, `nmiBetween`, `vesselTracks`; RS-XLG.4). The
//! JS file header is the contract: input, output and key order, the work / transit / idle rules, rounding and refusals.
//!
//! Not ported (stays in JavaScript): `parseUtmText`, the coordinate cell text, read once at import. A coordinate with neither
//! `lat` + `lon` nor `e` + `n` is refused here ([`TracksError::Coord`]), where JS would carry `NaN`.
//!
//! Positions are rounded to 1e-9 degree and distances / hours to 1e-6, so a last-ulp difference of `sin` / `sinh` between the
//! platform's libm and V8 does not reach the output.

use std::collections::HashMap;
use std::fmt;

use serde::{Deserialize, Serialize};

const A: f64 = 6_378_137.0;
const K0: f64 = 0.9996;
const R: f64 = 6_371_008.8;
const NM: f64 = 1852.0;

/// A refusal; the text is the one `tracks.js` throws.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TracksError {
    /// `zone` is not an integer 1..60
    Zone,
    /// `speedKn` is not a positive finite number
    Speed,
    /// an act's `start` / `end` is not an integer (the act id)
    ActDays(String),
    /// `day0` / `day1` is not an integer
    Window,
    /// more than 20,000 days between `day0` and `day1`
    TooLong,
    /// a coordinate without `lat` + `lon` or `e` + `n` (the code; not refused by JS, which computes `NaN`)
    Coord(String),
}

impl fmt::Display for TracksError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Zone => f.write_str("zone must be an integer 1..60"),
            Self::Speed => f.write_str("speedKn must be a positive number"),
            Self::ActDays(id) => write!(f, "act {id}: start / end must be integer days"),
            Self::Window => f.write_str("day0 / day1 must be integer days"),
            Self::TooLong => f.write_str("more than 20,000 days"),
            Self::Coord(code) => write!(f, "coordinate {code}: no lat / lon or e / n"),
        }
    }
}

impl std::error::Error for TracksError {}

/// `Math.round`: the nearest integer, a half rounds up (towards +infinity).
fn js_round(x: f64) -> f64 {
    let r = x.floor();
    if x - r >= 0.5 { r + 1.0 } else { r }
}
fn r9(x: f64) -> f64 {
    js_round(x * 1e9) / 1e9
}
fn r6(x: f64) -> f64 {
    js_round(x * 1e6) / 1e6
}
fn deg() -> f64 {
    180.0 / std::f64::consts::PI
}

/// A point in degrees (WGS84).
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct LatLon {
    /// latitude, degrees north
    pub lat: f64,
    /// longitude, degrees east
    pub lon: f64,
}

/// UTM easting / northing (metres) in `zone` (1..60) to WGS84 degrees, Krüger series to n^3, rounded to 1e-9 degree.
/// `south`: southern hemisphere (false northing 10,000 km).
///
/// # Errors
/// [`TracksError::Zone`] when `zone` is not an integer 1..60.
pub fn utm_to_lat_lon(e: f64, n: f64, zone: f64, south: bool) -> Result<LatLon, TracksError> {
    if zone.fract() != 0.0 || !(1.0..=60.0).contains(&zone) {
        return Err(TracksError::Zone);
    }
    let f = 1.0 / 298.257_223_563;
    let nn = f / (2.0 - f);
    let (n2, n3) = (nn * nn, nn * nn * nn);
    let aa = (A / (1.0 + nn)) * (1.0 + n2 / 4.0 + (n2 * n2) / 64.0);
    let beta = [
        nn / 2.0 - (2.0 * n2) / 3.0 + (37.0 * n3) / 96.0,
        n2 / 48.0 + n3 / 15.0,
        (17.0 * n3) / 480.0,
    ];
    let delta = [
        2.0 * nn - (2.0 * n2) / 3.0 - 2.0 * n3,
        (7.0 * n2) / 3.0 - (8.0 * n3) / 5.0,
        (56.0 * n3) / 15.0,
    ];
    let xi = (n - if south { 10_000_000.0 } else { 0.0 }) / (K0 * aa);
    let eta = (e - 500_000.0) / (K0 * aa);
    let (mut xp, mut ep) = (xi, eta);
    for (j, b) in (1..=3).map(f64::from).zip(beta) {
        xp -= b * (2.0 * j * xi).sin() * (2.0 * j * eta).cosh();
        ep -= b * (2.0 * j * xi).cos() * (2.0 * j * eta).sinh();
    }
    let chi = (xp.sin() / ep.cosh()).asin();
    let mut phi = chi;
    for (j, d) in (1..=3).map(f64::from).zip(delta) {
        phi += d * (2.0 * j * chi).sin();
    }
    let lon0 = zone * 6.0 - 183.0;
    Ok(LatLon {
        lat: r9(phi * deg()),
        lon: r9(lon0 + ep.sinh().atan2(xp.cos()) * deg()),
    })
}

/// Great-circle distance in nautical miles (haversine on the mean radius 6,371,008.8 m), rounded to 1e-6.
pub fn nmi_between(a: LatLon, b: LatLon) -> f64 {
    let d = deg();
    let (p1, p2) = (a.lat / d, b.lat / d);
    let (dp, dl) = (p2 - p1, (b.lon - a.lon) / d);
    let h = (dp / 2.0).sin() * (dp / 2.0).sin()
        + p1.cos() * p2.cos() * (dl / 2.0).sin() * (dl / 2.0).sin();
    r6((2.0 * R * h.sqrt().min(1.0).asin()) / NM)
}

/// One bar of a vessel row: engine days, `end` exclusive.
#[derive(Debug, Clone, Deserialize)]
pub struct Act {
    /// activity id
    pub id: String,
    /// bar text; its platform is `sequence::platform_of` over the coordinate codes and donors
    #[serde(default)]
    pub label: Option<String>,
    /// vessel id (one of [`Input::vessels`])
    #[serde(default)]
    pub vessel: Option<String>,
    /// first day
    pub start: f64,
    /// day after the last
    pub end: f64,
}

/// A platform: `lat` + `lon` in degrees, else UTM `e` + `n` in metres.
#[derive(Debug, Clone, Deserialize)]
pub struct Coord {
    /// platform code
    pub code: String,
    /// UTM easting, metres
    #[serde(default)]
    pub e: Option<f64>,
    /// UTM northing, metres
    #[serde(default)]
    pub n: Option<f64>,
    /// latitude, degrees
    #[serde(default)]
    pub lat: Option<f64>,
    /// longitude, degrees
    #[serde(default)]
    pub lon: Option<f64>,
    /// the platform a removal names for this one (`sequence::platform_of`), if any
    #[serde(default)]
    pub donor: Option<String>,
}

fn zone47() -> f64 {
    47.0
}
fn knots8() -> f64 {
    8.0
}

/// `vesselTracks` input (JSON field names of tracks.js).
#[derive(Debug, Clone, Deserialize)]
pub struct Input {
    /// the bars
    #[serde(default)]
    pub acts: Vec<Act>,
    /// vessel ids, output order
    #[serde(default)]
    pub vessels: Vec<String>,
    /// platform coordinates, output order
    #[serde(default)]
    pub coords: Vec<Coord>,
    /// UTM zone of `e` / `n` coordinates (default 47)
    #[serde(default = "zone47")]
    pub zone: f64,
    /// southern hemisphere
    #[serde(default)]
    pub south: bool,
    /// transit speed, knots (default 8)
    #[serde(default = "knots8", rename = "speedKn")]
    pub speed_kn: f64,
    /// first day (default the first start)
    #[serde(default)]
    pub day0: Option<f64>,
    /// day after the last (default the last end)
    #[serde(default)]
    pub day1: Option<f64>,
}

/// A platform with its position.
#[derive(Debug, Clone, Serialize)]
pub struct Platform {
    /// code
    pub code: String,
    /// latitude, degrees
    pub lat: f64,
    /// longitude, degrees
    pub lon: f64,
}

/// One vessel on one day; `state` is `work`, `transit` or `idle`.
#[derive(Debug, Clone, Serialize)]
#[serde(untagged)]
pub enum Day {
    /// a located bar covers the day
    Work {
        /// day
        day: f64,
        /// "work"
        state: &'static str,
        /// the bar's id
        act: String,
        /// platform code
        at: String,
        /// latitude
        lat: f64,
        /// longitude
        lon: f64,
    },
    /// on the straight line between two platforms
    Transit {
        /// day
        day: f64,
        /// "transit"
        state: &'static str,
        /// platform left
        from: String,
        /// platform ahead
        to: String,
        /// latitude at mid-day
        lat: f64,
        /// longitude at mid-day
        lon: f64,
    },
    /// waiting at a platform (`None` for a vessel with no located bar)
    Idle {
        /// day
        day: f64,
        /// "idle"
        state: &'static str,
        /// platform code
        at: Option<String>,
        /// latitude
        lat: Option<f64>,
        /// longitude
        lon: Option<f64>,
    },
}

/// A move between two platforms.
#[derive(Debug, Clone, Serialize)]
pub struct Transit {
    /// platform left
    pub from: String,
    /// next platform
    pub to: String,
    /// day the vessel leaves (end of the bar before)
    pub leave: f64,
    /// first day of the next bar
    pub arrive: f64,
    /// straight-line distance, nautical miles
    pub nmi: f64,
    /// `nmi / speedKn`
    pub hours: f64,
    /// `(arrive - leave) * 24 - hours`
    #[serde(rename = "slackH")]
    pub slack_h: f64,
}

/// One vessel's days and transits.
#[derive(Debug, Clone, Serialize)]
pub struct Vessel {
    /// vessel id
    pub id: String,
    /// one entry per day `day0 .. day1`
    pub days: Vec<Day>,
    /// moves between platforms, in time order
    pub transits: Vec<Transit>,
}

/// A platform on a day with a working vessel and at least one more vessel working or standing by there.
#[derive(Debug, Clone, Serialize)]
pub struct Simop {
    /// day
    pub day: f64,
    /// platform code
    pub platform: String,
    /// `work` (two or more vessels work) or `standby` (one works, the others stand by there)
    pub kind: &'static str,
    /// working vessel ids, input order
    pub vessels: Vec<String>,
    /// vessel ids standing by (idle) at the platform, input order
    pub standby: Vec<String>,
}

/// A platform in visit order with the cumulative straight-line distance.
#[derive(Debug, Clone, Serialize)]
pub struct ChainStop {
    /// platform code
    pub code: String,
    /// first work day there
    pub first: f64,
    /// cumulative nautical miles from the first platform
    pub nmi: f64,
}

/// `vesselTracks` output.
#[derive(Debug, Clone, Serialize)]
pub struct Output {
    /// coordinates as degrees, input order
    pub platforms: Vec<Platform>,
    /// one per input vessel
    pub vessels: Vec<Vessel>,
    /// by day, then platform order
    pub simops: Vec<Simop>,
    /// platforms in visit order
    pub chain: Vec<ChainStop>,
    /// bars whose label names no platform
    pub unlocated: usize,
}

struct Located<'a> {
    act: &'a Act,
    at: String,
    i: usize,
}

/// `vesselTracks`: per vessel per day work / transit / idle, transits, SIMOPS and the visit chain (rules: tracks.js header).
///
/// # Errors
/// [`TracksError`] in the order tracks.js checks: speed, zone, an act's days, the window, its length; plus [`TracksError::Coord`].
pub fn vessel_tracks(input: &Input) -> Result<Output, TracksError> {
    let speed = input.speed_kn;
    if !(speed > 0.0 && speed.is_finite()) {
        return Err(TracksError::Speed);
    }
    let mut platforms = Vec::with_capacity(input.coords.len());
    for c in &input.coords {
        let p = match (c.lat, c.lon, c.e, c.n) {
            (Some(lat), Some(lon), _, _) => LatLon { lat, lon },
            (_, _, Some(e), Some(n)) => utm_to_lat_lon(e, n, input.zone, input.south)?,
            _ => return Err(TracksError::Coord(c.code.clone())),
        };
        platforms.push(Platform {
            code: c.code.clone(),
            lat: p.lat,
            lon: p.lon,
        });
    }
    // Map semantics: first-insertion order, the last value wins
    let mut codes: Vec<&str> = Vec::new();
    let mut by_code: HashMap<&str, LatLon> = HashMap::new();
    for p in &platforms {
        if by_code
            .insert(
                &p.code,
                LatLon {
                    lat: p.lat,
                    lon: p.lon,
                },
            )
            .is_none()
        {
            codes.push(&p.code);
        }
    }
    let seq: Vec<crate::sequence::Platform> = input
        .coords
        .iter()
        .map(|c| crate::sequence::Platform {
            code: c.code.clone(),
            donor: c.donor.clone().filter(|d| !d.is_empty()),
        })
        .collect();
    let platform_of = |label: &str| crate::sequence::platform_of(label, &seq);
    let pos = |code: &str| {
        by_code.get(code).copied().unwrap_or(LatLon {
            lat: f64::NAN,
            lon: f64::NAN,
        })
    };

    for a in &input.acts {
        if a.start.fract() != 0.0 || a.end.fract() != 0.0 {
            return Err(TracksError::ActDays(a.id.clone()));
        }
    }
    let d0 = input
        .day0
        .unwrap_or_else(|| input.acts.iter().fold(f64::INFINITY, |m, a| m.min(a.start)));
    let d1 = input.day1.unwrap_or_else(|| {
        input
            .acts
            .iter()
            .fold(f64::NEG_INFINITY, |m, a| m.max(a.end))
    });
    if input.acts.is_empty() && (input.day0.is_none() || input.day1.is_none()) {
        let vessels = input
            .vessels
            .iter()
            .map(|id| Vessel {
                id: id.clone(),
                days: vec![],
                transits: vec![],
            })
            .collect();
        return Ok(Output {
            platforms,
            vessels,
            simops: vec![],
            chain: vec![],
            unlocated: 0,
        });
    }
    if d0.fract() != 0.0 || d1.fract() != 0.0 {
        return Err(TracksError::Window);
    }
    if d1 - d0 > 20000.0 {
        return Err(TracksError::TooLong);
    }

    let mut unlocated = 0;
    let mut located = Vec::new();
    for (i, a) in input.acts.iter().enumerate() {
        match platform_of(a.label.as_deref().unwrap_or("")) {
            Some(at) => located.push(Located { act: a, at, i }),
            None => unlocated += 1,
        }
    }
    let mut first_work: HashMap<String, f64> = HashMap::new();
    let mut vessels = Vec::with_capacity(input.vessels.len());
    for vid in &input.vessels {
        let mut mine: Vec<&Located> = located
            .iter()
            .filter(|l| l.act.vessel.as_deref() == Some(vid.as_str()) && l.act.end > l.act.start)
            .collect();
        mine.sort_by(|x, y| x.act.start.total_cmp(&y.act.start).then(x.i.cmp(&y.i)));
        let mut transits: Vec<(usize, Transit)> = Vec::new();
        for k in 1..mine.len() {
            let (Some(p), Some(q)) = (mine.get(k - 1), mine.get(k)) else {
                continue;
            };
            if p.at == q.at {
                continue;
            }
            let nmi = nmi_between(pos(&p.at), pos(&q.at));
            let hours = r6(nmi / speed);
            let slack_h = r6((q.act.start - p.act.end) * 24.0 - hours);
            transits.push((
                k,
                Transit {
                    from: p.at.clone(),
                    to: q.at.clone(),
                    leave: p.act.end,
                    arrive: q.act.start,
                    nmi,
                    hours,
                    slack_h,
                },
            ));
        }
        let mut days = Vec::new();
        let mut d = d0;
        while d < d1 {
            if let Some(w) = mine.iter().find(|a| a.act.start <= d && d < a.act.end) {
                let p = pos(&w.at);
                days.push(Day::Work {
                    day: d,
                    state: "work",
                    act: w.act.id.clone(),
                    at: w.at.clone(),
                    lat: p.lat,
                    lon: p.lon,
                });
                let f = first_work.entry(w.at.clone()).or_insert(d);
                if d < *f {
                    *f = d;
                }
            } else if mine.is_empty() {
                days.push(Day::Idle {
                    day: d,
                    state: "idle",
                    at: None,
                    lat: None,
                    lon: None,
                });
            } else {
                let k = mine.iter().position(|a| a.act.start > d);
                let between = k
                    .filter(|&k| k > 0)
                    .and_then(|k| Some((k, mine.get(k - 1)?, mine.get(k)?)));
                match between {
                    None => {
                        let edge = if k == Some(0) {
                            mine.first()
                        } else {
                            mine.last()
                        };
                        if let Some(a) = edge {
                            let p = pos(&a.at);
                            days.push(Day::Idle {
                                day: d,
                                state: "idle",
                                at: Some(a.at.clone()),
                                lat: Some(p.lat),
                                lon: Some(p.lon),
                            });
                        }
                    }
                    Some((k, prev, next)) => {
                        let (a0, b0) = (pos(&prev.at), pos(&next.at));
                        let tr = transits.iter().find(|(tk, _)| *tk == k).map(|(_, t)| t);
                        let frac = match tr {
                            Some(t) if t.hours > 0.0 => ((d - prev.act.end + 0.5) * 24.0) / t.hours,
                            _ => 1.0,
                        };
                        if frac >= 1.0 {
                            days.push(Day::Idle {
                                day: d,
                                state: "idle",
                                at: Some(next.at.clone()),
                                lat: Some(b0.lat),
                                lon: Some(b0.lon),
                            });
                        } else {
                            days.push(Day::Transit {
                                day: d,
                                state: "transit",
                                from: prev.at.clone(),
                                to: next.at.clone(),
                                lat: r9(a0.lat + (b0.lat - a0.lat) * frac),
                                lon: r9(a0.lon + (b0.lon - a0.lon) * frac),
                            });
                        }
                    }
                }
            }
            d += 1.0;
        }
        vessels.push(Vessel {
            id: vid.clone(),
            days,
            transits: transits.into_iter().map(|(_, t)| t).collect(),
        });
    }

    let mut simops: Vec<Simop> = Vec::new();
    let (mut d, mut idx) = (d0, 0usize);
    while d < d1 {
        for p in &platforms {
            let here: Vec<String> = vessels
                .iter()
                .filter(|v| matches!(v.days.get(idx), Some(Day::Work { at, .. }) if *at == p.code))
                .map(|v| v.id.clone())
                .collect();
            let standby: Vec<String> = vessels
                .iter()
                .filter(|v| matches!(v.days.get(idx), Some(Day::Idle { at: Some(at), .. }) if *at == p.code))
                .map(|v| v.id.clone())
                .collect();
            if !here.is_empty()
                && here.len() + standby.len() > 1
                && !simops.iter().any(|s| s.day == d && s.platform == p.code)
            {
                simops.push(Simop {
                    day: d,
                    platform: p.code.clone(),
                    kind: if here.len() > 1 { "work" } else { "standby" },
                    vessels: here,
                    standby,
                });
            }
        }
        d += 1.0;
        idx += 1;
    }

    let mut order: Vec<(&Platform, f64, usize)> = platforms
        .iter()
        .filter_map(|p| first_work.get(&p.code).map(|&f| (p, f)))
        .enumerate()
        .map(|(i, (p, f))| (p, f, i))
        .collect();
    order.sort_by(|a, b| a.1.total_cmp(&b.1).then(a.2.cmp(&b.2)));
    let mut cum = 0.0;
    let mut chain = Vec::with_capacity(order.len());
    for (i, (p, first, _)) in order.iter().enumerate() {
        if let Some((q, _, _)) = i.checked_sub(1).and_then(|j| order.get(j)) {
            cum = r6(cum
                + nmi_between(
                    LatLon {
                        lat: q.lat,
                        lon: q.lon,
                    },
                    LatLon {
                        lat: p.lat,
                        lon: p.lon,
                    },
                ));
        }
        chain.push(ChainStop {
            code: p.code.clone(),
            first: *first,
            nmi: cum,
        });
    }
    Ok(Output {
        platforms,
        vessels,
        simops,
        chain,
        unlocated,
    })
}

/// `vesselTracks` over JSON text: the output JSON, or the refusal text (a bad input JSON included).
///
/// # Errors
/// The input does not parse as [`Input`], or [`vessel_tracks`] refuses it.
pub fn vessel_tracks_json(input: &str) -> Result<String, String> {
    let i: Input = serde_json::from_str(input).map_err(|e| format!("bad tracks input ({e})"))?;
    let out = vessel_tracks(&i).map_err(|e| e.to_string())?;
    serde_json::to_string(&out).map_err(|e| e.to_string())
}

fn point(v: Option<&serde_json::Value>) -> Result<LatLon, String> {
    let f = |k: &str| v.and_then(|p| p.get(k)).and_then(serde_json::Value::as_f64);
    match (f("lat"), f("lon")) {
        (Some(lat), Some(lon)) => Ok(LatLon { lat, lon }),
        _ => Err("a platform without lat / lon".into()),
    }
}

/// `transitLeg(input)` (F158 transit calculator, RS-XLG.25) on the JS input object `{ a, b, speedKn, allowPct, departH }`:
/// `{ nmi, hours, wxHours, totalH, arriveH, days, errors }`, the times null when the speed or the allowance is wrong.
///
/// # Errors
/// `a` or `b` has no numeric `lat` / `lon` (JS would carry `NaN`).
pub fn transit_leg(input: &serde_json::Value) -> Result<serde_json::Value, String> {
    use crate::js::{g, n, strict_eq};
    let (a, b) = (g(input, "a"), g(input, "b"));
    let nmi = nmi_between(point(a)?, point(b)?);
    let mut errors: Vec<&str> = Vec::new();
    if strict_eq(a.and_then(|p| g(p, "code")), b.and_then(|p| g(p, "code"))) {
        errors.push("same");
    }
    if nmi == 0.0 {
        errors.push("zero");
    }
    let num_or = |k: &str, d: f64| match g(input, k) {
        None => Some(d),
        Some(v) => v.as_f64(),
    };
    let speed = g(input, "speedKn")
        .and_then(serde_json::Value::as_f64)
        .filter(|s| *s > 0.0 && *s <= 25.0);
    let allow = num_or("allowPct", 0.0).filter(|p| (0.0..=100.0).contains(p));
    if speed.is_none() {
        errors.push("speed");
    }
    if allow.is_none() {
        errors.push("allow");
    }
    let depart = match g(input, "departH") {
        None | Some(serde_json::Value::Null) => 0.0,
        Some(v) => v.as_f64().ok_or("departH must be a number")?,
    };
    let hours = speed.map(|s| r6(nmi / s));
    let wx = hours.zip(allow).map(|(h, p)| r6((h * p) / 100.0));
    let total = hours.zip(wx).map(|(h, w)| r6(h + w));
    let o = |x: Option<f64>| x.map_or(serde_json::Value::Null, n);
    Ok(
        serde_json::json!({ "nmi": n(nmi), "hours": o(hours), "wxHours": o(wx), "totalH": o(total),
        "arriveH": o(total.map(|t| r6(depart + t))), "days": o(total.map(|t| r6(t / 24.0))), "errors": errors }),
    )
}

/// `distanceTable(platforms)`: `nmi_between` of every pair in the given order, 0 on the diagonal.
///
/// # Errors
/// A platform without numeric `lat` / `lon`.
pub fn distance_table(platforms: &serde_json::Value) -> Result<serde_json::Value, String> {
    let ps = platforms
        .as_array()
        .map_or(&[][..], Vec::as_slice)
        .iter()
        .map(|p| point(Some(p)))
        .collect::<Result<Vec<_>, _>>()?;
    let rows: Vec<Vec<f64>> = ps
        .iter()
        .enumerate()
        .map(|(i, p)| {
            ps.iter()
                .enumerate()
                .map(|(j, q)| if i == j { 0.0 } else { nmi_between(*p, *q) })
                .collect()
        })
        .collect();
    Ok(serde_json::json!(rows))
}
