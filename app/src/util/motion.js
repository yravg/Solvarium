// The JS half of motion.css (animate-ui's Radix / Base UI motion), installed once from main.jsx like modalFocus, so no component changes:
//   - exit: a dialog, menu or tooltip that React removes is put back as an inert, aria-hidden copy (role, id and data-testid removed)
//     that plays the exit keyframes and then leaves. Only for fixed / absolute layers, so nothing in the page flow moves.
//   - tab ink: every horizontal [role=tablist] gets one underline that slides to the selected tab (opt out: data-tab-ink="off").
// Skipped under reduced motion (the exit keyframes do not exist then) and under WebDriver, so the UI suites see the DOM React renders;
// <html data-motion="on"> turns both on anyway (test:motion-ui).
const KIND = { dialog: 'dialog', alertdialog: 'dialog', menu: 'menu', tooltip: 'tip' };
const EXIT_MAX_MS = 300; // fallback when animationend never fires

/** Pure: the exit kind of a removed element (role, aria-modal, first child's role), or null when it gets no exit. */
export function exitKind(role, modal, childRole, childModal) {
  if (role === 'dialog' && !modal) return 'pop';
  if (KIND[role]) return KIND[role];
  if (!role && (childRole === 'alertdialog' || (childRole === 'dialog' && childModal))) return 'overlay'; // backdrop around a modal
  return null;
}

/** Pure: the ink's offset and width inside the tablist from two client rects and the tablist's scroll / border. */
export function inkBox(tab, list, scrollLeft = 0, scrollTop = 0, clientLeft = 0, clientTop = 0) {
  return { x: tab.left - list.left + scrollLeft - clientLeft, y: tab.bottom - list.top + scrollTop - clientTop - 2, w: tab.width };
}

export function installMotion(doc = typeof document !== 'undefined' ? document : null) {
  const win = doc && doc.defaultView;
  if (!doc || !win || doc.__motion) return null;
  const on = () => doc.documentElement.getAttribute('data-motion') === 'on' || (!win.navigator.webdriver && !win.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const ghost = (m, n) => {
    const c = n.firstElementChild;
    const kind = exitKind(n.getAttribute('role'), n.getAttribute('aria-modal') === 'true', c && c.getAttribute('role'), c && c.getAttribute('aria-modal') === 'true');
    if (!kind || !m.target.isConnected) return;
    const g = n.cloneNode(true);
    for (const el of [g, ...g.querySelectorAll('[id],[data-testid],[role="dialog"],[role="alertdialog"]')]) { el.removeAttribute('id'); el.removeAttribute('data-testid'); el.removeAttribute('role'); el.removeAttribute('aria-modal'); }
    g.setAttribute('aria-hidden', 'true'); g.inert = true; g.setAttribute('data-mo-exit', kind);
    m.target.insertBefore(g, m.nextSibling && m.nextSibling.parentNode === m.target ? m.nextSibling : null);
    const cs = win.getComputedStyle(g);
    if ((cs.position !== 'fixed' && cs.position !== 'absolute') || cs.animationName === 'none') { g.remove(); return; }
    const done = () => g.remove();
    g.addEventListener('animationend', (e) => { if (e.target === g) done(); });
    win.setTimeout(done, EXIT_MAX_MS);
  };

  const inks = () => {
    for (const list of doc.querySelectorAll('[role="tablist"]')) {
      if (list.getAttribute('aria-orientation') === 'vertical' || list.getAttribute('data-tab-ink') === 'off') continue;
      const tab = [...list.querySelectorAll('[role="tab"][aria-selected="true"]')].find(t => t.closest('[role="tablist"]') === list);
      let ink = list.querySelector(':scope > .mo-tab-ink');
      if (!tab || !tab.offsetWidth) { if (ink) ink.style.opacity = '0'; continue; }
      const fresh = !ink;
      if (fresh) {
        ink = doc.createElement('span'); ink.className = 'mo-tab-ink'; ink.setAttribute('aria-hidden', 'true'); ink.style.transition = 'none';
        if (win.getComputedStyle(list).position === 'static') list.style.position = 'relative';
        list.appendChild(ink);
      }
      const b = inkBox(tab.getBoundingClientRect(), list.getBoundingClientRect(), list.scrollLeft, list.scrollTop, list.clientLeft, list.clientTop);
      const t = b.x + 'px ' + b.y + 'px', w = b.w + 'px';
      if (ink.style.translate !== t) ink.style.translate = t;
      if (ink.style.width !== w) ink.style.width = w;
      ink.style.opacity = '';
      if (fresh) win.requestAnimationFrame(() => { ink.style.transition = ''; });
    }
  };
  // ponytail: one full tablist scan per frame that had a DOM change (a handful of tablists); track lists individually if that ever shows in a profile
  let queued = false;
  const queue = () => { if (!queued) { queued = true; win.requestAnimationFrame(() => { queued = false; if (on()) inks(); }); } };

  const mo = new win.MutationObserver((list) => {
    const live = on();
    let dirty = false;
    for (const m of list) {
      const t = m.target;
      if (t.nodeType === 1 && t.closest('[data-mo-exit],.mo-tab-ink')) continue;
      if (m.type === 'childList') {
        if (live) m.removedNodes.forEach(n => { if (n.nodeType === 1 && !n.hasAttribute('data-mo-exit') && !n.classList.contains('mo-tab-ink')) ghost(m, n); });
        if ([...m.addedNodes, ...m.removedNodes].some(n => !(n.nodeType === 1 && (n.hasAttribute('data-mo-exit') || n.classList.contains('mo-tab-ink'))))) dirty = true;
      } else dirty = true;
    }
    if (dirty) queue();
  });
  mo.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected'] });
  win.addEventListener('resize', queue);
  queue();
  const off = () => { mo.disconnect(); win.removeEventListener('resize', queue); delete doc.__motion; };
  doc.__motion = { off };
  return off;
}
