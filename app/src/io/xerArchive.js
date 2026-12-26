import { safeUnzip, zipNames } from './safeZip.js';
import { MAX_UPLOAD_MB, sizeProblem } from './uploadGuard.js';

const limit = 20;
export function readXerArchive(bytes) {
  const names = new Set();
  let pack = false, manifest = false, report = false, register = false, pathError = false, duplicate = false;
  try {
    for (const name of zipNames(bytes)) {
      pack ||= name === 'case.json';
      manifest ||= name === 'manifest.json';
      report ||= name === 'review.html';
      register ||= name === 'dates.xlsx';
      const parts = name.split(/[\\/]/);
      if (!/\.xer$/i.test(name) || parts.includes('__MACOSX') || parts.at(-1).startsWith('._')) continue;
      pathError ||= /^[\\/]|^[a-z]:|[\x00-\x1f\x7f]/i.test(name) || parts.includes('..');
      duplicate ||= names.has(name);
      if (names.size <= limit) names.add(name);
    }
  } catch {
    throw new Error('Choose a valid ZIP containing XER schedules or a Solvarium scenario pack.');
  }
  if (pack || (manifest && report && register)) return null;
  const big = sizeProblem(bytes.length);
  if (big) throw new Error(big);
  if (pathError) throw new Error('An XER path in the ZIP is invalid. Re-create the ZIP with relative file paths.');
  if (duplicate) throw new Error('The ZIP contains duplicate XER paths. Give each schedule a unique path.');
  if (!names.size) throw new Error('No XER schedules found in this ZIP. Add .xer files or choose a complete Solvarium scenario pack.');
  if (names.size > limit) throw new Error(`Import up to ${limit} XER schedules per ZIP. Split this ZIP into smaller groups.`);
  const files = safeUnzip(bytes, { filter: f => names.has(f.name), maxEntryMB:MAX_UPLOAD_MB, maxMB:MAX_UPLOAD_MB });
  return [...names].map(name=>({name,bytes:files[name]}));
}
