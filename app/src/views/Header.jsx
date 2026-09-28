import React from 'react';
import { VersionPicker } from '../projects/ProjectsTab.jsx';

const RULES = [['LST', 'LST — latest start'], ['LFT', 'LFT — latest finish'], ['SLK', 'SLK — min slack'], ['ES', 'ES — earliest start'], ['MTS', 'MTS — most total successors']];

function SearchSettings({ v }) {
  return (
    <div className="pop">
      <div className="hd">Optimizer search</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="row">
          <span className="lbl">Search effort</span>
          <div className="seg">{v.twEffortChips.map(c => <button key={c.key} onClick={c.onClick} className={'pill' + (c.on ? ' on' : '')}>{c.label}</button>)}</div>
        </div>
        <label className="row"><span className="lbl">Priority rule</span>
          <select value={v.twRule} onChange={v.onTwRule}>{RULES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <label className="row"><span className="lbl">SA iterations</span><input key={'ti' + v.twIters} defaultValue={v.twIters} onBlur={v.onTwIters} placeholder="auto" /></label>
        <label className="row"><span className="lbl">Samples</span><input key={'ts' + v.twSamples} defaultValue={v.twSamples} onBlur={v.onTwSamples} placeholder="auto" /></label>
        <label className="row"><span className="lbl">Seed</span><input key={'tz' + v.twSeed} defaultValue={v.twSeed} onBlur={v.onTwSeed} /></label>
        <div className="row"><span className="lbl">Dependency links</span><button onClick={v.onTwLinks} className={'pill' + (v.twLinks ? ' on' : '')}>{v.twLinks ? 'on' : 'off'}</button></div>
      </div>
      <div className="note">Blank = auto budget. Rule re-orders the plan now; other changes apply on the next Optimize run.</div>
    </div>
  );
}

export default function Header({ v, pv }) {
  return (
    <div className="gtop">
      <div className="gt-island">
        <div className="gt-row">
          <div className="logo"><span className="spark" />yraverage<em>SchedMate</em></div>
          <div className="vrule" />
          <div style={{ display: "flex", gap: 5, minWidth: 0, overflow: "hidden" }}>
            {v.dsChips.map(c => <button key={c.key} onClick={c.onClick} className={'pill' + (c.on ? ' on' : '') + (c.key === 'add-sm' ? ' other' : '')} title={c.label}>{c.label}</button>)}
          </div>
          {v.scenHas ? (
            <div style={{ display: 'flex', gap: 4, alignItems: 'center', maxWidth: 280, overflow: 'hidden' }}>
              <span className="tag">SCEN</span>
              {(v.scenChips || []).slice(-4).map(c => <button key={c.key} onClick={c.onClick} title={c.label} className={'pill' + (c.active ? ' on' : '')} style={{ padding: '3px 9px', fontSize: 11, maxWidth: 90 }}>{c.label}</button>)}
            </div>
          ) : null}
          <input type="file" accept=".sm,.SM,.txt,.xer,.XER,.json,.xlsx,.xlsm" ref={v.smFileRef} onChange={v.onImportFile} style={{ display: 'none' }} data-testid="import-input" />
          {v.importError ? <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#F0A48E', maxWidth: 230, lineHeight: 1.35 }}>{v.importError}</div> : null}
          <div className="spacer" />
          <div className="seg">{v.objChips.map(c => <button key={c.key} onClick={c.onClick} disabled={c.disabled} title={c.disabled ? 'ARCL domain datasets are time-objective only' : undefined} className={'pill' + (c.on ? ' on' : '')} style={c.disabled ? { opacity: .45, cursor: 'not-allowed' } : undefined}>{c.label}</button>)}</div>
          <div style={{ position: 'relative' }}>
            <button onClick={v.onTwToggle} title="Optimizer search settings" className={'btn' + (v.twOpen ? ' on' : '')}>⚙ Search</button>
            {v.twOpen ? <SearchSettings v={v} /> : null}
          </div>
          {v.viewChips ? <div className="seg" title="Show / export the CPM (unleveled) or the AIRL leveled schedule" data-testid="view-chips">{v.viewChips.map(c => <button key={c.key} onClick={c.onClick} className={'pill' + (c.on ? ' on' : '')}>{c.label}</button>)}</div> : null}
          <button onClick={v.onLevel} className="btn">Level · AIRL</button>
          <button onClick={v.onOptimize} className="btn primary">{v.optimizeLabel}</button>
          <button onClick={v.onReset} className="btn ghost">Reset</button>
          <div className="vrule" />
          <div style={{ position: 'relative' }}>
            <button onClick={v.onExportToggle} title="Export the current schedule" data-testid="export-toggle" className={'btn' + (v.exportOpen ? ' on' : '')}>⤓ Export</button>
            {v.exportOpen ? (
              <div className="export-menu" data-testid="export-menu">
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9.5, fontWeight: 600, letterSpacing: '.14em', color: 'var(--accent)', padding: '4px 10px 6px' }}>EXPORT SCHEDULE</div>
                {(v.exportItems || []).map(it => <button key={it.key} onClick={it.onClick} className="export-item" data-testid={'export-' + it.key}>{it.label}</button>)}
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--ink-muted)', padding: '6px 10px 4px', lineHeight: 1.4 }}>Uses the schedule on screen: AIRL leveled or CPM (toggle next to Level). Day 0 = the start date in the KPI strip.</div>
              </div>
            ) : null}
          </div>
          <div className="avatar" title="SchedMate">SM</div>
        </div>
        <div className="gt-rule" />
        <div className="gt-tabs">
          {v.tabs.map(t => <button key={t.key} onClick={t.onClick} className="tab" aria-selected={t.on ? 'true' : 'false'}>{t.label}</button>)}
          <div className="spacer" />
          {v.classText ? <span className="tag" title="Detected problem class">{v.classText}</span> : null}
          {pv && pv.activeCutoff ? <VersionPicker pv={pv} /> : <span className="gt-status">{v.engineStatus}</span>}
        </div>
      </div>
    </div>
  );
}
