import { registerViewSection } from '../logic/viewMenu.js';

export type ViewSectionIdPair = readonly [id: string, label: string];

export interface ViewSectionEntry {
  key: string;
  label: string;
  hint?: string;
  on?: boolean;
  check?: boolean;
  sep?: boolean;
  onClick: () => unknown;
}

interface ViewSectionContext {
  app: {
    wsOpen?: (id: string) => unknown;
    wsFeatureName?: (id: string) => string;
    gtSet?: (key: string, value: boolean) => unknown;
    state?: { gantt?: { showMaterials?: boolean } };
  };
  t: (key: string) => string;
}

const HOTKEYS: Record<string, string> = { F14: 'Ctrl+F8' };
const fb = (t: (key: string) => string, key: string, en: string): string => {
  const s = t(key);
  return s === key ? en : s;
};
const open = (app: ViewSectionContext['app'], id: string): unknown =>
  typeof app.wsOpen === 'function' ? app.wsOpen(id) : undefined;
const entries =
  (ids: ReadonlyArray<ViewSectionIdPair>) =>
  ({ app }: ViewSectionContext): ViewSectionEntry[] =>
    ids.map(([id, label]) => ({
      key: 'ws-open:' + id,
      label: app.wsFeatureName ? app.wsFeatureName(id) : label,
      hint: HOTKEYS[id],
      onClick: () => open(app, id),
    }));

export const RES_IDS: ViewSectionIdPair[] = [
  ['F17', 'Resource master'],
  ['F11', 'Assignments'],
  ['F14', 'Resource loading'],
  ['F51', 'Crews, skills and teams'],
  ['F57', 'Resource periods'],
];
export const COST_IDS: ViewSectionIdPair[] = [
  ['F32', 'Cost components'],
  ['F58', 'Cost centres'],
  ['F59', 'Materials'],
  ['F68', 'Material balance'],
  ['F64', 'Funding and currencies'],
  ['F73', 'Investment analysis'],
];

registerViewSection({
  id: 'c05-resources',
  order: 52,
  title: ({ t }: ViewSectionContext) => fb(t, 'ws.view.resources', 'Resources'),
  items: entries(RES_IDS),
});
registerViewSection({
  id: 'c06-cost',
  order: 54,
  title: ({ t }: ViewSectionContext) => fb(t, 'ws.view.cost', 'Cost and materials'),
  items: (ctx: ViewSectionContext): ViewSectionEntry[] => {
    const { app, t } = ctx;
    const on = !!((app.state && app.state.gantt) || {}).showMaterials;
    return [
      ...entries(COST_IDS)(ctx),
      {
        key: 'ws-materials-rows',
        label: fb(t, 'ws.mat.expand', 'Expand materials'),
        hint: 'Ctrl+M',
        on,
        check: true,
        sep: true,
        onClick: () => (app.gtSet ? app.gtSet('showMaterials', !on) : undefined),
      },
    ];
  },
});
