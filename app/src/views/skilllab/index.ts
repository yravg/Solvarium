// Skill Lab UI seam (docs/architecture/chat-contract.md "UI seams"; boards CH15-CH17). Settings mounts these in its scroll area; each
// renders its own title, column and styles (lab.css, tokens on the .lq root) and works offline (localStorage only).
//
//   <SkillLabPage api onOpen? tab? skillId? />
//      api      workspace api (workspace/api.js makeApi): api.t, api.project, api.role, api.app (model setup, chat state). A stub with only t works.
//      onOpen   (page, detail) => void: Settings navigation for cross links, page ids 'accounts' | 'bench' | 'solvers' | 'ready' | 'lab'.
//               Without it the page dispatches window event 'solv:settings-open' with detail { page, ...detail }.
//      tab      'skills' (default) | 'training' | 'memory'; skillId opens that skill's editor at once.
//   <SkillEditor api skillId onBack? onOpen? tab? />   one skill: tab 'edit' | 'eval' | 'trace' | 'changes' | 'promote'.
//
// Opening Skill Lab from elsewhere (Home chat "All skills…", the composer's "Manage skills…"): call openSkillLab(skillId?) — it sends the same
// 'solv:settings-open' event with page 'lab'; the Settings page listens, opens on its Skill Lab nav item and passes skillId to SkillLabPage.
// Home and Assist read the skills they may offer with offeredSkills(loadLab(localStorage)) from agent/skillLab.js (Production versions only).
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/skilllab.json' with { type: 'json' };

addStrings(strings);

export { SkillLabPage } from './SkillLabPage.tsx';
export { SkillEditor } from './SkillEditor.tsx';
export { MULTI_FORMAT_SKILLS, multiFormatSkillPack, renderMultiFormatSkillsMarkdown } from './multiFormatSkills.ts';
export const SETTINGS_EVENT = 'solv:settings-open';

/** Ask the Settings page to open Skill Lab (optionally on one skill). Returns false where there is no window. */
export function openSkillLab(skillId: string | null = null): boolean {
  try {
    globalThis.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: { page: 'lab', ...(skillId ? { skillId } : {}) } }));
    return true;
  } catch { return false; }
}
