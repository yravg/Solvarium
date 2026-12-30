import type { KeyboardEvent, MouseEvent } from 'react';
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { strFromU8, zipSync } from 'fflate';
import { safeUnzip } from '../../io/safeZip.ts';
import { applyTint, idxToCol, listSheets, parseSharedStrings, parseSheet, readGanttWorkbook, unxml } from '../../io/xlsxGantt.js';
import { getLocale } from '../../i18n/index.js';
import './sheetcanvas.css';

import { en, id } from './sheetLabels.ts';

interface BorderEdge {
  width: number;
  dash: number[];
  fg: string;
  double: boolean;
}

interface CellFill {
  pattern: string;
  fg: string | null;
  bg: string | null;
}

interface CellStyle {
  font: string;
  size: number;
  fg: string;
  strike: boolean;
  under: boolean;
  fill: CellFill | null | undefined;
  edges: Array<BorderEdge | null> | undefined;
  fmt: string;
  h: string;
  v: string;
  indent: number;
  wrap: boolean;
  shrink: boolean;
  stack: boolean;
  angle: number;
}

interface MergeRange {
  r1: number;
  r2: number;
  c1: number;
  c2: number;
  across?: boolean;
}

interface SheetCell {
  v?: unknown;
  s?: number;
}

interface SheetPicture {
  name: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  blob: Blob;
}

interface SheetBar {
  row: number;
  col: number;
  colEnd: number;
  label?: string;
  start: string;
  end?: string;
  track?: string;
}

interface SheetModel {
  x: Float64Array;
  y: Float64Array;
  nc: number;
  nr: number;
  cell: (r: number, c: number) => SheetCell | undefined;
  xf: (r: number, c: number) => CellStyle;
  start: { col: number; row: number } | null;
  compact: boolean;
  ranges: Map<number, MergeRange[]>;
  bars: SheetBar[];
  dates: string[];
  header: { row: number; startCol: number; colOfDate: Record<string, number>; startDate?: string; endDate?: string };
  left: number;
  top: number;
  images: SheetPicture[];
  offset: number;
  w: number;
  h: number;
  scale: number;
  grid: boolean;
}

interface ViewportMetrics {
  w: number;
  h: number;
  fx: number;
  fy: number;
  sx: number;
  sy: number;
}

const glyph = { minus: '−', plus: '+' };
const cap = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const on = (s: string): boolean => s === '1' || s === 'true';
const attr = (s: string | undefined, key: string, d = ''): string => unxml(s?.match(new RegExp(`(?:^|\\s)${key}="([^"]*)"`))?.[1] ?? d) as string;
const tags = (s: string | undefined, key: string): string[] => Array.from((s || '').matchAll(new RegExp(`<(?:(?:[\\w-]+):)?${key}\\b[^>]*?(?:/>|>[\\s\\S]*?</(?:[\\w-]+:)?${key}>)`, 'g')), m => m[0]);
const tag = (s: string | undefined, key: string): string => tags(s, key)[0] || '';
const flag = (s: string, key: string): boolean => { const t = tag(s, key); return !!t && on(attr(t, 'val', '1')); };
const xmlOf = (b: Uint8Array | undefined): string => (b ? strFromU8(b) : '');
const slots = 'lt1 dk1 lt2 dk2 accent1 accent2 accent3 accent4 accent5 accent6 hlink folHlink'.split(' ');
const indexed = ('000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF ' +
  '800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF ' +
  '000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 ' +
  '3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333').split(' ');
const paper = '#' + indexed[1], ink = '#' + indexed[0];
const builtin: Record<string, string> = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'm/d/yy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yy h:mm' };

function styles(xml: string, theme: string): CellStyle[] {
  const scheme = tag(theme, 'clrScheme');
  const colors = slots.map((slot, i) => {
    const node = tag(scheme, slot);
    return attr(node, 'lastClr') || attr(node, 'val') || (i === 0 ? indexed[1] : i === 1 ? indexed[0] : null);
  });
  const palette = tags(tag(xml, 'indexedColors'), 'rgbColor').map(t => attr(t, 'rgb'));
  function color(node: string): string;
  function color(node: string, fallback: null): string | null;
  function color(node: string, fallback: string | null = ink): string | null {
    const i = +attr(node, 'indexed', '-1');
    const hex = (attr(node, 'rgb') || colors[+attr(node, 'theme', '-1')] || palette[i] || indexed[i] || '').slice(-6);
    return /^[\da-f]{6}$/i.test(hex) ? '#' + applyTint(hex, cap(+attr(node, 'tint') || 0, -1, 1)) : fallback;
  }
  const fonts = tags(tag(xml, 'fonts'), 'font').map(f => {
    const size = cap(+attr(tag(f, 'sz'), 'val') || 11, 1, 409) * 4 / 3;
    const family = attr(tag(f, 'name'), 'val', 'Calibri').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 80);
    const font = `${flag(f, 'i') ? 'italic ' : ''}${flag(f, 'b') ? 'bold ' : ''}${size}px "${family}", Calibri, Arial, sans-serif`;
    return { font, size, fg: color(tag(f, 'color')), strike: flag(f, 'strike'), under: !!tag(f, 'u') };
  });
  const fills: Array<CellFill | null> = tags(tag(xml, 'fills'), 'fill').map(f => {
    const pattern = attr(f, 'patternType');
    if (!pattern || pattern === 'none') return null;
    return { pattern, fg: color(tag(f, 'fgColor'), null), bg: color(tag(f, 'bgColor'), null) };
  });
  const borders = tags(tag(xml, 'borders'), 'border').map(b => ['left', 'top', 'right', 'bottom'].map((name): BorderEdge | null => {
    const edge = tag(b, name), kind = attr(edge, 'style');
    if (!kind || kind === 'none') return null;
    const width = /thick|double/.test(kind) ? 3 : /medium/.test(kind) ? 2 : kind === 'hair' ? .5 : 1;
    const dash = /dotted|hair/.test(kind) ? [1, 2] : /dashDotDot/i.test(kind) ? [5, 2, 1, 2, 1, 2] : /dashDot/i.test(kind) ? [5, 2, 1, 2] : /dash/i.test(kind) ? [5, 3] : [];
    return { width, dash, fg: color(tag(edge, 'color')), double: kind === 'double' };
  }));
  const formats: Record<string, string> = { ...builtin };
  for (const f of tags(tag(xml, 'numFmts'), 'numFmt')) formats[attr(f, 'numFmtId')] = attr(f, 'formatCode');
  return tags(tag(xml, 'cellXfs'), 'xf').map(x => {
    const a = tag(x, 'alignment'), rotation = +attr(a, 'textRotation');
    return {
      ...(fonts[+attr(x, 'fontId')] || fonts[0]),
      fill: fills[+attr(x, 'fillId')],
      edges: borders[+attr(x, 'borderId')],
      fmt: formats[+attr(x, 'numFmtId')] || '',
      h: attr(a, 'horizontal'),
      v: attr(a, 'vertical'),
      indent: +attr(a, 'indent') || 0,
      wrap: on(attr(a, 'wrapText')),
      shrink: on(attr(a, 'shrinkToFit')),
      stack: rotation === 255,
      angle: rotation === 255 ? 0 : rotation > 90 ? rotation - 90 : -rotation,
    };
  });
}

const months = 'January February March April May June July August September October November December'.split(' ');
const weekdays = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
const two = (n: number): string => String(n).padStart(2, '0');

function format(v: unknown, fmt: string, offset: number): string {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v !== 'number' || !fmt || !Number.isFinite(v)) return String(v);
  const part = fmt.split(';'), section = part[v === 0 ? 2 : v < 0 ? 1 : 0] ?? part[0];
  const pattern = section.replace(/\[[^\]]*\]|_.|\*./g, '');
  if (!pattern) return '';
  if (/[ydhs]|m{1,5}/i.test(pattern.replace(/"[^"]*"|\\./g, '')) && v >= 0 && v < 2958466) {
    const date = new Date(Math.round((v + offset - 25569) * 86400) * 1000), year = date.getUTCFullYear(), m = date.getUTCMonth(), d = date.getUTCDate(), h = date.getUTCHours();
    const words: Record<string, string | number> = {
      yyyy: year, yy: two(year % 100), mmmmm: months[m][0], mmmm: months[m], mmm: months[m].slice(0, 3), mm: two(m + 1), m: m + 1,
      dddd: weekdays[date.getUTCDay()], ddd: weekdays[date.getUTCDay()].slice(0, 3), dd: two(d), d, ss: two(date.getUTCSeconds()), s: date.getUTCSeconds(), 'am/pm': h < 12 ? 'AM' : 'PM',
    };
    const hour = /am\/pm/i.test(pattern) ? h % 12 || 12 : h;
    words.h = hour; words.hh = two(hour);
    return pattern.replace(/"[^"]*"|\\.|am\/pm|y+|m+|d+|h+|s+/gi, (t, i) => {
      if (t[0] === '"') return t.slice(1, -1);
      if (t[0] === '\\') return t[1];
      if (/^mm?$/i.test(t) && (/h[^ymd]*$/i.test(pattern.slice(0, i)) || /^:s/i.test(pattern.slice(i + t.length)))) return t.length === 2 ? two(date.getUTCMinutes()) : String(date.getUTCMinutes());
      return String(words[t.toLowerCase()] ?? t);
    });
  }
  const places = pattern.match(/[#,0]+(?:\.[#0]+)?/);
  if (!places) return pattern.includes('"') ? pattern.replaceAll('"', '') : String(v);
  const [whole, frac = ''] = places[0].split('.');
  const num = (part.length > 1 ? Math.abs(v) : v) * (pattern.includes('%') ? 100 : 1);
  const text = num.toLocaleString('en-US', { useGrouping: whole.includes(','), minimumIntegerDigits: cap(whole.replace(/[^0]/g, '').length, 1, 21), minimumFractionDigits: Math.min(20, frac.replace(/#/g, '').length), maximumFractionDigits: Math.min(20, frac.length) });
  return pattern.replace(places[0], text).replace(/["\\]/g, '');
}

function relationship(parts: Record<string, Uint8Array>, base: string, key: string, folder: string): string | null {
  const file = base.split('/').at(-1) || '', dir = base.slice(0, -file.length);
  const rel = tags(xmlOf(parts[dir + '_rels/' + file + '.rels']), 'Relationship').find(r => attr(r, 'Id') === key);
  if (!key || !rel || attr(rel, 'TargetMode').toLowerCase() === 'external') return null;
  const target = attr(rel, 'Target'), path = target.startsWith('/') ? [] : dir.split('/').filter(Boolean);
  if (/[:?#\\]/.test(target)) return null;
  for (const bit of target.split('/')) {
    if (bit === '..') { if (!path.length) return null; path.pop(); }
    else if (bit && bit !== '.') path.push(bit);
  }
  return path.length === 3 && path[0] === 'xl' && path[1] === folder ? path.join('/') : null;
}

function imageInfo(b: Uint8Array | undefined): [string, number, number] | null {
  if (!b || b.length < 24) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(0) === 0x89504e47 && dv.getUint32(4) === 0x0d0a1a0a && dv.getUint32(12) === 0x49484452) return ['image/png', dv.getUint32(16), dv.getUint32(20)];
  if (dv.getUint16(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < b.length && b[i] === 255;) {
    if ([192, 193, 194].includes(b[i + 1])) return ['image/jpeg', dv.getUint16(i + 7), dv.getUint16(i + 5)];
    const len = dv.getUint16(i + 2); if (len < 2) break; i += len + 2;
  }
  return null;
}

function pictures(bytes: Uint8Array, sheetPath: string, source: string, x: Float64Array, y: Float64Array): SheetPicture[] {
  const key = attr(tag(source, 'drawing'), 'r:id');
  if (!key) return [];
  const parts = safeUnzip(bytes, { maxMB: 14, filter: (f: { name: string; originalSize: number }) => /^xl\/(?:worksheets\/_rels\/[^/]+\.rels|drawings\/(?:[^/]+\.xml|_rels\/[^/]+\.rels))$/.test(f.name) && f.originalSize < 4000000 }) as Record<string, Uint8Array>;
  const path = relationship(parts, sheetPath, key, 'drawings');
  if (!path) return [];
  const doc = xmlOf(parts[path]), pending: Array<{ name: string; left: number; top: number; right: number; bottom: number }> = [], wanted = new Set<string>();
  const num = (a: string, k: string) => +(tag(a, k).match(/>(-?\d+)</)?.[1] || 0);
  const position = (a: string): [number, number] => [(x[num(a, 'col') + 1] ?? NaN) + num(a, 'colOff') / 9525, (y[num(a, 'row') + 1] ?? NaN) + num(a, 'rowOff') / 9525];
  for (const a of tags(doc, '(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)')) {
    if (pending.length >= 24) break;
    const pic = tag(a, 'pic'), name = relationship(parts, path, attr(tag(pic, 'blip'), 'r:embed'), 'media');
    if (!name || !/\.(png|jpe?g)$/i.test(name) || on(attr(tag(pic, 'cNvPr'), 'hidden'))) continue;
    const from = tag(a, 'from'), pos = tag(a, 'pos'), to = tag(a, 'to'), ext = tag(a, 'ext');
    const [left, top] = from ? position(from) : [+attr(pos, 'x') / 9525, +attr(pos, 'y') / 9525];
    const [right, bottom] = to ? position(to) : [left + (+attr(ext, 'cx') / 9525), top + (+attr(ext, 'cy') / 9525)];
    if (!(right > left && bottom > top && right - left < 16000 && bottom - top < 16000)) continue;
    wanted.add(name); pending.push({ name, left, top, right, bottom });
  }
  if (!pending.length) return [];
  const media = safeUnzip(bytes, { maxMB: 22, filter: (f: { name: string; originalSize: number }) => wanted.has(f.name) && f.originalSize <= 6000000 }) as Record<string, Uint8Array>;
  let pixels = 0;
  return pending.flatMap(p => {
    const data = media[p.name], info = imageInfo(data);
    if (!info) return [];
    const [type, w, h] = info;
    if (!w || !h || w > 8192 || h > 8192 || w * h > 12000000 || pixels + w * h > 24000000) return [];
    pixels += w * h;
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    return [{ ...p, blob: new Blob([copy], { type }) }];
  });
}

function model(bytes: Uint8Array, sheet: string, compact: boolean): SheetModel | null {
  const pkg = safeUnzip(bytes, { maxMB: 42, filter: (f: { name: string }) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|theme\/theme1\.xml)$/.test(f.name) }) as Record<string, Uint8Array>;
  const path = (listSheets(pkg) as Array<{ name: string; path: string }>).find(s => s.name === sheet)?.path;
  if (!path || !/^xl\/worksheets\/[^/]+\.xml$/.test(path)) return null;
  const raw = (safeUnzip(bytes, { maxMB: 48, filter: (f: { name: string }) => f.name === path }) as Record<string, Uint8Array>)[path], source = xmlOf(raw);
  const { rows, merges, rowAttrs } = parseSheet(source, parseSharedStrings(xmlOf(pkg['xl/sharedStrings.xml']))) as {
    rows: Map<number, Map<number, SheetCell>>;
    merges: MergeRange[];
    rowAttrs: Map<number, string>;
  };
  const style = styles(xmlOf(pkg['xl/styles.xml']), xmlOf(pkg['xl/theme/theme1.xml']));
  if (!style[0] || !rows.size) return null;
  const fmt = source.match(/<sheetFormatPr\b[^>]*>/)?.[0], view = source.match(/<sheetView\b[^>]*>/)?.[0], pane = source.match(/<pane\b[^>]*>/)?.[0];
  const cols = tags(tag(source, 'cols'), 'col'), rowStyle: number[] = [], colStyle: number[] = [], widths: number[] = [], ranges = new Map<number, MergeRange[]>();
  let nr = 1, nc = 1, covered = 0;
  for (const [r, cells] of rows) {
    nr = Math.max(nr, r);
    for (const c of cells.keys()) nc = Math.max(nc, c);
  }
  for (const m of merges) {
    nr = Math.max(nr, m.r2); nc = Math.max(nc, m.c2);
    covered += (m.r2 - m.r1 + 1) * (m.c2 - m.c1 + 1);
  }
  if (nr > 100000 || nc > 16384 || covered > 2000000) return null;
  const isolated = zipSync({ ...pkg, [path]: raw }, { level: 0 });
  const { dateHeader: header, meta, rows: tracks } = readGanttWorkbook(isolated, { sheet }) as unknown as {
    dateHeader: SheetModel['header'];
    meta: { bodyStartRow: number; date1904?: boolean };
    rows: Array<{ row: number; label?: string; colA?: string; spans: Array<{ col: number; colEnd: number; label?: string; start: string; end?: string }> }>;
  };
  const clipHeader = compact && header.row > 2;
  const x = new Float64Array(nc + 2), y = new Float64Array(nr + 2);
  const width = (n: number) => Math.floor(7 * n + .5);
  for (const col of cols) {
    const end = Math.min(nc, +attr(col, 'max')), start = Math.max(1, +attr(col, 'min'));
    const w = on(attr(col, 'hidden')) ? 0 : width(cap(+attr(col, 'width', attr(fmt, 'defaultColWidth', '9.14')), 0, 255));
    for (let i = start; i <= end; i++) { widths[i] = w; colStyle[i] = +attr(col, 'style'); }
  }
  const dw = width(+attr(fmt, 'defaultColWidth') || 9.14), dh = +attr(fmt, 'defaultRowHeight') || 15;
  for (let c = 1; c <= nc; c++) x[c + 1] = x[c] + (clipHeader && c === 1 && header.startCol === 3 && !tracks.some(t => t.colA) ? 0 : (widths[c] ?? dw));
  for (let r = 1; r <= nr; r++) {
    const a = rowAttrs.get(r), hidden = on(attr(a, 'hidden', !a ? attr(fmt, 'zeroHeight') : '0'));
    rowStyle[r] = +attr(a, 's');
    y[r + 1] = y[r] + (hidden || (clipHeader && r < header.row) ? 0 : Math.round(cap(+attr(a, 'ht', String(dh)), 0, 410) * 4 / 3));
  }
  const cell = (r: number, c: number) => rows.get(r)?.get(c);
  const xf = (r: number, c: number) => style[cell(r, c)?.s || rowStyle[r] || colStyle[c] || 0] || style[0];
  const add = (m: MergeRange) => {
    for (let r = m.r1; r <= m.r2; r++) {
      if (!ranges.has(r)) ranges.set(r, []);
      ranges.get(r)!.push(m);
    }
  };
  for (const m of merges) add(m);
  for (const [r, cells] of rows) {
    for (const [c, t] of cells) {
      if (t.v == null || xf(r, c).h !== 'centerContinuous' || ranges.get(r)?.some(m => m.c1 <= c && c <= m.c2)) continue;
      let end = c;
      while (end < nc && cell(r, end + 1)?.v == null && xf(r, end + 1).h === 'centerContinuous') end++;
      if (end > c) add({ r1: r, r2: r, c1: c, c2: end, across: true });
    }
  }
  for (const list of ranges.values()) list.sort((a, b) => a.c1 - b.c1);
  const bars: SheetBar[] = tracks.flatMap(t => t.spans.filter(s => s.label && x[s.colEnd + 1] > x[s.col] && y[t.row + 1] > y[t.row]).map(s => ({ ...s, row: t.row, track: t.label })));
  const dates: string[] = [];
  for (const [date, c] of Object.entries(header.colOfDate)) dates[c] = date;
  const frozen = /^frozen/.test(attr(pane, 'state'));
  const left = x[header.startCol], top = y[Math.min(nr + 1, Math.max(meta.bodyStartRow, frozen ? 1 + Math.floor(+attr(pane, 'ySplit')) : 1))];
  let images: SheetPicture[] = [];
  try { images = pictures(bytes, path, source, x, y); } catch { images = []; }
  const origin = attr(pane, 'topLeftCell').match(/^([A-Z]+)(\d+)$/);
  const start = origin ? { col: Array.from(origin[1]).reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0), row: Number(origin[2]) } : null;
  return {
    x, y, nc, nr, cell, xf, start, compact: clipHeader, ranges, bars, dates, header, left, top, images, offset: meta.date1904 ? 1462 : 0,
    w: x[nc + 1], h: y[nr + 1], scale: cap(+attr(view, 'zoomScale') || 100, 10, 400), grid: on(attr(view, 'showGridLines', '1')),
  };
}

function at(axis: Float64Array, n: number): number {
  let l = 1, h = axis.length - 1;
  while (l < h) { const mid = (l + h + 1) >> 1; if (axis[mid] <= n) l = mid; else h = mid - 1; }
  return l;
}

function linesFor(ctx: CanvasRenderingContext2D, text: string, width: number, style: CellStyle): string[] {
  if (style.stack) return Array.from(text);
  const lines: string[] = [];
  for (const p of text.split(/\r?\n/)) {
    if (!style.wrap || ctx.measureText(p).width <= width) { lines.push(p); continue; }
    let line = '';
    for (const part of p.split(/(\s+)/)) {
      if (line && ctx.measureText(line + part).width > width) { lines.push(line.trimEnd()); line = ''; }
      if (ctx.measureText(part).width > width * 1.65 && !style.angle) {
        for (const char of part) {
          if (line && ctx.measureText(line + char).width > width) { lines.push(line); line = ''; }
          line += char;
        }
      } else line += line ? part : part.trimStart();
    }
    if (line) lines.push(line);
  }
  return lines;
}

function textCell(ctx: CanvasRenderingContext2D, m: SheetModel, r: number, c: number, s: CellStyle, l: number, t: number, w: number, h: number): void {
  const v = m.cell(r, c)?.v;
  if (v == null || !w || !h) return;
  const label = format(v, s.fmt, m.offset).slice(0, 2048);
  if (!label) return;
  ctx.save(); ctx.beginPath(); ctx.rect(l, t, w, h); ctx.clip();
  ctx.translate(l + w / 2, t + h / 2);
  if (s.angle) ctx.rotate(s.angle * Math.PI / 180);
  if (Math.abs(s.angle) >= 45) [w, h] = [h, w];
  const pad = Math.min(2, w * .08), width = Math.max(1, w - pad * 2 - s.indent * s.size);
  ctx.font = s.font; ctx.fillStyle = s.fg; ctx.textBaseline = 'middle';
  const align: CanvasTextAlign = /center|distributed/i.test(s.h) || s.stack ? 'center' : s.h === 'right' || (!s.h && typeof v === 'number') ? 'right' : 'left';
  const lines = linesFor(ctx, label, width, { ...s, wrap: s.wrap && !(s.angle && h < s.size * 1.9) }), step = s.size * 1.05;
  const shrink = Math.min(1, width / Math.max(1, ...lines.map(line => ctx.measureText(line).width)), h / (lines.length * step));
  ctx.scale(shrink, shrink); w /= shrink; h /= shrink;
  const height = lines.length * step;
  const top = s.v === 'top' || height > h + 1 ? -h / 2 : s.v === 'center' || s.v === 'distributed' ? -height / 2 : h / 2 - height;
  const start = align === 'left' ? -w / 2 + pad + s.indent * s.size : align === 'right' ? w / 2 - pad - s.indent * s.size : 0;
  ctx.textAlign = align;
  for (let i = 0; i < lines.length; i++) {
    const baseline = top + (i + .5) * step;
    if (baseline > h / 2 + step) break;
    const line = lines[i], measured = ctx.measureText(line).width;
    const max = typeof v === 'number' && measured > width && !s.shrink ? width : measured;
    ctx.fillText(line, start, baseline, Math.max(1, max));
    const origin = start - (align === 'left' ? 0 : align === 'right' ? max : max / 2);
    if (s.strike) ctx.fillRect(origin, baseline, max, 1);
    if (s.under) ctx.fillRect(origin, baseline + s.size * .48, max, 1);
  }
  ctx.restore();
}

function backdrop(ctx: CanvasRenderingContext2D, s: CellStyle, x: number, y: number, w: number, h: number, grid: string | false): void {
  const f = s.fill;
  if (f?.fg || f?.bg) {
    ctx.fillStyle = f.pattern === 'solid' ? f.fg || f.bg || paper : f.bg || paper; ctx.fillRect(x, y, w, h);
    if (f.pattern !== 'solid' && f.fg) {
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.strokeStyle = f.fg; ctx.lineWidth = .85;
      const spacing = /dark/.test(f.pattern) ? 3 : 5;
      if (/up|down|trellis|grid/i.test(f.pattern)) {
        ctx.beginPath(); for (let i = -h; i < w; i += spacing) { const up = /up|trellis|grid/i.test(f.pattern); ctx.moveTo(x + i, y + (up ? h : 0)); ctx.lineTo(x + i + h, y + (up ? 0 : h)); } ctx.stroke();
      } else { ctx.globalAlpha = .25; ctx.fillStyle = f.fg; ctx.fillRect(x, y, w, h); } ctx.restore();
    }
  } else if (grid) { ctx.strokeStyle = grid; ctx.lineWidth = .75; ctx.strokeRect(x, y, w, h); }
}

function edges(ctx: CanvasRenderingContext2D, b: Array<BorderEdge | null> | undefined, l: number, t: number, r: number, d: number): void {
  b?.forEach((e, i) => {
    if (!e) return;
    const vertical = i % 2 === 0, pos = [l, t, r, d][i];
    ctx.strokeStyle = e.fg; ctx.lineWidth = e.double ? 1 : e.width; ctx.setLineDash(e.dash); ctx.beginPath();
    for (const off of e.double ? [-1, 1] : [0]) {
      if (vertical) { ctx.moveTo(pos + off, t); ctx.lineTo(pos + off, d); }
      else { ctx.moveTo(l, pos + off); ctx.lineTo(r, pos + off); }
    }
    ctx.stroke(); ctx.setLineDash([]);
  });
}

function panePaint(
  ctx: CanvasRenderingContext2D,
  m: SheetModel,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  palette: { grid: string; accent: string },
  images: Map<SheetPicture, ImageBitmap>,
  active: SheetBar | null | undefined,
  z: number,
): void {
  const { x, y, xf, ranges } = m, c0 = at(x, x0), cMax = Math.min(m.nc, at(x, x1)), r0 = at(y, y0), rMax = Math.min(m.nr, at(y, y1));
  const strokes: Array<[Array<BorderEdge | null>, number, number, number, number]> = [];
  const labels: Array<[number, number, CellStyle, number, number, number, number]> = [];
  const done = new Set<MergeRange | null>(), grid = m.grid && palette.grid;
  for (let r = r0; r <= rMax; r++) {
    if (y[r] === y[r + 1]) continue;
    const list = ranges.get(r) || [];
    let k = 0;
    for (let c = c0; c <= cMax; c++) {
      if (x[c] === x[c + 1]) continue;
      while (list[k]?.c2 < c) k++;
      const span = list[k]?.c1 <= c ? list[k] : null;
      const { r1 = r, r2 = r, c1 = c, c2 = c } = span || {};
      const l = x[c1], t = y[r1], end = x[c2 + 1], bottom = y[r2 + 1], s = xf(r1, c1);
      {
        c = c2;
        if (done.has(span)) continue;
        backdrop(ctx, s, l, t, end - l, bottom - t, grid);
        const b = span ? [s.edges?.[0] || null, s.edges?.[1] || null, xf(r1, c2).edges?.[2] || s.edges?.[2] || null, xf(r2, c1).edges?.[3] || s.edges?.[3] || null] : s.edges;
        if (b) strokes.push([b, l, t, end, bottom]);
      }
      if (span && done.has(span)) continue;
      if (span) done.add(span);
      if (m.cell(r1, c1)?.v != null) labels.push([r1, c1, s, l, t, end - l, bottom - t]);
    }
  }
  for (const a of strokes) edges(ctx, ...a);
  for (const a of labels) textCell(ctx, m, ...a);
  for (const [p, img] of images) if (p.right > x0 && p.left < x1 && p.bottom > y0 && p.top < y1) ctx.drawImage(img, p.left, p.top, p.right - p.left, p.bottom - p.top);
  if (active) {
    const { row, col, colEnd } = active, l = x[col], t = y[row], w = x[colEnd + 1] - l, h = y[row + 1] - t;
    ctx.fillStyle = palette.accent; ctx.globalAlpha = .1; ctx.fillRect(0, t, m.left, h); ctx.fillRect(l, 0, w, m.top); ctx.globalAlpha = 1;
    ctx.fillRect(0, t, 3 / z, h); ctx.strokeStyle = paper; ctx.lineWidth = 4 / z; ctx.strokeRect(l, t, w, h);
    ctx.strokeStyle = palette.accent; ctx.lineWidth = 2 / z; ctx.strokeRect(l, t, w, h);
  }
}

function viewport(el: HTMLElement, m: SheetModel, z: number): ViewportMetrics {
  const w = el.clientWidth, h = el.clientHeight, fx = Math.min(m.left * z, w * .55), fy = Math.min(m.top * z, h * .55);
  return { w, h, fx, fy, sx: el.scrollLeft, sy: el.scrollTop };
}

function paint(el: HTMLElement, canvas: HTMLCanvasElement, m: SheetModel, z: number, images: Map<SheetPicture, ImageBitmap>, active: SheetBar | null | undefined): void {
  const { w, h, fx, fy, sx, sy } = viewport(el, m, z);
  if (!w || !h) return;
  const dpi = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(15000000 / (w * h)), 8192 / w, 8192 / h);
  const cw = Math.round(w * dpi), ch = Math.round(h * dpi);
  if (canvas.width !== cw) canvas.width = cw;
  if (canvas.height !== ch) canvas.height = ch;
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const css = getComputedStyle(el);
  const palette = { grid: css.getPropertyValue('--line-2').trim() || '#' + indexed[22], accent: css.getPropertyValue('--accent').trim() || '#' + indexed[12] };
  ctx.setTransform(cw / w, 0, 0, ch / h, 0, 0); ctx.fillStyle = paper; ctx.fillRect(0, 0, w, h);
  for (const [px, pw, ax, dx] of [[0, fx, 0, fx / m.left], [fx, w - fx, m.left + sx / z, z]]) {
    for (const [py, ph, ay, dy] of [[0, fy, 0, fy / m.top], [fy, h - fy, m.top + sy / z, z]]) {
      if (!pw || !ph) continue;
      ctx.save(); ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
      ctx.translate(px - ax * dx, py - ay * dy); ctx.scale(dx, dy);
      panePaint(ctx, m, ax, ay, ax + pw / dx, ay + ph / dy, palette, images, active, z);
      ctx.restore();
    }
  }
  ctx.fillStyle = css.getPropertyValue('--dim').trim() || palette.grid; ctx.globalAlpha = .65;
  if (fx) ctx.fillRect(fx - .5, 0, 1, Math.min(h, fy + (m.h - m.top) * z - sy));
  if (fy) ctx.fillRect(0, fy - .5, Math.min(w, fx + (m.w - m.left) * z - sx), 1);
  ctx.globalAlpha = 1;
}

function hit(m: SheetModel, v: ViewportMetrics, z: number, x: number, y: number): { bar: SheetBar; date: string } | null {
  if (x < v.fx || y < v.fy || x >= v.w || y >= v.h) return null;
  const col = at(m.x, m.left + (x - v.fx + v.sx) / z), row = at(m.y, m.top + (y - v.fy + v.sy) / z);
  const bar = m.bars.find(a => a.row === row && a.col <= col && a.colEnd >= col);
  return bar ? { bar, date: m.dates[col] } : null;
}

const describe = (a: SheetBar | null | undefined): string => (a ? [`${idxToCol(a.col)}${a.row}`, a.track, a.label, a.start, a.end].filter(Boolean).join(' · ') : '');

export interface SheetCanvasProps {
  bytes?: Uint8Array;
  sheet: string;
  focusRow?: number | string;
  focusDate?: string;
  pick?: (row: number, date: string) => void;
}

export default function SheetCanvas({ bytes, sheet, focusRow, focusDate, pick }: SheetCanvasProps) {
  const L = getLocale() === 'id' ? id : en, help = useId();
  const [compact, setCompact] = useState(true);
  const m = useMemo(() => { try { return bytes?.length ? model(bytes, sheet, compact) : null; } catch { return null; } }, [bytes, sheet, compact]);
  const host = useRef<HTMLDivElement | null>(null), canvas = useRef<HTMLCanvasElement | null>(null), stage = useRef<HTMLDivElement | null>(null), images = useRef<Map<SheetPicture, ImageBitmap>>(new Map()), redraw = useRef<(() => void) | null>(null), last = useRef<{ sheet?: string; z?: number; key?: string }>({});
  const [zoom, setZoom] = useState<{ sheet: string; value: number } | null>(null), [cursor, browse] = useState<{ key: string; index: number } | null>(null);
  const pct = zoom?.sheet === sheet ? zoom.value : m?.scale || 100, z = pct / 100;
  const change = (value: number) => setZoom({ sheet, value: cap(Math.round(value), 10, 400) });
  const selection = JSON.stringify([sheet, focusRow, focusDate]), col = focusDate ? m?.header.colOfDate[focusDate] : undefined;
  const selected = col != null && focusRow != null ? m?.bars.find(a => a.row === +focusRow && a.col <= col && a.colEnd >= col) : undefined;
  const current = cursor?.key === selection ? m?.bars[cursor.index] : null;
  const active = current || selected;
  const choose = (a: SheetBar | null | undefined) => { browse(null); if (a) pick?.(a.row, a.start); };
  const move = (dir: number) => {
    if (!m?.bars.length) return;
    const index = cap((active ? m.bars.indexOf(active) : dir > 0 ? -1 : m.bars.length) + dir, 0, m.bars.length - 1);
    browse({ key: selection, index });
  };
  const keyboard = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (['ArrowRight', 'ArrowDown'].includes(e.key)) move(1);
    else if (['ArrowLeft', 'ArrowUp'].includes(e.key)) move(-1);
    else if (e.key === 'Enter' || e.key === ' ') choose(active);
    else if (e.key === 'Escape') browse(null);
    else return;
    e.preventDefault();
  };
  const target = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!m || !canvas.current || !host.current) return null;
    const rect = canvas.current.getBoundingClientRect();
    return hit(m, viewport(host.current, m, z), z, (e.clientX || 0) - rect.left, (e.clientY || 0) - rect.top);
  };
  useEffect(() => {
    const map = new Map<SheetPicture, ImageBitmap>(); images.current = map;
    let live = true;
    if (typeof createImageBitmap === 'function') for (const picture of m?.images || []) {
      createImageBitmap(picture.blob).then(image => {
        if (!live) { image.close(); return; }
        map.set(picture, image); redraw.current?.();
      }).catch(() => map.delete(picture));
    }
    return () => { live = false; for (const img of map.values()) img.close(); map.clear(); };
  }, [m]);
  useLayoutEffect(() => {
    const el = host.current;
    if (!m || !el) return;
    let frame = 0;
    const key = selection + ':' + compact + ':' + (current ? `${current.row}:${current.col}` : '');
    function draw() {
      frame = 0;
      if (!m || !el || !stage.current || !canvas.current) return;
      const { w, h, fx, fy } = viewport(el, m, z);
      if (!w || !h) return;
      const before = last.current;
      const x = el.scrollLeft, y = el.scrollTop;
      stage.current.style.width = Math.ceil(fx + (m.w - m.left) * z) + 'px';
      stage.current.style.height = Math.ceil(fy + (m.h - m.top) * z) + 'px';
      if (before.sheet !== sheet) {
        el.scrollLeft = Math.max(0, (((m.start ? m.x[m.start.col] : 0) || m.left) - m.left) * z);
        el.scrollTop = Math.max(0, (((m.start ? m.y[m.start.row] : 0) || m.top) - m.top) * z);
      }
      else if (before.z && before.z !== z) { el.scrollLeft = x * z / before.z; el.scrollTop = y * z / before.z; }
      if (active && before.key !== key) {
        const l = (m.x[active.col] - m.left) * z, r = (m.x[active.colEnd + 1] - m.left) * z;
        const t = (m.y[active.row] - m.top) * z, b = (m.y[active.row + 1] - m.top) * z;
        if (l < el.scrollLeft || r > el.scrollLeft + w - fx) el.scrollLeft = Math.max(0, l - Math.max(0, w - fx - r + l) * .28);
        if (t < el.scrollTop || b > el.scrollTop + h - fy) el.scrollTop = Math.max(0, t - Math.max(0, h - fy - b + t) * .4);
      }
      last.current = { sheet, z, key };
      paint(el, canvas.current, m, z, images.current, active);
    }
    const request = () => { if (!frame) frame = requestAnimationFrame(draw); };
    redraw.current = request;
    const observer = new ResizeObserver(request); observer.observe(el);
    el.addEventListener('scroll', request, { passive: true }); window.addEventListener('resize', request);
    draw();
    return () => { observer.disconnect(); el.removeEventListener('scroll', request); window.removeEventListener('resize', request); cancelAnimationFrame(frame); redraw.current = null; };
  }, [m, z, selection, active, current, sheet]);
  if (!m) return <div className="wi-sc-error" role="alert">{L.error}</div>;
  const description = describe(active) || (m.bars.length ? `${m.header.startDate} / ${m.header.endDate}` : L.noBars);
  return <section className="wi-sc" aria-label={L.preview} data-testid="wi-sheet-preview">
    <div className="wi-sc-tools">
      <strong title={sheet}>{sheet}</strong><span>{L.preview}</span>
      <div className="wi-sc-zoom">
        {m.header.row > 2 && <button type="button" onClick={() => setCompact(!compact)}>{compact ? L.full : L.focus}</button>}
        <button type="button" aria-label={L.minus} title={L.minus} disabled={pct <= 10} onClick={() => change(pct - 10)}>{glyph.minus}</button>
        <button type="button" aria-label={L.reset} title={L.reset} onClick={() => setZoom(null)}>{`${pct}%`}</button>
        <button type="button" aria-label={L.plus} title={L.plus} disabled={pct >= 400} onClick={() => change(pct + 10)}>{glyph.plus}</button>
        <button type="button" onClick={() => host.current && change(Math.floor((host.current.clientWidth - 2) * 100 / m.w))}>{L.fit}</button>
      </div>
    </div>
    <div ref={host} className="wi-sc-scroll" tabIndex={0} role="region" aria-label={sheet} aria-describedby={help} onKeyDown={keyboard} dir="ltr">
      <div className="wi-sc-stage" ref={stage}>
        <canvas ref={canvas} data-testid="wi-sheet-canvas" aria-label={description} role="img"
          onClick={e => { const item = target(e); if (item) { browse(null); pick?.(item.bar.row, item.date); } }}
          onMouseMove={(e: MouseEvent<HTMLCanvasElement>) => { const item = target(e); e.currentTarget.style.cursor = item ? 'pointer' : 'default'; e.currentTarget.title = item ? describe(item.bar) : ''; }} />
      </div>
    </div>
    <div className="wi-sc-foot" id={help}>
      <span role="status" title={description}>{description}</span>
      <span title={L.help}>{L.note}</span><span className="wi-sc-sr">{L.help}</span>
    </div>
  </section>;
}
