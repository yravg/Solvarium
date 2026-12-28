export const TAB_F_NUMBERS: Readonly<Record<string, string>> = Object.freeze({
  home: 'F203',
  projects: 'F05',
  gantt: 'F07',
  data: 'F01',
  dash: 'F46',
  valid: 'F85',
  assurance: 'F85',
  reports: 'F47',
  forensics: 'F53',
  risk: 'F66',
  sim: 'F66',
  timecost: 'F32',
  drag: 'F06',
  agent: 'F217',
  team: 'F205',
  models: 'F215',
  settings: 'F216',
});

export interface ScreenFidInput {
  tab?: string | null;
  focusWinId?: string | null;
}

export function tabFNumber(tab?: string | null): string {
  return TAB_F_NUMBERS[String(tab || '')] || 'F07';
}

export function screenFidFor({ tab, focusWinId }: ScreenFidInput = {}): string {
  if (focusWinId && /^[FU]\d{2,3}$/.test(String(focusWinId))) return String(focusWinId);
  return tabFNumber(tab);
}
