import { tr } from '../../i18n/index.ts'; // the top strip's one save status line (SaveBar.jsx), pure for node tests; numbers from state/history.js histSaveInfo

export interface SaveStatusInfo {
  savedAt?: number | null;
  stored?: string | null;
  autoOn?: boolean;
  autoAt?: number | null;
  unsaved?: number;
}

const two = (n: number): string => String(n).padStart(2, '0');
const hhmm = (ms: number): string => { const d = new Date(ms); return two(d.getHours()) + ':' + two(d.getMinutes()); };
export const when = (ms: number): string => (new Date(ms).toDateString() === new Date().toDateString() ? hhmm(ms) : new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' ' + hhmm(ms));

export function saveStatusLine(i: SaveStatusInfo): string { // "Saved 12:04 · autosaved 12:10 · 3 unsaved edits"
  const parts: Array<string | null> = [i.savedAt ? tr('ws.sv.st_saved', { t: when(i.savedAt) }) : i.stored ? tr('ws.sv.st_stored', { label: i.stored }) : tr('ws.sv.st_never')];
  parts.push(i.autoOn ? (i.autoAt ? tr('ws.sv.st_auto', { t: hhmm(i.autoAt) }) : null) : tr('ws.sv.st_auto_off'));
  parts.push(i.unsaved ? (i.unsaved === 1 ? tr('ws.sv.st_unsaved1') : tr('ws.sv.st_unsaved', { n: i.unsaved })) : null);
  return parts.filter(Boolean).join(' · ');
}
