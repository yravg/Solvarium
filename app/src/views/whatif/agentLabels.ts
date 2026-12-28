import { getLocale } from '../../i18n/index.js';

export type AgentLabelDict = typeof en;

const en = {
  agents: 'Live agents', add: '+ Add agent', remove: 'Remove agent', agent: 'Agent', begin: 'Run trials', pause: 'Pause', resume: 'Resume', stop: 'Stop', retry: 'Edit trials',
  explain: 'Each agent tests one change in a separate GridCraft copy. Your working schedule stays unchanged until you choose a result.',
  same: 'Give each agent a different change.', scoped: 'Uses the model, not unsaved GridCraft edits.', scratch: 'Calculation sheet only. No source workbook will be replaced.',
  noTasks: 'No editable activities are available.', activity: 'Activity', variable: 'Test', now: 'Current', next: 'Trial', days: 'days', input: 'Trial input',
  start: 'Launch GridCraft', opening: 'Open working copy', inspect: 'Read activity', writing: 'Enter trial', check: 'Check input', solve: 'Calculate schedule',
  result: 'Open verified copy', follow: 'Check finish', place: 'Check changed bar', save: 'Record result', step: 'Activity log', waiting: 'Ready to run',
  waitingText: 'Choose an activity and a value above. The cursor follows real cells during the run.', idle: 'Ready', active: 'Running', paused: 'Paused', done: 'Complete', failed: 'Stopped',
  separate: 'Temporary calculation sheet', op: 'Change', finish: 'Finish', moved: 'Moved', net: 'vs. source', use: 'Preview this case', compare: 'Keep & compare',
  complete: 'Completed', slower: '0.5×', normal: '1×', fast: '2×', speed: 'Pace', missing: 'GridCraft is unavailable in this build. Open the file with Solvarium What-If on your desktop.',
  stopped: 'Run stopped. Temporary workbooks were discarded.', review: 'Review assumptions in Checks before export.', before: 'Working finish', feedback: 'Read back',
  displayNotice: 'GridCraft preview warnings. See activity log.', workbook: 'Scenario copy', confirmed: 'Verified', limit: 'For a workbook this large, run one agent at a time.', dateNote: 'The link date is not a guaranteed start. Other constraints may govern.',
  stoppedOnExit: 'Leaving this tab ends the run.', scope: 'Local scheduling tools', link: 'Predecessor', trial: 'Trial', impact: 'Change vs. working copy',
};

const id: AgentLabelDict = {
  ...en,
  agents: 'Agen langsung', add: '+ Tambah agen', remove: 'Hapus agen', agent: 'Agen', begin: 'Jalankan simulasi', pause: 'Jeda', resume: 'Lanjut', stop: 'Hentikan', retry: 'Ubah simulasi',
  explain: 'Setiap agen menguji satu perubahan di salinan GridCraft terpisah. Jadwal kerja tetap sama sampai Anda memilih hasil.',
  activity: 'Aktivitas', now: 'Saat ini', next: 'Simulasi', active: 'Berjalan', paused: 'Dijeda', done: 'Selesai', failed: 'Dihentikan', step: 'Riwayat aktivitas', use: 'Pratinjau', compare: 'Simpan dan bandingkan',
  stopped: 'Simulasi berhenti. Salinan sementara dibuang.', review: 'Periksa asumsi sebelum ekspor.', scope: 'Alat penjadwalan lokal', waiting: 'Siap dijalankan', speed: 'Kecepatan',
};

export const agentLabels = (): AgentLabelDict => (getLocale() === 'id' ? id : en);
