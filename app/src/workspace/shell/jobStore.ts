export interface JobStartInput {
  id: string;
  kind: string;
  label?: string;
  cancel?: (() => void) | null;
  session?: string | null;
}

export interface JobEntry {
  id: string;
  kind: string;
  label: string;
  pct: number | null;
  at: number;
  cancel: boolean;
  stopping: boolean;
  session: string | null;
  [key: string]: unknown;
}

export interface JobStore {
  list: () => JobEntry[];
  start: (input: JobStartInput) => void;
  update: (id: string, patch: Partial<JobEntry>) => void;
  done: (id: string) => void;
  cancel: (id: string) => boolean;
  subscribe: (f: () => void) => () => void;
  version: () => number;
}

export function createJobs(clock: () => number = Date.now): JobStore {
  let list: JobEntry[] = [];
  let ver = 0;
  const cancels = new Map<string, () => void>();
  const subs = new Set<() => void>();
  const emit = (): void => {
    ver++;
    subs.forEach((f) => {
      try { f(); } catch { /* a bad listener never breaks the others */ }
    });
  };
  return {
    list: () => list,
    start({ id, kind, label = '', cancel, session = null }: JobStartInput): void {
      if (cancel) cancels.set(id, cancel);
      list = [...list.filter((j) => j.id !== id), { id, kind, label, pct: null, at: clock(), cancel: !!cancel, stopping: false, session }];
      emit();
    },
    update(id: string, patch: Partial<JobEntry>): void {
      if (list.some((j) => j.id === id)) {
        list = list.map((j) => (j.id === id ? { ...j, ...patch } : j));
        emit();
      }
    },
    done(id: string): void {
      cancels.delete(id);
      if (list.some((j) => j.id === id)) {
        list = list.filter((j) => j.id !== id);
        emit();
      }
    },
    cancel(id: string): boolean {
      const f = cancels.get(id);
      if (!f) return false;
      list = list.map((j) => (j.id === id ? { ...j, stopping: true } : j));
      emit();
      try { f(); } catch { /* the job reports its own failure */ }
      return true;
    },
    subscribe(f: () => void): () => void {
      subs.add(f);
      return () => { subs.delete(f); };
    },
    version: () => ver,
  };
}

export const jobs: JobStore = createJobs();
