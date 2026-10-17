//! V8's `Array.prototype.sort` (third_party/v8/builtins/array-sort.tq, a port of CPython's listsort), comparison for
//! comparison. `makeOrder`'s RND rule draws a fresh random key on every call of the comparator, so the order it returns
//! depends on the exact sequence of comparisons the engine makes, not only on the keys: any other sort algorithm gives
//! another order. `less(x, y)` is "comparefn(x, y) < 0"; every call is one call of the JS comparator, same arguments, same order.

const MIN_GALLOP: usize = 7;

struct Sort<'a, T, F> {
    w: &'a mut [T],
    less: F,
    min_gallop: usize,
    /// Pending runs (base, length).
    runs: Vec<(usize, usize)>,
}

/// Sorts `w` in place exactly as V8 does with a comparator answering `less`.
pub fn sort_by<T: Copy, F: FnMut(&T, &T) -> bool>(w: &mut [T], less: F) {
    let n = w.len();
    if n < 2 {
        return;
    }
    let mut st = Sort {
        w,
        less,
        min_gallop: MIN_GALLOP,
        runs: Vec::new(),
    };
    let min_run = {
        let (mut m, mut r) = (n, 0);
        while m >= 64 {
            r |= m & 1;
            m >>= 1;
        }
        m + r
    };
    let (mut low, mut rem) = (0, n);
    while rem != 0 {
        let mut cur = st.count_run(low, low + rem);
        if cur < min_run {
            let forced = min_run.min(rem);
            st.binary_insertion(low, low + cur, low + forced);
            cur = forced;
        }
        st.runs.push((low, cur));
        st.merge_collapse();
        low += cur;
        rem -= cur;
    }
    while st.runs.len() > 1 {
        let mut k = st.runs.len() - 2;
        if k > 0 && st.len(k - 1) < st.len(k + 1) {
            k -= 1;
        }
        st.merge_at(k);
    }
}

impl<T: Copy, F: FnMut(&T, &T) -> bool> Sort<'_, T, F> {
    fn len(&self, i: usize) -> usize {
        self.runs[i].1
    }

    /// CountAndMakeRun: the run starting at `low`, reversed when strictly descending.
    fn count_run(&mut self, low: usize, high: usize) -> usize {
        if low + 1 == high {
            return 1;
        }
        let desc = (self.less)(&self.w[low + 1], &self.w[low]);
        let mut len = 2;
        let mut prev = self.w[low + 1];
        for i in low + 2..high {
            let lt = (self.less)(&self.w[i], &prev);
            if lt != desc {
                break;
            }
            prev = self.w[i];
            len += 1;
        }
        if desc {
            self.w[low..low + len].reverse();
        }
        len
    }

    fn binary_insertion(&mut self, low: usize, start: usize, high: usize) {
        let start = if low == start { start + 1 } else { start };
        for start in start..high {
            let (mut l, mut r) = (low, start);
            let pivot = self.w[start];
            while l < r {
                let m = l + ((r - l) >> 1);
                if (self.less)(&pivot, &self.w[m]) {
                    r = m;
                } else {
                    l = m + 1;
                }
            }
            self.w.copy_within(l..start, l + 1);
            self.w[l] = pivot;
        }
    }

    fn established(&self, n: usize) -> bool {
        n < 2 || self.len(n - 2) > self.len(n - 1) + self.len(n)
    }

    fn merge_collapse(&mut self) {
        while self.runs.len() > 1 {
            let mut n = self.runs.len() - 2;
            if !self.established(n + 1) || !self.established(n) {
                if self.len(n - 1) < self.len(n + 1) {
                    n -= 1;
                }
                self.merge_at(n);
            } else if self.len(n) <= self.len(n + 1) {
                self.merge_at(n);
            } else {
                break;
            }
        }
    }

    fn merge_at(&mut self, i: usize) {
        let (mut base_a, mut len_a) = self.runs[i];
        let (base_b, mut len_b) = self.runs[i + 1];
        self.runs[i].1 = len_a + len_b;
        self.runs.remove(i + 1);
        let key = self.w[base_b];
        let k = gallop_right(&mut self.less, self.w, key, base_a, len_a, 0);
        base_a += k;
        len_a -= k;
        if len_a == 0 {
            return;
        }
        let key = self.w[base_a + len_a - 1];
        len_b = gallop_left(&mut self.less, self.w, key, base_b, len_b, len_b - 1);
        if len_b == 0 {
            return;
        }
        if len_a <= len_b {
            self.merge_low(base_a, len_a, base_b, len_b);
        } else {
            self.merge_high(base_a, len_a, base_b, len_b);
        }
    }

    fn merge_low(&mut self, base_a: usize, mut len_a: usize, base_b: usize, mut len_b: usize) {
        let tmp: Vec<T> = self.w[base_a..base_a + len_a].to_vec();
        let (mut dest, mut ct, mut cb) = (base_a, 0, base_b);
        self.w[dest] = self.w[cb];
        dest += 1;
        cb += 1;
        // Ok(()) = Succeed (copy the rest of A), Err(()) = CopyB (B, then the last of A)
        let end: Result<(), ()> = 'merge: {
            len_b -= 1;
            if len_b == 0 {
                break 'merge Ok(());
            }
            if len_a == 1 {
                break 'merge Err(());
            }
            let mut mg = self.min_gallop;
            loop {
                let (mut wa, mut wb) = (0, 0);
                loop {
                    if (self.less)(&self.w[cb], &tmp[ct]) {
                        self.w[dest] = self.w[cb];
                        dest += 1;
                        cb += 1;
                        wb += 1;
                        len_b -= 1;
                        wa = 0;
                        if len_b == 0 {
                            break 'merge Ok(());
                        }
                        if wb >= mg {
                            break;
                        }
                    } else {
                        self.w[dest] = tmp[ct];
                        dest += 1;
                        ct += 1;
                        wa += 1;
                        len_a -= 1;
                        wb = 0;
                        if len_a == 1 {
                            break 'merge Err(());
                        }
                        if wa >= mg {
                            break;
                        }
                    }
                }
                mg += 1;
                let mut first = true;
                while wa >= MIN_GALLOP || wb >= MIN_GALLOP || first {
                    first = false;
                    mg = mg.saturating_sub(1).max(1);
                    self.min_gallop = mg;
                    wa = gallop_right(&mut self.less, &tmp, self.w[cb], ct, len_a, 0);
                    if wa > 0 {
                        self.w[dest..dest + wa].copy_from_slice(&tmp[ct..ct + wa]);
                        dest += wa;
                        ct += wa;
                        len_a -= wa;
                        if len_a == 1 {
                            break 'merge Err(());
                        }
                        if len_a == 0 {
                            break 'merge Ok(());
                        }
                    }
                    self.w[dest] = self.w[cb];
                    dest += 1;
                    cb += 1;
                    len_b -= 1;
                    if len_b == 0 {
                        break 'merge Ok(());
                    }
                    wb = gallop_left(&mut self.less, self.w, tmp[ct], cb, len_b, 0);
                    if wb > 0 {
                        self.w.copy_within(cb..cb + wb, dest);
                        dest += wb;
                        cb += wb;
                        len_b -= wb;
                        if len_b == 0 {
                            break 'merge Ok(());
                        }
                    }
                    self.w[dest] = tmp[ct];
                    dest += 1;
                    ct += 1;
                    len_a -= 1;
                    if len_a == 1 {
                        break 'merge Err(());
                    }
                }
                mg += 1;
                self.min_gallop = mg;
            }
        };
        match end {
            Ok(()) => self.w[dest..dest + len_a].copy_from_slice(&tmp[ct..ct + len_a]),
            Err(()) => {
                self.w.copy_within(cb..cb + len_b, dest);
                self.w[dest + len_b] = tmp[ct];
            }
        }
    }

    fn merge_high(&mut self, base_a: usize, mut len_a: usize, base_b: usize, mut len_b: usize) {
        let tmp: Vec<T> = self.w[base_b..base_b + len_b].to_vec();
        // cursors point one past the next element (JS: dest, cursorTemp, cursorA = these minus 1)
        let (mut dest, mut ct, mut ca) = (base_b + len_b, len_b, base_a + len_a);
        self.w[dest - 1] = self.w[ca - 1];
        dest -= 1;
        ca -= 1;
        // Ok(()) = Succeed (copy the rest of B), Err(()) = CopyA (A, then the first of B)
        let end: Result<(), ()> = 'merge: {
            len_a -= 1;
            if len_a == 0 {
                break 'merge Ok(());
            }
            if len_b == 1 {
                break 'merge Err(());
            }
            let mut mg = self.min_gallop;
            loop {
                let (mut wa, mut wb) = (0, 0);
                loop {
                    if (self.less)(&tmp[ct - 1], &self.w[ca - 1]) {
                        self.w[dest - 1] = self.w[ca - 1];
                        dest -= 1;
                        ca -= 1;
                        wa += 1;
                        len_a -= 1;
                        wb = 0;
                        if len_a == 0 {
                            break 'merge Ok(());
                        }
                        if wa >= mg {
                            break;
                        }
                    } else {
                        self.w[dest - 1] = tmp[ct - 1];
                        dest -= 1;
                        ct -= 1;
                        wb += 1;
                        len_b -= 1;
                        wa = 0;
                        if len_b == 1 {
                            break 'merge Err(());
                        }
                        if wb >= mg {
                            break;
                        }
                    }
                }
                mg += 1;
                let mut first = true;
                while wa >= MIN_GALLOP || wb >= MIN_GALLOP || first {
                    first = false;
                    mg = mg.saturating_sub(1).max(1);
                    self.min_gallop = mg;
                    let k = gallop_right(
                        &mut self.less,
                        self.w,
                        tmp[ct - 1],
                        base_a,
                        len_a,
                        len_a - 1,
                    );
                    wa = len_a - k;
                    if wa > 0 {
                        dest -= wa;
                        ca -= wa;
                        self.w.copy_within(ca..ca + wa, dest);
                        len_a -= wa;
                        if len_a == 0 {
                            break 'merge Ok(());
                        }
                    }
                    self.w[dest - 1] = tmp[ct - 1];
                    dest -= 1;
                    ct -= 1;
                    len_b -= 1;
                    if len_b == 1 {
                        break 'merge Err(());
                    }
                    let k = gallop_left(&mut self.less, &tmp, self.w[ca - 1], 0, len_b, len_b - 1);
                    wb = len_b - k;
                    if wb > 0 {
                        dest -= wb;
                        ct -= wb;
                        self.w[dest..dest + wb].copy_from_slice(&tmp[ct..ct + wb]);
                        len_b -= wb;
                        if len_b == 1 {
                            break 'merge Err(());
                        }
                        if len_b == 0 {
                            break 'merge Ok(());
                        }
                    }
                    self.w[dest - 1] = self.w[ca - 1];
                    dest -= 1;
                    ca -= 1;
                    len_a -= 1;
                    if len_a == 0 {
                        break 'merge Ok(());
                    }
                }
                mg += 1;
                self.min_gallop = mg;
            }
        };
        match end {
            Ok(()) => self.w[dest - len_b..dest].copy_from_slice(&tmp[..len_b]),
            Err(()) => {
                dest -= len_a;
                ca -= len_a;
                self.w.copy_within(ca..ca + len_a, dest);
                self.w[dest - 1] = tmp[ct - 1];
            }
        }
    }
}

/// GallopLeft: the leftmost position in `a[base..base + len]` where `key` belongs (a[k - 1] < key <= a[k]).
fn gallop_left<T: Copy>(
    less: &mut impl FnMut(&T, &T) -> bool,
    a: &[T],
    key: T,
    base: usize,
    len: usize,
    hint: usize,
) -> usize {
    let (mut last, mut ofs) = (0usize, 1usize);
    let (mut lo, mut hi);
    if less(&a[base + hint], &key) {
        let max = len - hint;
        while ofs < max {
            if !less(&a[base + hint + ofs], &key) {
                break;
            }
            last = ofs;
            ofs = (ofs << 1) + 1;
        }
        ofs = ofs.min(max);
        lo = last + hint + 1;
        hi = ofs + hint;
    } else {
        let max = hint + 1;
        while ofs < max {
            if less(&a[base + hint - ofs], &key) {
                break;
            }
            last = ofs;
            ofs = (ofs << 1) + 1;
        }
        ofs = ofs.min(max);
        // JS: lastOfs = hint - ofs (may be -1), then lastOfs++; lo is that value, kept unsigned
        lo = hint + 1 - ofs;
        hi = hint - last;
    }
    while lo < hi {
        let m = lo + ((hi - lo) >> 1);
        if less(&a[base + m], &key) {
            lo = m + 1;
        } else {
            hi = m;
        }
    }
    hi
}

/// GallopRight: the rightmost position in `a[base..base + len]` where `key` belongs (a[k - 1] <= key < a[k]).
fn gallop_right<T: Copy>(
    less: &mut impl FnMut(&T, &T) -> bool,
    a: &[T],
    key: T,
    base: usize,
    len: usize,
    hint: usize,
) -> usize {
    let (mut last, mut ofs) = (0usize, 1usize);
    let (mut lo, mut hi);
    if less(&key, &a[base + hint]) {
        let max = hint + 1;
        while ofs < max {
            if !less(&key, &a[base + hint - ofs]) {
                break;
            }
            last = ofs;
            ofs = (ofs << 1) + 1;
        }
        ofs = ofs.min(max);
        lo = hint + 1 - ofs;
        hi = hint - last;
    } else {
        let max = len - hint;
        while ofs < max {
            if less(&key, &a[base + hint + ofs]) {
                break;
            }
            last = ofs;
            ofs = (ofs << 1) + 1;
        }
        ofs = ofs.min(max);
        lo = last + hint + 1;
        hi = ofs + hint;
    }
    while lo < hi {
        let m = lo + ((hi - lo) >> 1);
        if less(&key, &a[base + m]) {
            hi = m;
        } else {
            lo = m + 1;
        }
    }
    hi
}

#[cfg(test)]
mod tests {
    use solvarium_core::Mulberry32;

    /// `golden/airl.json` `v8sort`: V8's order under a mostly consistent comparator (gen-engine-golden.mjs).
    #[test]
    fn galloping_merges_match_v8() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../golden/airl.json");
        let text = std::fs::read_to_string(path).expect("golden/airl.json");
        let g: serde_json::Value = serde_json::from_str(&text).expect("golden JSON");
        let cases = g["v8sort"].as_array().expect("v8sort");
        assert!(cases.len() >= 12);
        for c in cases {
            let (n, seed) = (
                c["n"].as_u64().expect("n"),
                c["seed"].as_u64().expect("seed"),
            );
            let mut g = Mulberry32::new(seed as u32);
            let mut xs = Vec::new();
            while xs.len() < n as usize {
                let len = 1 + (g.next_f64() * 200.0) as i64;
                let base = (g.next_f64() * 1000.0) as i64;
                xs.extend(base..base + len);
            }
            xs.truncate(n as usize);
            let mut r = Mulberry32::new(seed as u32);
            let mut idx: Vec<usize> = (0..xs.len()).collect();
            super::sort_by(&mut idx, |&a, &b| {
                if r.next_f64() < 0.02 {
                    r.next_f64() < 0.5
                } else {
                    xs[a] < xs[b]
                }
            });
            assert_eq!(serde_json::json!(idx), c["out"], "n {n} seed {seed}");
        }
    }
}
