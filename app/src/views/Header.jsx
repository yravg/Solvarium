import React from 'react';
import sx from '../util/sx.js';

const mono = "'IBM Plex Mono',monospace";

function SearchSettings({ v }) {
  const lbl = { fontFamily: mono, fontSize: 9.5, letterSpacing: '.13em', textTransform: 'uppercase', color: '#9DB4A8' };
  const inp = { width: 90, fontSize: 12, padding: '4px 8px', borderRadius: 5, border: '1px solid #2C5247', background: '#0E241F', color: '#F2EBDD', textAlign: 'right' };
  return (
    <div style={{ position: 'absolute', right: 0, top: 44, width: 300, background: '#14332C', color: '#F2EBDD', borderRadius: 10, boxShadow: '0 12px 40px rgba(20,40,32,.35)', zIndex: 50, padding: '14px 16px', animation: 'fadeIn .2s' }}>
      <div style={{ fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.14em', color: '#D9482B', marginBottom: 10 }}>OPTIMIZER SEARCH</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={lbl}>Search effort</span>
          <div style={{ display: 'flex', gap: 4, background: '#0E241F', borderRadius: 7, padding: 3 }}>
            {v.twEffortChips.map(c => <button key={c.key} onClick={c.onClick} style={sx(c.style)}>{c.label}</button>)}
          </div>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={lbl}>SA iterations</span>
          <input key={'ti' + v.twIters} defaultValue={v.twIters} onBlur={v.onTwIters} placeholder="auto" style={inp} />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={lbl}>Samples</span>
          <input key={'ts' + v.twSamples} defaultValue={v.twSamples} onBlur={v.onTwSamples} placeholder="auto" style={inp} />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={lbl}>Seed</span>
          <input key={'tz' + v.twSeed} defaultValue={v.twSeed} onBlur={v.onTwSeed} style={inp} />
        </label>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={lbl}>Dependency links</span>
          <button onClick={v.onTwLinks} style={{ fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 5, border: '1px solid #2C5247', background: v.twLinks ? '#D9482B' : 'transparent', color: v.twLinks ? '#FFF3E8' : '#9DB4A8', cursor: 'pointer' }}>{v.twLinks ? 'on' : 'off'}</button>
        </div>
      </div>
      <div style={{ fontFamily: mono, fontSize: 9.5, color: '#9DB4A8', lineHeight: 1.5, marginTop: 12 }}>Blank = auto budget. Changes apply on the next Optimize run.</div>
    </div>
  );
}

export default function Header({ v }) {
  return (
    <div style={{ height: 58, flex: 'none', background: '#14332C', color: '#F2EBDD', display: 'flex', alignItems: 'center', gap: 18, padding: '0 18px', position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
        <svg width="30" height="30" viewBox="0 0 30 30" style={{ display: 'block' }}>
          <rect x="3" y="17" width="11" height="5" rx="1" fill="#D9482B" />
          <rect x="9" y="10" width="14" height="5" rx="1" fill="#E8DCC8" />
          <rect x="3" y="3" width="9" height="5" rx="1" fill="#E8DCC8" opacity="0.55" />
          <rect x="16" y="24" width="11" height="3" rx="1" fill="#E8DCC8" opacity="0.35" />
        </svg>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '.01em', lineHeight: 1 }}>AIRL Scheduling Engine</div>
          <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.14em', textTransform: 'uppercase', color: '#9DB4A8', marginTop: 3 }}>Activity Iteration Resource Leveling</div>
        </div>
      </div>
      <div style={{ width: 1, height: 28, background: '#2C5247' }} />
      <div style={{ display: 'flex', gap: 6 }}>
        {v.dsChips.map(c => <button key={c.key} onClick={c.onClick} style={sx(c.style)}>{c.label}</button>)}
      </div>
      {v.scenHas ? (
        <div style={{ display: 'flex', gap: 4, alignItems: 'center', maxWidth: 280, overflow: 'hidden' }}>
          <span style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: '#9DB4A8', flex: 'none' }}>SCEN</span>
          {(v.scenChips || []).slice(-4).map(c => (
            <button key={c.key} onClick={c.onClick} title={c.label}
              style={{ fontSize: 10.5, fontWeight: 600, padding: '3px 8px', borderRadius: 10, border: '1px solid ' + (c.active ? '#E8DCC8' : '#4A6E62'), background: c.active ? '#F2EBDD' : 'transparent', color: c.active ? '#14332C' : '#9DB4A8', cursor: 'pointer', whiteSpace: 'nowrap', maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {c.label}
            </button>
          ))}
        </div>
      ) : null}
      <input type="file" accept=".sm,.SM,.txt,.xer,.XER,.json,.xlsx,.xlsm" ref={v.smFileRef} onChange={v.onImportFile} style={{ display: 'none' }} data-testid="import-input" />
      {v.importError ? (
        <div style={{ fontFamily: mono, fontSize: 10, color: '#F0A48E', maxWidth: 230, lineHeight: 1.35 }}>{v.importError}</div>
      ) : null}
      <div style={{ flex: 1 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 5, background: '#0E241F', borderRadius: 7, padding: 3 }}>
        {v.objChips.map(c => <button key={c.key} onClick={c.onClick} style={sx(c.style)}>{c.label}</button>)}
      </div>
      <div style={{ position: 'relative' }}>
        <button onClick={v.onTwToggle} title="Optimizer search settings" style={{ fontSize: 12, fontWeight: 600, padding: '8px 10px', borderRadius: 6, border: '1px solid ' + (v.twOpen ? '#D9482B' : '#4A6E62'), background: v.twOpen ? '#0E241F' : 'transparent', color: v.twOpen ? '#F2EBDD' : '#9DB4A8', cursor: 'pointer' }} className="hv-cream-text">⚙ Search</button>
        {v.twOpen ? <SearchSettings v={v} /> : null}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={v.onLevel} className="hv-deep" style={{ fontSize: 13, fontWeight: 600, padding: '8px 16px', borderRadius: 6, border: '1px solid #4A6E62', background: 'transparent', color: '#E8DCC8', cursor: 'pointer' }}>Level&nbsp;·&nbsp;AIRL</button>
        <button onClick={v.onOptimize} className="hv-flame" style={{ fontSize: 13, fontWeight: 700, padding: '8px 18px', borderRadius: 6, border: '1px solid #D9482B', background: '#D9482B', color: '#FFF3E8', cursor: 'pointer' }}>{v.optimizeLabel}</button>
        <button onClick={v.onReset} className="hv-cream-text" style={{ fontSize: 13, fontWeight: 600, padding: '8px 12px', borderRadius: 6, border: '1px solid #4A6E62', background: 'transparent', color: '#9DB4A8', cursor: 'pointer' }}>Reset</button>
        <div style={{ width: 1, height: 28, background: '#2C5247', margin: '0 2px', alignSelf: 'center' }} />
        <div style={{ position: 'relative' }}>
          <button onClick={v.onExportToggle} title="Export the current schedule" className="hv-cream-text" data-testid="export-toggle" style={{ fontSize: 12, fontWeight: 600, padding: '8px 10px', borderRadius: 6, border: '1px solid ' + (v.exportOpen ? '#D9482B' : '#4A6E62'), background: v.exportOpen ? '#0E241F' : 'transparent', color: v.exportOpen ? '#F2EBDD' : '#9DB4A8', cursor: 'pointer' }}>⤓ Export</button>
          {v.exportOpen ? (
            <div className="export-menu" data-testid="export-menu">
              <div style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.14em', color: '#D9482B', padding: '4px 10px 6px' }}>EXPORT SCHEDULE</div>
              {(v.exportItems || []).map(it => (
                <button key={it.key} onClick={it.onClick} className="export-item" data-testid={'export-' + it.key}>{it.label}</button>
              ))}
              <div style={{ fontFamily: mono, fontSize: 9, color: '#9DB4A8', padding: '6px 10px 4px', lineHeight: 1.4 }}>Uses the leveled schedule when one exists, else CPM. Day 0 = the start date in the KPI strip.</div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
