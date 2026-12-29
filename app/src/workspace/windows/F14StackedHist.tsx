import React, { useMemo, useState } from 'react';
import { buildStackedHistogram, filterResourcesByRole, type ParityProject, type StackedHistogramBucket } from '../logic/parityResCal.ts';
import { S, mono, Btn, Pill, Sel, n1 } from './c05ui.tsx';
import { fmtDay } from '../../i18n/format.js';

const DAY_MS = 86400000;

export interface F14HistRow {
  id: string;
  name: string;
  color?: string;
  series: Float32Array | number[];
  avail: Float32Array | number[];
  cap?: number;
}

export interface F14StackedHistProps {
  project: ParityProject;
  rows: F14HistRow[];
  SMap: Record<string, number>;
  FMap: Record<string, number>;
  span: number;
  bucket: 'day' | 'week' | 'month';
  mode: 'units' | 'hours';
  hpd: number;
  day0: number;
  ppd: number;
  hsel: string;
  setHsel: (id: string) => void;
  onSelectActivities?: (ids: string[]) => void;
  onFilterOverloads?: (range: [number, number], resId?: string) => void;
}

export default function F14StackedHist({
  project,
  rows,
  SMap,
  FMap,
  span,
  bucket,
  mode,
  hpd,
  day0,
  ppd,
  hsel,
  setHsel,
  onSelectActivities,
  onFilterOverloads,
}: F14StackedHistProps) {
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [pickedIdx, setPickedIdx] = useState<number | null>(null);

  const roleOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: 'all', label: 'All types / roles' },
      { value: 'type:labour', label: 'Labor' },
      { value: 'type:nonlabour', label: 'Equipment / Nonlabor' },
      { value: 'type:material', label: 'Material' },
    ];
    for (const role of project.roles || []) {
      opts.push({ value: 'role:' + role.id, label: 'Role: ' + (role.name || role.code || role.id) });
    }
    const pools = new Set<string>();
    const x17 = project.ext?.F17?.res || {};
    for (const v of Object.values(x17) as Array<{ pool?: string }>) {
      if (v && v.pool) pools.add(String(v.pool));
    }
    for (const pl of [...pools].sort()) {
      opts.push({ value: 'pool:' + pl, label: 'Pool: ' + pl });
    }
    return opts;
  }, [project]);

  const matchingRows = useMemo(
    () => filterResourcesByRole(project, rows, roleFilter),
    [project, rows, roleFilter],
  );

  const effectiveRes = hsel === '__all__'
    ? '__all__'
    : (matchingRows.some((r) => r.id === hsel) ? hsel : '__all__');

  const model = useMemo(
    () => buildStackedHistogram({
      project,
      rows,
      S: SMap,
      F: FMap,
      span,
      bucket,
      mode,
      day0,
      hpd,
      selectedResourceId: effectiveRes,
      roleFilter,
    }),
    [project, rows, SMap, FMap, span, bucket, mode, day0, hpd, effectiveRes, roleFilter],
  );

  const selectedBucket: StackedHistogramBucket | null = useMemo(() => {
    if (pickedIdx != null && model.buckets[pickedIdx]) return model.buckets[pickedIdx];
    return model.buckets.find((b) => b.over) || null;
  }, [pickedIdx, model.buckets]);

  const h = 160;
  const vmax = Math.max(1e-6, model.peak, model.capPeak);
  const sc = (h - 14) / vmax;
  const svgW = Math.max(280, (span + 1) * ppd);
  const df = (d: number) => fmtDay(day0 + d * DAY_MS);

  const limitPath = model.buckets.map((b, i) => {
    const x0 = (b.t0 * ppd).toFixed(1);
    const x1 = (b.t1 * ppd).toFixed(1);
    const y = (h - 4 - b.cap * sc).toFixed(1);
    return `${i === 0 ? 'M' : 'L'}${x0},${y} L${x1},${y}`;
  }).join(' ');

  const uniqueActIds = selectedBucket
    ? [...new Set(selectedBucket.drivers.map((d) => d.actId))]
    : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="f14-stacked-hist">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Sel
          value={effectiveRes}
          onChange={(v) => { setHsel(v); setPickedIdx(null); }}
          width={210}
          testid="f14-hsel"
          options={[
            { value: '__all__', label: `All resources (stacked · ${matchingRows.length})` },
            ...matchingRows.map((r) => ({ value: r.id, label: `${r.name} (${r.id})` })),
          ]}
        />
        <Sel
          value={roleFilter}
          onChange={(v) => { setRoleFilter(v); setPickedIdx(null); }}
          width={175}
          testid="f14-role-filter"
          options={roleOptions}
        />
        <Pill tone={model.overCount > 0 ? 'bad' : 'ok'} testid="f14-hist-over-pill">
          {model.overCount > 0 ? `${model.overCount} overloaded period${model.overCount === 1 ? '' : 's'}` : 'Within capacity'}
        </Pill>
        <span style={{ ...S.sub, fontFamily: mono }} data-testid="f14-h-caption">
          {`Peak ${n1(model.peak)} ${model.unitLabel} / Limit ${n1(model.capPeak)} ${model.unitLabel}`}
        </span>
      </div>

      <div style={{ overflowX: 'auto', border: '1px solid var(--line)', borderRadius: 6, background: 'var(--panel)', padding: '6px 4px' }}>
        <svg width={svgW} height={h} style={{ display: 'block' }} data-testid="f14-stacked-svg" role="img" aria-label="Resource demand histogram">
          {model.buckets.map((b) => {
            const x = b.t0 * ppd;
            const bw = Math.max(4, (b.t1 - b.t0) * ppd - 1);
            const isPicked = selectedBucket && selectedBucket.index === b.index;
            let cursor = 0;
            return (
              <g
                key={b.index}
                data-testid={`f14-hist-bar-${b.index}`}
                data-over={b.over ? '1' : '0'}
                role="button"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => setPickedIdx(b.index)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPickedIdx(b.index); } }}
              >
                <title>{`${df(b.t0)} – ${df(Math.max(b.t0, b.t1 - 1))}: ${n1(b.total)} / ${n1(b.cap)} ${model.unitLabel}${b.over ? ` (Over +${n1(b.overload)})` : ''}`}</title>
                <rect x={x} y={0} width={bw} height={h} fill={isPicked ? 'var(--accent-soft)' : 'transparent'} />
                {b.segments.map((seg) => {
                  const segStart = cursor;
                  const segEnd = cursor + seg.value;
                  cursor = segEnd;
                  const withinStart = Math.min(segStart, b.cap);
                  const withinEnd = Math.min(segEnd, b.cap);
                  const overStart = Math.max(segStart, b.cap);
                  const overEnd = Math.max(segEnd, b.cap);
                  const withinH = Math.max(0, (withinEnd - withinStart) * sc);
                  const overH = Math.max(0, (overEnd - overStart) * sc);
                  return (
                    <React.Fragment key={seg.key}>
                      {withinH > 0 ? (
                        <rect
                          x={x}
                          y={h - 4 - withinEnd * sc}
                          width={bw}
                          height={withinH}
                          fill={seg.color}
                          opacity={0.78}
                        />
                      ) : null}
                      {overH > 0 ? (
                        <rect
                          x={x}
                          y={h - 4 - overEnd * sc}
                          width={bw}
                          height={overH}
                          fill="var(--bad)"
                          opacity={0.95}
                        />
                      ) : null}
                    </React.Fragment>
                  );
                })}
                {b.over && b.total <= b.cap && b.overload > 0 ? (
                  <rect
                    x={x}
                    y={h - 4 - b.total * sc}
                    width={bw}
                    height={Math.max(3, Math.min(b.overload, b.total) * sc)}
                    fill="var(--bad)"
                    opacity={0.95}
                  />
                ) : null}
                {isPicked ? (
                  <rect x={x} y={2} width={bw} height={h - 6} fill="none" stroke="var(--ink)" strokeWidth={1.5} />
                ) : null}
              </g>
            );
          })}
          {limitPath ? (
            <path d={limitPath} fill="none" stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="4 3" data-testid="f14-hist-limit-line" />
          ) : null}
        </svg>
      </div>

      {selectedBucket ? (
        <div style={{ ...S.card, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="f14-hist-drivers">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <b style={{ fontFamily: mono, fontSize: 11.5 }}>
              {`${df(selectedBucket.t0)} – ${df(Math.max(selectedBucket.t0, selectedBucket.t1 - 1))}`}
            </b>
            <Pill tone={selectedBucket.over ? 'bad' : 'ok'}>
              {`${n1(selectedBucket.total)} / ${n1(selectedBucket.cap)} ${model.unitLabel}${selectedBucket.over ? ` (+${n1(selectedBucket.overload)})` : ''}`}
            </Pill>
            <span style={{ flex: 1 }} />
            {uniqueActIds.length > 0 && onSelectActivities ? (
              <Btn testid="f14-hist-select-drivers" onClick={() => onSelectActivities(uniqueActIds)}>
                {`Show ${uniqueActIds.length} driving activit${uniqueActIds.length === 1 ? 'y' : 'ies'}`}
              </Btn>
            ) : null}
            {selectedBucket.over && onFilterOverloads ? (
              <Btn
                testid="f14-hist-filter-over"
                onClick={() => onFilterOverloads([selectedBucket.t0, Math.max(selectedBucket.t0, selectedBucket.t1 - 1)], effectiveRes === '__all__' ? '' : effectiveRes)}
              >
                Filter overload table
              </Btn>
            ) : null}
          </div>
          {selectedBucket.drivers.length === 0 ? (
            <div style={S.sub}>No activities scheduled in this period.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 140, overflowY: 'auto' }}>
              {selectedBucket.drivers.map((d) => (
                <div
                  key={`${d.actId}:${d.resId}`}
                  data-testid={`f14-hist-driver-${d.actId}-${d.resId}`}
                  style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11.5, borderTop: '1px solid var(--track)', paddingTop: 3 }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectActivities && onSelectActivities([d.actId])}
                    style={{ border: 0, background: 'transparent', color: 'var(--accent-ink)', fontFamily: mono, fontWeight: 700, cursor: 'pointer', padding: 0 }}
                  >
                    {d.actId}
                  </button>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.actName}</span>
                  <span style={{ fontFamily: mono, color: 'var(--muted)' }}>{d.resName}</span>
                  <span style={{ fontFamily: mono }}>{`${n1(d.units)} u/d · ${n1(d.hours)} h`}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div style={S.sub}>Click any histogram period bar to inspect driving activities.</div>
      )}
    </div>
  );
}
