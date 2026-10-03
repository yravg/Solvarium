// Back / forward navigation history (U06 SP-UX-06-05): what the user opened (a view, an activity, a version), newest last.
// push() after a back() drops the forward entries like a browser. back() / forward() return the entry to restore and remember it
// as "expected", so the watcher that sees the restored state does not record it as a new step. Pure; QuickAccess feeds it from
// app.state and applies the entry.
export function createHistory(max = 40) {
  let list = [], at = -1, expected = null;
  const same = (a, b) => !!a && !!b && a.kind === b.kind && a.tab === b.tab && (a.id || '') === (b.id || '') && (a.ver || '') === (b.ver || '');
  return {
    // entry: { kind: 'tab' | 'act' | 'ver', tab, id?, ver?, label }
    push(e) {
      if (!e || !e.kind) return false;
      if (expected) { const hit = same(expected, e); expected = null; if (hit) return false; }
      if (same(list[at], e)) { list[at] = { ...list[at], label: e.label || list[at].label }; return false; }
      list = [...list.slice(0, at + 1), { at: Date.now(), ...e }].slice(-max);
      at = list.length - 1;
      return true;
    },
    canBack: () => at > 0,
    canForward: () => at >= 0 && at < list.length - 1,
    back() { if (at <= 0) return null; at--; expected = list[at]; return list[at]; },
    forward() { if (at >= list.length - 1) return null; at++; expected = list[at]; return list[at]; },
    go(i) { if (i < 0 || i >= list.length) return null; at = i; expected = list[at]; return list[at]; },
    list: () => list.map((e, i) => ({ ...e, i, now: i === at })),
    index: () => at,
    clear() { list = []; at = -1; expected = null; },
  };
}
