export const P6_EQUIVALENTS: Record<string, string> = {
  'tab:gantt': 'P6: Activities + Gantt Chart',
  'tab:data': 'P6: Activities Table',
  'tab:home': 'P6: Home Workspace',
  'tab:timecost': 'P6: Resource Usage & Cost',
  'tab:risk': 'P6: Risk Analysis (Monte Carlo)',
  'tab:valid': 'P6: Schedule Check (DCMA 14-pt)',
  'tab:reports': 'P6: Reports & Schedule Log',
  'tab:agent': 'P6: Schedule Assistant (Skedy)',
  'lk:rgantt': 'P6: Resource Usage Profile',
  'lk:mgantt': 'P6: Material Usage Profile',
  'lk:res': 'P6: Enterprise > Resources',
  'lk:crews': 'P6: Resource Crews / Teams',
  'lk:mat': 'P6: Material Resources',
  'lk:ccomp': 'P6: Cost Accounts / Expense Categories',
  'lk:cal': 'P6: Enterprise > Calendars',
  'lk:rperiods': 'P6: Financial Periods',
  'lk:wbs': 'P6: Project > WBS',
  'lk:links': 'P6: Relationships (Predecessors / Successors)',
  'lk:assign': 'P6: Resource Assignments',
  'lk:pinput': 'P6: Update Progress / Data Date',
  'lk:parch': 'P6: Store Period Performance',
  'lk:ccent': 'P6: Cost Accounts',
  'lk:eva': 'P6: Earned Value (SPI / CPI)',
  'lk:filters': 'P6: View > Filter By',
  'lk:layouts': 'P6: View > Layout > Open',
  'lk:baselines': 'P6: Maintain & Assign Baselines',
  'save': 'P6: Save Project / Commit Changes',
  'level': 'P6: Level Resources (Shift+F9)',
  'schedule': 'P6: Schedule / Calculate CPM (F9)',
  'optimize': 'P6: Schedule Optimization',
  'fs:filters': 'P6: View > Filter By',
  'fs:sort': 'P6: View > Group and Sort',
  'fs:clear': 'P6: Clear All Filters',
  'fs:undo': 'P6: Undo Filter',
  'fs:redo': 'P6: Redo Filter',
  'f20:level': 'P6: Collapse/Expand WBS Level',
  'f20:level-all': 'P6: Expand All WBS Levels',
  'f20:layout-menu': 'P6: View > Layout Options',
  'f20:zoom-in': 'P6: Timescale Zoom In',
  'f20:zoom-out': 'P6: Timescale Zoom Out',
  'insp:filters': 'P6: View > Filter By',
  'insp:display': 'P6: Bars & Gantt Display Options',
  'insp:props': 'P6: Activity Details — General',
  'insp:why': 'P6: Trace Logic / Driving Predecessors',
  'insp:notes': 'P6: Activity Details — Notebook',
  'insp:agent': 'P6: Schedule Assistant (Skedy)',
  'insp:loading': 'P6: Resource Usage Profile',
  'insp:tags': 'P6: Activity Codes / Tags',
  'insp:expect': 'P6: Constraints & Expectations',
  'insp:panes': 'P6: Bottom / Side Detail Panes',
  'insp:help': 'P6: Help & Planner Guide',
};

export function p6EquivalentFor(key: string): string {
  return P6_EQUIVALENTS[key] || '';
}

export function formatToolbarTip(key: string, label?: string | null): string {
  const base = String(label || '').trim();
  const eq = p6EquivalentFor(key);
  if (!eq) return base;
  if (!base) return eq;
  if (base.toLowerCase().includes('p6:')) return base;
  return `${base} (${eq})`;
}
