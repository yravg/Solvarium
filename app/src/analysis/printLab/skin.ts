import { ganttThemeOf, GANTT_THEME_PRESETS } from '../../workspace/logic/ganttPanes.js';

export interface ScheduleSkin {
  id: string;
  skin: 'modern' | 'classic';
  paper: string;
  ink: string;
  header: string;
  headInk: string;
  band: string;
  minor: string;
  grid: string;
  edge: string;
  stripe: string;
  normal: string;
  critical: string;
  actual: string;
  baseline: string;
  milestone: string;
  link: string;
  accent: string;
  barInk: string;
  radius: number;
}

export const paletteChoices: Array<[string, string]> = GANTT_THEME_PRESETS.map(({ id, label }) => [id, label]);
const tableColors: Record<string, [string, string, string, string]> = {
 "p6-default": ["#E2E7EF", "#172033", "#C8CED8", "#9AA5B4"],
 "print-hc": ["#E5E7EB", "#111111", "#6B7280", "#4B5563"],
 "ocean": ["#DCEAF7", "#0B2545", "#BDD4EA", "#8FB2D4"],
 "sand": ["#EFE6D5", "#3B2A1A", "#D8CBB8", "#B7A58A"],
 "dark-slate": ["#1E293B", "#F1F5F9", "#334155", "#475569"]
};
const mix = (a: string, b: string, t: number): string => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
export function scheduleSkin(theme?: string, skin?: string): ScheduleSkin {
  const { id, paper, ink, palette: p, line: l } = ganttThemeOf(theme) as {
    id: string;
    paper: string;
    ink: string;
    palette: { normal: string; critical: string; actual: string; baseline: string; group: string };
    line: { weekend: string; link: string; dataDate: string };
  };
  const modern = skin === 'modern', dark = id === 'dark-slate';
  const [header, headInk, grid, edge] = tableColors[id];
  const band = mix(header, l.dataDate, .17);
  return { id, skin: modern ? 'modern' : 'classic', paper, ink, header, headInk, band,
    minor: l.weekend, grid, edge,
    stripe: modern ? mix(paper, l.weekend, .42) : paper, normal: p.normal, critical: p.critical, actual: p.actual,
    baseline: p.baseline, milestone: p.group, link: l.link, accent: l.dataDate, barInk: dark ? paper : '#FFFFFF', radius: modern ? .95 : 0 };
}
export function scenarioSkinCss(theme?: string, skin?: string): string {
  const s = scheduleSkin(theme, skin);
  return `.sheet .sgp{background:${s.paper};color:${s.ink}}.sheet .sgp .sgp-head,.sheet .brief th{background:${s.header};color:${s.headInk}}
  .sheet .sgp .sgp-plot .sgp-row:nth-child(odd){background:${s.stripe}}.sheet .sgp .sgp-row,.sheet .sgp .sgp-chart,.sheet .sgp .sgp-grid i{border-color:${s.grid}}
  .sheet .sgp .sgp-alt{color:${s.normal}}.sheet .sgp .sgp-base .sgp-bar{background:${s.minor}}.sheet .sgp .sgp-alt .sgp-bar{background:${s.normal}}
  .sheet .sgp .sgp-bar{border-radius:${s.radius}mm}.sheet .sgp .sgp-dates b{color:${s.critical}}.sheet .sgp .sgp-head b{color:${s.headInk}}
  .sheet .brief table{background:${s.paper};color:${s.ink}}.sheet .brief tbody tr:nth-child(even){background:${s.stripe}}.sheet .brief td{border-color:${s.grid}}`;
}
