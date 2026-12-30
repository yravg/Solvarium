// Intelligent Scheduling (docs/roadmap/intelligent-scheduling.md), PRD rev B 8.4a: the generator works in working hours and converts once on write.
// Spider keeps minutes exact; engine.js, AIRL and Skedy take whole working days: round up, at least 1 day, a zero lag stays 0, a lead keeps its sign.
// (io/xer.js rounds to the nearest day on purpose: that is P6 import parity, not this rule.)
import {
  requireAnalysisWasm,
  wasmGenUnitsLagToDaysBatch,
  wasmGenUnitsToDaysBatch,
  wasmGenUnitsToMinutesBatch,
} from '../../engine/analysisWasmBridge.ts';

const up = (x: number): number => Math.ceil(x - 1e-9);

export const toMinutes = (h: number): number => Math.round(h * 60 * 1e6) / 1e6;
export const pctLagHours = (pct: number, predHours: number): number => (pct / 100) * predHours;
export const toDays = (h: number, hpd = 8): number => (h > 0 ? Math.max(1, up(h / hpd)) : 0);
export const lagToDays = (h: number, hpd = 8): number => (h === 0 ? 0 : Math.sign(h) * Math.max(1, up(Math.abs(h) / hpd)));
export const toDaysBatch = (hours: Float64Array, hpd = 8): Float64Array =>
  requireAnalysisWasm('toDaysBatch', wasmGenUnitsToDaysBatch(hours, hpd), new Float64Array(hours.length));
export const lagToDaysBatch = (hours: Float64Array, hpd = 8): Float64Array =>
  requireAnalysisWasm('lagToDaysBatch', wasmGenUnitsLagToDaysBatch(hours, hpd), new Float64Array(hours.length));
export const toMinutesBatch = (hours: Float64Array): Float64Array =>
  requireAnalysisWasm('toMinutesBatch', wasmGenUnitsToMinutesBatch(hours), new Float64Array(hours.length));
