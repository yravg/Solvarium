// F22 Gantt interactions, the app side: turns the pure plans of workspace/logic/ganttEdit.js into previews and commits on this App.
// `gtEditApi` is built by ganttVals on every render and handed to views/GanttInteract.jsx as v.gtEdit; nothing here draws.
// Every schedule change goes through wsCommit (undo snapshot, Spider source follows, CPM re-solved): one drag = one undo step named "Drag A9".
import { actFinishDay } from '../util/finishDay.js';
import { tr } from '../i18n/index.js';
import { getRole } from '../projects/role.js';
import { FIELD_LABEL } from '../analysis/gantt/colors.ts';
import { runtimeFeatures } from '../workspace/registry.js';
import { placedAt, placementLabel } from '../plugins/commands.js';
import { textsOfCol, rowText, fitWidth } from '../workspace/logic/ganttColFit.js'; // pure, small: the content measurements behind the column-width commands
import { planMove, planDuration, planLink, planCreate, planNewAfter, planDelete, planUnlink, planSetNet, impact, drivingPredOf, menuModel, canEditBar, linkTypeFor, cellKeyOf } from '../workspace/logic/ganttEdit.js';
import type { MethodGroup } from './mixin.ts';

export interface GanttEditContext {
  p: Record<string, any>;
  cpm: Record<string, any>;
  dd: { S: Record<string, number>; F: Record<string, number>; [k: string]: any };
  ppd: number;
  fvs?: Map<string, Record<string, unknown>>;
  gs: Record<string, any>;
  rows?: Array<Record<string, any>>;
  cols?: Array<Record<string, any>>;
  lists?: unknown;
  expand?: unknown;
  colText?: (colKey: string, act: Record<string, any>) => unknown;
  sum?: unknown;
}

// the row, column and area commands (paste, fill, clear, filter, phases ...) sit on the bulk-editing, table and structure logic: loaded the first time a menu command runs
const cmds = () => import('../workspace/logic/ganttCmds.js');

const T = (k: string, v?: Record<string, unknown>): string => tr('ws.f22.' + k, v);
const sgn = (n: number): string => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0)); // yields between chunks of a filter scan so the page keeps answering on a large schedule

export const ganttEditActions: MethodGroup = {
  gtIsViewer(this: any): boolean { return getRole() === 'viewer' || this.state.role === 'viewer' || !!(this.simpleSampleRO && this.simpleSampleRO()); },

  // Fill down of the ribbon: the column command of the grid on the cell last clicked in the Gantt table (state.gtFillCell, set by GanttInteract)
  gtFillReady(this: any): boolean { const c = this.state.gtFillCell, s = this.state.selection; return !!c && this.state.tab === 'gantt' && c.id === (Array.isArray(s) ? s[0] : s) && !!this._gtEd; },
  gtFillDown(this: any): Promise<any> | null {
    if (!this.gtFillReady()) return null;
    const c = this.state.gtFillCell, order = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="gt-row-"][data-aid]')).map((n) => n.dataset.aid);
    return this._gtEd.commitFill(c.id, c.col, 'column', order).then((r: any) => { if (r && (r.committed || r.label || r.text)) this.wsToast(r.text || r.label); return r; });
  },

  gtEditApi(this: any, { p, cpm, dd, ppd, fvs, gs, rows: gtRows, cols: gtCols, lists: gtLists, expand: gtExpand, colText: gtColText, sum: gtSum }: GanttEditContext): Record<string, any> {
    const role = this.gtIsViewer() ? 'viewer' : 'planner';
    const byId: Map<string, Record<string, any>> = p === this.project ? this.actMap() : new Map(p.activities.map((a: Record<string, any>) => [a.id, a]));
    const startOf = (id: string): number => dd.S[id];
    const reason = (r: string, x?: Record<string, unknown>): string => T('no_' + r, x);
    // a plan the user cannot (or must not) carry out: the text says why
    const refused = (plan: { reason?: string; path?: any[] }, x: Record<string, unknown>) => ({ ok: false, reason: plan.reason || 'unknown', text: reason(plan.reason || 'unknown', { ...x, path: (plan.path || []).join(' → ') }) });
    const commit = (plan: Record<string, any>): Record<string, any> => {
      const before = this.baseline;
      const r = this.wsCommit(plan.edited, plan.label);
      if (r.ok && !r.pending) this.calcToast({ before, after: r.cpm, label: plan.label }); // F39: "Finish 20-Nov-24, +3 wd", 3 s, Undo (a large schedule: wsCommitBig says it when the CPM is back)
      return r.ok ? { ...plan, committed: true, moved: impact(before, r.cpm) } : { ok: false, reason: 'solve', text: r.error || reason('solve') };
    };
    const api = {
      role, ppd,
      canEdit: (id: string, o?: Record<string, unknown>) => canEditBar(byId.get(id), role, o),
      /** bar drag: what the tooltip says while moving ("NET 29-Jul-24 (+3 wd)") */
      previewMove: (id: string, dxDays: number) => {
        const pl: any = planMove(p, cpm, id, dxDays, { role, startOf: startOf(id) });
        return pl.ok ? { ok: true, day: pl.day, text: T('net', { date: this.fmtDate(pl.day), d: sgn(pl.shiftWd) }) } : refused(pl, { id });
      },
      commitMove: (id: string, dxDays: number) => {
        const pl = planMove(p, cpm, id, dxDays, { role, startOf: startOf(id) });
        return pl.ok ? commit(pl) : refused(pl, { id });
      },
      /** Alt-drag of the right end: whole working days; a productivity activity shows the implied rate */
      previewDur: (id: string, endDay: number) => {
        const pl = planDuration(p, cpm, id, endDay, { role, startOf: startOf(id) });
        if (!pl.ok && pl.reason !== 'same') return refused(pl, { id });
        const base = T('dur', { was: pl.durWas == null ? '' : pl.durWas, now: pl.dur });
        const fx = (n: number): string => String(Math.round(n * 100) / 100);
        const prod = pl.prod ? ' · ' + T('prod', { vol: pl.prod.volume, unit: pl.prod.unit, d: pl.dur, rate: fx(pl.prod.perH), was: fx(pl.prod.perHWas) }) : '';
        return { ok: pl.ok, dur: pl.dur, text: base + prod };
      },
      commitDur: (id: string, endDay: number) => {
        const pl = planDuration(p, cpm, id, endDay, { role, startOf: startOf(id) });
        return pl.ok ? commit(pl) : refused(pl, { id });
      },
      previewLink: (from: string, to: string, type: string) => {
        const pl = planLink(p, from, to, type, { role });
        return pl.ok ? { ok: true, type, text: T('link', { from, to, type }) + ' · ' + T('link_keys') } : refused(pl, { from, to });
      },
      commitLink: (from: string, to: string, type: string) => {
        const pl = planLink(p, from, to, type, { role });
        return pl.ok ? commit(pl) : refused(pl, { from, to, id: to });
      },
      commitCreate: (day: number, wbs?: string) => {
        const pl = planCreate(p, day, { role, wbs, name: T('new_name') });
        if (!pl.ok) return refused(pl, {});
        const r = commit(pl);
        if (r.committed) this.setState({ selection: pl.id });
        return r;
      },
      commitNewAfter: (id: string) => { const pl = planNewAfter(p, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      commitDelete: (id: string) => { const pl = planDelete(p, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      commitUnlink: (from: string, to: string) => { const pl = planUnlink(p, from, to); return pl.ok ? commit(pl) : refused(pl, { id: to }); },
      // ---- the board's row / column / area commands, on the logic of F26 (bulk editing), F21 (structures) and F34 (performance input)
      hasClip: !!this._gtClipRows,
      cellKey: cellKeyOf,
      commitPaste: async (id: string) => { const m = await cmds(), pl = m.planPaste(p, this._gtClipRows, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      commitCut: async (id: string) => {
        const m = await cmds(), pl: any = m.planCut(p, id, { role });
        if (!pl.ok) return refused(pl, { id });
        this._gtClipRows = pl.clip;
        return commit(pl);
      },
      commitFill: async (id: string, col: string, scope: string, order?: string[]) => {
        const m = await cmds(), key = cellKeyOf(col) || 'dur'; // the bar menu has no column: a bar is its duration
        const pl = m.planFill(p, order && order.length ? order : p.activities.map((a: Record<string, any>) => a.id), id, key, { role, scope }, { cpm, unit: 'wd' });
        if (!pl.ok) return refused(pl, { id, why: pl.text || '' });
        const r = commit(pl);
        return r.committed && pl.errors && pl.errors.length ? { ...r, label: r.label + ' · ' + pl.errors[0] } : r;
      },
      commitClear: async (id: string, col: string) => { const m = await cmds(), pl = m.planClear(p, id, cellKeyOf(col), { role }, { cpm, unit: 'wd' }); return pl.ok ? commit(pl) : refused(pl, { id, why: pl.text || '' }); },
      filterValue: async (id: string, col: string) => {
        const tok = { cancelled: false };
        const prev = this._scanTok;
        if (prev) prev.cancelled = true;
        this._scanTok = tok;
        this.setState({ gtScanBusy: true });
        try {
          const m = await cmds(), key = cellKeyOf(col), acts: Array<Record<string, any>> = p.activities || [];
          const def = (gtCols || []).find((c) => String((c.sortKey || c.k) ?? '') === String(col ?? '') || String(c.k ?? '') === String(col ?? ''));
          const colKey = def ? def.k : String(col ?? '');
          const useCol = typeof gtColText === 'function' && acts.length > 0 && gtColText(colKey, acts[0]) !== undefined;
          const f = !useCol ? m.fieldOf(p, key, { cpm, unit: 'wd' }) : null;
          const texts = new Map<string, string>(), CHUNK = 400;
          if (useCol && gtColText) {
            for (let i = 0; i < acts.length; i++) {
              if (i && i % CHUNK === 0) { await tick(); if (tok.cancelled) return { ok: false, reason: 'cancelled', text: T('cancelled') }; }
              texts.set(acts[i].id, String(gtColText(colKey, acts[i]) ?? ''));
            }
          } else {
            for (const r of gtRows || []) if (r && r.aid != null && !r.isGroup && !r.isAsg && !r.a) texts.set(r.aid, rowText(colKey, r, gtLists));
            const missing = acts.filter((x) => !texts.has(x.id));
            for (let i = 0; i < missing.length; i++) {
              if (i && i % CHUNK === 0) { await tick(); if (tok.cancelled) return { ok: false, reason: 'cancelled', text: T('cancelled') }; }
              texts.set(missing[i].id, f ? m.fastFieldText(f, missing[i], p, { cpm, unit: 'wd' }) : '');
            }
          }
          const pl = m.planFilterValue(p, id, key, { cpm, unit: 'wd' }, { texts, label: def ? def.label : colKey });
          if (!pl.ok) return refused(pl, { id, why: '' });
          this.showInGantt(pl.ids, pl.label);
          return { ok: true, label: pl.label + ' · ' + pl.ids.length };
        } finally {
          if (this._scanTok === tok) { this._scanTok = null; this.setState({ gtScanBusy: false }); }
        }
      },
      colValues: async (col: string) => {
        const tok = { cancelled: false };
        const prev = this._scanTok;
        if (prev) prev.cancelled = true;
        this._scanTok = tok;
        this.setState({ gtScanBusy: true });
        try {
          const m = await cmds(), key = cellKeyOf(col), acts: Array<Record<string, any>> = p.activities || [];
          const def = (gtCols || []).find((c) => String((c.sortKey || c.k) ?? '') === String(col ?? '') || String(c.k ?? '') === String(col ?? ''));
          const colKey = def ? def.k : String(col ?? '');
          const useCol = typeof gtColText === 'function' && acts.length > 0 && gtColText(colKey, acts[0]) !== undefined;
          const f = !useCol ? m.fieldOf(p, key, { cpm, unit: 'wd' }) : null;
          const byVal = new Map<string, string[]>(), CHUNK = 400;
          const add = (val: unknown, aid: string): void => {
            const v = String(val ?? '');
            let arr = byVal.get(v);
            if (!arr) { arr = []; byVal.set(v, arr); }
            arr.push(aid);
          };
          if (useCol && gtColText) {
            for (let i = 0; i < acts.length; i++) {
              if (i && i % CHUNK === 0) { await tick(); if (tok.cancelled) return { ok: false, reason: 'cancelled', text: T('cancelled') }; }
              add(gtColText(colKey, acts[i]), acts[i].id);
            }
          } else {
            const seen = new Set<string>();
            for (const r of gtRows || []) if (r && r.aid != null && !r.isGroup && !r.isAsg && !r.a) { seen.add(r.aid); add(rowText(colKey, r, gtLists), r.aid); }
            const missing = acts.filter((x) => !seen.has(x.id));
            for (let i = 0; i < missing.length; i++) {
              if (i && i % CHUNK === 0) { await tick(); if (tok.cancelled) return { ok: false, reason: 'cancelled', text: T('cancelled') }; }
              add(f ? m.fastFieldText(f, missing[i], p, { cpm, unit: 'wd' }) : '', missing[i].id);
            }
          }
          const values = [...byVal.entries()].map(([value, ids]) => ({ value, count: ids.length, ids }))
            .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, undefined, { numeric: true }));
          const label = (def && def.label) || (f && f.name) || colKey;
          return { ok: true, col: colKey, label, values, total: acts.length };
        } finally {
          if (this._scanTok === tok) { this._scanTok = null; this.setState({ gtScanBusy: false }); }
        }
      },
      applyFilterValue: (label: string, value: string, ids: string[], mode = 'eq') => {
        if (!Array.isArray(ids) || !ids.length) return { ok: false, text: T('no_nosel') };
        const txt = mode === 'contains' ? label + ' ~ ' + value : label + ' = ' + (value === '' ? '(empty)' : value);
        this.showInGantt(ids, txt);
        return { ok: true, label: txt + ' · ' + ids.length };
      },
      scanBusy: (): boolean => !!this.state.gtScanBusy,
      cancelScan: () => {
        const t = this._scanTok;
        if (!t) return { ok: false };
        t.cancelled = true;
        this.setState(() => ({ gtScanBusy: false }));
        return { ok: true, text: T('cancelled') };
      },
      commitNewPhase: async (o: Record<string, unknown>) => { const m = await cmds(), pl = m.planNewPhase(p, { ...o, role }); if (!pl.ok) return refused(pl, {}); const r = commit(pl); if (r.committed) this.setState({ selection: pl.id }); return r; },
      commitExclude: async (id: string) => { const m = await cmds(), pl = m.planExclude(p, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      commitEnclose: async (id: string) => { const m = await cmds(), pl = m.planEnclose(p, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id, why: pl.text || '' }); },
      commitAddPerf: async (id: string) => { const m = await cmds(), pl = m.planAddToPerformance(p, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      /** the cell editor (F2): the current text of the cell, and the typed text through the same rules as the property dialog */
      cellText: async (id: string, col: string) => (await cmds()).cellText(p, id, cellKeyOf(col), { cpm, unit: 'wd' }),
      commitCell: async (id: string, col: string, value: unknown) => { const m = await cmds(), pl = m.planCellEdit(p, id, cellKeyOf(col), value, { role }, { cpm, unit: 'wd' }); return pl.ok ? commit(pl) : refused(pl, { id, why: pl.text || '' }); },
      commitNet: (id: string, day: number) => { const pl = planSetNet(p, id, day, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      /** the styled tooltip: the configured fields (up to 12) plus the driving predecessor */
      tipOf: (id: string) => {
        const a = byId.get(id), fv: Record<string, unknown> = (fvs && fvs.get(id)) || {};
        if (!a) return null;
        const fields: Array<{ k: string; label: string; value: string }> = [];
        for (const f of gs.tipFields) {
          let value = fv[f];
          if (f === 'drv') { const d = drivingPredOf(p, cpm, id); value = d ? d.id + ' ' + d.name + ' · ' + d.type + (d.lag ? ' ' + sgn(d.lag) : '') : ''; }
          if (f === 'code') value = (a.codes || []).join(', ');
          if (value == null || value === '') continue;
          fields.push({ k: f, label: f === 'drv' ? T('f_drv') : (FIELD_LABEL as Record<string, string>)[f] || f, value: String(value) });
        }
        return { id, title: id + ' ' + a.name, fields, crit: dd.S[id] !== undefined && this.critSet({ kind: 'cpm' }).has(id) };
      },
      /** the date (ISO-ish label) of a day index, for the "New activity" hint */
      dateAt: (day: number): string => this.fmtDate(Math.max(0, Math.floor(day))),
      menuFor: (kind: string, o: Record<string, any> = {}) => {
        const a = o.id ? byId.get(o.id) : null;
        const succs = a ? p.activities.filter((x: Record<string, any>) => (x.preds || []).some((l: Record<string, any>) => l.id === a.id)) : [];
        const items = menuModel(kind, { role, canProps: true, hasSel: !!(o.id || this.state.selection), hasPredLinks: !!(a && (a.preds || []).length), hasSuccLinks: succs.length > 0, columnKey: o.columnKey, hideable: o.hideable, cellKey: o.cellKey, hasClip: !!this._gtClipRows });
        const ext = kind === 'row' && a ? placedAt(runtimeFeatures(), 'gantt.rowMenu', { activity: a as any }) : []; // PLG-011: extension commands on the activity row menu
        return ext.length ? [...items, { sep: true }, ...ext.map((x: Record<string, any>) => ({ id: 'ext:' + x.id, label: placementLabel(x, 'gantt.rowMenu'), ext: x.id }))] : items;
      },
      linksOf: (id: string) => {
        const a = byId.get(id); if (!a) return { preds: [], succs: [] };
        return {
          preds: (a.preds || []).map((l: Record<string, any>) => ({ from: l.id, to: id, type: l.type || 'FS', name: (byId.get(l.id) || {}).name || '' })),
          succs: p.activities.filter((x: Record<string, any>) => (x.preds || []).some((l: Record<string, any>) => l.id === id)).map((x: Record<string, any>) => ({ from: id, to: x.id, type: ((x.preds || []).find((l: Record<string, any>) => l.id === id) || {}).type || 'FS', name: x.name })),
        };
      },
      /** Properties: the F01 window when the workspace host is there, else the Data tab on that activity */
      openProps: (id: string): void => {
        this.setState({ selection: id });
        if (typeof this.wsOpen === 'function') { this.wsOpen('F01', { id }); return; }
        this.setState({ tab: 'data' });
      },
      /** F53: the "Why?" trace of a start, finish or cost (the side panel; works without the workspace host) */
      openWhy: (id: string, field?: string) => this.whyOpen(id, field),
      openFeature: (fid: string, props?: Record<string, unknown>): boolean => {
        if (typeof this.wsOpen === 'function') { this.wsOpen(fid, props); return true; }
        this.toastUndo(T('no_host', { id: fid }));
        return false;
      },
      toast: (text: string) => this.toastUndo(text, 4000),
      copyRow: (id: string): void => {
        const a = byId.get(id); if (!a) return;
        const line = [a.id, a.name, this.fmtDate(dd.S[id]), this.fmtDate(actFinishDay(a, dd.F[id])), a.dur].join('\t');
        try { if (navigator.clipboard) navigator.clipboard.writeText(line).catch(() => {}); } catch { /* clipboard blocked: nothing to do */ }
        this._gtClip = line;
        cmds().then((m) => { this._gtClipRows = m.copyRows(p, [id]); }); // the same copy as rows: Paste in the row and area menus puts them back
        this.toastUndo(T('copied', { id }), 3000);
      },
      setFillCell: (c: unknown): void => this.setState({ gtFillCell: c }),
      select: (id: string): void => this.setState((s: any) => ({ selection: s.selection === id ? s.selection : id })),
      linkTypeFor,
      enabled: gs.chartEdit !== false,
      selectedId: (() => { const s = this.state.selection; return Array.isArray(s) ? s[0] : s || null; })(),
      startOfDay: (id: string): number => (dd.S[id] === undefined ? 0 : dd.S[id]),
      dayOfIso: (iso: string): number => Math.round((Date.parse(iso + 'T00:00:00Z') - this.startUTC()) / 86400000),
      isoOfDay: (day: number): string => new Date(this.startUTC() + Math.max(0, day) * 86400000).toISOString().slice(0, 10),
      autofitCol: (k: unknown): boolean => {
        const kk = String(k == null ? '' : k);
        const def = (gtCols || []).find((c) => String((c.sortKey || c.k) ?? '') === kk || String(c.k ?? '') === kk);
        const storeKey = def ? String(def.k) : kk;
        const texts = textsOfCol(storeKey, gtRows, gtLists, { colText: gtColText, expand: gtExpand, sum: gtSum });
        if (!texts) return false;
        const width = fitWidth(def ? def.label : '', texts);
        const prevColW = { ...((this.state.gantt || {}).colW || {}) };
        if (prevColW[storeKey] === width && (!def || def.w === width)) return false;
        const nextColW = { ...prevColW, [storeKey]: width };
        if (this.histSide) this.histSide('Autofit ' + (def ? def.label : kk), {
          undo: () => this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), colW: prevColW } })),
          redo: () => this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), colW: nextColW } })),
        });
        this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), colW: nextColW } }));
        return true;
      },
      autofitAll: (): boolean => {
        const patch: Record<string, number> = {};
        const opt = { colText: gtColText, expand: gtExpand, sum: gtSum };
        for (const c of gtCols || []) {
          const texts = textsOfCol(c.k, gtRows, gtLists, opt);
          if (!texts) continue;
          patch[c.k] = fitWidth(c.label, texts);
        }
        if (!Object.keys(patch).length) return false;
        const prevG = this.state.gantt || {};
        const prevColW = { ...(prevG.colW || {}) };
        const nextColW = { ...prevColW, ...patch };
        const prevPane = { paneW: prevG.paneW ?? null, paneL: prevG.paneL ?? null, tableX: prevG.tableX || 0, tableXL: prevG.tableXL || 0 };
        const nextPane = { paneW: null, paneL: null, tableX: 0, tableXL: 0 };
        if (this.histSide) this.histSide('Fit columns', {
          undo: () => this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), colW: prevColW, ...prevPane } })),
          redo: () => this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), colW: nextColW, ...nextPane } })),
        });
        this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), colW: nextColW, ...nextPane } }));
        return true;
      },
      hideCol: (k: unknown): void => { if (/^p6[sfd]$/.test(String(k)) && this.p6DatesToggle) { this.p6DatesToggle(false); return; } const key = String(k).replace(/^sp_/, ''); if (key.startsWith('f:')) { this.gtSet('fieldCols', gs.fieldCols.filter((x: string) => x !== key.slice(2))); return; } if (gs.spiderCols.includes(key)) this.gtToggleIn('spiderCols', key); if (gs.reserveCols.includes(key)) this.gtToggleIn('reserveCols', key); if (gs.asgCols.includes(key)) this.gtToggleIn('asgCols', key); }, // a Spider project keeps its list, a day grid project the reserve list
      sortBy: (k: string, dir: string): void => { this.gtSet('sortKey', k); this.gtSet('sortDir', dir); },
      toggleGroup: (key: string): void => this.setState((s: any) => { const g = s.gantt || {}; return { gantt: { ...g, expandLevel: null, collapsed: { ...(g.collapsed || {}), [key]: !(g.collapsed || {})[key] } } }; }),
      setView: (k: string, val: unknown): void => this.gtSet(k, val),
    };
    this._gtEd = api;
    return api;
  },
};
