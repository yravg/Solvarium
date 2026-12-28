// The one HTML escaper of the report and print builders (QA-08). Names in a schedule come from untrusted XER / XLSX files, so every
// value that goes into an HTML string or an attribute goes through this: & < > " ' all become entities.
const MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, c => MAP[c]);
