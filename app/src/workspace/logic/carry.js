// The lossless-carry keys kept on a project (project.ext): F13 = the Spider table set as read (workspace/logic/spiderTsv.js), F13j = what the reduced Spider
// source drops (io/spiderCarry.js). They can be large, so a stored scenario does not keep them (the version it was forked from does).
export const CARRY_KEYS = ['F13', 'F13j'];
export const stripCarry = (ext) => (ext ? Object.fromEntries(Object.entries(ext).filter(([k]) => !CARRY_KEYS.includes(k))) : ext);
export const pickCarry = (ext) => (ext ? Object.fromEntries(Object.entries(ext).filter(([k]) => CARRY_KEYS.includes(k))) : {});
