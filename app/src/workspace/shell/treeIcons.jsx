// The multi-colour launcher icons of the project tree (E-07), one per launcher, in the manner of the project window of a classic scheduling desktop:
// a coloured base shape (bars, people, bricks, coins, boxes, charts ...) plus an optional small badge, so two launchers never share a picture.
// 24 x 24 viewBox; colours are the --ti-* hue variables of .navtree (ws.css, mid-tones that read on light and dark themes), outlines use --text.
import React from 'react';

const B = 'var(--ti-b)', P = 'var(--ti-p)', O = 'var(--ti-o)', G = 'var(--ti-g)', R = 'var(--ti-r)', Y = 'var(--ti-y)', W = 'var(--card)', K = 'var(--text)';
const sk = `stroke="${K}" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"`;
const box = (x, y, w, h, f) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="${f}" ${sk}/>`;
const ln = (d) => `<path d="${d}" fill="none" ${sk}/>`;
const txt = (s, x, y, size, f = K, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" font-family="serif" text-anchor="middle" fill="${f}" ${extra}>${s}</text>`;

// ---- bases
const gantt = (a, b, c) => ln('M2 3v18') + box(4, 4, 10, 4, a) + box(8, 10, 10, 4, b) + box(12, 16, 10, 4, c);
const person = (x, f, s = 1) => `<circle cx="${x}" cy="${7 * s + 1}" r="2.6" fill="${f}" ${sk}/><path d="M${x - 5} 21c0-5 2-7.5 5-7.5s5 2.5 5 7.5z" fill="${f}" ${sk}/>`;
const people = (a, b) => person(8, a) + person(16.5, b);
const bricks = (a) => box(3, 14, 8, 4, a) + box(11, 14, 10, 4, a) + box(6, 9, 10, 4, a) + box(3, 4, 8, 4, a);
const coin = (f) => `<circle cx="12" cy="12" r="9" fill="${f}" ${sk}/>` + txt('$', 12, 16.5, 12);
const cal = (top) => `<rect x="3" y="5" width="18" height="16" rx="2" fill="${W}" ${sk}/><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3H3z" fill="${top}" ${sk}/><path d="M8 3v4M16 3v4M7 14h2M11 14h2M15 14h2M7 18h2M11 18h2" fill="none" ${sk}/>`;
const tree = (a, b) => box(8.5, 2, 7, 5, a) + ln('M12 7v4M5 11h14M5 11v3M19 11v3M12 11v3') + box(2, 14, 6, 5, b) + box(9, 14, 6, 5, b) + box(16, 14, 6, 5, b);
const net = (a, b) => box(2, 9, 5, 6, a) + box(10, 3, 5, 5, b) + box(10, 16, 5, 5, b) + box(18, 9, 5, 6, a) + ln('M7 12l3-6M7 12l3 7M15 6l3 6M15 19l3-7');
const chart = (c) => ln('M3 3v18h18') + `<path d="M5 17l4-6 4 3 6-9" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
const dash = (a, b, c, d) => box(3, 3, 8, 8, a) + box(13, 3, 8, 5, b) + box(13, 10, 8, 11, c) + box(3, 13, 8, 8, d);
const dice = (f) => `<rect x="3" y="3" width="18" height="18" rx="4" fill="${f}" ${sk}/><circle cx="8" cy="8" r="1.7" fill="${W}"/><circle cx="16" cy="8" r="1.7" fill="${W}"/><circle cx="12" cy="12" r="1.7" fill="${W}"/><circle cx="8" cy="16" r="1.7" fill="${W}"/><circle cx="16" cy="16" r="1.7" fill="${W}"/>`;
const funnel = (f) => `<path d="M3 4h18l-7 8.5V20l-4-2v-5.5z" fill="${f}" ${sk}/>`;
const page = (f) => `<path d="M5 2h10l5 5v15H5z" fill="${W}" ${sk}/><path d="M15 2v5h5" fill="${f}" ${sk}/><path d="M8 11h9M8 14.5h9M8 18h6" fill="none" stroke="${f}" stroke-width="1.6" stroke-linecap="round"/>`;
const book = (f) => `<path d="M3 8l9-5 9 5-9 5z" fill="${f}" ${sk}/><path d="M3 8v4l9 5 9-5V8" fill="${f}" ${sk}/><path d="M12 13v4" fill="none" ${sk}/>`;
const table = (f) => `<rect x="2" y="4" width="20" height="16" rx="1" fill="${W}" ${sk}/><path d="M2 4h20v4H2z" fill="${f}" ${sk}/><path d="M2 12h20M2 16h20M9 8v12M15 8v12" fill="none" ${sk}/>`;
const light = () => `<rect x="7" y="2" width="10" height="20" rx="4" fill="${K}"/><circle cx="12" cy="7" r="2.3" fill="${R}"/><circle cx="12" cy="12" r="2.3" fill="${Y}"/><circle cx="12" cy="17" r="2.3" fill="${G}"/>`;
const folder = (f) => `<path d="M2 6h7l2 2.5h11V20H2z" fill="${f}" ${sk}/><path d="M2 11h20" fill="none" ${sk}/>`;
const pie = (a, b) => `<circle cx="12" cy="12" r="9" fill="${a}" ${sk}/><path d="M12 12V3a9 9 0 0 1 8.6 6.3z" fill="${b}" ${sk}/>`;
const bell = (a) => ln('M2 20h20') + `<path d="M2 20C7 20 8 5 12 5s5 15 10 15z" fill="${a}" ${sk}/><path d="M12 5v15" fill="none" ${sk}/>`;
const clockB = `<circle cx="12" cy="12" r="9" fill="${W}" ${sk}/><path d="M12 6.5V12l3.5 2" fill="none" ${sk}/>`;
const undo = `<path d="M9 7L4 12l5 5" fill="none" stroke="${B}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 12h10a6 6 0 0 1 0 8h-3" fill="none" stroke="${B}" stroke-width="2.4" stroke-linecap="round"/>`;
const gauge = (a) => `<path d="M3 17a9 9 0 0 1 18 0z" fill="${a}" ${sk}/><path d="M12 17l4-7" fill="none" ${sk}/><circle cx="12" cy="17" r="1.6" fill="${K}"/>`;
const film = `<rect x="2" y="5" width="20" height="14" rx="1.5" fill="${K}"/><path d="M6 5v14M18 5v14M2 9.5h4M2 14.5h4M18 9.5h4M18 14.5h4" fill="none" stroke="${W}" stroke-width="1"/><rect x="7" y="7" width="10" height="10" fill="${Y}"/>`;
const layoutB = `<rect x="3" y="3" width="18" height="18" rx="1.5" fill="${W}" ${sk}/><path d="M12 3v18M3 12h18M12 7l-2 2h4zM12 17l-2-2h4z" fill="${B}" ${sk}/>`;
const stack = (a, b) => box(2, 3, 13, 9, b) + box(7, 8, 13, 9, a) + `<path d="M10 14l3-3 2 2 3-4" fill="none" stroke="${W}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
const projectB = `<rect x="2" y="3" width="15" height="14" rx="1.5" fill="${W}" ${sk}/><path d="M2 3h15v4H2z" fill="${B}" ${sk}/><path d="M5 12l3-3 3 2 3-4" fill="none" stroke="${R}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="12" y="13" width="9" height="8" rx="1.2" fill="${Y}" ${sk}/><path d="M12 16h9M16.5 13v8" fill="none" ${sk}/>`;
const wrench = `<path d="M14.5 3.5a4.5 4.5 0 0 0-4 6.3L3.5 17l3.5 3.5 7.2-7a4.5 4.5 0 0 0 6.3-4l-2.8 2.8-2.7-.7-.7-2.7z" fill="${O}" ${sk}/>`;
const pause = `<rect x="4" y="4" width="16" height="16" rx="2" fill="${W}" ${sk}/><path d="M9.5 8v8M14.5 8v8" fill="none" stroke="${R}" stroke-width="2.4" stroke-linecap="round"/>`;
const lock = `<rect x="5" y="11" width="14" height="10" rx="2" fill="${Y}" ${sk}/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" ${sk}/>`;
const bulb = `<path d="M12 3a6 6 0 0 0-3.5 10.9V17h7v-3.1A6 6 0 0 0 12 3z" fill="${Y}" ${sk}/><path d="M9.5 20h5M10 22h4" fill="none" ${sk}/>`;
const spark = `<path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z" fill="${P}" ${sk}/>`;
const chat = `<path d="M3 5h18v11H12l-5 4v-4H3z" fill="${B}" ${sk}/><path d="M7 9h10M7 12h6" fill="none" stroke="${W}" stroke-width="1.4" stroke-linecap="round"/>`;
const scale = `<path d="M12 3v18M5 21h14M4 7h16" fill="none" ${sk}/><path d="M4 7l-2.5 6a3 3 0 0 0 5 0zM20 7l-2.5 6a3 3 0 0 0 5 0z" fill="${Y}" ${sk}/>`;
const play = `<circle cx="12" cy="12" r="9" fill="${G}" ${sk}/><path d="M10 7.5l6 4.5-6 4.5z" fill="${W}"/>`;
const check = `<rect x="3" y="3" width="18" height="18" rx="3" fill="${G}" ${sk}/><path d="M7 12.5l3.5 3.5L17 8.5" fill="none" stroke="${W}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
const shield = `<path d="M12 2l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V5z" fill="${B}" ${sk}/><path d="M8.5 12l2.5 2.5 4.5-5" fill="none" stroke="${W}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
const magnify = `<rect x="3" y="3" width="13" height="13" rx="1.5" fill="${W}" ${sk}/><path d="M6 12l2.5-3 2 2 3-4" fill="none" stroke="${R}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16" cy="16" r="4" fill="${W}" ${sk}/><path d="M19 19l3 3" fill="none" stroke="${K}" stroke-width="2" stroke-linecap="round"/>`;

// ---- badges (bottom-right corner, drawn in a 10 x 10 box at 13,13)
const badge = (inner) => `<g transform="translate(13 13)"><circle cx="5" cy="5" r="5" fill="${W}" ${sk}/>${inner}</g>`;
const plus = (c) => badge(`<path d="M5 2.2v5.6M2.2 5h5.6" fill="none" stroke="${c}" stroke-width="1.7" stroke-linecap="round"/>`);
const bClock = badge(`<path d="M5 2.5V5l2 1.2" fill="none" ${sk}/>`);
const bCoin = badge(txt('$', 5, 7.5, 7.5, G));
const bQ = badge(txt('?', 5, 7.5, 8, R));
const bArrow = badge(`<path d="M2 5h6M5.5 2.5L8 5 5.5 7.5" fill="none" stroke="${B}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`);
const bStar = badge(`<path d="M5 1.8l1 2.2 2.3.3-1.7 1.6.4 2.3L5 7l-2 1.2.4-2.3L1.7 4.3 4 4z" fill="${Y}" stroke="${K}" stroke-width=".5"/>`);
const bCheck = badge(`<path d="M2.5 5.2l1.8 1.8L7.6 3.4" fill="none" stroke="${G}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`);
const bBang = badge(txt('!', 5, 7.8, 8.5, R));
const bPct = badge(txt('%', 5, 7.3, 7, B));
const bPlay = badge(`<path d="M3.5 2.8L7.5 5l-4 2.2z" fill="${G}"/>`);

const ICONS = {
  // diagrams
  gantt: gantt(B, G, R), rgantt: gantt(B, B, B) + plus(G), mgantt: gantt(O, O, O), wbs: tree(B, B), obs: tree(P, B) + bArrow, network: net(R, B),
  tl: ln('M3 3v18h18') + `<path d="M5 18L19 5M5 12l10-7M9 20l11-8" fill="none" stroke="${R}" stroke-width="1.6" stroke-linecap="round"/><path d="M5 20l14-9" fill="none" stroke="${B}" stroke-width="1.6" stroke-linecap="round"/>`,
  map: `<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="${G}" ${sk}/><path d="M9 4v14M15 6v14" fill="none" ${sk}/>`, dash: dash(B, Y, G, O),
  // activities and links
  data: bricks(O) + bArrow, links: gantt(R, W, G) + `<path d="M7 8v6M13 14v2" fill="none" ${sk}/>`, interrupt: pause,
  // resources
  res: people(B, R), skills: people(B, R) + bQ, rcentres: `<circle cx="12" cy="12" r="10" fill="${Y}" ${sk}/><circle cx="12" cy="9" r="2.4" fill="${B}" ${sk}/><path d="M7.5 18c0-3.5 2-5 4.5-5s4.5 1.5 4.5 5z" fill="${B}" ${sk}/>`,
  rperiods: people(B, R) + bClock, overtime: pie(G, R), rprod: people(G, B) + bPct, crews: people(O, B) + plus(G), teams: people(P, G) + bStar, rload: ln('M2 21h20') + box(3, 12, 4, 9, B) + box(9, 5, 4, 16, R) + box(15, 9, 4, 12, B),
  // cost
  timecost: coin(Y), ccomp: table(Y) + bCoin, ccent: coin(O) + bStar, cper: cal(G) + bCoin, fund: coin(G) + plus(B),
  // materials, assignments, calendars
  mat: bricks(O) + `<path d="M15 2h6v5l-3 2-3-2z" fill="${K}"/>`, assign: people(B, R) + bArrow, cal: cal(R),
  // performance
  pinput: table(R) + bCheck, parch: table(B) + bClock, pmat: bricks(O) + bCoin, eva: gauge(G) + bPct,
  // filters, formulas, scripts
  filters: funnel(R), formulas: `<text x="12" y="18" font-size="17" font-style="italic" font-weight="700" font-family="serif" text-anchor="middle" fill="${K}">fx</text>`, scripts: film, execs: film + bPlay,
  // templates
  rtempl: page(B), reports: page(P) + bStar, genrep: page(G) + bCoin,
  // risk
  risk: dice(K), mc: bell(R), succ: gauge(Y) + bPct, rresults: table(R) + bBang, trend: chart(O), switch: `<path d="M4 6h8M4 6l3-3M4 6l3 3M20 18h-8M20 18l-3-3M20 18l-3 3" fill="none" stroke="${P}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  // other
  layouts: layoutB, logbook: book(G) + bClock, undo, signals: light(), markers: `<rect x="3" y="3" width="18" height="18" rx="1.5" fill="${B}" ${sk}/><rect x="9" y="9" width="6" height="6" fill="${Y}"/>`, books: book(P), variance: chart(R) + bArrow,
  // structures
  struct: folder(Y) + `<path d="M7 14h5M9.5 14v4M7 18h5" fill="none" ${sk}/>`,
  // portfolio launchers
  pf_pbs: tree(B, B), pf_gantt: gantt(B, G, R), pf_links: gantt(R, W, G), pf_dash: dash(B, Y, G, O),
  // the rest of the app's screens (more tools)
  home: `<path d="M3 11 12 3l9 8v10H3z" fill="${B}" ${sk}/>` + box(9.5, 14, 5, 7, W), projects: projectB, sim: play, assurance: check, forensics: magnify, drag: gauge(R) + bArrow, valid: shield, agent: chat, models: bulb, how: `<circle cx="12" cy="12" r="9" fill="${B}" ${sk}/>` + txt('?', 12, 17, 13, W), planlab: spark, benchmark: gauge(B) + bArrow, contract: book(O) + bPct, addins: `<path d="M4 4h7v7H4zM13 13h7v7h-7zM4 13h7v7H4z" fill="${B}" ${sk}/><path d="M16.5 3.5v7M13 7h7" fill="none" ${sk}/>`, tutorials: `<rect x="3" y="5" width="18" height="14" rx="2" fill="${B}" ${sk}/><path d="M10 9l5 3-5 3z" fill="${W}"/>`, community: `<circle cx="8" cy="9" r="3" fill="${G}" ${sk}/><circle cx="16" cy="9" r="3" fill="${B}" ${sk}/><path d="M3 20c0-3 2.5-5 5-5s5 2 5 5M11 20c0-3 2.5-5 5-5s5 2 5 5" fill="none" ${sk}/>`, teamchat: `<path d="M2 3h13v9H8l-3 3v-3H2z" fill="${P}" ${sk}/><circle cx="6" cy="7.5" r="1.2" fill="${W}"/><circle cx="10" cy="7.5" r="1.2" fill="${W}"/>` + person(19, G, 0.72), portfolio: stack(B, G), pexp: stack(B, G) + bCoin, compare: scale, sliders: wrench, lock,
  // tree rows
  project: projectB, folder: folder(Y), document: book(P), failed: `<circle cx="12" cy="12" r="9" fill="${R}" ${sk}/><path d="M8 8l8 8M16 8l-8 8" fill="none" stroke="${W}" stroke-width="2" stroke-linecap="round"/>`,
  // the generic table of a launcher without a picture of its own
  table: table(Y),
  // community channels
  bug: `<path d="M7 9h10v6a5 5 0 0 1-10 0z" fill="${R}" ${sk}/><circle cx="12" cy="6.5" r="3" fill="${K}"/>` + ln('M12 9v11M7 12H3M21 12h-4M7 17H4M20 17h-3M9 4L7 2M15 4l2-2'),
  cube: `<path d="M12 2l9 5-9 5-9-5z" fill="${O}" ${sk}/><path d="M3 7v10l9 5V12z" fill="${Y}" ${sk}/><path d="M21 7v10l-9 5V12z" fill="${B}" ${sk}/>`,
};

/** <TI n="gantt" s={22} /> : the coloured picture of a launcher or tree row; an unknown name draws the generic table */
export function TI({ n, s = 20 }) {
  return <svg className="ti" width={s} height={s} viewBox="0 0 24 24" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: ICONS[n] || ICONS.table }} />;
}
export const ICON_NAMES = Object.keys(ICONS);
