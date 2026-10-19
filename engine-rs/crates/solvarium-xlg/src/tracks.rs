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
    /// bar text; its platform is the longest coordinate code in it as a whole token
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

/// Two or more vessels at work at one platform on one day.
#[derive(Debug, Clone, Serialize)]
pub struct Simop {
    /// day
    pub day: f64,
    /// platform code
    pub platform: String,
    /// vessel ids, input order
    pub vessels: Vec<String>,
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

fn alnum(u: u16) -> bool {
    u8::try_from(u).is_ok_and(|b| b.is_ascii_alphanumeric())
}

/// The JS regex `(^|[^A-Za-z0-9])CODE(?=$|[^A-Za-z0-9]|JKT|TS(?![A-Za-z0-9]))` on UTF-16 units.
fn has_token(label: &[u16], code: &[u16]) -> bool {
    let (jkt, ts): (Vec<u16>, Vec<u16>) = (
        "JKT".encode_utf16().collect(),
        "TS".encode_utf16().collect(),
    );
    if code.len() > label.len() {
        return false;
    }
    (0..=label.len() - code.len()).any(|p| {
        let q = p + code.len();
        let before = p == 0 || label.get(p - 1).is_some_and(|&u| !alnum(u));
        let rest = label.get(q..).unwrap_or_default();
        let after = rest.first().is_none_or(|&u| !alnum(u))
            || rest.starts_with(&jkt)
            || (rest.starts_with(&ts) && rest.get(2).is_none_or(|&u| !alnum(u)));
        before && label.get(p..q) == Some(code) && after
    })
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
    let mut keyed: Vec<(Vec<u16>, &str)> = codes
        .iter()
        .map(|c| (c.encode_utf16().collect(), *c))
        .collect();
    keyed.sort_by(|a, b| b.0.len().cmp(&a.0.len()).then_with(|| a.0.cmp(&b.0)));
    let platform_of = |label: &str| -> Option<&str> {
        let l: Vec<u16> = label.encode_utf16().collect();
        keyed
            .iter()
            .find(|(c, _)| has_token(&l, c))
            .map(|(_, s)| *s)
    };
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
            Some(at) => located.push(Located {
                act: a,
                at: at.to_owned(),
                i,
            }),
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
            if here.len() > 1 && !simops.iter().any(|s| s.day == d && s.platform == p.code) {
                simops.push(Simop {
                    day: d,
                    platform: p.code.clone(),
                    vessels: here,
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
