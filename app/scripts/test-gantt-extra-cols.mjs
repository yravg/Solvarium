// Gantt table columns: messages per activity (Spider help 671-672) and the managers of the phase (616). Hand-computed values.
import { messageCounts, managerTexts } from '../src/workspace/logic/ganttExtraCols.js';
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? '  ok  ' : '  FAIL ') + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); };
const project = {
  activities: [{ id: 'A', wbs: 'Civil / Roads' }, { id: 'B', wbs: 'Civil' }, { id: 'C', wbs: 'Piping / Spools' }, { id: 'D', wbs: '' }],
  ext: {
    F74: { org: { users: [{ id: 'u1', name: 'Ann' }, { id: 'u2', name: 'Bo' }], chat: { enabled: true, threads: [
      { id: 'T1', scope: 'activity', activityId: 'A', node: 'Civil / Roads', messages: [{ user: 'u1', text: 'x' }, { user: 'u2', text: 'y' }, { user: 'u1', text: 'z' }] },
      { id: 'T2', scope: 'activity', activityId: 'C', node: 'Piping / Spools', messages: [{ user: 'u1', text: 'q' }] },
      { id: 'T3', scope: 'node', activityId: null, node: 'Civil', messages: [{ user: 'u1', text: 'phase talk' }] } ] } } },
    F75: { prog: { members: [], managers: { Civil: ['u1', 'u2'], Piping: ['u2', 'gone'] } } },
  },
};
const m = messageCounts(project);
eq([m.get('A'), m.get('C'), m.get('B') || 0, m.get('D') || 0], [3, 1, 0, 0], 'messages count only the thread of that activity (node and project threads are not counted)');
const g = managerTexts(project);
eq([g.get('A'), g.get('B'), g.get('C')], ['Ann, Bo', 'Ann, Bo', 'Bo, gone'], 'managers of the top phase, in order, unknown id shown as id');
eq(g.has('D'), false, 'an activity without a phase has no managers');
eq(managerTexts({ activities: project.activities, ext: {} }).size, 0, 'no programme, no managers');
eq(messageCounts({ activities: [], ext: {} }).size, 0, 'no organisation, no messages');
if (fails) { console.log(fails + ' failed'); process.exit(1); } console.log('all passed');
