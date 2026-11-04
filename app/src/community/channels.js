// COM-002: the Community's channels, post types and statuses (PRD 7.2), as data. Pure: no React, no DOM, node tests import it.
// Labels live in i18n/ws/com.js under ws.com.ch_<ck(id)> (name) and ws.com.chd_<ck(id)> (one-line description); these ids are the app's, in
// links, posts and sol.community.compose; WIRE maps them to the ids of server/community.mjs GROUPS (client.js translates both ways).
export const GROUPS = [
  { id: 'community', badge: null, items: ['all', 'cpm-qa', 'levelling', 'cost-evm', 'risk-mc', 'forensics', 'parity', 'feature-requests', 'bug-reports', 'extensions-api', 'showcase', 'training'] },
  { id: 'integrations', badge: 'in_progress', items: ['excel', 'p6-xer', 'spider', 'msp', 'ifc'] },
  { id: 'blog', badge: null, items: ['release-notes', 'inside-track'] },
  { id: 'help', badge: null, items: ['docs', 'videos'] },
];
export const CHANNEL_IDS = GROUPS.flatMap(g => g.items);
export const WIRE = { 'cpm-qa': 'cpm', levelling: 'lev', 'cost-evm': 'cost', 'risk-mc': 'risk', forensics: 'tia', parity: 'par', 'feature-requests': 'idea', 'bug-reports': 'bug',
  'extensions-api': 'dev', showcase: 'show', training: 'book', excel: 'xl', 'p6-xer': 'p6', spider: 'sp', msp: 'msp', ifc: 'ifc', 'release-notes': 'rel', 'inside-track': 'beta', docs: 'docs', videos: 'vid' };
// the i18n key part of a channel id (ws keys allow no '-'): 'cpm-qa' -> 'cpm_qa'
export const ck = (id) => String(id).replace(/-/g, '_');
export const isChannel = (id) => CHANNEL_IDS.includes(id);
export const groupOf = (id) => (GROUPS.find(g => g.items.includes(id)) || {}).id || null;
// staff write the blog and the help; everyone reads them
export const STAFF_ONLY = new Set(['release-notes', 'inside-track', 'docs', 'videos']);
/** Channels a person may post in ('all' is a view, not a channel). */
export const postableChannels = (staff) => CHANNEL_IDS.filter(c => c !== 'all' && (staff || !STAFF_ONLY.has(c)));

// the multi-colour TI picture (shell/treeIcons.jsx) of each channel, the same set the left rail draws
export const CHANNEL_TI = {
  all: 'community', 'cpm-qa': 'agent', levelling: 'rload', 'cost-evm': 'timecost', 'risk-mc': 'risk', forensics: 'forensics', parity: 'compare',
  'feature-requests': 'models', 'bug-reports': 'bug', 'extensions-api': 'addins', showcase: 'reports', training: 'books', excel: 'table',
  'p6-xer': 'gantt', msp: 'mgantt', ifc: 'cube', spider: 'network', 'release-notes': 'rtempl', 'inside-track': 'planlab', docs: 'document', videos: 'scripts',
};
// one hue per channel, the left rail's TI families (favs.css --ti-*): the hero band, the row stripe and the active channel
export const CHANNEL_HUE = {
  all: 'b', 'cpm-qa': 'g', levelling: 'p', 'cost-evm': 'y', 'risk-mc': 'r', forensics: 'p', parity: 'b', 'feature-requests': 'y', 'bug-reports': 'r',
  'extensions-api': 'b', showcase: 'o', training: 'g', excel: 'g', 'p6-xer': 'b', msp: 'g', ifc: 'o', spider: 'b', 'release-notes': 'o', 'inside-track': 'p', docs: 'b', videos: 'r',
};
export const hueOf = (ch) => 'var(--ti-' + (CHANNEL_HUE[ch] || 'b') + ')';
export const THUMB_ICON = 'M7 10v12M15 5.9 14 10h5.8a2 2 0 0 1 1.9 2.6l-2.3 7A2 2 0 0 1 17.5 21H7V10l4.3-7.2A1.9 1.9 0 0 1 15 5.9z';
export const SAME_ICON = 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8';
export const EYE_ICON = 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z';
export const BELL = 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0';
export const REPLY_ICON = 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z';
export const PACK_ICON = 'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8';

// PRD 7.2 post types; `calc` needs a repro pack and a calc stamp, `announcement` is staff only
export const TYPES = ['calc', 'question', 'discussion', 'feature', 'bug', 'announcement'];
export const COMPOSE_TYPES = ['calc', 'question', 'bug', 'feature', 'discussion'];
export const STATUSES = ['under_review', 'planned', 'in_progress', 'ready_to_test', 'completed', 'closed'];
// the status tabs of a channel page, in the board's order
export const TABS = ['all', 'planned', 'under_review', 'in_progress', 'completed', 'ready_to_test'];
// a question is Open until the poster marks an answer; the other types carry a status (set by staff or by the board sync, COM-005)
export const ANSWERABLE = new Set(['calc', 'question']);
// the type a new post gets when it starts in a channel
export const DEFAULT_TYPE = { 'cpm-qa': 'calc', parity: 'calc', levelling: 'calc', 'feature-requests': 'feature', 'bug-reports': 'bug', showcase: 'discussion', 'release-notes': 'announcement', 'inside-track': 'announcement' };
export const defaultType = (ch) => DEFAULT_TYPE[ch] || 'question';
