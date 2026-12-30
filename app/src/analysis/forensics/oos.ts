// AUD2-D2 · Out-of-sequence progress, per relationship, from the actual dates (P6 wording: progress that the logic does not allow yet).
// A link is out of sequence when its successor has progressed further than the link permits as of the data date:
//   FS  successor started  while the predecessor is unfinished, or before predecessor finish + lag
//   SS  successor started  while the predecessor is unstarted, or before predecessor start + lag
//   FF  successor finished while the predecessor is unfinished, or before predecessor finish + lag
//   SF  successor finished while the predecessor is unstarted, or before predecessor start + lag
// Lags run on the predecessor's calendar (engine impliedStart). Day indices are the engine's (finish exclusive). An actual date after
// the data date is not progress yet; an activity without actual dates falls back to its status (then only the open-predecessor test runs).
// `early` = working days (predecessor calendar) the successor's actual date lies before the date the link allows. Levels of effort are skipped.
import { requireAnalysisWasm, wasmOutOfSequence } from '../../engine/analysisWasmBridge.ts';

export function outOfSequence(project: any = undefined): any {
  if (!project || !Array.isArray(project.activities)) return [];
  return requireAnalysisWasm('outOfSequence', wasmOutOfSequence(project), []);
}

/** count + the activities involved, for the badge and the list header */
export function oosSummary(list: any = undefined): any {
  return { links: list.length, acts: new Set(list.map((r: any = undefined) => r.to)).size };
}
