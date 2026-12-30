export interface TermSpan {
  text?: string;
}

export interface TermLine {
  spans?: Array<TermSpan | null | undefined>;
}

export interface TermMenuItem {
  lineIdx: number;
  selected: boolean;
  label: string;
  index: number;
}

export interface DetectedTermMenu {
  selectedIndex: number;
  items: TermMenuItem[];
  byLine: Record<number, TermMenuItem>;
}

const TERM_MENU_SEL_RE = /^(\s*)([❯›▸])(\s+)(\S.*)$/;
const TERM_MENU_RULE_RE = /^[-─━═┌┐└┘├┤┬┴┼╭╮╰╯│┃\s]+$/;
const TERM_MENU_BOX_LEAD_RE = /^[╭╰┌└├│┃]/;
const TERM_MENU_DIGIT_RE = /^(\d{1,2})[.)](?:\s|$)/;

function termLineText(line: TermLine | null | undefined): string {
  if (!line || !Array.isArray(line.spans)) return '';
  return line.spans.map((sp) => (sp && sp.text) || '').join('').replace(/\s+$/, '');
}

export function detectTermMenu(lines: Array<TermLine | null | undefined> | null | undefined): DetectedTermMenu | null {
  if (!Array.isArray(lines) || lines.length < 2) return null;
  const texts = lines.map(termLineText);
  let nonEmptySeen = 0;

  for (let idx = texts.length - 1; idx >= 0; idx -= 1) {
    const raw = texts[idx];
    if (!raw.trim()) continue;
    nonEmptySeen += 1;
    if (nonEmptySeen > 24) break;

    const m = raw.match(TERM_MENU_SEL_RE);
    if (!m) continue;

    const baseIndent = m[1].length;
    const markerWidth = m[2].length + m[3].length;
    const minIndent = baseIndent + 1;
    const maxIndent = baseIndent + markerWidth + 2;
    let refIndent: number | null = null;

    const isSibling = (s: string): boolean => {
      if (!s || !s.trim()) return false;
      if (TERM_MENU_SEL_RE.test(s)) return false;
      const lead = (s.match(/^(\s*)/) || ['', ''])[1].length;
      if (lead < minIndent || lead > maxIndent) return false;
      const trimmed = s.slice(lead);
      if (!trimmed || TERM_MENU_RULE_RE.test(trimmed) || TERM_MENU_BOX_LEAD_RE.test(trimmed)) return false;
      if (refIndent !== null && Math.abs(lead - refIndent) > 1) return false;
      if (refIndent === null) refIndent = lead;
      return true;
    };

    const above: Array<{ lineIdx: number; selected: boolean; label: string }> = [];
    for (let u = idx - 1; u >= 0; u -= 1) {
      if (!isSibling(texts[u])) break;
      above.unshift({ lineIdx: u, selected: false, label: texts[u].trim() });
    }
    const below: Array<{ lineIdx: number; selected: boolean; label: string }> = [];
    for (let d = idx + 1; d < texts.length; d += 1) {
      if (!isSibling(texts[d])) break;
      below.push({ lineIdx: d, selected: false, label: texts[d].trim() });
    }

    if (above.length + below.length === 0) continue;

    const selectedEntry = { lineIdx: idx, selected: true, label: m[4].trim() };
    const rawItems = [...above, selectedEntry, ...below];
    const items: TermMenuItem[] = rawItems.map((it, index) => ({ ...it, index }));
    const byLine: Record<number, TermMenuItem> = {};
    for (const it of items) byLine[it.lineIdx] = it;
    return { selectedIndex: above.length, items, byLine };
  }
  return null;
}

export function buildTermMenuKeys(selectedIndex: number, targetIndex: number, label: unknown): string[] {
  const numbered = String(label == null ? '' : label).match(TERM_MENU_DIGIT_RE);
  if (numbered) return [numbered[1]];
  const keys: string[] = [];
  const delta = Number(targetIndex) - Number(selectedIndex);
  if (Number.isFinite(delta) && delta !== 0) {
    const arrow = delta < 0 ? '\u001b[A' : '\u001b[B';
    for (let i = 0; i < Math.abs(delta); i += 1) keys.push(arrow);
  }
  keys.push('\r');
  return keys;
}
