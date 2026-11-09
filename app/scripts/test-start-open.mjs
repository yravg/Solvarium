// What the page opens with (workspace/logic/startOpen.js): blank by default, a fresh session back silently, an old one asked about.
import { startMode, resumeChoice, RESUME_GAP_MS } from '../src/workspace/logic/startOpen.js';
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? 'PASS  ' : 'FAIL  ') + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); };

eq(startMode({ automated: false, search: '' }), 'blank', 'a person opening the page: blank schedule, no demo');
eq(startMode({ automated: true, search: '' }), 'sample', 'automation keeps the Riverside start the browser suites use');
eq(startMode({ automated: true, search: '?start=blank' }), 'blank', '?start=blank: the real default under automation');
eq(startMode({ automated: false, search: '?start=sample' }), 'sample', '?start=sample asks for Riverside');
eq(startMode(), 'blank', 'no input: blank');

const p = { id: 'p1', name: '1km road #5', cutoffs: [{ id: 'c1' }, { id: 'c2' }] };
const rows = [p];
const noon = new Date(2026, 10, 9, 12, 0, 0).getTime();
const m = (s, now = noon) => resumeChoice(s, rows, now).mode;
eq(m(null), 'none', 'no session: blank, no prompt');
eq(m({ project_id: 'gone', cutoff_id: 'c1', seen: noon - 1000 }), 'none', 'the project is gone: blank, no prompt');
eq(m({ project_id: 'p1', cutoff_id: 'c1', seen: noon - 10 * 60 * 1000 }), 'resume', '10 minutes ago, same day: reopen silently (a reload)');
eq(m({ project_id: 'p1', cutoff_id: 'c1', seen: noon - RESUME_GAP_MS + 1 }), 'resume', 'just under an hour: reopen');
eq(m({ project_id: 'p1', cutoff_id: 'c1', seen: noon - RESUME_GAP_MS }), 'ask', 'exactly an hour: ask');
eq(m({ project_id: 'p1', cutoff_id: 'c1', seen: noon - 3 * RESUME_GAP_MS }), 'ask', 'three hours ago: ask');
const justAfterMidnight = new Date(2026, 10, 10, 0, 5, 0).getTime(), lateEvening = new Date(2026, 10, 9, 23, 50, 0).getTime();
eq(m({ project_id: 'p1', cutoff_id: 'c1', seen: lateEvening }, justAfterMidnight), 'ask', '15 minutes ago but another day: ask');
eq(m({ project_id: 'p1', cutoff_id: 'c1' }), 'ask', 'a session written before seen times existed: ask');
eq(m({ project_id: 'p1', cutoff_id: 'c1', seen: noon + 60000 }), 'ask', 'a seen time in the future (clock moved): ask');
eq(resumeChoice({ project_id: 'p1', cutoff_id: 'c9', seen: noon - 1000 }, rows, noon).cutoffId, null, 'that version is gone: the latest opens');
eq(resumeChoice({ project_id: 'p1', cutoff_id: 'c2', seen: noon - 1000 }, rows, noon).cutoffId, 'c2', 'the version kept');
eq(resumeChoice({ project_id: 'p1' }, null, noon).mode, 'none', 'no rows: none');

console.log(fails ? `test-start-open: ${fails} FAILED` : 'test-start-open: all passed');
process.exit(fails ? 1 : 0);
