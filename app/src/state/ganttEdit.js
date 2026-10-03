// F22 Gantt interactions, the app side: turns the pure plans of workspace/logic/ganttEdit.js into previews and commits on this App.
// `gtEditApi` is built by ganttVals on every render and handed to views/GanttInteract.jsx as v.gtEdit; nothing here draws.
// Every schedule change goes through wsCommit (undo snapshot, Spider source follows, CPM re-solved): one drag = one undo step named "Drag A9".
import { tr } from '../i18n/index.js';
import { getRole } from '../projects/role.js';
import { FIELD_LABEL } from '../analysis/gantt/colors.js';
import { planMove, planDuration, planLink, planCreate, planNewAfter, planDelete, planUnlink, planSetNet, impact, drivingPredOf, menuModel, canEditBar, linkTypeFor, cellKeyOf } from '../workspace/logic/ganttEdit.js';

// the row, column and area commands (paste, fill, clear, filter, phases ...) sit on the bulk-editing, table and structure logic: loaded the first time a menu command runs
const cmds = () => import('../workspace/logic/ganttCmds.js');

const T = (k, v) => tr('ws.f22.' + k, v);
const sgn = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);

export const ganttEditActions = {
  // Row click (U06): plain = select / deselect that row, Ctrl or Cmd = add / remove it, Shift = the rows between the last selected row and this one (table order).
  // `was` = whether the row looked selected when it was drawn (a Start / Finish cell click opens the Why? panel, which selects the row, before this click arrives).
  gtPick(id, e, was) {
    const cur = this.state.selection, list = cur == null ? [] : Array.isArray(cur) ? cur : [cur];
    const ev = e || {};
    // a plain click on a Start / Finish cell belongs to the Why? trace (F53), which has just selected the row: leave its selection alone
    if (!ev.ctrlKey && !ev.metaKey && !ev.shiftKey && ev.target && ev.target.closest && ev.target.closest('[data-testid="gt-cell-sd"],[data-testid="gt-cell-fd"]') && ((this.state.gantt || {}).whyClick !== false)) return;
    let next;
    if (ev.ctrlKey || ev.metaKey) next = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
    else if (ev.shiftKey && list.length) {
      const rows = [...document.querySelectorAll('[data-testid^="gt-row-"][data-aid]')].map(el => el.getAttribute('data-aid'));
      const a = rows.indexOf(list[list.length - 1]), b = rows.indexOf(id);
      next = a < 0 || b < 0 ? [...list, id] : [...new Set([...list, ...rows.slice(Math.min(a, b), Math.max(a, b) + 1)])];
    } else if (list.length > 1 && list.includes(id)) next = [id];
    else next = (was != null ? was : list.length === 1 && list[0] === id) ? [] : [id];
    this.setState({ selection: next.length === 0 ? null : next.length === 1 ? next[0] : next });
  },
  gtIsViewer() { return getRole() === 'viewer' || this.state.role === 'viewer'; },

  gtEditApi({ p, cpm, dd, ppd, fvs, gs }) {
    const role = this.gtIsViewer() ? 'viewer' : 'planner';
    const byId = new Map(p.activities.map(a => [a.id, a]));
    const startOf = (id) => dd.S[id];
    const reason = (r, x) => T('no_' + r, x);
    // a plan the user cannot (or must not) carry out: the text says why
    const refused = (plan, x) => ({ ok: false, reason: plan.reason, text: reason(plan.reason, { ...x, path: (plan.path || []).join(' → ') }) });
    const commit = (plan) => {
      const before = this.baseline;
      const r = this.wsCommit(plan.edited, plan.label);
      if (r.ok) this.calcToast({ before, after: r.cpm, label: plan.label }); // F39: "Finish 21-Nov-24, +3 wd", 3 s, Undo
      return r.ok ? { ...plan, committed: true, moved: impact(before, r.cpm) } : { ok: false, reason: 'solve', text: r.error || reason('solve') };
    };
    const api = {
      role, ppd,
      ctxState: () => ({ app: this, api: this.wsApi(), t: tr }), // the shared context-menu contributions of workspace/kit read the app through this
      canEdit: (id, o) => canEditBar(byId.get(id), role, o),
      /** bar drag: what the tooltip says while moving ("NET 29-Jul-24 (+3 wd)") */
      previewMove: (id, dxDays) => {
        const pl = planMove(p, cpm, id, dxDays, { role, startOf: startOf(id) });
        return pl.ok ? { ok: true, day: pl.day, text: T('net', { date: this.fmtDate(pl.day), d: sgn(pl.shiftWd) }) } : refused(pl, { id });
      },
      commitMove: (id, dxDays) => {
        const pl = planMove(p, cpm, id, dxDays, { role, startOf: startOf(id) });
        return pl.ok ? commit(pl) : refused(pl, { id });
      },
      /** Alt-drag of the right end: whole working days; a productivity activity shows the implied rate */
      previewDur: (id, endDay) => {
        const pl = planDuration(p, cpm, id, endDay, { role, startOf: startOf(id) });
        if (!pl.ok && pl.reason !== 'same') return refused(pl, { id });
        const base = T('dur', { was: pl.durWas == null ? '' : pl.durWas, now: pl.dur });
        const fx = (n) => String(Math.round(n * 100) / 100);
        const prod = pl.prod ? ' · ' + T('prod', { vol: pl.prod.volume, unit: pl.prod.unit, d: pl.dur, rate: fx(pl.prod.perH), was: fx(pl.prod.perHWas) }) : '';
        return { ok: pl.ok, dur: pl.dur, text: base + prod };
      },
      commitDur: (id, endDay) => {
        const pl = planDuration(p, cpm, id, endDay, { role, startOf: startOf(id) });
        return pl.ok ? commit(pl) : refused(pl, { id });
      },
      previewLink: (from, to, type) => {
        const pl = planLink(p, from, to, type, { role });
        return pl.ok ? { ok: true, type, text: T('link', { from, to, type }) + ' · ' + T('link_keys') } : refused(pl, { from, to });
      },
      commitLink: (from, to, type) => {
        const pl = planLink(p, from, to, type, { role });
        return pl.ok ? commit(pl) : refused(pl, { from, to, id: to });
      },
      commitCreate: (day, wbs) => {
        const pl = planCreate(p, day, { role, wbs, name: T('new_name') });
        if (!pl.ok) return refused(pl, {});
        const r = commit(pl);
        if (r.committed) this.setState({ selection: pl.id });
        return r;
      },
      commitNewAfter: (id) => { const pl = planNewAfter(p, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      commitDelete: (id) => { const pl = planDelete(p, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      commitUnlink: (from, to) => { const pl = planUnlink(p, from, to); return pl.ok ? commit(pl) : refused(pl, { id: to }); },
      // ---- the board's row / column / area commands, on the logic of F26 (bulk editing), F21 (structures) and F34 (performance input)
      hasClip: !!this._gtClipRows,
      cellKey: cellKeyOf,
      commitPaste: async (id) => { const m = await cmds(), pl = m.planPaste(p, this._gtClipRows, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      commitCut: async (id) => {
        const m = await cmds(), pl = m.planCut(p, id, { role });
        if (!pl.ok) return refused(pl, { id });
        this._gtClipRows = pl.clip;
        return commit(pl);
      },
      commitFill: async (id, col, scope, order) => {
        const m = await cmds(), key = cellKeyOf(col) || 'dur'; // the bar menu has no column: a bar is its duration
        const pl = m.planFill(p, order && order.length ? order : p.activities.map(a => a.id), id, key, { role, scope }, { cpm, unit: 'wd' });
        if (!pl.ok) return refused(pl, { id, why: pl.text || '' });
        const r = commit(pl);
        return r.committed && pl.errors && pl.errors.length ? { ...r, label: r.label + ' · ' + pl.errors[0] } : r;
      },
      commitClear: async (id, col) => { const m = await cmds(), pl = m.planClear(p, id, cellKeyOf(col), { role }, { cpm, unit: 'wd' }); return pl.ok ? commit(pl) : refused(pl, { id, why: pl.text || '' }); },
      filterValue: async (id, col) => {
        const m = await cmds(), pl = m.planFilterValue(p, id, cellKeyOf(col), { cpm, unit: 'wd' });
        if (!pl.ok) return refused(pl, { id, why: '' });
        this.showInGantt(pl.ids, pl.label);
        return { ok: true, label: pl.label + ' · ' + pl.ids.length };
      },
      commitNewPhase: async (o) => { const m = await cmds(), pl = m.planNewPhase(p, { ...o, role }); if (!pl.ok) return refused(pl, {}); const r = commit(pl); if (r.committed) this.setState({ selection: pl.id }); return r; },
      commitExclude: async (id) => { const m = await cmds(), pl = m.planExclude(p, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      commitEnclose: async (id) => { const m = await cmds(), pl = m.planEnclose(p, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id, why: pl.text || '' }); },
      commitAddPerf: async (id) => { const m = await cmds(), pl = m.planAddToPerformance(p, id, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      /** the cell editor (F2): the current text of the cell, and the typed text through the same rules as the property dialog */
      cellText: async (id, col) => (await cmds()).cellText(p, id, cellKeyOf(col), { cpm, unit: 'wd' }),
      commitCell: async (id, col, value) => { const m = await cmds(), pl = m.planCellEdit(p, id, cellKeyOf(col), value, { role }, { cpm, unit: 'wd' }); return pl.ok ? commit(pl) : refused(pl, { id, why: pl.text || '' }); },
      commitNet: (id, day) => { const pl = planSetNet(p, id, day, { role }); return pl.ok ? commit(pl) : refused(pl, { id }); },
      /** the styled tooltip: the configured fields (up to 12) plus the driving predecessor */
      tipOf: (id) => {
        const a = byId.get(id), fv = (fvs && fvs.get(id)) || {};
        if (!a) return null;
        const fields = [];
        for (const f of gs.tipFields) {
          let value = fv[f];
          if (f === 'drv') { const d = drivingPredOf(p, cpm, id); value = d ? d.id + ' ' + d.name + ' · ' + d.type + (d.lag ? ' ' + sgn(d.lag) : '') : ''; }
          if (f === 'code') value = (a.codes || []).join(', ');
          if (value == null || value === '') continue;
          fields.push({ k: f, label: f === 'drv' ? T('f_drv') : FIELD_LABEL[f] || f, value: String(value) });
        }
        return { id, title: id + ' ' + a.name, fields, crit: dd.S[id] !== undefined && this.critSet({ kind: 'cpm' }).has(id) };
      },
      /** the date (ISO-ish label) of a day index, for the "New activity" hint */
      dateAt: (day) => this.fmtDate(Math.max(0, Math.floor(day))),
      menuFor: (kind, o = {}) => {
        const a = o.id ? byId.get(o.id) : null;
        const succs = a ? p.activities.filter(x => (x.preds || []).some(l => l.id === a.id)) : [];
        return menuModel(kind, { role, canProps: true, hasSel: !!(o.id || this.state.selection), hasPredLinks: !!(a && (a.preds || []).length), hasSuccLinks: succs.length > 0, columnKey: o.columnKey, hideable: o.hideable, cellKey: o.cellKey, hasClip: !!this._gtClipRows });
      },
      linksOf: (id) => {
        const a = byId.get(id); if (!a) return { preds: [], succs: [] };
        return {
          preds: (a.preds || []).map(l => ({ from: l.id, to: id, type: l.type || 'FS', name: (byId.get(l.id) || {}).name || '' })),
          succs: p.activities.filter(x => (x.preds || []).some(l => l.id === id)).map(x => ({ from: id, to: x.id, type: ((x.preds || []).find(l => l.id === id) || {}).type || 'FS', name: x.name })),
        };
      },
      /** Properties: the F01 window when the workspace host is there, else the Data tab on that activity */
      openProps: (id) => {
        this.setState({ selection: id });
        if (typeof this.wsOpen === 'function') { this.wsOpen('F01', { id }); return; }
        this.setState({ tab: 'data' });
      },
      /** F53: the "Why?" trace of a start, finish or cost (the side panel; works without the workspace host) */
      openWhy: (id, field) => this.whyOpen(id, field),
      openFeature: (fid, props) => {
        if (typeof this.wsOpen === 'function') { this.wsOpen(fid, props); return true; }
        this.toastUndo(T('no_host', { id: fid }));
        return false;
      },
      toast: (text) => this.toastUndo(text, 4000),
      copyRow: (id) => {
        const a = byId.get(id); if (!a) return;
        const line = [a.id, a.name, this.fmtDate(dd.S[id]), this.fmtDate(Math.max(dd.S[id], dd.F[id] - 1)), a.dur].join('\t');
        try { if (navigator.clipboard) navigator.clipboard.writeText(line); } catch { /* clipboard blocked: nothing to do */ }
        this._gtClip = line;
        cmds().then(m => { this._gtClipRows = m.copyRows(p, [id]); }); // the same copy as rows: Paste in the row and area menus puts them back
        this.toastUndo(T('copied', { id }), 3000);
      },
      select: (id) => this.setState(s => ({ selection: s.selection === id || (Array.isArray(s.selection) && s.selection.includes(id)) ? s.selection : id })), // a right click inside a multi-selection keeps it
      linkTypeFor,
      enabled: gs.chartEdit !== false,
      selectedId: (() => { const s = this.state.selection; return Array.isArray(s) ? s[0] : s || null; })(),
      startOfDay: (id) => (dd.S[id] === undefined ? 0 : dd.S[id]),
      dayOfIso: (iso) => Math.round((Date.parse(iso + 'T00:00:00Z') - this.startUTC()) / 86400000),
      isoOfDay: (day) => new Date(this.startUTC() + Math.max(0, day) * 86400000).toISOString().slice(0, 10),
      // column commands of the header menu
      autofitCol: (k) => this.setState(s => { const g = s.gantt || {}, w = { ...(g.colW || {}) }; delete w[k]; delete w['sp_' + k]; return { gantt: { ...g, colW: w } }; }),
      hideCol: (k) => { const key = String(k).replace(/^sp_/, ''); if (gs.spiderCols.includes(key)) this.gtToggleIn('spiderCols', key); if (gs.reserveCols.includes(key)) this.gtToggleIn('reserveCols', key); }, // a Spider project keeps its list, a day grid project the reserve list
      sortBy: (k, dir) => { this.gtSet('sortKey', k); this.gtSet('sortDir', dir); },
      toggleGroup: (key) => this.setState(s => { const g = s.gantt || {}; return { gantt: { ...g, expandLevel: null, collapsed: { ...(g.collapsed || {}), [key]: !(g.collapsed || {})[key] } } }; }),
      setView: (k, val) => this.gtSet(k, val),
    };
    return api;
  },
};
