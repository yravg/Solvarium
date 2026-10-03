// F52 Signals, the app side: the indicator tiles of the Dashboard (finish, cost, SPI, CPI, success probability, buffer) coloured by signals.
// The numbers and the signals are in workspace/logic/indicators.js and signals.js; views/IndicatorTiles.jsx draws them (Dashboard and the F52 window).
import { indicatorTiles } from '../workspace/logic/indicators.js';
import { signalsOf } from '../workspace/logic/signals.js';

export const signalsActions = {
  /** the six tiles for the open schedule, or [] while there is no solved schedule */
  indicatorTiles() {
    const p = this.project, cpm = this.baseline;
    if (!p || !cpm || cpm.ok === false || !p.activities || !p.activities.length) return [];
    try {
      return indicatorTiles({ project: p, cpm, risk: (this.state.an && this.state.an.risk) || null, fmtDate: (t) => this.fmtDate(t), signals: signalsOf(p.ext) });
    } catch { return []; }
  },
};
