import React from 'react';

const colors=['var(--gt-tl-act)','var(--accent)','var(--warn)','var(--gt-tl-crit)','var(--ok)','var(--gt-link)'];
export function seriesColor(pane:any,enabled:boolean){
  if(!enabled)return (color:string)=>color;
  const palette=new Map<string,string>();
  for(const {color} of pane.legend || [])if(!palette.has(color))palette.set(color,colors[palette.size%colors.length]);
  return (color:string)=>palette.get(color) || (/^#f00$|^#ff0000$/i.test(color)?'var(--bad)':colors[0]);
}

export function SavedPresentation(){
  return <style>{`
  .app-root:has(.spbar[data-viewer]) [data-saved-presentation="sdpm"] [data-testid="gantt-pane-strip"] {padding-block:4px!important}
  [data-saved-presentation="tokens"] {
    --saved-row: var(--schedule-row,var(--surface));
    --saved-group: var(--accent-soft);
    --saved-grid: var(--gt-grid-line,var(--line));
    --saved-bar: var(--gt-tl-act);
    --saved-header: var(--card);
    & :is([data-gt-table],[data-gt-chart],[data-testid="gantt-scale"],[data-testid="saved-pane-stack"]) {
      &, & * {border-color:var(--line-2)!important;box-shadow:none!important;font-family:inherit!important}
    }
    & [data-gt-table], & [data-gt-table] [data-testid^="gt-cell-"] {color:var(--text)!important;background:var(--saved-row)!important}
    & [data-saved-group] [data-gt-table], & [data-saved-group] [data-testid^="gt-cell-"] {background:var(--saved-group)!important;color:var(--accent-ink)!important}
    & [data-gt-table] button {color:inherit!important}
    & [data-gt-table] > span[aria-hidden], & [data-gt-table] [data-colkey], & [data-gt-table]:has([data-colkey]), & [data-testid="gantt-scale"] > div, & [data-testid="saved-divider-face"], & [data-saved-scroll] {
      background:var(--saved-header)!important;color:var(--text)!important;box-shadow:none!important
    }
    & [data-testid="gantt-scale"] > [data-nonwork] {background:var(--gt-weekend)!important}
    & [data-testid="gantt-scroll"], & [data-testid="saved-pane-stack"], & [data-saved-panel], & [data-saved-panel] > div:not([role="separator"]) {
      color:var(--text)!important;background:var(--surface)!important;border-color:var(--line-2)!important
    }
    & [data-testid="gantt-chart-bg"] {background:var(--surface)!important}
    & [data-testid="gantt-chart-bg"] > div:not([data-testid]) {background:var(--saved-grid)!important}
    & [data-testid="saved-project-bound"] {border-color:var(--gt-dd-line)!important}
    & [data-testid="saved-calendar-band"] {background:var(--gt-weekend)!important}
    & [data-gt-chart] {background:transparent!important;border-bottom:1px solid var(--saved-grid)!important;color:var(--text)!important}
    & [data-gt-chart] > :is(.gt-bar,[data-saved-bar]) {background:var(--saved-bar)!important;border-color:var(--gt-link)!important}
    & [data-gt-chart] > [data-saved-critical] {background:var(--gt-tl-crit)!important}
    & [data-saved-object] [data-testid="saved-object-label"] {color:var(--text)!important}
    & [data-saved-object] :is([data-testid="rx-seg"],[data-testid="saved-resource-span"]) {background:var(--saved-bar)!important;border-color:var(--gt-link)!important}
    & [data-saved-object] [data-testid="saved-comparison-bar"], & [data-gt-chart] > :is([data-testid="saved-comparison-bar"],[data-testid^="saved-original-"]) {background:var(--warn)!important;border-color:var(--warn-ink)!important}
    & [data-saved-group] [data-gt-chart] > :is(span,div):not([data-testid]) {background:var(--gt-link)!important}
    & [data-testid="saved-group-label"] {color:var(--text)!important;background:var(--surface)!important}
    & [data-testid^="gantt-panel-legend-item-"] {max-width:100%!important}
    & [data-testid^="gantt-panel-legend-item-"] > span[title] {white-space:normal!important;overflow-wrap:anywhere}
    & [data-gt-chart] > div {color:var(--text)!important}
    & [data-soft] {stroke:var(--gt-link)!important}
    & #garrSaved path {fill:var(--gt-link)!important}
    & [data-saved-panel] :is(div,span) {color:var(--text)!important}
    & [data-saved-panel] [aria-hidden="true"]:first-child:not(svg,span) {background:var(--saved-header)!important}
    & [data-saved-panel] line, & [data-testid="saved-period-value"] path {stroke:var(--saved-grid)}
    & [data-testid="saved-period-value"] rect {fill:var(--saved-header)}
    & [data-testid="saved-period-value"] text {fill:var(--text)}
    & [data-testid="saved-panel-calendar-band"] {fill:var(--gt-weekend);stroke:var(--line)}
    & [data-testid="saved-capacity-line"] {stroke:var(--bad)}
    & [data-testid="saved-panel-bound"] {stroke:var(--gt-dd-line)}
    & [data-saved-scroll] > div::-webkit-scrollbar-track{background:var(--track)}
    & [data-saved-scroll] > div::-webkit-scrollbar-thumb{background:var(--muted);border-color:var(--track)}
  }
  .app-root:has([data-saved-presentation="tokens"]) .ws-status{background:var(--card);color:var(--text);border-color:var(--line)}
  `}</style>
}
