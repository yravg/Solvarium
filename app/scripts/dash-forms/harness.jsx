// DFS-030 harness for scripts/test-dash-forms-ui.mjs: the real Chart.jsx in real board tiles (board.css, the style's tokens), each form
// drawn from its catalogue fixture (forms/sample.js). ?style=<id>&mode=light|dark&group=F11|F12|F13|all (the canvas boards).
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/i18n/ws/register.ts';
import '../../src/styles.css';
import '../../src/dashboard/board.css';
import Chart from '../../src/dashboard/Chart.tsx';
import { FORM_KEYS, normalizeDescription } from '../../src/dashboard/describe.js';
import { tokensOf } from '../../src/dashboard/styles.ts';
import { sampleResult, SAMPLE_DATA_DAY } from '../../src/dashboard/forms/sample.ts';
import { preloadAnalysisWasm } from '../../src/engine/analysisWasmBridge.ts';

const q = new URLSearchParams(location.search), look = { name: q.get('style') || 'classic', skin: 'sol', mode: q.get('mode') || 'light' };
const GROUPS = { F11: ['scurve', 'flow', 'availability', 'probtrend', 'distribution', 'scatter'], F12: ['trigger', 'timeloc', 'network', 'ganttstrip', 'waterfall', 'tornado'],
  F13: ['heatmap', 'smallmultiples', 'sparktable', 'bullet', 'kpispark', 'progress', 'chips'], A: ['waterfall', 'stagebar', 'statusstrip', 'mta'] };
const forms = GROUPS[q.get('group')] || FORM_KEYS.filter(f => f !== 'picture');
const D0 = Date.UTC(2024, 6, 15), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtT = (t) => { const d = new Date(D0 + t * 864e5); return String(d.getUTCDate()).padStart(2, '0') + '-' + MON[d.getUTCMonth()]; };

function Page() {
  return (
    <div className="dshb" data-dstyle={look.name} style={{ ...tokensOf(look), width: 1000 }}>
      <div className="dshb-grid" data-testid="dash-grid">
        {forms.map((f, i) => { const desc = normalizeDescription({ v: 1, id: f, title: f, form: f, query: { source: 'cost' }, options: {} }).value;
          return <section key={f} className="dshb-tile" data-testid={'tile-' + f} data-dstyle={look.name} style={{ '--x': (i % 2) * 6 + 1, '--y': Math.floor(i / 2) * 4 + 1, '--w': 6, '--h': 4 }}>
            <div className="th"><strong>{f}</strong></div>
            <div className="tb"><Chart desc={desc} res={sampleResult(f)} fmtT={fmtT} fmtD={fmtT} dataDay={SAMPLE_DATA_DAY} look={look.name + look.mode} /></div>
          </section>; })}
      </div>
    </div>);
}
if (!(await preloadAnalysisWasm())) throw new Error('Dashboard forms require the built Rust/WASM package');
createRoot(document.getElementById('root')).render(<Page />);
