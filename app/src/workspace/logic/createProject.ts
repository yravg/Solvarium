import { useRecordStore } from '../../analysis/timecost/model.ts';
import { createStore } from '../../projects/store.ts';
import { newProjectPayload, normalizeProps } from './projectProps.ts';
import { VIEW_TAB_DOCK_MODE } from './viewTabs.ts';

type ProjectStore = ReturnType<typeof createStore>;
type OpenProject = Awaited<ReturnType<ProjectStore['createProject']>>;
type ProjectHost = {
  E: Parameters<typeof newProjectPayload>[0];
  projApi?: ProjectStore;
  projLoad: () => Promise<OpenProject[]>;
  projOpen: (project: OpenProject, cutoffId: number) => Promise<boolean>;
  setState: (update: () => null, after: () => void) => void;
  wsProjectKey: () => string;
  wsLoadFor: (key: string) => void;
  wsOpen: (id: string, props: { page: string }, dock: string) => void;
  wsGuard: (run: () => Promise<OpenProject | null>) => Promise<OpenProject | null>;
  whenStorageReady?: () => Promise<unknown>;
};
type ProjectInput = {
  code: string;
  name: string;
  label: string;
  dataDate: string;
  dataTime: string;
  targetDate: string;
  targetTime: string;
  cal: string;
  fmt: string;
  crit: number;
  dur: number;
  template: string;
};

export function createFromProperties(app: ProjectHost, input: ProjectInput) {
  return app.wsGuard(async () => {
    if (typeof app.whenStorageReady === 'function') await app.whenStorageReady();
    if (!app.projApi) {
      const fetchText = async (asset: string) => {
        const response = await fetch('/uploads/' + asset);
        if (!response.ok) throw new Error(asset + ' not found');
        return response.text();
      };
      app.projApi = createStore({ E: app.E, storage: localStorage, fetchText });
      useRecordStore(app.projApi);
    }
    const store = app.projApi;
    const { code, name, label, dataDate, targetDate, cal, template } = input;
    const ext = { F23: normalizeProps({
      dataTime: input.dataTime, targetTime: input.targetTime, format: { date: input.fmt },
      critical: { hours: input.crit }, defaultDur: input.dur,
    }) };
    const project = { ...newProjectPayload(app.E, { code, name, dataDate, targetDate, calendar: cal, template }), ext };
    const created = await store.createProject({ from_template: 'blank', code, name, cutoff_date: dataDate, startDate: dataDate, project });
    const initial = created.cutoffs[0];
    if (label && initial.label !== label) await store.patchCutoff(initial.id, { label });
    const opened = (await app.projLoad()).find(row => row.id === created.id);
    if (!opened || !(await app.projOpen(opened, initial.id))) return null;
    await new Promise<void>(resolve => app.setState(() => null, () => {
      app.wsLoadFor(app.wsProjectKey());
      app.wsOpen('F23', { page: 'general' }, VIEW_TAB_DOCK_MODE);
      resolve();
    }));
    return opened;
  });
}
