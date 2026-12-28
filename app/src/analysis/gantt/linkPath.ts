// Link arrow routing (SPG-13 / F49 task 2). Two styles, saved per layout as `linkStyle`:
//  'spider' (default): FS/FF leave the predecessor's right edge, SS/SF its lower-left; the arrow lands on the
//                      successor's top (or bottom, when it sits above) edge.
//  'p6': elbow arrows from the predecessor's end/start into the successor's start/end.
// Inputs are pixel geometry: pred {S,F,y} and succ {S,F,y} with y = row mid, rowH, barH; `shift` = lag offset px.

export type LinkRouteStyle = 'spider' | 'p6' | string;
export type LinkType = 'FS' | 'SS' | 'FF' | 'SF' | string;

export interface LinkBarGeom {
  S: number;
  F: number;
  y: number;
}

export interface LinkPathOptions {
  rowH: number;
  barH?: number;
  shift?: number;
}

const f = (n: number): string => n.toFixed(1);

export function linkPath(style: LinkRouteStyle, type: LinkType | undefined, pr: LinkBarGeom, su: LinkBarGeom, { rowH, barH = rowH - 12, shift = 0 }: LinkPathOptions = { rowH: 24 }): string {
  const ty = type || 'FS';
  return style === 'p6' ? p6Path(ty, pr, su, rowH, shift) : spiderPath(ty, pr, su, rowH, barH, shift);
}

function spiderPath(ty: string, pr: LinkBarGeom, su: LinkBarGeom, rowH: number, barH: number, shift: number): string {
  const down = su.y >= pr.y, half = barH / 2;
  const lowerLeft = ty === 'SS' || ty === 'SF';
  const x1 = (lowerLeft ? pr.S : pr.F) + shift;
  const y1 = lowerLeft ? pr.y + half : pr.y; // SS/SF: from the lower edge at the bar's left; FS/FF: right edge mid
  const x2 = (ty === 'FF' || ty === 'SF') ? su.F : su.S;
  const y2 = down ? su.y - half : su.y + half; // lands on the top edge (bottom when the successor is above)
  const stub = lowerLeft ? x1 - 5 : x1 + 5;
  const p = ['M' + f(x1) + ',' + f(y1)];
  if (lowerLeft) p.push('L' + f(x1) + ',' + f(pr.y + rowH / 2 - 1), 'L' + f(stub) + ',' + f(pr.y + rowH / 2 - 1), 'L' + f(stub) + ',' + f(down ? y2 - 3 : y2 + 3));
  else p.push('L' + f(stub) + ',' + f(y1), 'L' + f(stub) + ',' + f(down ? y2 - 3 : y2 + 3));
  p.push('L' + f(x2) + ',' + f(down ? y2 - 3 : y2 + 3), 'L' + f(x2) + ',' + f(y2));
  return p.join(' ');
}

function p6Path(ty: string, pr: LinkBarGeom, su: LinkBarGeom, rowH: number, shift: number): string {
  const y1 = pr.y, y2 = su.y;
  const ymid = y1 < y2 ? y1 + rowH / 2 : y1 - rowH / 2;
  const x1 = (ty === 'FS' || ty === 'FF' ? pr.F : pr.S) + shift;
  const intoLeft = ty === 'FS' || ty === 'SS';
  const x2 = intoLeft ? su.S : su.F;
  if (intoLeft) {
    const stub = ty === 'SS' ? x1 - 5 : x1 + 5;
    if (x2 - 2 >= stub) return 'M' + f(x1) + ',' + f(y1) + ' L' + f(stub) + ',' + f(y1) + ' L' + f(stub) + ',' + f(y2) + ' L' + f(x2) + ',' + f(y2);
    return 'M' + f(x1) + ',' + f(y1) + ' L' + f(stub) + ',' + f(y1) + ' L' + f(stub) + ',' + f(ymid) + ' L' + f(x2 - 6) + ',' + f(ymid) + ' L' + f(x2 - 6) + ',' + f(y2) + ' L' + f(x2) + ',' + f(y2);
  }
  const ext = Math.max(x1 + 3, x2) + 7;
  return 'M' + f(x1) + ',' + f(y1) + ' L' + f(x1 + 3) + ',' + f(y1) + ' L' + f(x1 + 3) + ',' + f(ymid) + ' L' + f(ext) + ',' + f(ymid) + ' L' + f(ext) + ',' + f(y2) + ' L' + f(x2) + ',' + f(y2);
}
