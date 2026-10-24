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

// 24x24 stroke paths (the line look of the app's icons)
export const ICON = {
  all: 'M3 12h18M3 6h18M3 18h12', 'cpm-qa': 'M4 6h6v4H4zM14 14h6v4h-6zM10 8h2a2 2 0 0 1 2 2v4', levelling: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  'cost-evm': 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6', 'risk-mc': 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  forensics: 'M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', parity: 'M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3M8 12h8',
  'feature-requests': 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z', 'bug-reports': 'M8 6V4M16 6V4M6 10H3M21 10h-3M6 15H3M21 15h-3M7 6h10v8a5 5 0 0 1-10 0z',
  'extensions-api': 'M16 18l6-6-6-6M8 6l-6 6 6 6', showcase: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  training: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM20 17v4H6.5', excel: 'M4 4h16v16H4zM4 10h16M10 4v16',
  'p6-xer': 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', msp: 'M3 5h18M3 12h12M3 19h6', ifc: 'M12 2l9 5v10l-9 5-9-5V7zM12 12l9-5M12 12v10M12 12L3 7', spider: 'M12 2a10 10 0 1 0 0 20M2 12h20M12 2c3 3 4 6 4 10s-1 7-4 10',
  'release-notes': 'M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16M5 19h.01', 'inside-track': 'M9 3h6M10 3v6L4 20h16L14 9V3',
  docs: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h6', videos: 'M23 7l-7 5 7 5zM1 5h15v14H1z',
};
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
