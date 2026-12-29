import { finishDayOf } from '../util/finishDay.js';
import { isoOf } from '../workspace/logic/projectProps.js';

export function checkReply(text: string, project: Record<string, any> | null | undefined, cpm: Record<string, any> | null | undefined, start?: string): string | null {
  const clean = text.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g, '');
  const blocked = 'I could not verify the numbers in this answer. Check the current schedule before using them.';
  if (!/\p{N}/u.test(clean.replace(/\bF\d{2,3}\b/g, ''))) return null;
  if (!project?.activities?.length || !cpm?.ok || cpm.facts || cpm.head || !Number.isFinite(cpm.makespan)) return blocked;
  const finish = isoOf(finishDayOf(cpm.makespan), start);
  const facts = new Map<string, Record<string, any>>(project.activities.map((a: Record<string, any>) => [String(a.id), a]));
  for (const raw of clean.split(/\n|;|\.\s+/)) {
    const line = raw.trim().replace(/\.$/, '').replace(/\*\*/g, '');
    if (!/\p{N}/u.test(line.replace(/\bF\d{2,3}\b/g, ''))) continue;
    let m = /^(?:CPM|project|schedule) finish(?:es)?(?: is| on|:)? day (\d+)$/i.exec(line);
    if (m && +m[1] === cpm.makespan) continue;
    m = /^(?:CPM|project|schedule) finish(?:es)?(?: is| on|:)? (\d{4}-\d\d-\d\d)$/i.exec(line);
    if (m && m[1] === finish) continue;
    m = /^(\d+) activities$/i.exec(line);
    if (m && +m[1] === project.activities.length) continue;
    m = /^#?([\w.-]+)[: ]+ *(ES|EF|TF|duration)(?: is|:)? (-?\d+)( wd)?$/i.exec(line);
    if (m && facts.has(m[1])) {
      const field = m[2].toUpperCase(), duration = field === 'DURATION';
      const value = duration ? facts.get(m[1])!.dur : cpm[field]?.[m[1]];
      if ((duration || !m[4]) && value === Number(m[3])) continue;
    }
    m = /^#?([\w.-]+)\b[^0-9]*?\btakes (\d+) (?:working )?days(?: and has (-?\d+) (?:working )?days of (?:total )?float)?$/i.exec(line);
    if (m && facts.has(m[1]) && facts.get(m[1])!.dur === Number(m[2]) && (m[3] === undefined || cpm.TF?.[m[1]] === Number(m[3]))) continue;
    return blocked + ' Engine: CPM finish day ' + cpm.makespan + (finish ? ' (' + finish + ')' : '') + '.';
  }
  return null;
}
