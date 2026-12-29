import { tr } from '../i18n/index.ts';

export type TourRoleId = 'p6' | 'msp' | 'spider' | 'new';

export interface GuidedTourStep {
  id: string;
  title: string;
  body: string;
  notes: Partial<Record<TourRoleId, string>> & Record<string, string | undefined>;
  selector: string;
  fallbackTab?: string;
  fallbackFeature?: string;
  phoneFeature?: string;
}

export interface GuidedTour {
  id: string;
  title: string;
  subtitle: string;
  guideId: string;
  steps: GuidedTourStep[];
}

export interface GuidedTourStepView {
  tour: GuidedTour;
  step: GuidedTourStep;
  index: number;
  total: number;
}

export const GUIDED_TOURS: GuidedTour[] = [
  {
    id: 'home',
    title: 'Home & Projects',
    subtitle: 'Switch projects, pick a workspace mode, and open schedules in 60 seconds.',
    guideId: 'getting-started',
    steps: [
      {
        id: 'home-project',
        title: 'Switch or create a project',
        body: 'Use the project selector at the top left to open a clean-room demo, switch schedules, or save versions.',
        notes: {
          p6: 'P6 equivalent: Enterprise > Projects (EPS) and Open Project.',
          msp: 'MS Project equivalent: File > Open / Project Information.',
          spider: 'Spider equivalent: Project Window and Version Archive.',
          new: 'Start with the MeuPredio demo project to practice safely.',
        },
        selector: '[data-testid="smw-project-btn"], [data-testid="switcher"], [data-testid="phone-tab-projects"]',
        fallbackTab: 'home',
      },
      {
        id: 'home-mode',
        title: 'Choose Simple, Modern, or Classic Layout',
        body: 'Toggle between Simple mode for quick updates and Full mode for complete CPM, WBS, resource levelling, and Classic Layout.',
        notes: {
          p6: 'P6 equivalent: Classic Layout mode mirrors P6 menus, F9 Schedule, and bottom activity details.',
          msp: 'MS Project equivalent: Simple mode feels like a streamlined Gantt workspace.',
          spider: 'Spider equivalent: Full mode exposes all Spider tables, crews, and scenarios.',
          new: 'Simple mode hides advanced buttons so you can focus on core tasks.',
        },
        selector: '[data-testid="simple-switch"], [data-testid="hdr-mode"], [data-testid="phone-menu"]',
        fallbackTab: 'home',
      },
      {
        id: 'home-help',
        title: 'Find anything or reopen tours',
        body: 'Press Ctrl+K to jump to any screen, click "?" in any window title bar, or reopen these tours anytime from the Help menu.',
        notes: {
          p6: 'P6 equivalent: F1 Help and Customize Toolbars.',
          msp: 'MS Project equivalent: Tell Me / Search bar.',
          spider: 'Spider equivalent: Main Menu > Help & Hotkeys.',
          new: 'Every screen includes a "?" button explaining its 3 main actions.',
        },
        selector: '[data-testid="help-link"], [data-testid="planner-help-trigger"], [data-testid="phone-menu"]',
        fallbackTab: 'home',
      },
    ],
  },
  {
    id: 'gantt',
    title: 'Activity Gantt & Critical Path',
    subtitle: 'Read bars, logic links, Total Float, and run CPM scheduling.',
    guideId: 'schedule-f9-critical-path',
    steps: [
      {
        id: 'gantt-view',
        title: 'Activity table & Gantt chart',
        body: 'Left side lists WBS and activities with durations and float; right side plots bars, milestones, and FS/SS/FF relationships.',
        notes: {
          p6: 'P6 equivalent: Activities view (Table + Gantt Chart).',
          msp: 'MS Project equivalent: Gantt Chart view.',
          spider: 'Spider equivalent: Activity Gantt window.',
          new: 'Red bars mark the critical path — any delay here pushes the finish date.',
        },
        selector: '[data-testid^="phone-gantt-card-"], [data-testid="gantt-scale"], [data-testid="gantt-toolbar"]',
        fallbackTab: 'gantt',
      },
      {
        id: 'gantt-schedule',
        title: 'Calculate schedule & level resources',
        body: 'Run CPM scheduling (F9) to recalculate early/late dates and Total Float, or click Level now to resolve crew overloads.',
        notes: {
          p6: 'P6 equivalent: Tools > Schedule (F9) and Level Resources (Shift+F9).',
          msp: 'MS Project equivalent: Calculate Project (F9) and Level All.',
          spider: 'Spider equivalent: Calculate Schedule / Resource-Constrained Scheduling.',
          new: 'Solvarium computes exact dates and float automatically in the CPM engine.',
        },
        selector: '[data-testid="f19-title"], [data-testid="level-airl"], [data-testid="btn-level"], [data-testid="ws-sb-calc"], [data-testid="phone-menu"]',
        phoneFeature: 'F19',
        fallbackTab: 'gantt',
      },
      {
        id: 'gantt-critical',
        title: 'Focus on critical path & float',
        body: 'Filter to Critical Path or Near-Critical activities to spot schedule drivers and protect your target finish milestone.',
        notes: {
          p6: 'P6 equivalent: Filter > Critical (Total Float <= 0).',
          msp: 'MS Project equivalent: Format > Critical Tasks.',
          spider: 'Spider equivalent: Critical Path filter and Float columns.',
          new: 'Total Float shows how many working days an activity can slip without delaying completion.',
        },
        selector: '[data-testid="gantt-crit-path"], [data-testid="gantt-crit-toggle"], [data-testid^="phone-gantt-card-"][data-critical="1"], [data-testid="gantt-toolbar"]',
        fallbackTab: 'gantt',
      },
    ],
  },
  {
    id: 'activities',
    title: 'Activities, WBS & Relationships',
    subtitle: 'Edit durations, predecessors, successors, and resource assignments.',
    guideId: 'build-schedule-from-scratch',
    steps: [
      {
        id: 'act-table',
        title: 'Edit activities in the table',
        body: 'Add activities, adjust original durations, assign calendars, and review WBS hierarchy directly in the grid.',
        notes: {
          p6: 'P6 equivalent: Activities table & Activity Details.',
          msp: 'MS Project equivalent: Task Sheet & Task Information.',
          spider: 'Spider equivalent: Activity Table & Activity Properties (F01).',
          new: 'Click any cell to edit duration, name, or WBS group.',
        },
        selector: '[data-testid="data-toolbar"], [data-testid="data-scroll"], [data-testid="phone-menu"]',
        fallbackTab: 'data',
      },
      {
        id: 'act-links',
        title: 'Check relationships & logic',
        body: 'Connect activities with Finish-to-Start (FS), Start-to-Start (SS), or Finish-to-Finish (FF) links and lags.',
        notes: {
          p6: 'P6 equivalent: Predecessors & Successors tabs.',
          msp: 'MS Project equivalent: Predecessors column (e.g. 4FS+2d).',
          spider: 'Spider equivalent: Links table (Activity Dependencies).',
          new: 'Good schedules link every activity except project start and finish.',
        },
        selector: '[data-testid="f15-new-pred"], [data-testid="f15-search"], [data-testid="ws-win-fid-F15"]',
        fallbackFeature: 'F15',
      },
      {
        id: 'act-resources',
        title: 'Assign crews & calendars',
        body: 'Open Resources and Calendars from the left rail to set crew limits, working weeks, and holidays.',
        notes: {
          p6: 'P6 equivalent: Enterprise > Resources & Calendars.',
          msp: 'MS Project equivalent: Resource Sheet & Change Working Time.',
          spider: 'Spider equivalent: Resources, Multi-resources (crews), and Calendars.',
          new: 'Calendars control which days count as working days for each activity.',
        },
        selector: '[data-testid="f17-filter-all"], [data-testid="f17-search"], [data-testid="ws-win-fid-F17"]',
        fallbackFeature: 'F17',
      },
    ],
  },
  {
    id: 'baselines',
    title: 'Baselines & Variance',
    subtitle: 'Freeze your target plan and measure finish-date slippage.',
    guideId: 'baselines-and-compare',
    steps: [
      {
        id: 'bl-open',
        title: 'Open Baselines Manager (F209)',
        body: 'Save a copy of your approved schedule as Baseline 1 so you can compare current forecast dates against the original plan.',
        notes: {
          p6: 'P6 equivalent: Project > Maintain Baselines & Assign Baselines.',
          msp: 'MS Project equivalent: Project > Set Baseline.',
          spider: 'Spider equivalent: Save Baseline Version & Compare.',
          new: 'Always save a baseline before recording your first progress update.',
        },
        selector: '[data-testid="f209-add"], [data-testid="ws-win-fid-F209"]',
        fallbackFeature: 'F209',
      },
      {
        id: 'bl-compare',
        title: 'Track baseline variance',
        body: 'Compare baseline finish vs. current finish to spot slipping WBS packages and quantify delay days.',
        notes: {
          p6: 'P6 equivalent: Variance - BL Project Finish Date column.',
          msp: 'MS Project equivalent: Tracking Gantt & Finish Variance.',
          spider: 'Spider equivalent: Comparison table & Gantt baseline bars.',
          new: 'Negative variance means the activity is running behind the baseline.',
        },
        selector: '[data-testid="f209-tab-compare"], [data-testid="ws-win-fid-F209"]',
        fallbackFeature: 'F209',
      },
    ],
  },
  {
    id: 'progress',
    title: 'Progress Updates & Reports',
    subtitle: 'Advance the Data Date, log actuals, and export status packs.',
    guideId: 'weekly-progress-lookahead',
    steps: [
      {
        id: 'prog-update',
        title: 'Weekly Progress Update (F218)',
        body: 'Move the Data Date forward, record actual start/finish or % complete, and review your 2-week / 3-week / 6-week look-ahead.',
        notes: {
          p6: 'P6 equivalent: Tools > Apply Actuals / Schedule with new Data Date.',
          msp: 'MS Project equivalent: Project > Status Date & Update Project.',
          spider: 'Spider equivalent: Performance Input & Performance Archive.',
          new: 'The Data Date is the cut-off date separating completed work from remaining forecast.',
        },
        selector: '[data-testid="smw-tab-update"], [data-testid="ws-win-fid-F218"]',
        fallbackFeature: 'F218',
      },
      {
        id: 'prog-report',
        title: 'Run health checks & status reports',
        body: 'Run DCMA 14-point schedule quality checks, copy look-ahead tables for Excel, or export a 1-page RAG status pack.',
        notes: {
          p6: 'P6 equivalent: Schedule Log & Reports.',
          msp: 'MS Project equivalent: Report > Dashboards & Visual Reports.',
          spider: 'Spider equivalent: Reports and Diagrams.',
          new: 'Share the RAG status summary with project managers without exposing raw editing.',
        },
        selector: '[data-testid="smw-tab-lookahead"], [data-testid="ws-win-fid-F218"]',
        fallbackFeature: 'F218',
      },
    ],
  },
];

export function getGuidedTour(tourId: string): GuidedTour | null {
  return GUIDED_TOURS.find(t => t.id === tourId) || null;
}

export function getTourStep(tourId: string, index = 0): GuidedTourStepView | null {
  const tour = getGuidedTour(tourId);
  if (!tour || !tour.steps.length) return null;
  const i = Math.max(0, Math.min(index, tour.steps.length - 1));
  return { tour, step: tour.steps[i], index: i, total: tour.steps.length };
}

const TOUR_STEP_KEYS: Record<string, string> = {
  'home-project': 'home_s1',
  'home-mode': 'home_s2',
  'home-help': 'home_s3',
  'gantt-view': 'gantt_s1',
  'gantt-schedule': 'gantt_s2',
  'gantt-critical': 'gantt_s3',
  'act-table': 'act_s1',
  'act-links': 'act_s2',
  'act-resources': 'act_s3',
  'bl-open': 'bl_s1',
  'bl-compare': 'bl_s2',
  'prog-update': 'prog_s1',
  'prog-report': 'prog_s2',
};

export function tourTitle(tour: GuidedTour | null | undefined): string {
  return tour ? tr(`ws.ph.tour_${tour.id}_title`) : '';
}

export function tourSubtitle(tour: GuidedTour | null | undefined): string {
  return tour ? tr(`ws.ph.tour_${tour.id}_sub`) : '';
}

export function tourStepTitle(step: GuidedTourStep | null | undefined): string {
  const k = step && TOUR_STEP_KEYS[step.id];
  return k ? tr(`ws.ph.tour_${k}_title`) : (step ? step.title : '');
}

export function tourStepBody(step: GuidedTourStep | null | undefined): string {
  const k = step && TOUR_STEP_KEYS[step.id];
  return k ? tr(`ws.ph.tour_${k}_body`) : (step ? step.body : '');
}

export function roleNoteForStep(step: GuidedTourStep | null | undefined, roleId: string): string {
  if (!step || !step.notes) return '';
  const k = TOUR_STEP_KEYS[step.id];
  const r = step.notes[roleId] ? roleId : (step.notes.p6 ? 'p6' : 'new');
  if (k) return tr(`ws.ph.tour_${k}_${r}`);
  return step.notes[r] || '';
}
