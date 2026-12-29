// Sample modes pack — stand-in for Modes.xlsx (no xlsx parser required).

export interface SampleModeEntry {
  id?: string;
  label?: string;
  code?: string;
  mode: string;
  duration: number;
}

export interface ModesSamplePack {
  name: string;
  note: string;
  modes: SampleModeEntry[];
}

export const MODES_SAMPLE: ModesSamplePack = {
  name: 'modes-sample',
  note: 'Sample modes pack (stand-in for Modes.xlsx). Each mode is an alternate duration for an activity id or soft code.',
  modes: [
    { id: 'A7', label: 'Piling — zone A', mode: 'fast', duration: 7 },
    { id: 'A8', label: 'Piling — zone B', mode: 'fast', duration: 6 },
    { id: 'A14', label: 'Steel frame A', mode: 'fast', duration: 8 },
    { id: 'A16', label: 'Roof structure', mode: 'fast', duration: 6 },
    { code: 'drainage', mode: 'inspect-ready', duration: 4 },
    { code: 'excavation', mode: 'accelerated', duration: 6 },
  ],
};
