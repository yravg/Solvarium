import { COMMANDS, menuItem, keyOf } from './ribbon.ts';
import type { XlHostCommand } from './ribbon.ts';

export type ClickResult =
  | { kind: 'none' }
  | { kind: 'menu'; items: XlHostCommand[] }
  | { kind: 'open'; cmd: XlHostCommand };

export interface HostStatusInput {
  linked?: boolean;
  solved?: boolean;
  moved?: number;
}

export interface HostStatusResult {
  key: string;
  tone: '' | 'warn' | 'ok';
  n?: number;
}

export function searchCommands(q: string | null | undefined, t: (key: string) => string): XlHostCommand[] {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const all = COMMANDS.filter((c) => c.feature).flatMap((c) => [c, ...(c.menu || []).map((m) => menuItem(c, m))]);
  return all
    .filter((c) => {
      const text = (
        t(keyOf(c.tab, c.id)) + ' ' +
        t('ws.xlh.t_' + c.tab) + ' ' +
        t('ws.xlh.g_' + c.tab + '_' + c.group) + ' ' +
        (c.feature || '')
      ).toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .slice(0, 12);
}

export function clickOf(cmd: XlHostCommand | null | undefined): ClickResult {
  if (!cmd || !cmd.feature) return { kind: 'none' };
  if (cmd.menu && cmd.menu.length) return { kind: 'menu', items: cmd.menu.map((m) => menuItem(cmd, m)) };
  return { kind: 'open', cmd };
}

export function statusOf({ linked, solved, moved = 0 }: HostStatusInput): HostStatusResult {
  if (!linked) return { key: 'ws.xlh.st_none', tone: '' };
  if (!solved) return { key: 'ws.xlh.st_unsolved', tone: 'warn' };
  if (moved > 0) return { key: moved === 1 ? 'ws.xlh.st_moved_one' : 'ws.xlh.st_moved', tone: 'warn', n: moved };
  return { key: 'ws.xlh.st_sync', tone: 'ok' };
}

export function cardOf(feature: string): string {
  const n = +String(feature).slice(1);
  if (n >= 145 && n <= 151) return 'XLG-233';
  if (n >= 152 && n <= 158) return 'XLG-234';
  if (n >= 159 && n <= 160) return 'XLG-235';
  if (n >= 137 && n <= 139) return 'XLG-236';
  return 'XLG-231';
}
