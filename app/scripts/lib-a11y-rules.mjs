// A-02: axe-like accessibility rules in plain JS (no dependency). `auditRoot(selector)` is serialised into the page by Playwright, so it must stay
// self-contained (no closures, no imports). Used by scripts/test-a11y-audit-ui.mjs. Static rules only; the keyboard walk lives in the script.
// Returns [{ rule, sel, text }]: one entry per violating element.
export function auditRoot(selector) {
  const root = document.querySelector(selector);
  if (!root) return [{ rule: 'no-root', sel: selector, text: '' }];
  const out = [];
  const ROLES = new Set('alert alertdialog application article banner button cell checkbox columnheader combobox complementary contentinfo definition dialog directory document feed figure form generic grid gridcell group heading img link list listbox listitem log main marquee math menu menubar menuitem menuitemcheckbox menuitemradio meter navigation none note option presentation progressbar radio radiogroup region row rowgroup rowheader scrollbar search searchbox separator slider spinbutton status switch tab table tablist tabpanel term textbox timer toolbar tooltip tree treegrid treeitem'.split(' '));
  const REQ = { checkbox: ['aria-checked'], radio: ['aria-checked'], switch: ['aria-checked'], menuitemcheckbox: ['aria-checked'], menuitemradio: ['aria-checked'], slider: ['aria-valuenow'], scrollbar: ['aria-valuenow', 'aria-controls'], combobox: ['aria-expanded'], heading: [], option: [], progressbar: [] };
  const FOCUSABLE = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable="true"]';
  const visible = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const ids = (e, a) => (e.getAttribute(a) || '').split(/\s+/).filter(Boolean);
  const textOf = (e) => (e.textContent || '').replace(/\s+/g, ' ').trim();
  const hiddenByAria = (e) => !!e.closest('[aria-hidden="true"]');
  function name(e, depth) {
    depth = depth || 0;
    const lb = ids(e, 'aria-labelledby');
    if (lb.length && depth < 2) { const t = lb.map(i => { const n = document.getElementById(i); return n ? name(n, depth + 1) || textOf(n) : ''; }).join(' ').trim(); if (t) return t; }
    const al = (e.getAttribute('aria-label') || '').trim(); if (al) return al;
    const tag = e.tagName.toLowerCase();
    if (e.labels && e.labels.length) { const t = [...e.labels].map(textOf).join(' ').trim(); if (t) return t; }
    if (tag === 'img') { const a = (e.getAttribute('alt') || '').trim(); if (a) return a; }
    if (tag === 'input' && /^(button|submit|reset)$/.test(e.type) && e.value) return e.value;
    if (tag === 'svg') { const t = e.querySelector(':scope > title'); if (t && textOf(t)) return textOf(t); }
    if (tag === 'fieldset') { const l = e.querySelector(':scope > legend'); if (l && textOf(l)) return textOf(l); }
    if (tag === 'table') { const c = e.querySelector(':scope > caption'); if (c && textOf(c)) return textOf(c); }
    const byContent = /^(button|a|summary|h[1-6]|th|td|label|li|option)$/.test(tag) || /^(button|link|tab|menuitem|menuitemcheckbox|menuitemradio|option|checkbox|radio|switch|heading|cell|gridcell|columnheader|rowheader|treeitem|tooltip|row)$/.test(e.getAttribute('role') || '');
    if (byContent && !/^(input|select|textarea)$/.test(tag)) {
      // name from content: visible text plus the names of images / svgs inside
      let t = '';
      const walk = (n) => { for (const c of n.childNodes) { if (c.nodeType === 3) t += ' ' + c.textContent; else if (c.nodeType === 1 && c.getAttribute('aria-hidden') !== 'true') { const ct = c.tagName.toLowerCase(); if (ct === 'img' && c.alt) t += ' ' + c.alt; else if (c.getAttribute('aria-label')) t += ' ' + c.getAttribute('aria-label'); else walk(c); } } };
      walk(e); t = t.replace(/\s+/g, ' ').trim(); if (t) return t;
    }
    // last fallbacks of the accessible-name computation: title, then the placeholder of a text field
    return (e.getAttribute('title') || (/^(input|textarea)$/.test(tag) ? e.getAttribute('placeholder') : '') || '').trim();
  }
  const add = (rule, e) => out.push({ rule, sel: e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.getAttribute('data-testid') ? '[' + e.getAttribute('data-testid') + ']' : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''), text: (textOf(e) || e.getAttribute('aria-label') || '').slice(0, 40) });
  const all = [root, ...root.querySelectorAll('*')];
  const seen = new Map();
  for (const e of all) {
    if (e.closest('script, style, template')) continue;
    const tag = e.tagName.toLowerCase(), role = (e.getAttribute('role') || '').split(/\s+/)[0], vis = visible(e);
    if (e.id) { if (seen.has(e.id)) add('duplicate-id', e); else seen.set(e.id, 1); }
    if (role && !ROLES.has(role)) add('role-valid', e);
    for (const a of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns']) for (const i of ids(e, a)) if (!document.getElementById(i) && !(a === 'aria-controls' && e.getAttribute('aria-expanded') === 'false')) add('aria-ref-exists', e);
    if (role && REQ[role] && !/^(input)$/.test(tag)) for (const a of REQ[role]) if (!e.hasAttribute(a)) add('aria-required-attr', e);
    const ti = e.getAttribute('tabindex'); if (ti !== null && Number(ti) > 0) add('tabindex-positive', e);
    if (!vis || hiddenByAria(e)) { if (e.matches('[aria-hidden="true"]') && vis && (e.matches(FOCUSABLE) && e.getAttribute('tabindex') !== '-1' && !e.disabled || [...e.querySelectorAll(FOCUSABLE)].some(f => f.getAttribute('tabindex') !== '-1' && !f.disabled && visible(f)))) add('aria-hidden-focus', e); continue; }
    const isButton = tag === 'button' || role === 'button' || (tag === 'input' && /^(button|submit|reset)$/.test(e.type)) || role === 'menuitem' || role === 'tab';
    if (isButton && !name(e)) add('button-name', e);
    if ((tag === 'a' && e.hasAttribute('href') || role === 'link') && !name(e)) add('link-name', e);
    if ((/^(input|select|textarea)$/.test(tag) && !/^(hidden|button|submit|reset|image)$/.test(e.type || '') || /^(textbox|combobox|searchbox|spinbutton|slider|checkbox|radio|switch|listbox)$/.test(role)) && !e.disabled && !name(e)) add('input-name', e);
    if (tag === 'img' && !e.hasAttribute('alt') && role !== 'presentation' && role !== 'none') add('img-alt', e);
    if ((tag === 'svg' || tag === 'img') && role === 'img' && !name(e)) add('img-name', e);
    if ((role === 'dialog' || role === 'alertdialog') && !name(e)) add('dialog-name', e);
    if ((role === 'tablist' || role === 'menu' || role === 'listbox' || role === 'grid' || role === 'treegrid' || role === 'tree' || role === 'radiogroup' || role === 'toolbar') && !name(e)) add('composite-name', e);
    if (role === 'tab' && !e.hasAttribute('aria-selected')) add('aria-required-attr', e);
    if (/^(textbox|combobox|searchbox)$/.test(role) && tag === 'div' && !e.hasAttribute('tabindex') && !e.isContentEditable) add('role-focusable', e);
    if (/^(button|link|tab|menuitem|checkbox|radio|switch|option|slider|treeitem)$/.test(role) && !/^(button|a|input|select|textarea|summary)$/.test(tag) && !e.hasAttribute('tabindex')) {
      // a roving-tabindex composite parent may hold the stop: its focusable ancestor is enough
      const comp = e.closest('[role=tablist],[role=menu],[role=menubar],[role=listbox],[role=grid],[role=treegrid],[role=tree],[role=radiogroup],[role=toolbar]');
      if (!comp && !e.querySelector(FOCUSABLE) && e.getAttribute('aria-disabled') !== 'true') add('role-focusable', e);
    }
    // a pointer-only control (the outermost element that shows the pointer cursor): cursor:pointer, no focus stop on it, inside it or in an ancestor control, and no role that says what it is
    if (!role && !/^(button|a|input|select|textarea|summary|label|option)$/.test(tag) && getComputedStyle(e).cursor === 'pointer' && !(e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer') && !e.hasAttribute('tabindex') && !e.closest('button, a[href], [role=button], [role=link], [role=tab], [role=menuitem], [role=option], [role=row], [role=gridcell], label, [tabindex]') && !e.querySelector(FOCUSABLE) && textOf(e)) add('pointer-only', e);
    if (tag === 'th' && !textOf(e) && !name(e)) add('empty-th', e);
  }
    // (axe td-has-header: a data table of 3 x 3 cells or more has header cells; a two-column key list does not need them)
  for (const t of root.querySelectorAll('table')) if (visible(t) && t.rows.length >= 3 && Math.max(...[...t.rows].map(r => r.cells.length)) >= 3 && !t.querySelector('th') && !t.getAttribute('role')) add('table-header', t);
  return out;
}

/** The static rule ids, for the report and the self-test. */
export const RULES = ['duplicate-id', 'role-valid', 'aria-ref-exists', 'aria-required-attr', 'tabindex-positive', 'aria-hidden-focus', 'button-name', 'link-name', 'input-name', 'img-alt', 'img-name', 'dialog-name', 'composite-name', 'role-focusable', 'pointer-only', 'empty-th', 'table-header'];

/** Synthetic markup: each BAD line must raise exactly its rule, GOOD must raise nothing. */
export const SAMPLE_BAD = {
  'button-name': '<button><svg width="8" height="8"></svg></button>',
  'link-name': '<a href="#x" style="display:inline-block;width:20px;height:10px"></a>',
  'input-name': '<input type="text">',
  'img-alt': '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="4" height="4">',
  'img-name': '<svg role="img" width="8" height="8"></svg>',
  'role-valid': '<div role="buton">x</div>',
  'aria-ref-exists': '<div aria-labelledby="nope">x</div>',
  'aria-required-attr': '<div role="checkbox" tabindex="0">x</div>',
  'tabindex-positive': '<div tabindex="3">x</div>',
  'aria-hidden-focus': '<div aria-hidden="true"><button>hi</button></div>',
  'dialog-name': '<div role="dialog">x</div>',
  'composite-name': '<div role="tablist"><span role="tab" tabindex="0" aria-selected="true">a</span></div>',
  'role-focusable': '<div role="button">go</div>',
  'pointer-only': '<div style="cursor:pointer">click me</div>',
  'duplicate-id': '<p id="d">a</p><p id="d">b</p>',
  'empty-th': '<table><tr><th style="width:20px;height:10px"></th><td>a</td></tr></table>',
  'table-header': '<table><tr><td>a</td><td>b</td><td>c</td></tr><tr><td>d</td><td>e</td><td>f</td></tr><tr><td>g</td><td>h</td><td>i</td></tr></table>',
};
export const SAMPLE_GOOD = '<label>Name <input></label><button aria-label="Close"><svg aria-hidden="true" width="8" height="8"></svg></button><a href="#y">Go</a><img alt="logo" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="4" height="4"><div role="tablist" aria-label="Views"><span role="tab" tabindex="0" aria-selected="true">One</span></div><div role="switch" tabindex="0" aria-checked="false" aria-label="On">x</div><table><tr><th>h</th></tr><tr><td>a</td></tr></table><div aria-hidden="true">decor</div>';

/** Page-side keyboard-walk helpers (self-contained, serialised by Playwright): window.__a11y.start() / step() / missed(). */
export function installWalk() {
  if (window.__a11y) return;
  const Q = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable="true"]';
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const rootEl = () => document.querySelector('[data-ws-harness]');
  const folded = (e) => { for (let d = e.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) { const sm = e.closest('summary'); if (!d.open && !(sm && sm.parentElement === d)) return true; } return false; };   // the body of a closed <details> (L-01 folds the unchanged F19 sections) takes no Tab
  const stops = () => [...rootEl().querySelectorAll(Q)].filter(e => e.id !== '__a11y_start' && !e.disabled && e.getAttribute('tabindex') !== '-1' && vis(e) && !folded(e) && !e.closest('[aria-hidden="true"], [inert]')
    && !(e.tagName === 'INPUT' && e.type === 'radio' && !e.checked && rootEl().querySelector('input[type=radio][name="' + e.name + '"]:checked')));
  const snap1 = (e) => { const s = getComputedStyle(e); return [s.outlineStyle, s.outlineWidth, s.boxShadow, s.borderColor, s.backgroundColor, s.color, s.textDecorationLine].join('|'); };
  const snap = (e) => snap1(e) + (e.parentElement ? '#' + snap1(e.parentElement) : '');   // a field may show focus on its wrapper (:focus-within)
  const txt = (e) => (e.textContent || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 30);
  const label = (e) => e.tagName.toLowerCase() + (e.getAttribute('data-testid') ? '[' + e.getAttribute('data-testid') + ']' : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/)[0] : '');
  window.__a11y = {
    seen: new Set(), prev: null,
    start() { const r = rootEl(); let s = document.getElementById('__a11y_start'); if (s) s.remove(); s = document.createElement('button'); s.id = '__a11y_start'; s.setAttribute('aria-hidden', 'true'); s.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0'; r.insertBefore(s, r.firstChild); s.focus(); this.seen = new Set(); this.prev = null; return stops().length; },
    async step() {
      const current = document.activeElement, previous = this.prev?.el;
      const measured = new Set([current, current?.parentElement, previous, previous?.parentElement]);
      const animatingFocus = [...measured].some(e => e?.getAnimations().some(animation => animation.pending || animation.playState === 'running'));
      if (animatingFocus) await new Promise(resolve => setTimeout(resolve, 160));
      const a = document.activeElement, p = this.prev;
      // the previous stop is blurred now: did its look change while it was focused?
      const judged = p && p.el !== a && p.el.isConnected ? { sel: p.sel, text: p.text, visible: p.visible || snap(p.el) !== p.s1 } : null;
      if (!a || !rootEl().contains(a)) { this.prev = null; return { out: true, judged }; }
      const idx = stops().indexOf(a), s = getComputedStyle(a), fresh = !this.seen.has(a); this.seen.add(a);
      const cur = { el: a, sel: label(a), text: txt(a), s1: snap(a), visible: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' };
      if (p && p.el === a) cur.visible = cur.visible || p.visible;   // a date input keeps focus over its sub-fields: judge the stop on its first look
      this.prev = cur;
      return { idx, fresh, sel: cur.sel, text: cur.text, judged };
    },
    missed() { return stops().filter(e => !this.seen.has(e)).map(e => ({ rule: 'tab-unreached', sel: label(e), text: txt(e) })); },
  };
}
