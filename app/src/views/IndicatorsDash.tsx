// The Dashboard indicator tiles (F52): computes the six tiles from the schedule (workspace/logic/indicators.js) and draws them. Loaded lazily by DashboardTab.
import React, { useMemo } from 'react';
import IndicatorTiles from './IndicatorTiles.tsx';
import { indicatorTiles } from '../workspace/logic/indicators.ts';
import { signalsOf } from '../workspace/logic/signals.js';

export interface IndicatorsDashInputs {
  project: { ext?: unknown; [k: string]: unknown };
  cpm?: unknown;
  risk?: unknown;
  fmtDate?: (d: number) => string;
  finishText?: string;
}

export interface IndicatorsDashProps {
  inputs: IndicatorsDashInputs;
}

export default function IndicatorsDash({ inputs }: IndicatorsDashProps) {
  const { project, cpm, risk, finishText } = inputs;
  const tiles = useMemo(() => {
    try { return indicatorTiles({ project, cpm, risk, fmtDate: inputs.fmtDate, signals: signalsOf(project.ext), finishText: finishText as never }) as unknown[]; } catch { return []; }
  }, [project, cpm, risk, finishText]); // eslint-disable-line react-hooks/exhaustive-deps
  return tiles.length ? <IndicatorTiles tiles={tiles} testid="dash-indicators" hero="finish" /> : null;
}
