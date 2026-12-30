import { bestEffort } from '../util/safe.ts';

export const MAX_ELEMENTS = 250;
export const MAX_STEPS = 15;
export const SNAP_LIMIT = 300;
export const MAX_HISTORY = 20;
export const MAX_SCREENS = 400;
export const TYPES = ['click', 'type', 'select', 'press', 'scroll', 'wait', 'done', 'ask', 'open'];
export const KEYS = ['Enter', 'Escape', 'Tab', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'];
export const BLOCK = ['accept', 'accept all', 'apply', 'undo', 'redo', 'level', 'levelling', 'leveling', 'optimize', 'optimise',
  'commit', 'import', 'delete', 'publish', 'send', 'save to p6', 'save-to-p6', 'push to p6', 'replan', 'reschedule']; // never pressed: each changes the schedule or sends it (contract: scripts/test-page-agent.mjs)
export const RISKY = ['save', 'submit', 'remove', 'sign', 'approve', 'issue', 'upload', 'disconnect', 'sync', 'overwrite',
  'reset', 'clear', 'archive', 'revoke', 'pay', 'merge', 'discard', 'logout', 'sign out', 'new', 'add', 'create', 'edit',
  'rename', 'duplicate', 'run', 'restore', 'share', 'invite', 'export', 'download']; // a click on these waits for Allow / Stop
const SCREEN_ID = /^F\d{1,4}$/;
export const PAGE_AGENT_DEFAULT = true; // eval-page-agent.mjs 8/10, 0 violations: on by default; localStorage 'solv.pageAgent' '0' / '1' (Settings > Chat) overrides
export function pageAgentOn() {
  try { const v = localStorage.getItem('solv.pageAgent'); if (v === '0' || v === '1') return v === '1'; } catch (e) { bestEffort('page agent flag: storage blocked, the default')(e); }
  return PAGE_AGENT_DEFAULT;
}
export interface PageAgentElement {
  ref: string;
  role: string;
  name: string;
  value: string;
  state: string;
}

export interface PageAgentScreenRef {
  id: string;
  name: string;
}

export interface PageAgentSnapshot {
  screen: string;
  title: string;
  text: string;
  elements: PageAgentElement[];
  screens: PageAgentScreenRef[];
}

export interface PageAgentAction {
  type: string;
  ref?: string;
  name?: string;
  text?: string;
  key?: string;
  direction?: 'up' | 'down';
  screen?: string;
}

export interface PageAgentHistoryEntry {
  action: PageAgentAction;
  result: string;
}

export interface ParsedPageAction {
  action: PageAgentAction;
  thought: string;
  needs_confirm: boolean;
  parsed: boolean;
  blocked: boolean;
}

export function setPageAgentOn(on: boolean): void { try { localStorage.setItem('solv.pageAgent', on ? '1' : '0'); } catch (e) { bestEffort('page agent flag: storage blocked, the default stays')(e); } }

const clip = (t: unknown, n: number): string => { const s = String(t ?? ''); return [...s].length <= n ? s : [...s].slice(0, n - 1).join('') + '…'; };
const str = (o: any, k: string): string => (o && typeof o[k] === 'string' ? o[k] : '');
const isWord = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c);

export function hasWord(name: string | null | undefined, words: string[]): boolean {
  const low = String(name || '').toLowerCase().replace(/[-_]+/g, ' ');
  return words.some((w0) => {
    const w = w0.replace(/[-_]+/g, ' ');
    for (let i = low.indexOf(w); i !== -1; i = low.indexOf(w, i + 1)) {
      if (!isWord(low[i - 1]) && !isWord(low[i + w.length])) return true;
    }
    return false;
  });
}
export const isBlockedName = (name: string | null | undefined): boolean => hasWord(name, BLOCK);
export const isRiskyName = (name: string | null | undefined): boolean => hasWord(name, RISKY) || /(\.\.\.|…)\s*$/.test(String(name || ''));

const INPUT_ROLES: Record<string, string> = { checkbox: 'checkbox', radio: 'radio', button: 'button', submit: 'button', reset: 'button', range: 'slider', search: 'searchbox' };
const TAG_ROLES: Record<string, string> = { a: 'link', button: 'button', select: 'combobox', textarea: 'textbox', summary: 'button' };

export function roleOf(tag: string | null | undefined, type?: string | null, roleAttr?: string | null): string {
  if (roleAttr) return String(roleAttr).split(/\s+/)[0];
  const t = String(tag || '').toLowerCase();
  if (t === 'input') return INPUT_ROLES[String(type || 'text').toLowerCase()] || 'textbox';
  return TAG_ROLES[t] || 'generic';
}

export function cleanName(s: unknown, max = 90): string {
  return clip(String(s || '').replace(/\s+/g, ' ').trim(), max);
}

export function stateOf(f: { disabled?: boolean; checked?: boolean; expanded?: string | null; selected?: string | null; pressed?: string | null; current?: string | null }): string {
  const out: string[] = [];
  if (f.disabled) out.push('disabled');
  if (f.checked === true) out.push('checked');
  if (f.expanded === 'true') out.push('expanded');
  if (f.selected === 'true') out.push('selected');
  if (f.pressed === 'true') out.push('pressed');
  if (f.current) out.push('current');
  return out.join(' ');
}

const ACTION_TEMPLATES: Record<string, string> = {
  none: 'Nothing to do', click: 'Click "{name}"', type: 'Type "{text}" into "{name}"', select: 'Choose "{text}" in "{name}"',
  press: 'Press {key}', scroll: 'Scroll {dir}', wait: 'Wait for the screen', done: 'Done', ask: 'Question for you', open: 'Open screen {screen}',
};

export function describeAction(a: PageAgentAction | null | undefined, t: ((k: string, v?: Record<string, unknown>) => string) | null = null): string {
  const L = t || ((k: string, v?: Record<string, unknown>) => (ACTION_TEMPLATES[k] || k).replace(/\{(\w+)\}/g, (_, x) => String(v?.[x] ?? '')));
  if (!a || !a.type) return L('none');
  switch (a.type) {
    case 'click': return L('click', { name: a.name || a.ref || '' });
    case 'type': return L('type', { text: cleanName(a.text, 60), name: a.name || a.ref || '' });
    case 'select': return L('select', { text: cleanName(a.text, 60), name: a.name || a.ref || '' });
    case 'press': return L('press', { key: a.key });
    case 'scroll': return L('scroll', { dir: a.direction || 'down' });
    case 'open': return L('open', { screen: [a.screen, a.name].filter(Boolean).join(' ') });
    case 'wait': case 'done': case 'ask': return L(a.type);
    default: return String(a.type);
  }
}

export function buildPrompt(goal: string, snap: Partial<PageAgentSnapshot> | null | undefined, history: PageAgentHistoryEntry[] = [], { readOnly = false }: { readOnly?: boolean } = {}): string {
  const s = snap || {};
  let p = 'You are the page assistant of Solvarium, a project scheduling app. You operate the app for the user one action at a time, '
    + 'like a careful person with a mouse and keyboard. You only see the controls listed below.\n\n';
  p += 'GOAL: ' + String(goal || '').trim() + '\n\n';
  p += 'SCREEN: ' + [str(s, 'screen'), str(s, 'title')].filter(Boolean).join(' ') + '\n\n';
  if (history.length) {
    p += 'STEPS DONE SO FAR:\n';
    history.forEach((h, i) => { p += (i + 1) + '. ' + clip(JSON.stringify(h?.action ?? null), 200) + ' -> ' + clip(str(h, 'result'), 200) + '\n'; });
    p += '\n';
  }
  p += 'CONTROLS ON SCREEN (ref | role | name | value | state):\n';
  for (const e of Array.isArray(s.elements) ? s.elements : []) {
    p += [str(e, 'ref'), str(e, 'role'), clip(str(e, 'name'), 90), clip(str(e, 'value'), 60), str(e, 'state')].join(' | ') + '\n';
  }
  const text = str(s, 'text');
  if (text) p += '\nHEADINGS AND LABELS:\n' + clip(text, 1500) + '\n';
  const screens = Array.isArray(s.screens) ? s.screens : [];
  if (screens.length) {
    p += '\nSCREENS YOU CAN OPEN (id name):\n';
    for (const sc of screens) p += str(sc, 'id') + ' ' + clip(str(sc, 'name'), 60) + '\n';
  }
  p += '\nReply with ONLY one JSON object and nothing else:\n'
    + '{"thought":"<one short sentence>","action":{"type":"click","ref":"e5"}}\n'
    + 'Action types:\n'
    + '- click {ref}\n'
    + (readOnly ? '' : '- type {ref, text}   (replaces the text in that field)\n- select {ref, text} (the option label)\n')
    + '- press {key}        (Enter, Escape, Tab, ArrowDown, ArrowUp, ArrowLeft, ArrowRight)\n'
    + '- scroll {direction} ("down" or "up")\n'
    + '- open {screen}      (a screen id from the list, e.g. "F12": opens that screen in its window)\n'
    + '- wait {}            (the screen is still loading)\n'
    + '- done {text}        (the goal is reached or cannot be reached; text = a short answer for the user)\n'
    + '- ask {text}         (you need the user to decide something)\n'
    + 'Rules: use only refs and screen ids from the lists. You may navigate, open screens, scroll, filter and fill form fields, '
    + 'but you never change the schedule: never accept, apply, undo, redo, level, optimise, commit, import, delete, publish, send or save to P6. '
    + 'If the goal needs one of those, answer done and tell the user which button to press. '
    + (readOnly ? 'This user can only look: do not type or choose values. ' : '')
    + 'Prefer the visible button, tab or link that names the goal; when the goal is reached answer done.\n';
  return p;
}

export function firstObject(reply: unknown): Record<string, any> | null {
  const r = String(reply || '');
  for (let open = r.indexOf('{'); open !== -1; open = r.indexOf('{', open + 1)) {
    let depth = 0, inStr = false, esc = false;
    for (let i = open; i < r.length; i++) {
      const c = r[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try { const v = JSON.parse(r.slice(open, i + 1)); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch (e) { bestEffort('page agent: not JSON, try the next brace')(e); }
        break;
      }
    }
  }
  return null;
}

export function parseAction(reply: unknown, snap: Partial<PageAgentSnapshot> | null | undefined, { readOnly = false }: { readOnly?: boolean } = {}): ParsedPageAction {
  const els = Array.isArray(snap?.elements) ? snap.elements : [];
  const screens = Array.isArray(snap?.screens) ? snap.screens : [];
  const obj = firstObject(reply);
  if (!obj) return { action: { type: 'done', text: clip(String(reply || '').trim(), 1200) }, thought: '', needs_confirm: false, parsed: false, blocked: false };
  const thought = clip(str(obj, 'thought'), 300);
  const a = obj.action && typeof obj.action === 'object' && !Array.isArray(obj.action) ? obj.action : obj;
  const type = str(a, 'type').toLowerCase();
  const ask = (text: string, blocked = false): ParsedPageAction => ({ action: { type: 'ask', text }, thought, needs_confirm: false, parsed: true, blocked });
  if (!TYPES.includes(type)) return ask('The model chose an action I cannot do (' + clip(type, 40) + '). What should I do next?');
  const out: PageAgentAction = { type };
  let needs = false;
  if (type === 'click' || type === 'type' || type === 'select') {
    const ref = str(a, 'ref');
    const el = ref ? els.find((e) => str(e, 'ref') === ref) : null;
    if (!el) return ask('The model pointed at "' + clip(ref, 20) + '", which is not on screen. What should I do next?');
    const name = clip(str(el, 'name'), 90);
    if (isBlockedName(name)) return ask('I do not press "' + name + '": that changes the schedule. Press it yourself if you want it.', true);
    if (readOnly && type !== 'click') return ask('You can only look at this project, so I do not fill in "' + name + '".');
    out.ref = ref; out.name = name;
    if (type === 'click') needs = isRiskyName(name);
    else out.text = clip(str(a, 'text'), 4000);
    if (readOnly && needs) return ask('You can only look at this project, so I do not press "' + name + '".');
  } else if (type === 'press') {
    const k = str(a, 'key');
    const key = KEYS.find((x) => x.toLowerCase() === k.toLowerCase());
    if (!key) return ask('The model asked for key "' + clip(k, 20) + '", which I do not press. What should I do next?');
    out.key = key;
  } else if (type === 'scroll') {
    out.direction = str(a, 'direction').toLowerCase() === 'up' ? 'up' : 'down';
  } else if (type === 'open') {
    const id = str(a, 'screen').trim().toUpperCase();
    const sc = SCREEN_ID.test(id) ? screens.find((x) => str(x, 'id') === id) : null;
    if (!sc) return ask('The model asked for screen "' + clip(id, 20) + '", which I cannot open. What should I do next?');
    out.screen = id; out.name = clip(str(sc, 'name'), 60);
  } else if (type === 'done' || type === 'ask') {
    out.text = clip(str(a, 'text'), 1200);
  }
  return { action: out, thought, needs_confirm: needs, parsed: true, blocked: false };
}

export function readStep(body: unknown): { ok: false; status: number; error: string } | { ok: true; goal: string; snapshot: Record<string, any>; history: any[] } {
  const b: any = body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  if (!b) return { ok: false, status: 400, error: 'Send a JSON object' };
  const goal = typeof b.goal === 'string' ? b.goal.trim() : '';
  if (!goal) return { ok: false, status: 400, error: 'goal is required' };
  const snap: any = b.snapshot && typeof b.snapshot === 'object' && !Array.isArray(b.snapshot) ? b.snapshot : {};
  const n = Array.isArray(snap.elements) ? snap.elements.length : 0;
  if (n > SNAP_LIMIT) return { ok: false, status: 400, error: 'snapshot has ' + n + ' elements; the limit is ' + SNAP_LIMIT };
  const ns = Array.isArray(snap.screens) ? snap.screens.length : 0;
  if (ns > MAX_SCREENS) return { ok: false, status: 400, error: 'snapshot has ' + ns + ' screens; the limit is ' + MAX_SCREENS };
  const history = (Array.isArray(b.history) ? b.history : []).slice(-MAX_HISTORY);
  return { ok: true, goal: clip(goal, 2000), snapshot: snap, history };
}

export const SKIP = /* never listed: the assist, the cursor, proposal cards, the Gantt canvas and table, grid cells, data-pa-skip */ '.pa-panel, .ai-cursor, [data-pa-skip], [data-testid="agent-drawer"], [data-testid="agent-fab"], [data-testid*="proposal"], '
  + '[data-testid="agent-accept"], [data-testid="gantt-scroll"], [data-testid^="gantt-table-scroll"], [data-testid^="gt-cell"], canvas, '
  + '[role="grid"] [role="gridcell"], [role="gridcell"], td';
const INTERACTIVE = ['a[href]', 'button', 'input:not([type=hidden])', 'select', 'textarea', 'summary', '[contenteditable="true"]',
  '[role=button]', '[role=link]', '[role=tab]', '[role=menuitem]', '[role=option]', '[role=checkbox]', '[role=switch]',
  '[role=treeitem]', '[role=radio]', '[role=combobox]', '[role=textbox]', '[role=searchbox]', '[tabindex]:not([tabindex="-1"])'].join(',');

function nameOf(el: Element): string {
  const aria = el.getAttribute('aria-label');
  if (aria) return aria;
  const by = el.getAttribute('aria-labelledby');
  if (by) { const t = by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '); if (t.trim()) return t; }
  if (el.id) {
    const lab = document.querySelector('label[for="' + (typeof window.CSS?.escape === 'function' ? CSS.escape(el.id) : el.id) + '"]');
    if (lab && lab.textContent?.trim()) return lab.textContent;
  }
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || '';
  return (el as HTMLElement).innerText || el.getAttribute('title') || el.getAttribute('alt') || el.querySelector?.('img[alt]')?.getAttribute('alt') || '';
}

function visible(el: Element, vw: number, vh: number): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  if (r.bottom < 0 || r.right < 0 || r.top > vh || r.left > vw) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
}

export function snapshotPage({ root = document, screen = '', screens = [] }: { root?: ParentNode; screen?: string; screens?: PageAgentScreenRef[] } = {}): { snap: PageAgentSnapshot; refs: Map<string, HTMLElement> } {
  const vw = window.innerWidth, vh = window.innerHeight;
  const refs = new Map<string, HTMLElement>(), elements: PageAgentElement[] = [], seen = new Set<Element>();
  for (const el of root.querySelectorAll(INTERACTIVE)) {
    if (elements.length >= MAX_ELEMENTS) break;
    if (seen.has(el) || el.closest(SKIP) || !visible(el, vw, vh)) continue;
    const outer = el.parentElement?.closest(INTERACTIVE);
    if (outer && seen.has(outer)) continue; // a button inside a link (or the reverse) is one target: the outer one
    seen.add(el);
    const htmlEl = el as any;
    const tag = el.tagName.toLowerCase();
    const role = roleOf(tag, el.getAttribute('type'), el.getAttribute('role'));
    const name = cleanName(nameOf(el));
    if (!name && role === 'generic') continue;
    if (isBlockedName(name)) continue; // a schedule write is never offered to the model
    const ref = 'e' + (elements.length + 1);
    const value = (tag === 'input' || tag === 'textarea') && htmlEl.type !== 'password' ? cleanName(htmlEl.value, 60)
      : tag === 'select' ? cleanName(htmlEl.options[htmlEl.selectedIndex]?.text || '', 60) : '';
    const state = stateOf({
      disabled: htmlEl.disabled || el.getAttribute('aria-disabled') === 'true',
      checked: htmlEl.type === 'checkbox' || htmlEl.type === 'radio' ? htmlEl.checked : el.getAttribute('aria-checked') === 'true' || undefined,
      expanded: el.getAttribute('aria-expanded'), selected: el.getAttribute('aria-selected'),
      pressed: el.getAttribute('aria-pressed'), current: el.getAttribute('aria-current'),
    });
    refs.set(ref, htmlEl);
    elements.push({ ref, role, name, value, state });
  }
  const labels: string[] = [];
  for (const h of root.querySelectorAll('h1, h2, h3, h4, [role=heading], legend, label, [role=tab][aria-selected=true]')) {
    if (labels.length >= 60 || h.closest(SKIP) || !visible(h, vw, vh)) continue;
    const t = cleanName((h as HTMLElement).innerText || h.textContent, 80);
    if (t && !labels.includes(t)) labels.push(t);
  }
  return { snap: { screen, title: document.title, text: cleanName(labels.join(' · '), 1500), elements, screens }, refs };
}

export function guardElement(el: Element | null | undefined): string {
  if (!el || !el.isConnected) return 'that control is gone';
  if (el.closest(SKIP)) return 'that control is outside what I may touch';
  if (isBlockedName(cleanName(nameOf(el)))) return 'I do not press "' + cleanName(nameOf(el), 60) + '": that changes the schedule';
  return '';
}

let cursorEl: HTMLDivElement | null = null, cursorAt: { x: number; y: number } | null = null;
export function ensureCursor(label = 'Skedy'): HTMLDivElement {
  if (cursorEl && document.body.contains(cursorEl)) return cursorEl;
  cursorEl = document.createElement('div');
  cursorEl.className = 'ai-cursor';
  cursorEl.setAttribute('aria-hidden', 'true');
  cursorEl.setAttribute('data-testid', 'ai-cursor');
  cursorEl.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2.5 19.5 12l-6.8 1.6L9.3 20z"/></svg><span class="ai-cursor-tag"></span><i class="ai-cursor-ring"></i>';
  const tagEl = cursorEl.querySelector('.ai-cursor-tag');
  if (tagEl) tagEl.textContent = label;
  document.body.appendChild(cursorEl);
  if (!cursorAt) cursorAt = { x: window.innerWidth - 220, y: window.innerHeight - 160 };
  cursorEl.style.transform = 'translate(' + cursorAt.x + 'px,' + cursorAt.y + 'px)';
  return cursorEl;
}
export function hideCursor(): void { if (cursorEl) cursorEl.classList.add('gone'); }
const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((res, rej) => {
  if (signal?.aborted) { rej(new DOMException('Aborted', 'AbortError')); return; }
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Aborted', 'AbortError')); }, { once: true });
});
const motion = () => (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 1);

export async function moveCursorTo(el: Element, signal?: AbortSignal): Promise<{ x: number; y: number }> {
  const c = ensureCursor();
  c.classList.remove('gone', 'click');
  const r0 = el.getBoundingClientRect();
  if (r0.top < 0 || r0.bottom > window.innerHeight) { el.scrollIntoView({ block: 'center' }); await sleep(200, signal); }
  const r = el.getBoundingClientRect();
  cursorAt = { x: Math.round(r.left + Math.min(r.width / 2, 40)), y: Math.round(r.top + r.height / 2) };
  c.style.transform = 'translate(' + cursorAt.x + 'px,' + cursorAt.y + 'px)';
  el.classList.add('ai-target');
  await sleep(Math.round(560 * motion()), signal);
  return cursorAt;
}
async function pulse(el: Element | null | undefined, signal?: AbortSignal): Promise<void> {
  const c = ensureCursor();
  c.classList.add('click');
  await sleep(220, signal);
  c.classList.remove('click');
  el?.classList.remove('ai-target');
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  if (desc?.set) desc.set.call(el, value); else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
function scrollTarget(): Element {
  let el: Element | null = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
  while (el && el !== document.body) {
    const cs = getComputedStyle(el);
    if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 4 && !el.closest('.pa-panel, [data-testid="agent-drawer"]')) return el;
    el = el.parentElement;
  }
  return document.scrollingElement || document.documentElement;
}

export async function perform(action: PageAgentAction, el: HTMLElement | null | undefined, { signal, openScreen }: { signal?: AbortSignal; openScreen?: (screen: string) => void } = {}): Promise<string> {
  const t = action.type;
  if (t === 'click' || t === 'type' || t === 'select') {
    const why = guardElement(el);
    if (why) return why;
  }
  if (t === 'click' && el) {
    await moveCursorTo(el, signal);
    el.focus?.({ preventScroll: true });
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      el.dispatchEvent(new (type.startsWith('pointer') && window.PointerEvent ? PointerEvent : MouseEvent)(type, { bubbles: true, cancelable: true, view: window }));
    }
    el.click();
    await pulse(el, signal);
    return 'ok';
  }
  if (t === 'type' && el) {
    await moveCursorTo(el, signal);
    el.focus?.({ preventScroll: true });
    if (el.isContentEditable) { el.textContent = action.text || ''; el.dispatchEvent(new InputEvent('input', { bubbles: true })); } else setNativeValue(el as HTMLInputElement, action.text || '');
    await pulse(el, signal);
    return 'ok';
  }
  if (t === 'select' && el) {
    await moveCursorTo(el, signal);
    if (el.tagName !== 'SELECT') return 'not a list box: click it instead';
    const selEl = el as HTMLSelectElement;
    const want = String(action.text || '').toLowerCase();
    const opts = Array.from(selEl.options);
    const opt = opts.find((o) => o.text.trim().toLowerCase() === want) || opts.find((o) => o.value.toLowerCase() === want)
      || opts.find((o) => o.text.toLowerCase().includes(want));
    if (!opt) return 'no option "' + action.text + '"';
    if (isBlockedName(opt.text)) return 'I do not choose "' + cleanName(opt.text, 60) + '": that changes the schedule';
    setNativeValue(selEl, opt.value);
    await pulse(el, signal);
    return 'ok';
  }
  if (t === 'press') {
    const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
    if (action.key === 'Enter' && target !== document.body && guardElement(target)) return guardElement(target);
    for (const type of ['keydown', 'keyup']) target.dispatchEvent(new KeyboardEvent(type, { key: action.key, bubbles: true, cancelable: true }));
    return 'ok';
  }
  if (t === 'scroll') {
    const s = scrollTarget();
    s.scrollBy({ top: (action.direction === 'up' ? -1 : 1) * Math.round(s.clientHeight * 0.8) });
    await sleep(300, signal);
    return 'ok';
  }
  if (t === 'open') {
    if (typeof openScreen !== 'function') return 'this page cannot open screens';
    openScreen(action.screen || '');
    await sleep(300, signal);
    return 'ok';
  }
  if (t === 'wait') { await sleep(1000, signal); return 'ok'; }
  return 'unknown action';
}

async function settle(signal?: AbortSignal): Promise<void> {
  const root = document.getElementById('root') || document.body;
  let last = Date.now();
  const mo = new MutationObserver(() => { last = Date.now(); });
  mo.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  const t0 = Date.now();
  try { while (Date.now() - last < 250 && Date.now() - t0 < 2500) await sleep(80, signal); } finally { mo.disconnect(); }
}

export function storeStep(store: any, provider: any, { readOnly = false }: { readOnly?: boolean } = {}) {
  return async ({ goal, snapshot, history }: { goal: string; snapshot: PageAgentSnapshot; history: PageAgentHistoryEntry[] }, signal?: AbortSignal) => {
    if (store?.mode === 'hosted') {
      const r = await fetch('/api/page-agent/step', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, signal,
        body: JSON.stringify({ goal, id: provider?.id, model: provider?.model, snapshot, history, readOnly }),
      });
      let d: any = {};
      try { d = await r.json(); } catch (e) { bestEffort('page agent step: answer is not JSON')(e); }
      if (!r.ok) throw new Error(typeof d.error === 'string' ? d.error : 'HTTP ' + r.status);
      return d;
    }
    if (!store || typeof store.chat !== 'function') throw new Error('No model is set up.');
    const out = await store.chat(provider?.id, provider?.model, '', [{ role: 'user', content: buildPrompt(goal, snapshot, history, { readOnly }) }], null, signal);
    return parseAction(out?.text || '', snapshot, { readOnly });
  };
}

export interface RunPageAgentOptions {
  goal: string;
  step: (input: { goal: string; snapshot: PageAgentSnapshot; history: PageAgentHistoryEntry[] }, signal?: AbortSignal) => Promise<any>;
  screen?: string | (() => string);
  screens?: PageAgentScreenRef[];
  readOnly?: boolean;
  signal?: AbortSignal;
  onEvent?: (ev: Record<string, any>) => void;
  confirm?: (action: PageAgentAction) => Promise<boolean>;
  openScreen?: (screen: string) => void;
  maxSteps?: number;
  root?: ParentNode;
}

export async function runPageAgent({ goal, step, screen = '', screens = [], readOnly = false, signal, onEvent = () => {}, confirm = async () => false, openScreen, maxSteps = MAX_STEPS, root }: RunPageAgentOptions): Promise<{ ok: boolean; steps: number }> {
  const history: PageAgentHistoryEntry[] = [];
  try {
    for (let i = 0; i < maxSteps; i++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const { snap, refs } = snapshotPage({ root: root || document, screen: typeof screen === 'function' ? screen() : screen, screens });
      onEvent({ kind: 'think', count: snap.elements.length });
      const res = await step({ goal, snapshot: snap, history }, signal);
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const a = parseAction(JSON.stringify({ thought: res?.thought || '', action: res?.action || {} }), snap, { readOnly }).action; // checked again here: a changed or fake server can never press a blocked control
      const needs = !!res?.needs_confirm || (a.type === 'click' && isRiskyName(a.name));
      if (a.type === 'done' || a.type === 'ask') {
        onEvent({ kind: a.type, text: a.text || '' });
        return { ok: a.type === 'done', steps: history.length };
      }
      const el = a.ref ? refs.get(a.ref) : null;
      onEvent({ kind: 'act', action: a, thought: res?.thought || '' });
      if (needs) {
        if (el) await moveCursorTo(el, signal);
        if (!(await confirm(a))) {
          el?.classList.remove('ai-target');
          onEvent({ kind: 'stop', reason: 'refused', action: a });
          return { ok: false, steps: history.length };
        }
      }
      let result: string;
      try { result = await perform(a, el, { signal, openScreen }); } catch (e: any) {
        if (e?.name === 'AbortError') throw e;
        result = 'failed: ' + String(e?.message || e);
      }
      history.push({ action: a, result });
      if (result !== 'ok') onEvent({ kind: 'result', text: result });
      await settle(signal);
    }
    onEvent({ kind: 'stop', reason: 'limit', count: maxSteps });
    return { ok: false, steps: history.length };
  } catch (e: any) {
    if (e?.name === 'AbortError') { onEvent({ kind: 'stop', reason: 'user' }); return { ok: false, steps: history.length }; }
    onEvent({ kind: 'error', text: String(e?.message || e) });
    return { ok: false, steps: history.length };
  } finally {
    hideCursor();
    document.querySelectorAll('.ai-target').forEach((n) => n.classList.remove('ai-target'));
  }
}
