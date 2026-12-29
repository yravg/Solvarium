// PlanLab-aligned chat wording (videos / heroBanner). Deterministic templates only.
export interface ScenarioNameHint {
  dur?: number | null;
  scenario?: string;
  name?: string;
  fallback?: string;
}

export interface ScenarioEntry {
  id?: string;
  name?: string;
  project?: any;
  order?: any;
  orderRule?: any;
  wasLeveled?: any;
}

export interface TimeImpact {
  delta: number;
  before?: any;
  after?: any;
}

export function scenarioNameFrom(message: any, hint: any = {}) {
  const m = String(message || '');
  const named = m.match(/(?:i\s+need\s+a\s+)?new\s+scenario\s*:\s*(.+)$/i);
  if (named) {
    const frag = named[1].replace(/\s+/g, ' ').trim();
    if (/^add (?:an )?activity called/i.test(frag) || /^add\s+['"]/i.test(frag)) {
      const nm = frag.match(/called\s+['"]([^'"]+)['"]/i) || frag.match(/add\s+['"]([^'"]+)['"]/i);
      if (nm) {
        const base = titleCase(nm[1]);
        if (/each\s+(?:zone|child)/i.test(frag)) return `Add ${base} Activity`;
        return base + (hint.dur != null ? ` ${hint.dur} Days` : '');
      }
    }
    // Strip instructional body to a short title (PlanLab-style).
    const short = frag
      .replace(/\bit takes\b.+$/i, '')
      .replace(/\band goes between\b.+$/i, '')
      .replace(/\bbetween\b.+$/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48);
    return titleCase(short || frag.slice(0, 48));
  }
  if (hint.scenario) return hint.scenario;
  if (/inspect equipment/i.test(m) && /each child|between/i.test(m)) return 'Inspect Equipment 2 Days';
  if (/take ground cores|ground cores/i.test(m)) return 'Add Ground Cores Activity';
  if (/productivity.+\bdown\s+(\d+)/i.test(m)) {
    const pct = m.match(/down\s+(\d+)/i);
    const code = m.match(/#([A-Za-z][\w-]*)/);
    return `${code ? titleCase(code[1]) : 'Scope'} Productivity Down ${pct?.[1]}%`;
  }
  if (/clear ground/i.test(m) && /(\d+)\s*%/.test(m) && /add|increase/i.test(m)) {
    const pct = m.match(/(\d+)\s*%/);
    return `Clear Ground ${pct?.[1]}% Longer`;
  }
  if (/\b(?:add|increase)\b.+\b(\d+)\s*%/i.test(m) || /\b(\d+)\s*%\s+to\s+the\s+duration/i.test(m)) {
    const pct = m.match(/(\d+)\s*%/);
    const code = m.match(/#([A-Za-z][\w-]*)/) || m.match(/all\s+['"]?([A-Za-z][\w\s-]{2,})['"]?\s+activ/i);
    return `${code ? titleCase(String(code[1]).trim()) : 'Scope'} ${pct?.[1]}% Longer`;
  }
  if (/reduce.+\b(\d+)\s*%/i.test(m)) {
    const pct = m.match(/(\d+)\s*%/i);
    const code = m.match(/#([A-Za-z][\w-]*)/);
    return `${code ? titleCase(code[1]) : 'Duration'} ${pct?.[1]}% Shorter`;
  }
  if (/fix\s+(?:open\s+ends|housekeeping)/i.test(m) || /\bschedule\s+assurance\b/i.test(m)) return 'Schedule Housekeeping';
  if (hint.name && hint.dur != null) return `${titleCase(hint.name)} ${hint.dur} Days`;
  return hint.fallback || 'Agent edits';
}

// AST-005: where an accepted change set lands. Default: a new scenario (the entry). draft = the user chose the current draft:
// the active scenario takes the edited plan and keeps its id, name, base and change baseline; with no scenario open the working
// plan is the draft and no scenario is made.
export function acceptInto(scenarios: ScenarioEntry[] | null | undefined, activeId: string | null | undefined, entry: ScenarioEntry, draft = false) {
  const list = scenarios || [];
  if (!draft) return { scenarios: [...list, entry], activeId: entry.id, name: entry.name };
  const cur = list.find(s => s.id === activeId);
  if (!cur) return { scenarios: list, activeId: null, name: null };
  return { scenarios: list.map(s => (s === cur ? { ...s, project: entry.project, order: entry.order, orderRule: entry.orderRule, wasLeveled: entry.wasLeveled } : s)), activeId, name: cur.name };
}

export function estimatedImpactLine(impact: TimeImpact | null | undefined, unit = 'd') {
  if (!impact) return null;
  const sign = impact.delta >= 0 ? '+' : '−';
  return `Estimated time impact: ${impact.before}${unit} → ${impact.after}${unit} (${sign}${Math.abs(impact.delta)}${unit})`;
}

function titleCase(s: string) {
  return String(s).replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

export function greetingText() {
  return 'Hello! I am Skedy. Talk to me to find information or edit the schedule by sending a message below.';
}

export function editsProposedLine(n: number) {
  return `${n} Edits proposed`;
}

export function editsAcceptedLine(n: number) {
  return `${n} Edits accepted`;
}

export function diagnoseDrivingWording(targetLabel: string, driverLabel: string) {
  return `The completion of ${driverLabel} is driving the start date of ${targetLabel}. Would you like to see the driving path?`;
}

export function compressIntro(targetLabel: string) {
  return `I've identified the activity ${targetLabel} as the target activity. To determine which activities need to be accelerated, I've looked at its predecessors in its driving path. For each of these predecessors, I've calculated which need to be accelerated to meet your goal.`;
}

export function compressReduceLine(id: string, before: any, after: any) {
  return `Reduce #${id} from ${before} days to ${after} days`;
}

export function codeIdentified(code: string, n: number) {
  if (n === 1) return `I've identified 1 activity with the code #${code}.`;
  return `I've identified the activity code #${code} in your query.`;
}

export function bulkFindName(name: string, n: number) {
  return `I will find all ${name} activities and get their current durations.\nFound ${n} activities by filtering activities with name ${name}.`;
}

export function bulkIncreasePct(name: string, n: number, pct: number | string) {
  return `Increasing the duration of all ${n} ${name} activities by ${pct}%.`;
}

export function reducePctLine(scope: string, pct: number | string) {
  return `I will reduce the duration of ${scope} by ${pct}%.`;
}

export function addMultiPrereqWording(beforeName: string, newName: string, afterName: string) {
  return `I will add a prerequisite from ${beforeName} to ${newName}, and another prerequisite from ${newName} to ${afterName}.`;
}

export function addMultiZoneWording(name: string, root: string | null | undefined, dur: any, beforeName: string, afterName: string) {
  const scope = root ? `#${root}` : 'each group';
  return `I will now add an activity called '${name}' to each Zone within ${scope}. This new activity will take ${dur} days and will be scheduled between '${beforeName}' and '${afterName}'.`;
}
