import { getLocale } from '../../i18n/index.js';

export type WhatIfLabelDict = typeof en;

const en = {
  agents: 'Live agents', runAgents: 'Test with live agents',
  layout: 'Original layout', saveLayout: 'Save original format', untouched: 'Unchanged source workbook', notPlaced: 'Cannot place this case safely',
  placed: 'bars verified', touched: 'worksheet rows changed', findRow: 'Find activity', spare: 'Empty row', spareHint: 'Use an empty row with room for its day counter below. Hidden rows will be shown.',
  noFallback: 'Your original is unchanged. No simplified workbook will be substituted.', reviewFirst: 'Review assumptions in Checks before saving',
  lab: 'What-if lab', product: 'Solvarium', private: 'Local copy', source: 'Source', open: 'Open file', close: 'Close', choose: 'Choose a schedule',
  landing: 'What changes the finish?', drop: 'Drop a schedule or a ZIP of XER schedules here. Your original files stay untouched.', example: 'Try a sample',
  formats: 'Excel · XER · ZIP of XERs · SLV · CSV · Project or P6 XML   /   50 MB limit', archiveSchedule: 'Schedule in ZIP', reading: 'Reading schedule…',
  fileError: 'Open one supported schedule at a time.', expired: 'This file handoff has expired. Open the file again from its folder.',
  confirm: 'This replaces the current preview, including local scenarios and workbook edits. Download what you need first. Continue?',
  noGrid: 'GridCraft is not bundled with this build. You can still edit the schedule in the lab.', gridWait: 'Starting GridCraft…',
  grid: 'GridCraft', book: 'Workbook copy', gridBlurb: 'Source editor. Save to review cell changes. Use Original layout to see the scenario.',
  gridPending: 'Cell changes pending', useCopy: 'Use as new source', discard: 'Reject edits', old: 'Before', next: 'After', ref: 'Cell',
  edit: 'Model', compare: 'Compare', checks: 'Checks', baseline: 'Baseline finish', finish: 'Scenario finish', impact: 'Finish change', moved: 'Activities moved',
  blocked: 'Blocked', clear: 'No conflicts', review: 'Review', matched: 'Source dates matched', conflicts: 'Conflicts', noDate: 'No source dates to compare',
  engine: 'Schedule checks', dayZero: 'Day zero', task: 'Activity', working: 'Working days', actual: 'Progress protected', all: 'All activities', search: 'Find name or ID',
  changedOnly: 'Moved only', critical: 'Critical only', resource: 'Resource', allRes: 'All resources', from: 'Start', until: 'Last day', delta: 'Shift',
  calendar: 'Calendar days · last occupied day shown', criticalPath: 'Critical path', key: 'ID', dependency: 'Predecessor', link: 'Relationship', lag: 'Lag (workdays)',
  original: 'Baseline', scenario: 'Scenario', watch: 'Watch finish', watchPick: 'Watch this activity', unwatch: 'Clear watch', selected: 'Selected',
  activity: 'Edit activity', duration: 'Duration', logic: 'Links & lag', assign: 'Resources', split: 'Split row', existing: 'Existing link', add: 'Add predecessor',
  apply: 'Preview change', undo: 'Undo', redo: 'Redo', reset: 'Reset', remove: 'Remove link', additional: 'Add one unit', replace: 'Replace', destination: 'Assign to',
  chooseResource: 'Choose a resource', newName: 'New resource name', splitHelp: 'Select work in one Excel row. Both sequences keep their first start. Other rows stay unchanged.',
  compact: 'Close later gaps on both rows', preserve: 'Unselected gaps stay in place unless you choose to close them.', changeLabel: 'Changes',
  release: 'Start from', relative: 'Use the current start as a guide. Other predecessors and calendars can still control the result.',
  test: 'Test range', min: 'From', max: 'Through', step: 'Step', use: 'Use', trial: 'Range results', best: 'Earliest feasible in this range', pin: 'Keep case',
  pinName: 'Case name', nextCase: 'Option', pinned: 'Kept cases', noCases: 'Keep a case to compare results and restore its assumptions.',
  restore: 'Restore', removeCase: 'Remove', duplicate: 'Choose a different case name.', maxCases: 'Keep up to 12 cases at a time.',
  changes: 'Edits', blank: 'Choose an activity in the grid to edit its working duration, release or predecessor.',
  noRows: 'No activities match these filters.', nothing: 'No valid result. Check the values and conflicts.',
  workbook: 'Compare .xlsx', download: 'Save .slv copy', published: 'Copy verified', saveTo: 'Save as scenario', saved: 'Saved to Scenarios', session: 'Session only',
  stale: 'The source project has changed. Reopen the lab to compare the current version.',
  gridOnly: 'No schedule was recognised. Select a schedule sheet or inspect the workbook in GridCraft.', sheet: 'Sheet', hidden: 'hidden',
  assumptions: 'Assumptions to review', scope: 'Day-grid CPM, before resource levelling. Dates do not certify handover, availability or cost savings.',
  capacity: 'Capacity and links', links: 'Links checked', resourceDays: 'Resource-days checked', dateRisk: 'Source differences',
  methods: 'Calculation', both: 'Rust and JavaScript dates agree', single: 'JavaScript CPM · no independent second calculation',
  help: 'Work is scheduled on each activity calendar. A midnight finish belongs to the preceding day; a zero-day event keeps its date.',
  protect: 'Resolve the listed checks before saving a schedule. You can still export the comparison for review.',
  rows: 'Rows', waits: 'Idle windows', gaps: 'Gaps between assignments, not a standby claim. Excludes time outside the first and last assignment.',
  idle: 'Gap', after: 'After', before: 'Before', target: 'Watch', deadline: 'Target date', margin: 'Days to target',
  visible: 'Showing', more: 'Show more', ok: 'OK', confirmReview: 'I checked the source assumptions', noWait: 'No internal gaps in the selected assignments.',
  current: 'Working copy', resetNotice: 'Clear the current edits? Kept cases will remain.', conflictRisk: 'Resource overlaps and constraint violations prevent schedule export.',
  sourceNote: 'Named cases are held in this tab. Export a comparison or save a schedule copy before closing.',
  noEdit: 'Change a value first.', origin: 'This is the project origin. Select its successor to move a release.',
  desktop: 'Finder or Explorer', instruction: 'Open With → Solvarium What-If', file: 'File', schedule: 'Schedule', returnLab: 'Return to model',
  trialHint: 'Test integer values for this field. Each row is calculated from the same working copy.',
  lock: 'Protected', currentValue: 'Current value', invalid: 'Enter whole days.', resourceInfo: 'Assignment changes do not remove logic. Check the incoming links separately.',
  gridFail: 'GridCraft did not respond. You can return to the model or reopen the file.', changed: 'Changed cells',
  checked: 'Checked', loading: 'Opening…', other: 'Other', type: 'Type', note: 'Assumption', newFile: 'Open another schedule',
  noLinks: 'Independent start. Add a predecessor to connect this activity.', noTrial: 'Choose a duration or lag to test.',
  blockedAssignment: 'This assignment has detailed resource records. Use the full resource editor to keep costs and progress intact.',
  earlier: 'Earlier', later: 'Later', retained: 'Same finish', archived: 'Saved case', match: 'Matched', many: 'More',
};

const id: WhatIfLabelDict = {
  ...en,
  agents: 'Agen langsung', runAgents: 'Uji dengan agen', layout: 'Format asli', saveLayout: 'Simpan format asli', lab: 'Simulasi skenario', private: 'Salinan lokal', source: 'Sumber', open: 'Buka file', close: 'Tutup', choose: 'Pilih jadwal',
  landing: 'Apa yang mengubah tanggal selesai?', drop: 'Tarik jadwal atau ZIP berisi jadwal XER ke sini. File asli tidak diubah.', archiveSchedule: 'Jadwal dalam ZIP', example: 'Coba contoh',
  edit: 'Model', compare: 'Bandingkan', checks: 'Pemeriksaan', finish: 'Selesai skenario', impact: 'Perubahan selesai', moved: 'Aktivitas bergeser',
  blocked: 'Terblokir', clear: 'Tanpa konflik', review: 'Tinjau', matched: 'Tanggal sumber cocok', conflicts: 'Konflik',
  task: 'Aktivitas', working: 'Hari kerja', search: 'Cari nama atau ID', changedOnly: 'Hanya perubahan', critical: 'Hanya kritis', resource: 'Sumber daya', allRes: 'Semua sumber daya',
  from: 'Mulai', until: 'Hari terakhir', delta: 'Selisih', scenario: 'Skenario', watch: 'Pantau selesai', watchPick: 'Pantau aktivitas ini', unwatch: 'Hapus pantauan',
  duration: 'Durasi', logic: 'Relasi dan jeda', assign: 'Sumber daya', split: 'Pisah baris', apply: 'Pratinjau perubahan', undo: 'Urungkan', redo: 'Ulangi', reset: 'Atur ulang',
  test: 'Uji rentang', use: 'Pakai', pin: 'Simpan opsi', pinName: 'Nama opsi', nextCase: 'Opsi', restore: 'Pulihkan', removeCase: 'Hapus',
  workbook: 'Ekspor perbandingan', download: 'Simpan salinan .slv', sheet: 'Lembar', hidden: 'tersembunyi', deadline: 'Tanggal target', margin: 'Sisa hari',
  assumptions: 'Asumsi yang harus ditinjau', ok: 'OK', waits: 'Jeda', more: 'Lihat lainnya', saved: 'Tersimpan di Skenario',
};

export const labels = (): WhatIfLabelDict => (getLocale() === 'id' ? id : en);
export const signed = (n: number): string => `${n > 0 ? '+' : ''}${n} d`;

const dates = new Map<string, string>();
export function pretty(iso: string | null | undefined, year = false): string {
  if (!iso) return '·';
  const locale = getLocale() === 'id' ? 'id-ID' : 'en-GB';
  const key = locale + iso + year;
  if (!dates.has(key)) {
    dates.set(
      key,
      new Date(iso + 'T00:00:00Z').toLocaleDateString(locale, { timeZone: 'UTC', day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) }),
    );
  }
  return dates.get(key) || '·';
}
