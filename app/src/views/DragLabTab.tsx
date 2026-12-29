import Rail from './Rail.tsx';
import ParityBadge from '../projects/ParityBadge.tsx';
import { Select, Segmented, Table, Th, Section } from '../design/ui';
import { tr } from '../i18n/index.js';
import { bestEffort } from '../util/safe.ts';
import './DragLabTab.css';

export interface DragLabTabProps {
  v: any;
}

const mono = 'var(--font-mono)';
const startFolded = (): boolean => {
  let s: string | null = null;
  try { s = localStorage.getItem('airl.rail.drag-left'); } catch (e) { bestEffort('drag rail: storage blocked')(e); }
  return s === null && window.innerWidth < 1440;
};

function Calculator({ v, short }: { v: any; short?: boolean }) {
  return (
    <div className="dl-calc">
      <Section title={tr('draglab.calculator')} meta={v.dlTableCaption} actions={<>
        <button onClick={v.onDlRunAll} className="btn sm ink">{tr('draglab.run_all')}</button>
        <button onClick={v.onDlReset} className="btn sm ghost">{tr('draglab.reset')}</button>
      </>} />
      <Table label={tr('draglab.calculator')} testid="draglab-table">
        <colgroup>
          <col /><col style={{ width: 44 }} /><col style={{ width: short ? 112 : 216 }} /><col style={{ width: short ? 62 : 100 }} /><col style={{ width: short ? 56 : 92 }} />
          <col style={{ width: 62 }} /><col style={{ width: short ? 84 : 112 }} /><col style={{ width: 50 }} />
        </colgroup>
        <thead><tr>
          <Th>{tr('draglab.activity')}</Th><Th num>{tr('draglab.dur')}</Th><Th>{tr('draglab.calculator')}</Th>
          <Th num title={tr('draglab.with_dur')}>{tr(short ? 'draglab.with_dur_short' : 'draglab.with_dur')}</Th>
          <Th num title={tr('draglab.with_zero')}>{tr(short ? 'draglab.with_zero_short' : 'draglab.with_zero')}</Th>
          <Th num>{tr('draglab.drag')}</Th><Th num>{tr('draglab.drag_cost')}</Th><Th num>{tr('draglab.float')}</Th>
        </tr></thead>
        <tbody>
          {v.dlRows.map((r: any) => (
            <tr key={r.key} style={{ background: r.bg }}>
              <td title={r.name ? r.code + ' ' + r.name : r.code}><i className="dl-dot" style={{ background: r.dot }} /><b>{r.code}</b>{r.name ? ' ' + r.name : null}</td>
              <td className="num">{r.dur}d</td>
              <td>{r.onZero ? <button onClick={r.onZero} className={'btn sm dl-zero' + (r.zeroed ? ' on' : '')} title={r.btn}>{r.btn}</button> : <span className="cap">{r.btn}</span>}</td>
              <td className="num">{r.withD}</td>
              <td className="num">{r.withoutD}</td>
              <td className="num" style={{ color: r.dragColor, fontWeight: 600 }}>{r.drag}</td>
              <td className="num" style={{ color: r.dragColor }} title={r.dragCost}>{r.dragCost}</td>
              <td className="num">{r.float}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

function SampleSchedule({ v }: { v: any }) {
  return (
    <Section title={tr('draglab.sample_schedule')} meta={v.dlCaption} actions={<b className="dl-span">{v.dlDurLabel}</b>}>
      <div className="dl-svg">
        <svg width={v.dlW} height={v.dlH} style={{ display: 'block' }}>
          <defs>
            <marker id="arr2" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" fill="var(--dim)" />
            </marker>
          </defs>
          {v.dlBands.map((b: any) => <rect key={b.key} x={b.x} y="16" width={b.w} height={v.dlHb} fill="var(--card-2)" />)}
          {v.dlDayStrip.map((d: any) => (
            <g key={d.key}>
              <text x={d.x} y="11" fontFamily={mono} fontSize="9" fill={d.fill} textAnchor="middle">{d.label}</text>
              <line x1={d.lx} y1="16" x2={d.lx} y2={v.dlH} stroke="var(--track)" strokeWidth="1" />
            </g>
          ))}
          {v.dlLinks.map((l: any) => (
            <g key={l.key}>
              <path d={l.d} fill="none" stroke="var(--dim)" strokeWidth="1.1" opacity="0.7" markerEnd="url(#arr2)" />
              <text x={l.tx} y={l.ty} fontFamily={mono} fontSize="8.5" fill="var(--dim)">{l.label}</text>
            </g>
          ))}
          {v.dlBars.map((b: any) => (
            <g key={b.key}>
              <rect x={b.x} y={b.y} width={b.w} height="18" rx="3" fill={b.fill} opacity={b.op} style={{ transition: 'x .45s cubic-bezier(.4,0,.2,1), width .45s cubic-bezier(.4,0,.2,1)' }} />
              <text x={b.tx} y={b.ty} fontFamily="var(--font-sans)" fontSize="11" fontWeight="600" fill={b.tfill} textAnchor={b.anchor}>{b.label}</text>
            </g>
          ))}
          {v.dlGhostBars.map((g: any) => (
            <rect key={g.key} x={g.x} y={g.y} width={g.w} height="18" rx="3" fill="none" stroke="var(--line-2)" strokeWidth="1" strokeDasharray="3 3" />
          ))}
        </svg>
      </div>
    </Section>
  );
}

function DatasetSide({ v }: { v: any }) {
  const none = !v.crashOpts.length;
  return (
    <aside className="dl-side" aria-label={tr('draglab.side')}>
      <Section title={tr('draglab.mode')} pad>
        <Segmented label={tr('draglab.mode')} items={v.dlModeChips} value={v.dlMode} onChange={v.onDlMode} />
        <p className="dl-hint">{tr('draglab.mode_hint')}</p>
      </Section>
      <Section title={tr('draglab.whatif')} pad>
        <div className="dl-whatif">
          <Select aria-label={tr('draglab.whatif_activity')} onChange={v.onCrashPick} value={v.crashSelId} disabled={none} options={v.crashOpts.map((o: any) => ({ value: o.id, label: o.label }))} />
          <div className="dl-cut">
            <input type="range" aria-label={tr('draglab.whatif_days')} min="0" max={v.crashMax} step="1" value={v.crashCut} onChange={v.onCrashCut} disabled={none} />
            <b>−{v.crashCut} d</b>
          </div>
          <div>
            {v.crashRows.map((r: any) => <div key={r.key} className="dl-kv"><span>{r.label}</span><b style={{ color: r.color }}>{r.value}</b></div>)}
          </div>
          <div className={'dl-net ' + v.crashNetTone}><b>{tr('draglab.net_payoff')}</b><strong>{v.crashNet}</strong></div>
        </div>
      </Section>
    </aside>
  );
}

export default function DragLabTab({ v }: DragLabTabProps) {
  return (
    <div className="dl-page sc-page">
      <div className="dl-bar">
        <b>{tr('draglab.title')}</b>
        <Segmented label={tr('draglab.samples')} items={v.dlSamples} value={v.dlSample} onChange={v.onDlSample} />
        {v.parityBadge ? <span className="ui-pill dl-parity"><ParityBadge {...v.parityBadge} testid="draglab-parity" /></span> : null}
      </div>
      <div className="dl-body">
        <Rail id="drag-left" side="left" label={tr('draglab.rail')} width={260} fold={startFolded()}>
          <aside className="dl-rail" aria-label={tr('draglab.rail_aria')}>
            <h3>{tr('draglab.definition')}</h3>
            <p>{tr('draglab.def_lead')} <em>{tr('draglab.def_adds')}</em> {tr('draglab.def_rest')}</p>
            <p>{v.dlNote}</p>
          </aside>
        </Rail>
        {v.dlIsDataset ? (
          <div className="dl-data">
            <Calculator v={v} short />
            <DatasetSide v={v} />
          </div>
        ) : (
          <div className="dl-main">
            {v.dlShowMini ? <SampleSchedule v={v} /> : null}
            <Calculator v={v} />
          </div>
        )}
      </div>
    </div>
  );
}
