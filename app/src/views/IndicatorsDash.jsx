// The Dashboard indicator tiles (F52): computes the six tiles from the schedule (workspace/logic/indicators.js) and draws them. Loaded lazily by DashboardTab.
import React from 'react';
import IndicatorTiles from './IndicatorTiles.jsx';
import { indicatorTiles } from '../workspace/logic/indicators.js';
import { signalsOf } from '../workspace/logic/signals.js';

export default function IndicatorsDash({ inputs }) {
  const { project, cpm, risk, finishText } = inputs;
  const tiles = React.useMemo(() => {
    try { return indicatorTiles({ project, cpm, risk, fmtDate: inputs.fmtDate, signals: signalsOf(project.ext), finishText }); } catch { return []; }
  }, [project, cpm, risk, finishText]); // eslint-disable-line react-hooks/exhaustive-deps
  return tiles.length ? <IndicatorTiles tiles={tiles} testid="dash-indicators" hero="finish" /> : null;
}
