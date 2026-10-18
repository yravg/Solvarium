// F52 Signals, the app side: the inputs of the Dashboard indicator tiles (finish, cost, SPI, CPI, success probability, buffer) coloured by signals.
// The numbers and the signals are in workspace/logic/indicators.js and signals.js; views/IndicatorsDash.jsx loads them when the Dashboard shows the tiles
// (a lazy chunk, so the main bundle does not carry the indicator maths) and views/IndicatorTiles.jsx draws them (Dashboard and the F52 window).

export const signalsActions = {
  /** what the tiles are computed from for the open schedule, or null while there is no solved schedule */
  indicatorInputs() {
    const p = this.project, cpm = this.baseline;
    if (!p || !cpm || cpm.ok === false || !p.activities || !p.activities.length) return null;
    // finishText: the header's finish (App renderVals this._finishKpi: Spider / P6 minute CPM or the levelled plan on screen), so the tile never shows a second finish (audit v2 B2)
    return { project: p, cpm, risk: (this.state.an && this.state.an.risk) || null, fmtDate: (t) => this.fmtDate(t), finishText: (this._finishKpi && this._finishKpi.value) || null };
  },
};
