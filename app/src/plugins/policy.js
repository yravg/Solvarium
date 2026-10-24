// PLG-040 / PLG-041: the extension policy of an organisation (F172, PRD 6.13) and the fork licence rule (PRD 10.6). Pure: the server
// (server/extensions.mjs) and the app (plugins/boot.js, the F172 window) import the same rules, so a switch means the same on both sides.
//
//   licencePermitsFork(licence)        -> boolean   an open licence (SPDX id) or "fork-allowed" lets an imported package be forked and republished
export const OPEN_LICENCES = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'MPL-2.0', 'EPL-2.0', 'LGPL-2.1', 'LGPL-3.0', 'GPL-2.0', 'GPL-3.0', 'AGPL-3.0',
  'CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'Unlicense'];
export const licencePermitsFork = (l) => {
  const s = typeof l === 'string' ? l.trim() : '';
  return /^fork-allowed$/i.test(s) || OPEN_LICENCES.includes(s.replace(/(-only|-or-later|\+)$/, ''));
};
