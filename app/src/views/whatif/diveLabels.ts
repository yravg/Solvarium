export const D = {
  title: 'Diving sequence and survey review', status: 'Planning only · acceptance unverified',
  scope: 'One diving vessel and one fabrication crew. The search compares admissible orders of up to seven consecutive tie-in and measurement tasks between fixed operations. It preserves field moves, line-end order and measurement priority. It is not a global optimum.',
  basis: 'Tests, transfers and vessel moves cannot start before chart dates. Matched topside and riser handovers constrain work. Other stations retain their chart floor. Fabrication starts with metrology unless changed. Confirm access, SIMOPS and travel before using a resequenced stop. Missed barge slots require rebooking.',
  optimize: 'Optimize within field stops', earlySpools: 'Test early access for pre-made spools', afterMeasure: 'Start fabrication after metrology', revisit: 'Keep partial surveys and revisit', holdReview: 'Keep vessel through review allowance', extra: 'Extra days per batch', review: 'Review days', cleanup: 'Cleanup days',
  tie: 'Last tie-in', survey: 'Final coverage', clearance: 'Clearance ends', standby: 'DSV standby', chart: 'Chart', order: 'Constrained source order', not: 'Not modelled', days: ' d',
  coverage: 'Line closeout', note: 'A partial pass does not close a line. By default the survey moves after the final tie-in. A revisit uses the same chart duration again. Review days are a planning allowance, not a contractual period. Clearance is not approval or mechanical completion.',
  fields: ['Line', 'Laydown', 'Flood / clean / gauge', 'Hydro ends', 'Last tie-in', 'Final survey', 'Review target', 'Evidence'] as string[],
  records: 'Survey records', open: 'Open lines', pending: 'Confirm full-route post-lay ROV before flooding, video of all tie-ins and risers, field joint positions, crossings, approved CP procedure and measurement report, remedial closeout and written acceptance. References are user-entered, not verified. Saving downloads a local record; leaving this view discards edits.',
  post: 'Post-lay ROV date', rov: 'ROV report', video: 'Final video and route report', cp: 'CP procedure and report', approval: 'Acceptance reference', accepted: 'Acceptance date',
  changes: 'Sequence and waiting time', batches: 'Fabrication queue', columns: ['Operation', 'Chart start', 'Trial start', 'Last day', 'Wait before', 'Reason'] as string[],
  exceptions: 'Chart discrepancies and trial conditions', save: 'Save private trial record', reset: 'Reset diving trial', methods: 'How the search works',
};
