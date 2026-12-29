//! XLG Offshore Geodesy kernels: WGS84 UTM-to-LatLon & Nautical-Mile Distance Matrix (Wave 9).
//!
//! Mirrors `app/src/analysis/xlg/tracks.ts` (`utmToLatLon`, `nmiBetween`, `distanceTable`)
//! using exact Karney/Krüger `n^3` series (rounded to `1e-9` deg) and Haversine great-circle
//! distances (rounded to `1e-6` nmi) via zero-JSON typed arrays.

const A: f64 = 6_378_137.0;
const F: f64 = 1.0 / 298.257_223_563;
const K0: f64 = 0.9996;
const R_EARTH: f64 = 6_371_008.8;
const NM_M: f64 = 1_852.0;

#[inline]
fn r9(x: f64) -> f64 {
    (x * 1e9 + 0.5).floor() / 1e9
}

#[inline]
fn r6(x: f64) -> f64 {
    (x * 1e6 + 0.5).floor() / 1e6
}

/// Convert a batch of UTM coordinates `(e, n, zone, south)` to WGS84 `(lat, lon)` degrees.
///
/// Returns interleaved `[lat0, lon0, lat1, lon1, ...]` (`2 * N` values), rounded to `1e-9` deg.
pub fn utm_to_latlon_batch_typed(
    eastings: &[f64],
    northings: &[f64],
    zones: &[u32],
    south_flags: &[u8],
) -> Vec<f64> {
    let n = eastings
        .len()
        .min(northings.len())
        .min(zones.len())
        .min(south_flags.len());

    let n_fl = F / (2.0 - F);
    let n2 = n_fl * n_fl;
    let n3 = n2 * n_fl;
    let aa = (A / (1.0 + n_fl)) * (1.0 + n2 / 4.0 + (n2 * n2) / 64.0);
    let k0_aa = K0 * aa;
    let beta = [
        n_fl / 2.0 - (2.0 * n2) / 3.0 + (37.0 * n3) / 96.0,
        n2 / 48.0 + n3 / 15.0,
        (17.0 * n3) / 480.0,
    ];
    let delta = [
        2.0 * n_fl - (2.0 * n2) / 3.0 - 2.0 * n3,
        (7.0 * n2) / 3.0 - (8.0 * n3) / 5.0,
        (56.0 * n3) / 15.0,
    ];
    let deg = 180.0 / std::f64::consts::PI;

    let mut out = Vec::with_capacity(n * 2);
    for i in 0..n {
        let e = eastings[i];
        let north = northings[i];
        let zone = zones[i];
        let south = south_flags[i] != 0;

        let xi = (north - if south { 10_000_000.0 } else { 0.0 }) / k0_aa;
        let eta = (e - 500_000.0) / k0_aa;
        let mut xp = xi;
        let mut ep = eta;
        for (idx, &b) in beta.iter().enumerate() {
            let m = 2.0 * (idx + 1) as f64;
            let s_xi = (m * xi).sin();
            let c_xi = (m * xi).cos();
            let ch_eta = (m * eta).cosh();
            let sh_eta = (m * eta).sinh();
            xp -= b * s_xi * ch_eta;
            ep -= b * c_xi * sh_eta;
        }
        let chi = (xp.sin() / ep.cosh()).asin();
        let mut phi = chi;
        for (idx, &d) in delta.iter().enumerate() {
            let m = 2.0 * (idx + 1) as f64;
            phi += d * (m * chi).sin();
        }
        let lon0 = (zone as f64) * 6.0 - 183.0;
        let lat = r9(phi * deg);
        let lon = r9(lon0 + ep.sinh().atan2(xp.cos()) * deg);
        out.push(lat);
        out.push(lon);
    }
    out
}

/// Compute symmetric `N x N` Haversine great-circle distance matrix in nautical miles.
///
/// Diagonal entries are `0.0`; off-diagonal entries match `nmiBetween` rounded to `1e-6` nmi.
pub fn nmi_distance_matrix_typed(lats: &[f64], lons: &[f64]) -> Vec<f64> {
    let n = lats.len().min(lons.len());
    let mut out = vec![0.0f64; n * n];
    let deg = 180.0 / std::f64::consts::PI;

    // Precompute radians and cosines once per platform.
    let mut p_rad = Vec::with_capacity(n);
    let mut cos_p = Vec::with_capacity(n);
    for &lat in lats.iter().take(n) {
        let r = lat / deg;
        p_rad.push(r);
        cos_p.push(r.cos());
    }

    for i in 0..n {
        let p1 = p_rad[i];
        let cp1 = cos_p[i];
        let lon1 = lons[i];
        for j in (i + 1)..n {
            let dp = p_rad[j] - p1;
            let dl = (lons[j] - lon1) / deg;
            let sdp = (dp * 0.5).sin();
            let sdl = (dl * 0.5).sin();
            let h = sdp * sdp + cp1 * cos_p[j] * sdl * sdl;
            let d = r6((2.0 * R_EARTH * h.sqrt().min(1.0).asin()) / NM_M);
            out[i * n + j] = d;
            out[j * n + i] = d;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utm_and_distance_matrix_match_known_points() {
        // Bangkok / Gulf of Thailand UTM 47N
        let ll = utm_to_latlon_batch_typed(
            &[612_345.0, 620_000.0],
            &[1_078_000.0, 1_090_000.0],
            &[47, 47],
            &[0, 0],
        );
        assert_eq!(ll.len(), 4);
        assert!((ll[0] - 9.750_5).abs() < 0.01);
        assert!((ll[1] - 100.024).abs() < 0.01);

        let mat = nmi_distance_matrix_typed(&[ll[0], ll[2]], &[ll[1], ll[3]]);
        assert_eq!(mat.len(), 4);
        assert_eq!(mat[0], 0.0);
        assert_eq!(mat[3], 0.0);
        assert_eq!(mat[1], mat[2]);
        assert!(mat[1] > 7.0 && mat[1] < 9.0);
    }
}
