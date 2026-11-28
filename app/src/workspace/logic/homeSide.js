export function initialSide(saved) { // Contract: docs/architecture/home-opendesign-cores.md#homesidejs
  return { hidden: saved === '1', auto: false, dismissed: false };
}

export function sideOnChat(state, inUse) {
  const st = state || initialSide();
  if (inUse) {
    if (st.hidden || st.dismissed) return st;
    return { hidden: true, auto: true, dismissed: false };
  }
  if (st.auto) return { hidden: false, auto: false, dismissed: false };
  if (st.dismissed) return { hidden: st.hidden, auto: st.auto, dismissed: false };
  return st;
}

export function sideOnHide() {
  return { hidden: true, auto: false, dismissed: false };
}

export function sideOnShow(state, inUse) {
  return { hidden: false, auto: false, dismissed: !!inUse };
}

export function sideSaved(state) {
  return state && state.hidden && !state.auto ? '1' : '0';
}
