// CPA help tool: answers a question from the help pages of the CPA plugins with numbered sources, or drafts a Community post.

export interface CpaHelpPage {
  plugin: 'cpa.fragnet' | 'cpa.progress';
  id: string;
  title: string;
  text: string;
}

export interface CpaHelpSource {
  plugin: string;
  id: string;
  title: string;
}

export type CpaHelpResult =
  | { answered: true; answer: string; sources: CpaHelpSource[] }
  | { answered: false; post: { channel: string; title: string; body: string } };

export const HELP_PAGES: readonly CpaHelpPage[] = [
  { plugin: 'cpa.fragnet', id: 'tie-ins', title: 'Tie-ins', text: '"before X" puts the delay between X and its predecessors: each predecessor of X drives the fragnet activity F1, and F1 drives X. "after X" ties X to F1 and F1 to the successors of X.' },
  { plugin: 'cpa.fragnet', id: 'entitlement', title: 'Entitlement and the EOT notice', text: 'The entitlement is the completion shift in working days by prospective TIA (MIP 3.6/3.7) on the open update. The EOT notice is a neutral draft for review: liability is not assessed, concurrent delay is not netted off, no mitigation is applied.' },
  { plugin: 'cpa.fragnet', id: 'missing', title: 'What a fragnet needs', text: 'A fragnet needs the delay event, the delay in working days and the activity it holds up. A missing value is named and nothing is assumed. Accept inserts the fragnet as one undo step; save keeps it as a delay event in Forensics, TIA.' },
  { plugin: 'cpa.progress', id: 'columns', title: 'Columns of a field sheet', text: 'A field progress sheet (CSV or xlsx) needs an id column and at least one of % complete, actual start, actual finish or remaining. A schedule file with durations or predecessors goes through the import instead.' },
  { plugin: 'cpa.progress', id: 'refused', title: 'Refused rows', text: 'A row is refused when its id is not an activity of the project (unknown activity) or when its dates contradict each other. Refused rows are listed with the reason and can be downloaded; the other rows still preview.' },
  { plugin: 'cpa.progress', id: 'status-date', title: 'Status date and Accept', text: 'The status date is the one the sheet states, else the latest date it reports. The preview changes nothing; commit progress applies it as one named undo step.' },
];

const STOP = new Set('a an the is are was why how what when where which who do does did i my me to of in on for and or it its this that with be can from by as at not no'.split(' '));
const words = (s: unknown): string[] => String(s).toLowerCase().match(/[a-z0-9%]+/g)?.map((w) => w.replace(/ied$/, 'ie').replace(/(ies|es|s|ed|ing)$/, '')).filter((w) => w.length > 2 && !STOP.has(w)) || [];
const PLUGIN_WORDS: Record<CpaHelpPage['plugin'], string[]> = {
  'cpa.fragnet': words('fragnet delay eot tie extension time impact tia'),
  'cpa.progress': words('progress sheet field row refused status actual percent'),
};

export function cpaHelp({ question }: { question?: string } = {}): CpaHelpResult {
  const q = words(question);
  const score = (pg: CpaHelpPage): number => {
    const t = new Set([...words(pg.title + ' ' + pg.text), ...PLUGIN_WORDS[pg.plugin]]);
    return q.filter((w) => t.has(w)).length;
  };
  const ranked = HELP_PAGES.map((pg) => ({ pg, s: score(pg) })).filter((x) => x.s >= 2).sort((a, b) => b.s - a.s);
  if (!ranked.length) {
    const channel = (Object.entries(PLUGIN_WORDS).find(([, ws]) => q.some((w) => ws.includes(w))) || [])[0];
    return {
      answered: false,
      post: {
        channel: channel === 'cpa.fragnet' ? 'Fragnet and EOT kit' : channel === 'cpa.progress' ? 'Field progress capture' : 'Q & A',
        title: String(question || '').trim().slice(0, 120),
        body: 'Question: ' + String(question || '').trim() + '\nNo help page answers it. Preview before you post: nothing is sent until you press Send.',
      },
    };
  }
  const top = ranked.filter((x) => x.pg.plugin === ranked[0].pg.plugin).slice(0, 2);
  return { answered: true, answer: top.map((x) => x.pg.text).join(' '), sources: top.map((x) => ({ plugin: x.pg.plugin, id: x.pg.id, title: x.pg.title })) };
}
