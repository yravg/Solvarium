// Pop-up of an assignment row under an activity on the Gantt (Spider help 272, 278-284): Properties (the F104 assignment window) and Delete assignment.
// A single resource is an 'asg' (key act|r|res), a crew an 'asgMulti' (key act|c|crew, resModel.keyOf); a crew has no number, so only a single resource can be deleted here (setAssignment refuses 'crew-number'). Rows of a skill pool or a crew member (level 2) get no menu. Pure.
import { keyOf, readAssignments, removeAssignment } from './resModel.js';

/** { kind, key } of the F104 object behind a Gantt assignment row { kind: 'res' | 'crew' | 'pool', code, lvl }, or null */
export function asgTarget(actId, row) {
  if (!row || row.lvl !== 1) return null;
  if (row.kind === 'res') return { kind: 'asg', key: keyOf(actId, 'r', row.code), canDelete: true };
  if (row.kind === 'crew') return { kind: 'asgMulti', key: keyOf(actId, 'c', row.code) };
  return null;
}

/** delete the assignment behind a row; { project } or { error } */
export function deleteAsg(project, target) {
  if (!readAssignments(project).rows.some(r => r.key === target.key)) return { error: 'unknown' };
  return removeAssignment(project, target.key);
}
