import React from 'react';
import { tr } from '../i18n/index.js';
import AskButton from '../community/AskButton.jsx';
import { engineRules } from '../plugins/engineList.js';

const mono = "'IBM Plex Mono',monospace";
const card = { flex: 'none', background: '#FBF7EE', border: '1px solid #E0D6C2', borderRadius: 8, overflow: 'hidden' };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: '#5C6B60' };

// "Spider view is stale": an edit the Spider source cannot carry (analysis: io/spiderEdit.js) keeps the numbers off until the user fixes it
export function SpiderStale({ s }) {
  if (!s || !s.stale) return null;
  return (
    <div role="alert" data-testid="spider-stale" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', margin: '8px 14px 0', padding: '7px 12px', border: '1px solid #E3B8A8', borderRadius: 6, background: '#FBEAE3', fontSize: 12, lineHeight: 1.5, color: '#7A2E16' }}>
      <strong data-testid="spider-stale-title">{tr('spider.stale_title')}</strong>
      <span data-testid="spider-stale-kinds">{tr('spider.stale_body', { n: s.stale.n || 0, kinds: (s.stale.kinds || []).map(k => tr('spider.kind_' + k)).join(', ') || tr('spider.kind_unknown') })}</span>
      <div style={{ flex: 1 }} />
      <button type="button" className="btn sm primary" data-testid="spider-stale-rebuild" onClick={s.onRebuild} title={tr('spider.stale_rebuild_title')}>{tr('spider.stale_rebuild')}</button>
      <button type="button" className="btn sm ghost" data-testid="spider-stale-day" onClick={s.onUseDay} title={tr('spider.stale_day_title')}>{tr('spider.stale_day')}</button>
    </div>
  );
}

// RSC drag is one re-levelling per activity: it runs in the background (workers, or slices on the page) and this bar shows how far it is, with Cancel
export function SpiderDragBar({ job }) {
  const snap = React.useSyncExternalStore(job.subscribe, job.get);
  return (
    <div role="status" data-testid="spider-drag-progress" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '8px 14px 0', padding: '6px 12px', border: '1px solid #D8CDB8', borderRadius: 6, background: '#F6F0E2', fontSize: 12, color: '#3E4B41' }}>
      <strong>{tr('spider.rscdrag_progress', { done: snap.done, total: snap.total || '…' })}</strong>
      <progress max={100} value={snap.pct} data-testid="spider-drag-bar" style={{ flex: 1, maxWidth: 320, height: 8 }} />
      <span style={{ fontFamily: mono, fontSize: 10.5, color: '#8A8264' }}>{snap.pct}%{snap.mode ? ' · ' + tr('spider.rscdrag_mode_' + snap.mode) : ''}</span>
      <button type="button" className="btn sm ghost" data-testid="spider-drag-cancel" onClick={job.onCancel}>{tr('spider.rscdrag_cancel')}</button>
    </div>
  );
}

// Level menu: Spider RSC (Advance), best of variants (ours), priority field and direction, the plan on screen, RSC drag, clear
export function SpiderLevelMenu({ lv, lead }) {
  if (!lv || !lv.available) return null;
  const r = lv.run;
  return (
    <div className="export-menu" data-testid="level-menu" style={{ width: 340, right: 0 }}>
      <div className="menu-hd">{tr('spider.level_hd')}</div>
      {lead ? <button type="button" className="export-item" data-testid="hdr-menu-level-now" disabled={lead.disabled} onClick={lead.run}>{lead.label}</button> : null}
      <button type="button" className="export-item" data-testid="level-spider-rsc" onClick={lv.onAdvance}>{tr('spider.level_rsc')}<span style={{ display: 'block', fontSize: 10, color: '#8A8264', fontFamily: mono }}>{tr('spider.level_rsc_sub')}</span></button>
      <div style={{ padding: '6px 10px 2px', fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: '#8A8264' }}>{tr('spider.priority_field')}</div>
      <div className="seg" style={{ margin: '0 10px 6px', flexWrap: 'wrap' }} data-testid="level-fields">
        {lv.fields.map(f => <button key={f.key} type="button" className={'pill' + (f.on ? ' on' : '')} data-testid={'level-field-' + f.key} onClick={f.onClick}>{f.label}</button>)}
      </div>
      <div className="seg" style={{ margin: '0 10px 8px' }} data-testid="level-dirs">
        {lv.dirs.map(f => <button key={f.key} type="button" className={'pill' + (f.on ? ' on' : '')} data-testid={'level-dir-' + f.key} onClick={f.onClick}>{f.label}</button>)}
      </div>
      <button type="button" className="export-item" data-testid="level-spider-best" onClick={lv.onBest}>{tr('spider.level_best')}<span style={{ display: 'block', fontSize: 10, color: '#8A8264', fontFamily: mono }}>{tr('spider.level_best_sub')}</span></button>
      <button type="button" className="export-item" data-testid="level-spider-opt" onClick={lv.onOptimise}>{tr('spider.level_opt')}<span style={{ display: 'block', fontSize: 10, color: '#8A8264', fontFamily: mono }}>{tr('spider.level_opt_sub')}</span></button>
      {engineRules('priority.rule').length ? <button type="button" className="export-item" disabled data-testid="level-spider-rules-note" style={{ fontSize: 10.5, whiteSpace: 'normal' }}>{tr('ws.plgr.spider_note')}</button> : null}
      {r ? (
        <div data-testid="level-summary" style={{ margin: '6px 10px 4px', padding: '7px 9px', border: '1px solid #E0D6C2', borderRadius: 6, background: '#F6F0E2', fontFamily: mono, fontSize: 10.5, lineHeight: 1.55, color: '#3E4B41' }}>
          <div style={{ fontWeight: 700 }}>{r.title}{r.picked ? ' · ' + r.picked : ''}</div>
          <div>{tr('spider.sum_finish', { finish: r.finish })}</div>
          <div>{tr('spider.sum_window', { h: r.workingH, cpm: r.cpmH })}</div>
          <div>{tr('spider.sum_links', { n: r.links, crit: r.rcCritical })}</div>
          {r.optimised ? <div data-testid="level-optimised" style={{ marginTop: 3, color: '#5C6B60' }}>{r.optimised}</div> : null}
          {r.variants ? <div data-testid="level-variants" style={{ marginTop: 3, color: '#5C6B60' }}>{r.variants.map(v => v.name + ' ' + v.h + 'h').join(' · ')}</div> : null}
        </div>
      ) : null}
      {r ? <button type="button" className="export-item" data-testid="level-rsc-drag" onClick={lv.onDrag}>{r.hasDrag ? tr('spider.rscdrag_again') : tr('spider.rscdrag')}</button> : null}
      {lv.on ? <button type="button" className="export-item" data-testid="level-clear" onClick={lv.onClear}>{tr('spider.level_clear')}</button> : null}
      <div style={{ fontFamily: mono, fontSize: 9, color: '#8A8264', padding: '6px 10px 4px', lineHeight: 1.4 }}>{tr('spider.level_note')}</div>
    </div>
  );
}

// a warning chip: how many assignments have a load that varies over time (not modelled: the levelling books Number x Load for the whole duration)
export function VarLoadChip({ s }) {
  const v = s && s.varLoad;
  if (!v || !v.n) return null;
  const list = v.items.slice(0, 8).map(x => x.activity + ' / ' + x.resource).join(', ') + (v.items.length > 8 ? ', …' : '');
  return (
    <span className="pill" data-testid="spider-varload-chip" role="status" title={tr('spider.varload_title', { n: v.n, list })} style={{ cursor: 'help', borderColor: '#C88A2D', color: '#F0C987' }}>
      ⚠ {tr('spider.varload_chip', { n: v.n })}
    </span>
  );
}

// the calculation profile chooser: header chip menu, the Search settings popover and the version properties use it
export function ProfileChoice({ s, testid = 'calc-profile-choice' }) {
  if (!s || !s.canSwitch) return null;
  return (
    <div className="seg" data-testid={testid}>
      {s.profiles.map(p => <button key={p.key} type="button" className={'pill' + (p.on ? ' on' : '')} data-testid={testid + '-' + p.key} onClick={p.onClick}>{p.label}</button>)}
      {s.p6 && !s.p6.checked ? <div role="status" data-testid={testid + '-p6-unchecked'} style={{ flexBasis: '100%', marginTop: 4, fontSize: 11, lineHeight: 1.4, color: '#7A2E16' }}>{s.p6.text}. {tr('ws.p6w.why', { reason: s.p6.reason })}</div> : null}
    </div>
  );
}

// profile P6 but the P6 view did not pass the parity check (or the file moved on): the numbers on screen are the day grid's, say so with the reason
export function P6Unchecked({ s }) {
  const p = s && s.p6;
  if (!p || p.checked) return null;
  return (
    <div role="alert" data-testid="p6-unchecked" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', margin: '8px 14px 0', padding: '7px 12px', border: '1px solid #E3B8A8', borderRadius: 6, background: '#FBEAE3', fontSize: 12, lineHeight: 1.5, color: '#7A2E16' }}>
      <strong data-testid="p6-unchecked-title">{p.text}</strong>
      <span data-testid="p6-unchecked-reason">{tr('ws.p6w.why', { reason: p.reason })}</span>
    </div>
  );
}

// full = the grouped header's tab row: the one calculation chip, showing the whole stamp ("Calculation: Spider minute CPM"), is also the profile picker
export function ProfileChip({ s, open, onToggle, full }) {
  if (!s) return null;
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className={full ? 'stamp tchip' : 'pill' + (s.profile === 'day' ? '' : ' on')} data-testid="calc-chip" aria-expanded={open ? 'true' : 'false'} onClick={s.canSwitch ? onToggle : undefined} title={s.stamp} style={{ cursor: s.canSwitch ? 'pointer' : 'default' }}>
        {tr('spider.chip_' + s.profile) + (s.stale ? ' · ' + tr('spider.chip_stale') : s.p6 && !s.p6.checked ? ' · ⚠ ' + tr('ws.p6w.chip') : !full && s.edits ? ' · ' + tr('spider.chip_edits', { n: s.edits }) : '')}{s.canSwitch ? ' ▾' : ''}
      </button>
      {open && s.canSwitch ? (
        <div className={'export-menu' + (full ? '' : ' left')} data-testid="calc-menu" style={{ width: 300 }}>
          <div className="menu-hd">{tr('spider.profile_hd')}</div>
          {s.profiles.map(p => <button key={p.key} type="button" className={'export-item' + (p.on ? ' on' : '')} data-testid={'calc-menu-' + p.key} onClick={p.onClick}>{p.label}<span style={{ display: 'block', fontSize: 10, color: '#8A8264', fontFamily: mono }}>{tr('spider.profile_sub_' + p.key)}</span></button>)}
        </div>
      ) : null}
    </div>
  );
}

// Validation tab: the live calculation against what Spider exported into the file
export function SpiderParityCard({ p: all }) {
  const [pick, setPick] = React.useState(null);
  if (!all) return null;
  const mode = pick && all.modes[pick] ? pick : all.mode;
  const p = all.modes[mode];
  const tone = p.state === 'passed' ? '#2F6B4F' : p.state === 'failed' ? '#D9482B' : '#C88A2D';
  return (
    <div style={card} data-testid="spider-parity-card">
      <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid #EAE0CC', flexWrap: 'wrap' }}>
        <span style={secLbl}>{tr('spider.parity_hd')}</span>
        <span style={{ fontSize: 11, color: '#8A8264' }}>{tr('spider.parity_sub', { tol: p.tolH })}</span>
        {all.modes.rsc ? (
          <div className="seg" data-testid="spider-parity-modes" style={{ background: '#EFE6D4' }}>
            {['cpm', 'rsc'].map(k => <button key={k} type="button" className={'pill' + (mode === k ? ' on' : '')} data-testid={'spider-parity-mode-' + k} onClick={() => setPick(k)} style={mode === k ? undefined : { color: '#5C6B60' }}>{tr('spider.parity_mode_' + k)}</button>)}
          </div>
        ) : null}
        <div style={{ flex: 1 }} />
        {p.state !== 'nothing' ? <AskButton from="parity" info={{ state: tr('spider.parity_state_' + p.state), mode: tr('spider.parity_mode_' + mode), summary: [tr('spider.parity_state_' + p.state), p.optionsLabel].filter(Boolean).join(' · ') }} /> : null}
        <span data-testid="spider-parity-state" data-state={p.state} style={{ fontFamily: mono, fontSize: 10.5, fontWeight: 700, padding: '2px 9px', borderRadius: 10, background: p.state === 'passed' ? '#DCE8DD' : p.state === 'failed' ? '#F7E3DC' : '#F8F0DC', color: tone }}>{tr('spider.parity_state_' + p.state)}</span>
      </div>
      {p.optionsLabel ? <div data-testid="spider-parity-options" style={{ padding: '6px 14px 0', fontFamily: mono, fontSize: 10.5, color: '#5C6B60' }}>{p.optionsLabel}</div> : null}
      {p.state === 'nothing' ? <div style={{ padding: '10px 14px', fontSize: 11.5, color: '#8A8264' }} data-testid="spider-parity-nothing">{tr('spider.parity_nothing')}</div> : (
        <div style={{ padding: '8px 14px 10px' }}>
          {p.edits ? <div data-testid="spider-parity-edited" style={{ fontSize: 11, color: '#8A6A3A', background: '#F8F0DC', border: '1px solid #E3CD98', borderRadius: 5, padding: '5px 9px', marginBottom: 8 }}>{tr('spider.parity_edited', { n: p.edits })}</div> : null}
          {p.staleExport ? <div data-testid="spider-parity-stale-export" style={{ fontSize: 11, color: '#8A6A3A', background: '#F8F0DC', border: '1px solid #E3CD98', borderRadius: 5, padding: '5px 9px', marginBottom: 8 }}>{tr('spider.parity_stale_export', p.staleExport)}</div> : null}
          {p.error ? <div style={{ fontSize: 11.5, color: '#D9482B' }}>{p.error}</div> : null}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 8 }}>
            <div style={{ border: '1px solid #EAE0CC', borderRadius: 6, padding: '7px 9px', background: '#FFFDF6' }} data-testid="spider-parity-activities">
              <div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: '#8A8264' }}>{tr('spider.parity_activities')}</div>
              <div style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: tone, marginTop: 2 }}>{p.activities[0]}/{p.activities[1]}</div>
              <div style={{ fontFamily: mono, fontSize: 8.5, color: '#8A8264', marginTop: 1 }}>{p.pct}%</div>
            </div>
            {p.fields.map(f => (
              <div key={f.key} data-testid={'spider-parity-f-' + f.key} style={{ border: '1px solid #EAE0CC', borderRadius: 6, padding: '7px 9px', background: '#FFFDF6' }}>
                <div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: '#8A8264' }}>{f.label}</div>
                <div style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: f.ok === f.n ? '#2F6B4F' : '#D9482B', marginTop: 2 }}>{f.ok}/{f.n}</div>
              </div>
            ))}
            {p.hasDrag === false || p.dragPending ? (
              <div style={{ border: '1px dashed #D8CDB8', borderRadius: 6, padding: '7px 9px', background: '#FFFDF6' }} data-testid="spider-parity-drag-note">
                <div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: '#8A8264' }}>{tr('spider.pf_drag')}</div>
                <div style={{ fontFamily: mono, fontSize: 10.5, color: '#8A8264', marginTop: 3 }}>{p.dragPending ? tr('spider.parity_drag_pending') : tr('spider.parity_drag_none')}</div>
              </div>
            ) : null}
          </div>
          {p.project.length ? (
            <table data-testid="spider-parity-project" style={{ width: '100%', borderCollapse: 'collapse', fontFamily: mono, fontSize: 10, marginTop: 10 }}>
              <thead><tr style={{ color: '#8A8264', textAlign: 'left' }}><th style={{ fontWeight: 600, padding: '2px 4px' }}>{tr('spider.parity_project')}</th><th style={{ fontWeight: 600, padding: '2px 4px' }}>{tr('spider.parity_live')}</th><th style={{ fontWeight: 600, padding: '2px 4px' }}>{tr('spider.parity_file')}</th><th /></tr></thead>
              <tbody>{p.project.map(x => (
                <tr key={x.key} style={{ borderTop: '1px dotted #EAE0CC' }}>
                  <td style={{ padding: '2px 4px', color: '#3E4B41' }}>{x.label}</td><td style={{ padding: '2px 4px', color: '#5C6B60' }}>{x.live}</td><td style={{ padding: '2px 4px', color: '#5C6B60' }}>{x.exp}</td>
                  <td style={{ padding: '2px 4px', textAlign: 'right', fontWeight: 700, color: x.ok ? '#2F6B4F' : '#D9482B' }}>{x.ok ? '✓' : '✗'}</td>
                </tr>))}</tbody>
            </table>
          ) : null}
          {p.misses.length ? (
            <div data-testid="spider-parity-misses" style={{ marginTop: 10 }}>
              <div style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: '#8A8264', marginBottom: 3 }}>{tr('spider.parity_misses', { n: p.nMiss })}</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: mono, fontSize: 10 }}>
                <tbody>{p.misses.flatMap(r => r.misses.map((m, i) => (
                  <tr key={r.key + m.f + i} style={{ borderTop: '1px dotted #EAE0CC' }}>
                    <td style={{ padding: '2px 4px', color: '#3E4B41', whiteSpace: 'nowrap' }}>{i === 0 ? r.code : ''}</td>
                    <td style={{ padding: '2px 4px', color: '#5C6B60', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.name}>{i === 0 ? r.name : ''}</td>
                    <td style={{ padding: '2px 4px', color: '#B4451F', fontWeight: 700 }}>{tr('spider.pf_' + m.f)}</td>
                    <td style={{ padding: '2px 4px', color: '#5C6B60' }}>{m.live}</td><td style={{ padding: '2px 4px', color: '#5C6B60' }}>{m.exp}</td><td style={{ padding: '2px 4px', textAlign: 'right', color: '#B4451F' }}>{m.d}</td>
                  </tr>)))}</tbody>
              </table>
            </div>
          ) : null}
          <div style={{ fontSize: 10, lineHeight: 1.5, color: '#8A8264', marginTop: 8 }}>{tr('spider.parity_note')}</div>
        </div>
      )}
    </div>
  );
}
