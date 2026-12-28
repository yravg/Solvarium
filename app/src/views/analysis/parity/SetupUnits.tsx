import React from 'react';
import type { ReactElement } from 'react';
import { parityFor } from '../../../analysis/parity/api.js';
import { RESOLUTIONS, DISPLAYS, DEFAULT_UNITS, fmtDate, fmtWork } from '../../../analysis/parity/units.js';
import { UNITS_DEMO } from './demo.ts';
import type { UnitsCalendarRow } from './demo.ts';
import { tr } from '../../../i18n/index.js';

export interface UnitsSettings {
  resolution: string;
  display: string;
}

export interface SetupUnitsCtx {
  isDemo?: boolean;
  source?: { xer?: string | null; [key: string]: unknown } | null;
  project?: {
    calendars?: Record<string, { id?: string; name?: string; hoursPerDay?: number; week?: unknown[] }>;
    [key: string]: unknown;
  } | null;
  an?: { parity?: { units?: Partial<UnitsSettings>; [key: string]: unknown }; [key: string]: unknown };
  setAn?: (area: string, patch: Record<string, unknown>) => void;
  toast?: (msg: string) => void;
  [key: string]: unknown;
}

// Projects · Setup, section A · Time units (Setup.dc.html, F01 task 7 / F42): CPM resolution,
// default display and the calendars the float converts on. Choices live in ctx.an.parity.units.
const CCOLS = 'minmax(0, 1fr) 40px 44px 96px 84px';
const DAYN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hhmm = (m: number): string => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

// week as 7 booleans Mon..Sun -> 'Mon–Fri' · 'all' · 'Mon, Wed'
function dayRange(on: boolean[]): string {
  const n = on.filter(Boolean).length;
  if (n === 7) return 'all';
  if (!n) return 'none';
  const first = on.indexOf(true), last = on.lastIndexOf(true);
  if (last - first + 1 === n) return n === 1 ? DAYN[first] : DAYN[first] + '–' + DAYN[last];
  return DAYN.filter((_, i) => on[i]).join(', ');
}

// Calendars of the open file (P6 shifts) or of the engine project (whole days from 08:00).
export function calendarRows(ctx: SetupUnitsCtx): UnitsCalendarRow[] {
  const xer = ctx.source && ctx.source.xer;
  const p = xer ? parityFor(xer) : null;
  if (p && p.net) {
    const used = new Set(p.net.tasks.map((t: { cal: string }) => t.cal));
    const metaVals = Object.values(p.net.calMeta) as Array<{ id: string; name: string; hoursPerDay: number; week: Record<number, [number, number][]> }>;
    return metaVals.filter(c => used.has(c.id)).map(c => {
      const wk = [2, 3, 4, 5, 6, 7, 1].map(d => (c.week[d] || []).map(([s, e]): [number, number] => [s, e === 0 ? 1440 : e]).filter(([s, e]) => e > s));
      const day = wk.find(x => x.length) || [];
      const breaks = day.slice(1).map((x, i) => hhmm(day[i][1]) + '–' + hhmm(x[0]));
      const on = wk.map(x => x.length > 0);
      return { name: c.name, shape: on.filter(Boolean).length + 'd×' + c.hoursPerDay + 'h', days: dayRange(on), hpd: c.hoursPerDay,
        hours: day.length ? hhmm(day[0][0]) + '–' + hhmm(day[day.length - 1][1]) : '—', brk: breaks.join(' · ') || 'none' };
    });
  }
  return Object.values((ctx.project && ctx.project.calendars) || {}).map(c => {
    const hpd = c.hoursPerDay || 8, on = (c.week || []).map(Boolean);
    return { name: c.name || c.id || '', shape: on.filter(Boolean).length + 'd×' + hpd + 'h', days: dayRange(on), hpd,
      hours: hpd >= 24 ? '00:00–24:00' : '08:00–' + hhmm(480 + Math.round(hpd * 60)), brk: 'none' };
  });
}

export default function SetupUnits({ ctx }: { ctx: SetupUnitsCtx }): ReactElement {
  const demo = ctx.isDemo;
  const units: UnitsSettings = { ...(DEFAULT_UNITS as UnitsSettings), ...((ctx.an && ctx.an.parity && ctx.an.parity.units) || {}) };
  const set = (patch: Partial<UnitsSettings>): void => {
    const next = { ...units, ...patch };
    ctx.setAn && ctx.setAn('parity', { units: next, display: next.display });
    ctx.toast && ctx.toast(patch.resolution ? tr('parity.cpm_step', { resolution: patch.resolution, v1: patch.resolution === 'hour' ? ' (coarse: minutes inside a shift are dropped)' : '' }) : tr('parity.default_display', { display: patch.display }));
  };
  const rows = demo ? UNITS_DEMO.cals : calendarRows(ctx);
  const perDay = 8 * 3600000 / RESOLUTIONS.minute; // sample: 3d 04:30 on an 8 h day
  const sample = demo && units.display === 'h:mm' ? UNITS_DEMO.sample
    : fmtDate(Date.UTC(2024, 9, 15, 8), units.display, { year4: true }) + ' · ' + fmtWork(3 * perDay + 270, RESOLUTIONS.minute, perDay, units.display);
  const stepMap: Record<string, string> = { hour: 'to the hour', minute: 'to the minute', second: 'to the second' };
  const step = stepMap[units.resolution];

  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', alignSelf: 'start' }} data-testid="setup-units">
      <div className="ph"><span className="lbl">{tr('parity.a_time_units')}</span><span className="cap">{tr('parity.calculation_and_display')}</span><div style={{ flexGrow: 1 }} />
        {demo ? <span className="tag"><span className="dot" style={{ background: 'var(--dim)' }} />{tr('parity.demo_value')}</span> : <span className="tag ok"><span className="dot" />{tr('parity.this_project')}</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', alignItems: 'center', rowGap: 8, padding: '10px 14px 8px', fontSize: 11.5 }}>
        <span className="lbl">{tr('parity.resolution')}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="seg">{Object.keys(RESOLUTIONS).map(r => <button key={r} type="button" className={'pill' + (units.resolution === r ? ' on' : '')} onClick={() => set({ resolution: r })}>{r}</button>)}</div>
          <span className="cap">{tr('parity.cpm_step_2')}</span>
        </div>
        <span className="lbl">{tr('parity.default_display_2')}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="seg">{(DISPLAYS as string[]).map(d => <button key={d} type="button" className={'pill' + (units.display === d ? ' on' : '')} onClick={() => set({ display: d })}>{d}</button>)}</div>
          <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{sample}</span>
        </div>
      </div>
      <div className="tr h" style={{ gridTemplateColumns: CCOLS }}><span>{tr('parity.calendar')}</span><span className="n">{tr('parity.days')}</span><span className="n">{tr('parity.h_day')}</span><span>{tr('parity.working_hours')}</span><span>{tr('parity.break')}</span></div>
      <div style={{ maxHeight: 180, overflow: 'auto' }}>
        {rows.map((c, i) => (
          <div key={c.name + i} className="tr" style={{ gridTemplateColumns: CCOLS }}>
            <b style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={c.name}>{c.name}{c.shape ? ' ' + c.shape : ''}</b>
            <span className="n">{c.days}</span><span className="n">{c.hpd}</span><span className="m">{c.hours}</span><span className="m" style={{ color: 'var(--muted)' }}>{c.brk}</span>
          </div>
        ))}
        {!rows.length ? <div style={{ padding: '6px 14px', fontSize: 11, color: 'var(--muted)' }}>{tr('parity.no_calendars_in_the_open_project')}</div> : null}
      </div>
      <div style={{ margin: '8px 14px 10px', padding: '6px 10px', border: '1px solid var(--line-2)', borderLeft: '3px solid var(--ok)', borderRadius: 6, background: 'var(--ok-soft)', fontSize: 11, lineHeight: 1.5, color: 'var(--ok-ink)' }}>{tr('parity.cpm_computes_seconds_optional_drives', { step })}</div>
    </div>
  );
}
