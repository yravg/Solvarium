// COM-002: the seeded community the static and single-file builds read (read-only) and the tests run on. Synthetic people and synthetic
// schedules only ("Acme Planning", the construction demo, the 1km road #5 demo); never a client name, code or file name (test:no-client-codes).
// Times are minutes before `now`, so the relative ages read like the design board on every day.
interface SeedPerson {
  id: string;
  name: string;
  role: string;
  staff?: boolean;
}

const P: Record<string, SeedPerson> = {
  rd: { id: 'u-rd', name: 'R. Dewi', role: 'planner' }, st: { id: 'u-st', name: 'S. Tan', staff: true, role: 'staff' }, ak: { id: 'u-ak', name: 'A. Kurnia', role: 'planner' },
  np: { id: 'u-np', name: 'N. Putra', role: 'planner' }, lw: { id: 'u-lw', name: 'L. Wong', role: 'planner' }, mh: { id: 'u-mh', name: 'M. Hadi', role: 'planner' },
  dz: { id: 'u-dz', name: 'D. Zulkifli', role: 'planner' }, jd: { id: 'u-jd', name: 'J. Davies', role: 'planner' }, ps: { id: 'u-ps', name: 'P. Sari', role: 'planner' },
};
/** The seeded reader: R. Dewi, the poster of the first question (so a walk can mark an answer). */

const FNLT_PACK = { activities: 42, links: 61, calendars: 2, profile: 'spider', engine: 'wasm', dataDate: '2026-10-20 08:00', hash: 'c41f 9a02 77be', scope: 'path',
  stamp: 'spider · minute CPM', lines: ['A31  Activity 31  TF -4.0 d', 'A33  Activity 33  TF -4.0 d', 'A35  Activity 35  TF -4.0 d', 'M40  Milestone 40  FNLT 14 Mar'],
  engines: { day: 'TF -4 wd', spider: 'TF -32 h (-4.0 d)', p6: 'TF -4 d' } };
const LAYOUT = JSON.stringify({ format: 'schedmate.gantt.layout', version: 1, name: 'Marine spread look-ahead', owner: 'N. Putra', scope: 'user', settings: { zoom: 'day', shadeNonWork: true, drivingBold: true, showMilestones: true } });
const LOOKAHEAD = {
  key: 'acme.lookahead', name: 'Three-week look-ahead', version: '1.0.0', apps: ['solvarium'], minApp: '2026.10', author: { name: 'Acme Planning', verified: false },
  scopes: [], windows: [{ id: 'board', entry: 'board/index.html', placements: [{ at: 'palette' }] }], notes: 'A look-ahead board window.',
};
const LOOKAHEAD_FILES = { 'board/index.html': '<!doctype html><meta charset="utf-8"><title>Look-ahead</title><body style="font:14px sans-serif;margin:16px"><h1 style="font-size:18px">Three-week look-ahead</h1><p>Installed from a Showcase post.</p></body>' };

// [id, channel, type, title, body, minutes ago (created), author, status, extra]
const POSTS: Array<[string, string, string, string, string, number, string, string | null, Record<string, any>]> = [
  ['p1', 'cpm-qa', 'calc', 'Total float goes negative after an FNLT on the handover milestone', 'Set Finish On or Before 14 Mar on M40 and three upstream activities now show -4 d. I expected the late dates to stop at the data date. Repro attached.', 130, 'rd', null, { repro: FNLT_PACK, views: 214, same: 3, followers: 6, emoji: { thumbs: 5, eyes: 2 } }],
  ['p2', 'cpm-qa', 'calc', 'SS + 3 d lag across a 5-day and a 7-day calendar: which calendar counts the lag?', 'Predecessor on 5-day, successor on 7-day. Day grid gives start +3 wd, Spider profile gives +3 calendar days of the link calendar. Which is right for our contract?', 332, 'ak', null, { repro: { activities: 6, links: 5, calendars: 2, profile: 'day + spider', engine: 'js', dataDate: '2026-10-18 08:00', hash: '07d2 51e8 a930', lines: ['A1  Activity 1  5 d', 'A2  Activity 2  3 d  SS A1'], engines: { day: 'ES +3 wd', spider: 'ES +3 cd', p6: 'ES +3 wd' } } }],
  ['p3', 'cpm-qa', 'question', 'Why does drag show more than the duration on A17?', 'Drag 3 d on a 2 d activity. Is calendar drag expected here?', 1063, 'lw', 'completed', { answerId: 'c-p3-1', emoji: { party: 2, thumbs: 3 } }],
  ['p4', 'cpm-qa', 'question', 'Out-of-sequence progress: retained logic vs progress override', 'After the update two activities started before their predecessors finished. Which option keeps the remaining logic the way P6 does?', 2100, 'mh', null, { emoji: { eyes: 4, thumbs: 2 } }],
  ['p5', 'cpm-qa', 'calc', 'ALAP activity pulls a milestone later than the project finish', 'One ALAP activity on a side branch moved past the finish. Bug or float consumption?', 2340, 'jd', 'under_review', { repro: { activities: 11, links: 12, calendars: 1, profile: 'day', engine: 'js', dataDate: '2026-10-15', hash: '3be0 9c11 d402', lines: ['A7  Activity 7  4 d  FS A6  TF 0 d'], engines: { day: 'TF 0 wd', spider: 'TF 0 h', p6: 'TF 0 d' } } }],
  ['p6', 'feature-requests', 'feature', 'Show the calc stamp on printed Gantt pages', 'When we print for the client the page should carry the engine, profile and data date. Mock-up of the footer: https://docs.google.com/spreadsheets/d/1SolvaPrintStampDemo/edit', 3120, 'ps', 'planned', { card: 'PLG-033', emoji: { thumbs: 9, rocket: 3, heart: 1 } }],
  ['p7', 'feature-requests', 'feature', 'Install a Gantt layout straight from a Showcase post', 'Seeing a layout and then rebuilding it by hand takes an hour.', 4380, 'np', 'in_progress', { card: 'COM-006' }],
  ['p8', 'feature-requests', 'feature', 'Priority rule: finish trade packages in sequence', 'Our sub-contractors want their packages closed one by one. Can levelling do that?', 6180, 'rd', 'ready_to_test', { card: 'PLG-031' }],
  ['p9', 'levelling', 'calc', 'Spider RSC gives a different finish than AIRL on the same resources', 'Spider RSC 212 d, AIRL 204 d. Is that the serial scheme vs the search?', 362, 'mh', null, { repro: { activities: 30, links: 41, calendars: 1, profile: 'spider', engine: 'wasm', dataDate: '2026-10-21 08:00', hash: '9a44 0e71 b58c', lines: ['A12  Activity 12  6 d  FS A9'], engines: { day: '204 d (AIRL)', spider: '212 d (RSC)', p6: '—' } } }],
  ['p10', 'bug-reports', 'bug', 'Excel add-in: write back skips rows with merged cells', 'Rows with a merged No column are not matched. Version and log attached from the app.', 560, 'jd', 'in_progress', { card: 'XLG-123', from: 'error' }],
  ['p11', 'extensions-api', 'question', 'sol.changes.transaction inside a cpm.solved handler', 'My window re-solves forever. How do I avoid re-entering?', 1560, 'ak', 'completed', { answerId: 'c-p11-1' }],
  ['p12', 'showcase', 'discussion', 'Marine spread look-ahead layout (install it)', 'Vessel rows, weather windows shaded, critical in red. Attached as an installable layout.', 3420, 'np', null, { attachment: { kind: 'layout', name: 'Marine spread look-ahead', data: LAYOUT } }],
  ['p13', 'showcase', 'discussion', 'Three-week look-ahead board (extension)', 'A window that lists what starts in the next three weeks, by trade. Install it and open it from the palette.', 5000, 'lw', null, { listing: 'acme.lookahead', attachment: { kind: 'solx', name: 'Three-week look-ahead', manifest: LOOKAHEAD, files: LOOKAHEAD_FILES } }],
  ['p14', 'bug-reports', 'bug', 'Hidden by a moderator', 'This post was hidden.', 900, 'dz', 'closed', { hidden: true }],
  ['p15', 'release-notes', 'announcement', 'Release 2026.10: the Community, installable layouts and the calc stamp on exports', 'What shipped this month, from the What\'s new tour.', 1440, 'st', null, {}],
  ['p16', 'p6-xer', 'question', 'Doubled quotes in an XER task name', 'A task name with a quote came in with two quotes. Is that fixed?', 7200, 'dz', 'completed', {}],
];
// [id, post, author, minutes ago, text, extra]
const COMMENTS: Array<[string, string, string, number, string, Record<string, any>]> = [
  ['c1', 'p1', 'st', 112, 'This is expected. An FNLT is a hard late-finish limit on M40, so the backward pass starts from 14 Mar, not from the project finish. The forward pass gets M40 to 20 Mar, which is 4 working days late, and every activity on that path inherits -4 d. P6 gives the same numbers when "Calculate float based on finish date of each project" is off and the constraint is Finish On or Before.', { diff: 'Your pack, my sandbox: hash c41f 9a02 77be, equal. P6 options profile: TF -4 d on A31, A33, A35.', helpful: 9 }],
  ['c2', 'p1', 'np', 80, 'If you want the late dates to stop at the data date, use a soft target instead: put the date on a Finish milestone with no constraint, then read the variance column. The float stays positive and the gap shows as variance.', { helpful: 4 }],
  ['c3', 'p1', 'rd', 58, 'Thanks, that matches. We keep the FNLT because the contract date is fixed, and we report the -4 d as the recovery needed.', { helpful: 1 }],
  ['c-p2-1', 'p2', 'st', 300, 'Spider counts a lag in the link calendar, the day grid in the successor\'s working days. Both are right for their engine; the calc stamp on each says which one you read.', { helpful: 5 }],
  ['c-p2-2', 'p2', 'np', 290, 'Our contract names the P6 option, so we use the P6 profile.', {}],
  ['c-p3-1', 'p3', 'st', 1050, 'Yes. Drag is measured in the project calendar: removing the activity pulls the finish over a weekend, so the drag is 3 d on a 2 d activity.', { helpful: 7 }],
  ['c-p3-2', 'p3', 'lw', 1040, 'Clear, thank you.', {}],
  ['c-p5-1', 'p5', 'st', 2300, 'Looking at the pack now. It reproduces on the day grid.', {}],
  ['c-p6-1', 'p6', 'rd', 3000, 'Yes please, our client asks for it on every issue.', {}],
  ['c-p6-2', 'p6', 'st', 2900, 'Planned under PLG-033: the stamp goes on every export first, then on print.', {}],
  ['c-p7-1', 'p7', 'ak', 4300, 'This would save us a lot of time.', {}],
  ['c-p8-1', 'p8', 'st', 6000, 'Ready to test: switch it on in Inside Track and tell us what you see.', {}],
  ['c-p8-2', 'p8', 'lw', 5900, 'Works on our road demo.', {}],
  ['c-p9-1', 'p9', 'st', 340, 'Spider RSC places one activity at a time by priority; AIRL searches orders. A gap of a few days is normal.', {}],
  ['c-p10-1', 'p10', 'ps', 540, 'Same here with merged headers.', {}],
  ['c-p11-1', 'p11', 'st', 1500, 'Check the event\'s source and skip your own commit, or debounce the handler: hooks never re-enter by design.', { helpful: 3 }],
  ['c-p12-1', 'p12', 'lw', 3300, 'Installed it, nice.', {}],
  ['c-p12-2', 'p12', 'ak', 3200, 'Could you add the tide windows too?', {}],
  ['c-p13-1', 'p13', 'np', 4900, 'Discussion for the store listing lives here.', {}],
];
export const SEED_REPORTS = [{ postId: 'p2', reason: 'Duplicate of an older lag question', by: 'L. Wong', minutes: 200 }];

const iso = (now: number, min: number): string => new Date(now - min * 60000).toISOString();
export function seedComments(now = Date.now()) {
  return COMMENTS.map(([id, postId, who, min, body, x]) => ({ id, postId, parentId: null, author: { ...P[who] }, body, createdAt: iso(now, min), helpful: x.helpful || 0, diff: x.diff || null, staff: !!P[who].staff }));
}
export function seedPosts(now = Date.now()) {
  const cs = seedComments(now);
  return POSTS.map(([id, channel, type, title, body, min, who, status, x]) => {
    const mine = cs.filter(c => c.postId === id), last = mine.reduce((m, c) => Math.max(m, Date.parse(c.createdAt)), now - min * 60000);
    const others = [...new Map(mine.filter(c => c.author.id !== P[who].id).map(c => [c.author.id, c.author])).values()];
    return {
      id, channel, type, title, body, status: status || null, author: { ...P[who] }, participants: others.slice(-1), createdAt: iso(now, min), activityAt: new Date(last).toISOString(),
      replies: mine.length, staffReplied: mine.some(c => c.staff), views: x.views || 10 + mine.length * 7, same: x.same || 0, mineSame: false, emoji: x.emoji || {}, mineEmoji: [] as string[], followers: x.followers || 1 + mine.length,
      following: false, answerId: x.answerId || null, locked: false, hidden: !!x.hidden, repro: x.repro || null, card: x.card || null, attachment: x.attachment || null, listing: x.listing || null,
      from: x.from || null, visibility: 'community',
    };
  });
}
