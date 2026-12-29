// helpFor(scopeId): where "What is this?" leads. A scope is a feature id ('F18'), a control inside one ('F18:run' / 'F18.run'), a main tab ('valid'), or a glossary term
// ('term:hammock'). The answer is either a help-centre pointer ({ help: 'guide#section' }, for openHelp('help', ...)) or a workspace window to open ({ open, props }).
// Controls carry the scope in `data-ctx`; `scopeOf(el)` reads the nearest one. Pure: the window or the shared context-menu kit does the opening.
import { guideForTab } from '../../help/guides.ts';
import { TERMS } from './glossary.ts';

export type FeatureHelpEntry =
  | { help: string }
  | { open: string; props: Record<string, string> };

export interface HelpTarget {
  scope: string;
  kind: 'guide' | 'window';
  help?: string;
  open?: string;
  props?: Record<string, string>;
}

const G = (help: string): { help: string } => ({ help });
const W = (open: string, section?: string): { open: string; props: Record<string, string> } => ({ open, props: section ? { section } : {} });
/** feature id -> target. Only what is true: guides that exist for levelling, formulas for the cost / loading windows, schema for the data windows, the hub otherwise. */
export const FEATURE_HELP: Record<string, FeatureHelpEntry> = {
  F18: G('airl-search#level'), F41: G('airl-search#level'), F44: G('airl-search#level'), F25: G('airl-search#optimize'),
  F10: W('F38', 'formulas'), F14: W('F38', 'formulas'), F19: W('F38', 'formulas'), F57: W('F38', 'formulas'),
  F01: W('F38', 'schema'), F04: W('F38', 'schema'), F09: W('F38', 'schema'), F11: W('F38', 'schema'), F15: W('F38', 'schema'), F17: W('F38', 'schema'),
  F26: W('F38', 'schema'), F49: W('F38', 'schema'), F51: W('F38', 'schema'),
  F08: W('F38', 'coverage'), F33: W('F38', 'sources'), F38: W('F38', 'tags'), F27: W('F27'), F42: W('F42'), F29: W('F38', 'scope'), F37: W('F38', 'scope'), F47: W('F38', 'formulas'),
};
const HUB_DEFAULT = W('F38', 'tags');

/** the help target of a scope; never null (an unknown scope opens the documentation hub) */
export function helpFor(scope: unknown): HelpTarget {
  const s = String(scope || '');
  const [head, rest] = s.split(/[:.]/);
  if (head === 'term') {
    const t = (TERMS as Array<{ id: string; spider: string }>).find(x => x.id === rest);
    return t ? { scope: s, kind: 'window', open: 'F27', props: { term: t.spider } } : { scope: s, kind: 'window', ...HUB_DEFAULT };
  }
  const f = FEATURE_HELP[head];
  if (f) return 'help' in f ? { scope: s, kind: 'guide', help: f.help } : { scope: s, kind: 'window', ...f };
  const g = guideForTab(head);
  if (g) return { scope: s, kind: 'guide', help: g };
  return { scope: s, kind: 'window', ...HUB_DEFAULT };
}
/** the scope of the nearest element with a data-ctx attribute ('' when none) */
export function scopeOf(el: Element | null | undefined): string {
  const n = el && el.closest ? el.closest('[data-ctx]') : null;
  return n ? n.getAttribute('data-ctx') || '' : '';
}
