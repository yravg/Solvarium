import { useEffect, useState } from 'react';
import { STORAGE_KEYS } from '../../ids.js';
import { getPanels, sanitize } from './panels.js';
import { normalizeRibbon, readRibbon, setRibbon } from './ribbonPref.js';
import { fuseOn, setFuse } from './fusePref.js';
import { MODES as NAV_MODES, readNavMode, setNavMode } from './navMode.js';

export const LAYOUT_PREFS_VERSION = 1;
const KEY = STORAGE_KEYS.layoutPrefs;
const storeOf = (st) => st || (typeof localStorage !== 'undefined' ? localStorage : null);

let state = { scope: 'browser', savedAt: 0 };
const subs = new Set();
const notify = () => subs.forEach((f) => { try { f(state); } catch { /* ignore */ } });
const setState = (patch) => { state = { ...state, ...patch }; notify(); };

export const getLayoutSyncState = () => state;

export function useLayoutSync() {
  const [s, set] = useState(getLayoutSyncState);
  useEffect(() => { subs.add(set); set(getLayoutSyncState()); return () => { subs.delete(set); }; }, []);
  return s;
}

export function normalizeLayoutBundle(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.v != null && raw.v !== LAYOUT_PREFS_VERSION) return null;
  const hasAny = raw.panels != null || raw.ribbon != null || raw.fuse != null || raw.navMode != null;
  if (!hasAny) return null;
  const panels = raw.panels && typeof raw.panels === 'object' ? sanitize(raw.panels) : null;
  const ribbon = raw.ribbon && typeof raw.ribbon === 'object' ? normalizeRibbon(raw.ribbon) : null;
  const fuse = typeof raw.fuse === 'boolean' ? raw.fuse : null;
  const navMode = NAV_MODES.includes(raw.navMode) ? raw.navMode : null;
  if (!panels && !ribbon && fuse === null && !navMode) return null;
  return { v: LAYOUT_PREFS_VERSION, panels, ribbon, fuse, navMode };
}

export function snapshotLayoutPrefs(panels = getPanels(), storage = storeOf()) {
  const r = readRibbon(storage);
  return {
    v: LAYOUT_PREFS_VERSION,
    panels: sanitize(panels ? panels.all() : null),
    ribbon: normalizeRibbon(r),
    fuse: !!fuseOn(storage),
    navMode: readNavMode(storage),
  };
}

export function applyLayoutBundle(raw, { panels = getPanels(), storage = storeOf(), preserveMode = null } = {}) {
  const b = normalizeLayoutBundle(raw);
  if (!b) return { ok: false, error: 'Invalid layout preferences JSON' };
  if (b.panels && panels) {
    const next = preserveMode && b.panels.header ? { ...b.panels, header: { ...b.panels.header, mode: preserveMode } } : b.panels;
    panels.replace(next);
  }
  if (b.ribbon) setRibbon(b.ribbon, storage);
  if (b.fuse !== null) setFuse(b.fuse, storage);
  if (b.navMode) setNavMode(b.navMode, storage);
  return { ok: true, bundle: b };
}

export function exportLayoutJson(panels = getPanels(), storage = storeOf()) {
  return JSON.stringify(snapshotLayoutPrefs(panels, storage), null, 2);
}

export function importLayoutJson(text, opts = {}) {
  let parsed = null;
  try { parsed = JSON.parse(String(text || '')); } catch { return { ok: false, error: 'Not valid JSON' }; }
  return applyLayoutBundle(parsed, opts);
}

let activeUnbind = null;

export function bindLayoutSync(remoteStorage, { panels = getPanels(), local = storeOf(), preserveMode = null } = {}) {
  if (activeUnbind) { activeUnbind(); activeUnbind = null; }
  let hydrating = false;
  const writeSnapshot = () => {
    if (hydrating) return;
    const text = JSON.stringify(snapshotLayoutPrefs(panels, local));
    try { if (local) local.setItem(KEY, text); } catch { /* storage blocked */ }
    if (remoteStorage) {
      try { remoteStorage.setItem(KEY, text); } catch { /* ignore */ }
    }
    setState({ scope: remoteStorage ? 'account' : 'browser', savedAt: Date.now() });
  };

  if (remoteStorage) {
    let raw = null;
    try { const s = remoteStorage.getItem(KEY); raw = s ? JSON.parse(s) : null; } catch { raw = null; }
    if (raw) {
      hydrating = true;
      try { applyLayoutBundle(raw, { panels, storage: local, preserveMode }); } finally { hydrating = false; }
      try { if (local) local.setItem(KEY, JSON.stringify(snapshotLayoutPrefs(panels, local))); } catch { /* ignore */ }
      setState({ scope: 'account', savedAt: Date.now() });
    } else {
      writeSnapshot();
    }
  } else {
    setState({ scope: 'browser', savedAt: Date.now() });
  }

  const unsub = panels ? panels.subscribe(writeSnapshot) : () => {};
  const evts = ['schedmate:ribbon', 'schedmate:fusestrip', 'schedmate:navmode'];
  const win = typeof window !== 'undefined' && window.addEventListener ? window : null;
  if (win) evts.forEach((e) => win.addEventListener(e, writeSnapshot));
  activeUnbind = () => {
    unsub();
    if (win) evts.forEach((e) => win.removeEventListener(e, writeSnapshot));
  };
  return activeUnbind;
}
