/* Solvarium public site: behaviour. No dependencies, no third-party calls.
   Content is visible without this file; everything here only adds motion, language and the form. */
(() => {
  'use strict';

  // Where demo requests go. On Netlify leave formEndpoint empty: Netlify Forms receives the POST to "/".
  // Any other endpoint is a third party: add its origin to connect-src and form-action in _headers first.
  const CONFIG = { formEndpoint: '', contactEmail: '' };

  const doc = document;
  const root = doc.documentElement;
  root.classList.add('js'); // CSS stacks the engine steps only when this script runs
  const $ = (s, el = doc) => el.querySelector(s);
  const $$ = (s, el = doc) => Array.from(el.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rmq = window.matchMedia('(prefers-reduced-motion: reduce)');
  let motion = !rmq.matches;
  root.classList.toggle('motion', motion);
  if (rmq.addEventListener) rmq.addEventListener('change', (e) => { motion = !e.matches; root.classList.toggle('motion', motion); layoutCable(); });

  /* ---------------- language ---------------- */
  const DICT = window.SOLV_I18N || { en: {}, id: {} };
  let lang = 'en';
  const enHTML = new WeakMap();
  const enAttr = new WeakMap();
  const tr = (key, vars) => {
    let s = (DICT[lang] && DICT[lang][key]) || DICT.en[key] || key;
    if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  };
  function pickLang() {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'id' || q === 'en') return q;
    try { const s = localStorage.getItem('solv.lang'); if (s === 'id' || s === 'en') return s; } catch (_) { /* storage blocked */ }
    const langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']).map((l) => String(l).toLowerCase());
    return langs[0] && (langs[0].startsWith('id') || langs[0].startsWith('in')) ? 'id' : 'en';
  }
  function applyLang(next, save) {
    lang = next === 'id' ? 'id' : 'en';
    root.lang = lang;
    $$('[data-i18n]').forEach((el) => {
      if (!enHTML.has(el)) enHTML.set(el, el.innerHTML);
      const v = lang === 'id' ? DICT.id[el.dataset.i18n] : null;
      el.innerHTML = v != null ? v : enHTML.get(el);
    });
    $$('[data-i18n-attr]').forEach((el) => {
      let saved = enAttr.get(el);
      if (!saved) { saved = {}; enAttr.set(el, saved); }
      el.dataset.i18nAttr.split(';').forEach((pair) => {
        const [attr, key] = pair.split(':');
        if (!(attr in saved)) saved[attr] = el.getAttribute(attr);
        const v = lang === 'id' ? DICT.id[key] : null;
        el.setAttribute(attr, v != null ? v : saved[attr]);
      });
    });
    $$('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    if (save) { try { localStorage.setItem('solv.lang', lang); } catch (_) { /* storage blocked */ } }
    renderStage(currentStep, true);
    renderPermit();
    scheduleLayout();
  }

  /* ---------------- privacy meter: counted from the browser's own resource log ---------------- */
  function countThirdParty() {
    let n = 0;
    try {
      performance.getEntriesByType('resource').forEach((e) => {
        try { const u = new URL(e.name, location.href); if (/^https?:$/.test(u.protocol) && u.origin !== location.origin) n += 1; } catch (_) { /* not a URL */ }
      });
    } catch (_) { /* no resource timing */ }
    return n;
  }
  function updateMeter() {
    const n = countThirdParty();
    $$('.js-3p').forEach((el) => { el.textContent = String(n); });
    const c = doc.cookie ? doc.cookie.split(';').filter((x) => x.trim()).length : 0;
    $$('.js-cookies').forEach((el) => { el.textContent = String(c); });
  }
  try { new PerformanceObserver(updateMeter).observe({ type: 'resource', buffered: true }); } catch (_) { /* old browser */ }

  /* ---------------- header ---------------- */
  const station = $('.station');
  const menuBtn = $('.menu-btn');
  function closeMenu() { station.classList.remove('nav-open'); menuBtn.setAttribute('aria-expanded', 'false'); }
  menuBtn.addEventListener('click', () => {
    const open = !station.classList.contains('nav-open');
    station.classList.toggle('nav-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  $$('.nav a').forEach((a) => a.addEventListener('click', closeMenu));
  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && station.classList.contains('nav-open')) { closeMenu(); menuBtn.focus(); }
  });
  $$('.lang button').forEach((b) => b.addEventListener('click', () => applyLang(b.dataset.lang, true)));

  // CTA links pre-select what the visitor asked for
  $$('[data-interest]').forEach((a) => a.addEventListener('click', () => {
    const sel = $('#f-interest');
    if (sel) sel.value = a.dataset.interest;
  }));

  // nav highlight
  const navLinks = $$('.nav a');
  const navObs = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      navLinks.forEach((a) => a.setAttribute('aria-current', String(a.getAttribute('href') === '#' + en.target.id)));
    });
  }, { rootMargin: '-45% 0px -50% 0px' }) : null;
  if (navObs) navLinks.forEach((a) => { const h = a.getAttribute('href') || ''; const t = h.startsWith('#') ? $(h) : null; if (t) navObs.observe(t); });

  /* ---------------- reveal (one grammar: ground, colour, key ink) ---------------- */
  const revObs = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); revObs.unobserve(en.target); } });
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' }) : null;
  $$('[data-reveal]').forEach((el) => (revObs ? revObs.observe(el) : el.classList.add('in')));

  /* ---------------- tag physics: damped pendulum around the grommet ---------------- */
  const swings = $$('[data-swing]').map((el) => {
    const w = el.offsetWidth || 300;
    const big = w > 480;
    return { el, a: 0, v: 0, k: big ? 26 : 46, c: big ? 3.6 : 4.4, max: big ? 1.4 : 4.5, gain: big ? 0.0016 : 0.0055, vis: false, hold: false };
  });
  let raf = 0;
  let lastT = 0;
  function wake() { if (!raf && motion) { lastT = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(now) {
    const dt = Math.min(0.033, (now - lastT) / 1000 || 0.016);
    lastT = now;
    let live = false;
    for (const s of swings) {
      if (s.a === 0 && s.v === 0) continue;
      s.v += (-s.k * s.a - s.c * s.v) * dt;
      s.a += s.v * dt;
      if (s.a > s.max) { s.a = s.max; s.v *= -0.35; } else if (s.a < -s.max) { s.a = -s.max; s.v *= -0.35; }
      if (Math.abs(s.a) < 0.004 && Math.abs(s.v) < 0.01) { s.a = 0; s.v = 0; s.el.style.transform = ''; continue; }
      s.el.style.transform = 'rotate(' + s.a.toFixed(3) + 'deg)';
      live = true;
    }
    raf = live ? requestAnimationFrame(tick) : 0;
  }
  function kick(s, dv) { if (!motion || s.hold) return; s.v += dv; if (s.a === 0) s.a = 0.0001; wake(); }
  if ('IntersectionObserver' in window) {
    const swObs = new IntersectionObserver((entries) => entries.forEach((en) => {
      const s = swings.find((x) => x.el === en.target);
      if (s) s.vis = en.isIntersecting;
    }));
    swings.forEach((s) => swObs.observe(s.el));
  }
  // a form being filled in does not swing
  swings.forEach((s) => {
    s.el.addEventListener('focusin', () => { s.hold = true; s.a = 0; s.v = 0; s.el.style.transform = ''; });
    s.el.addEventListener('focusout', () => { s.hold = false; });
  });
  // a passing pointer nudges a tag from the side it came in
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    swings.forEach((s) => s.el.addEventListener('pointerenter', (e) => {
      const r = s.el.getBoundingClientRect();
      kick(s, (e.clientX < r.left + r.width / 2 ? -1 : 1) * (s.max * 2.2));
    }));
  }

  /* ---------------- scroll loop ---------------- */
  let lastY = window.scrollY;
  let lastScrollT = performance.now();
  let ticking = false;
  function onScroll() {
    const now = performance.now();
    const y = window.scrollY;
    const vel = (y - lastY) / Math.max(8, now - lastScrollT) * 1000; // px per s
    lastY = y; lastScrollT = now;
    if (motion && Math.abs(vel) > 40) swings.forEach((s) => { if (s.vis) kick(s, clamp(-vel * s.gain, -s.max * 3, s.max * 3)); });
    if (!ticking) { ticking = true; requestAnimationFrame(frame); }
  }
  function frame() {
    ticking = false;
    engineFromScroll(); // reads layout first, then everything below only writes
    station.classList.toggle('is-scrolled', window.scrollY > 8);
    drawCable();
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  /* ---------------- the cable ---------------- */
  const cable = $('.cable-layer');
  const NS = 'http://www.w3.org/2000/svg';
  const cMask = doc.createElementNS(NS, 'mask');
  cMask.id = 'cable-mask';
  cMask.setAttribute('maskUnits', 'userSpaceOnUse');
  const cReveal = doc.createElementNS(NS, 'path');
  cReveal.setAttribute('fill', 'none');
  cReveal.setAttribute('stroke', '#fff');
  cReveal.setAttribute('stroke-width', '20');
  cReveal.setAttribute('stroke-linecap', 'round');
  cMask.appendChild(cReveal);
  const cDefs = doc.createElementNS(NS, 'defs');
  cDefs.appendChild(cMask);
  const cGroup = doc.createElementNS(NS, 'g');
  cGroup.setAttribute('mask', 'url(#cable-mask)');
  $$('path', cable).forEach((p) => cGroup.appendChild(p));
  $('.cable-shadow', cGroup).setAttribute('transform', 'translate(2 5)');
  cable.appendChild(cDefs);
  cable.appendChild(cGroup);
  let lut = [];
  let cLen = 0;
  let mainTop = 0;

  function gutterX() {
    const w = doc.documentElement.clientWidth;
    const g = clamp(w * 0.04, 16, 48);
    const wrap = Math.min(1200, w - 2 * g);
    return Math.max(8, (w - wrap) / 4);
  }
  function layoutCable() {
    const main = $('#main');
    const mr = main.getBoundingClientRect();
    mainTop = mr.top + window.scrollY;
    const W = main.clientWidth;
    const H = main.offsetHeight; // not scrollHeight: the cable layer itself would inflate it
    cable.setAttribute('width', String(W));
    cable.setAttribute('height', String(H));
    cable.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    cMask.setAttribute('x', '0'); cMask.setAttribute('y', '0');
    cMask.setAttribute('width', String(W)); cMask.setAttribute('height', String(H));
    const gx = gutterX();
    const pos = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - mr.left, y: r.top - mr.top, w: r.width, h: r.height }; };
    const start = $('#hero-lock');
    const end = $('#final-lock');
    if (!start || !end || !start.getClientRects().length) return;
    const s = pos(start);
    const S = { x: s.x + s.w / 2, y: s.y + s.h * 0.14 };
    let d = 'M' + S.x.toFixed(1) + ' ' + S.y.toFixed(1);
    const g1y = S.y + Math.max(150, s.h * 1.1);
    d += ' C' + S.x.toFixed(1) + ' ' + (S.y + 120).toFixed(1) + ' ' + (gx + (S.x - gx) * 0.3).toFixed(1) + ' ' + g1y.toFixed(1) + ' ' + gx.toFixed(1) + ' ' + g1y.toFixed(1);
    let y = g1y;
    $$('[data-anchor]').forEach((el) => {
      const kind = el.dataset.anchor;
      if (kind === 'center-top' || !el.getClientRects().length) return;
      const p = pos(el);
      const ay = kind === 'left-mid' ? p.y + p.h / 2 : p.y + 26;
      if (ay < y + 60) return;
      const ax = kind === 'left-mid' ? p.x + 4 : p.x - 10;
      d += ' L' + gx.toFixed(1) + ' ' + (ay - 70).toFixed(1);
      d += ' C' + gx.toFixed(1) + ' ' + (ay - 30).toFixed(1) + ' ' + ax.toFixed(1) + ' ' + (ay - 22).toFixed(1) + ' ' + ax.toFixed(1) + ' ' + ay.toFixed(1);
      d += ' C' + ax.toFixed(1) + ' ' + (ay + 22).toFixed(1) + ' ' + gx.toFixed(1) + ' ' + (ay + 30).toFixed(1) + ' ' + gx.toFixed(1) + ' ' + (ay + 70).toFixed(1);
      y = ay + 70;
    });
    const e = pos(end);
    const E = { x: e.x + e.w / 2, y: e.y + e.h * 0.14 };
    const twoCol = getComputedStyle($('.final-grid')).gridTemplateColumns.split(' ').length > 1;
    if (twoCol) {
      const band = E.y - Math.min(140, Math.max(80, e.y - y - 10));
      d += ' L' + gx.toFixed(1) + ' ' + (band - 40).toFixed(1);
      d += ' C' + gx.toFixed(1) + ' ' + band.toFixed(1) + ' ' + E.x.toFixed(1) + ' ' + (band - 10).toFixed(1) + ' ' + E.x.toFixed(1) + ' ' + E.y.toFixed(1);
    } else {
      d += ' L' + gx.toFixed(1) + ' ' + (E.y - 70).toFixed(1);
      d += ' C' + gx.toFixed(1) + ' ' + (E.y - 10).toFixed(1) + ' ' + (E.x - 90).toFixed(1) + ' ' + E.y.toFixed(1) + ' ' + E.x.toFixed(1) + ' ' + E.y.toFixed(1);
    }
    $$('path', cGroup).forEach((p) => p.setAttribute('d', d));
    cReveal.setAttribute('d', d);
    cLen = cReveal.getTotalLength();
    lut = [];
    for (let l = 0; l <= cLen; l += 10) lut.push([l, cReveal.getPointAtLength(l).y]);
    lut.push([cLen, cReveal.getPointAtLength(cLen).y]);
    cReveal.style.strokeDasharray = cLen + ' ' + (cLen + 40);
    drawCable(true);
  }
  let shownLen = 0;
  function drawCable() {
    if (!cLen) return;
    let drawn = cLen;
    if (motion) {
      const target = window.scrollY + window.innerHeight * 0.82 - mainTop;
      let lo = 0; let hi = lut.length - 1;
      if (lut[hi][1] <= target) drawn = cLen;
      else {
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lut[mid][1] <= target) lo = mid; else hi = mid - 1; }
        drawn = lut[lo][0];
      }
      drawn = Math.max(drawn, Math.min(cLen, 260 * introProgress));
    }
    if (Math.abs(drawn - shownLen) < 0.5 && arguments[0] !== true) return;
    shownLen = drawn;
    cReveal.style.strokeDashoffset = String(cLen - drawn);
  }
  let layoutQueued = false;
  function scheduleLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    requestAnimationFrame(() => { layoutQueued = false; layoutCable(); });
  }
  if ('ResizeObserver' in window) new ResizeObserver(scheduleLayout).observe($('#main'));
  window.addEventListener('resize', scheduleLayout);

  /* ---------------- engine stage: one demonstration schedule ---------------- */
  // Synthetic offshore jacket installation. Crew limit 3; activities needing crew: A40 A50 A80 A90 (2) A100 (1) A110 (2).
  const SPAN = 44;
  const ACTS = [
    ['A10', 'Mobilise heavy-lift vessel', 6, 0], ['A20', 'Jacket load-out, sea-fastening', 5, 0], ['A30', 'Tow jacket to field', 4, 0],
    ['A40', 'Jacket lift and set-down', 3, 2], ['A50', 'Pile installation', 6, 2], ['A60', 'Topsides load-out', 4, 0],
    ['A70', 'Tow topsides', 3, 0], ['A80', 'Topsides lift', 2, 2], ['A90', 'Hook-up', 8, 2],
    ['A100', 'Pre-commissioning', 6, 1], ['A110', 'Pipeline tie-in', 7, 2], ['A120', 'Ready for start-up', 0, 0],
  ];
  const CPM = { A10: 0, A20: 0, A30: 5, A40: 9, A50: 12, A60: 0, A70: 4, A80: 18, A90: 20, A100: 28, A110: 12, A120: 34 };
  const NAIVE = Object.assign({}, CPM, { A110: 12, A50: 19, A80: 25, A90: 27, A100: 35, A120: 41 });
  const OPT = Object.assign({}, CPM, { A50: 12, A80: 18, A90: 20, A100: 28, A110: 28, A120: 35 });
  const CRIT = {
    cpm: ['A20', 'A30', 'A40', 'A50', 'A80', 'A90', 'A100', 'A120'],
    naive: ['A20', 'A30', 'A40', 'A110', 'A50', 'A80', 'A90', 'A100', 'A120'],
    opt: ['A20', 'A30', 'A40', 'A50', 'A80', 'A90', 'A110', 'A120'],
  };
  const FLOAT = { A10: 3, A60: 11, A70: 11, A110: 15 };
  const RISK = [2, 4, 7, 12, 19, 28, 39, 52, 66, 79, 90, 98, 100, 95, 85, 72, 58, 44, 32, 22, 14, 8, 5, 2];
  const RISK_FROM = 33; const RISK_STEP = 0.5;
  const DCMA = ['pass', 'pass', 'pass', 'pass', 'fail', 'pass', 'pass', 'pass', 'pass', 'pass', 'na', 'pass', 'na', 'na'];
  const DCMA_NAMES = ['Logic', 'Leads', 'Lags', 'Relationship types', 'Hard constraints', 'High float', 'Negative float', 'High duration', 'Invalid dates', 'Resources', 'Missed tasks', 'Critical path test', 'CPLI', 'BEI'];
  const STEPS = [
    { pos: CPM, crit: null, float: false, finish: null },
    { pos: CPM, crit: 'cpm', float: true, finish: 34 },
    { pos: CPM, crit: 'cpm', float: true, finish: 34, over: true },
    { pos: NAIVE, crit: 'naive', float: false, finish: 41 },
    { pos: OPT, crit: 'opt', float: false, finish: 35, ghost: 41 },
    { pos: OPT, crit: 'opt', float: false, finish: 35 },
    { pos: OPT, crit: 'opt', float: false, finish: 35, risk: true },
  ];
  const stage = $('#stage');
  const ganttEl = $('#gantt');
  const bars = {};
  function buildGantt(host, list, span, store) {
    host.style.setProperty('--span', String(span));
    const names = doc.createElement('div'); names.className = 'g-names';
    const track = doc.createElement('div'); track.className = 'g-track';
    const grid = doc.createElement('div'); grid.className = 'g-grid';
    track.appendChild(grid);
    list.forEach(([id, name, dur]) => {
      const n = doc.createElement('div');
      n.innerHTML = '<span class="mono"></span><span class="nm"></span>';
      n.firstChild.textContent = id; n.lastChild.textContent = name;
      n.title = id + ' ' + name;
      names.appendChild(n);
      const row = doc.createElement('div'); row.className = 'row';
      const fl = doc.createElement('i'); fl.className = 'g-float';
      const b = doc.createElement('i'); b.className = 'g-bar' + (dur === 0 ? ' ms' : '');
      b.style.setProperty('--d', String(dur));
      row.appendChild(fl); row.appendChild(b);
      track.appendChild(row);
      store[id] = { b, fl, dur };
    });
    host.appendChild(names); host.appendChild(track);
    return track;
  }
  let track = null;
  let finishLine = null; let ghostLine = null;
  const histCols = [];
  if (stage) {
    track = buildGantt(ganttEl, ACTS, SPAN, bars);
    finishLine = doc.createElement('div'); finishLine.className = 'g-line finish'; finishLine.innerHTML = '<span></span>';
    ghostLine = doc.createElement('div'); ghostLine.className = 'g-line ghost'; ghostLine.innerHTML = '<span></span>';
    track.appendChild(ghostLine); track.appendChild(finishLine);
    const hc = $('#hist .cols');
    for (let i = 0; i < SPAN; i++) { const c = doc.createElement('i'); hc.appendChild(c); histCols.push(c); }
    const lim = doc.createElement('div'); lim.className = 'limit'; lim.innerHTML = '<span></span>'; hc.appendChild(lim);
    const dc = $('#dcma');
    DCMA.forEach((st, i) => { const t = doc.createElement('span'); t.className = 'dt' + (st === 'pass' ? '' : ' ' + st); t.textContent = String(i + 1); t.title = (i + 1) + ' ' + DCMA_NAMES[i]; dc.appendChild(t); });
    const rc = $('#risk .cols');
    RISK.forEach((h) => { const c = doc.createElement('i'); c.style.setProperty('--h', String(h)); rc.appendChild(c); });
    const total = RISK.reduce((a, b) => a + b, 0);
    let acc = 0; const pIdx = {};
    RISK.forEach((h, i) => { acc += h; if (pIdx.p50 == null && acc >= total * 0.5) pIdx.p50 = i; if (pIdx.p80 == null && acc >= total * 0.8) pIdx.p80 = i; });
    ['p50', 'p80'].forEach((k) => {
      const p = doc.createElement('div'); p.className = 'p'; p.dataset.k = k;
      p.style.setProperty('--x', String(((pIdx[k] + 0.5) / RISK.length) * 100));
      p.dataset.day = String(Math.round(RISK_FROM + (pIdx[k] + 0.5) * RISK_STEP));
      p.innerHTML = '<span></span>';
      rc.appendChild(p);
    });
  }
  function usage(pos) {
    const u = new Array(SPAN).fill(0);
    ACTS.forEach(([id, , dur, crew]) => { for (let d = pos[id]; d < pos[id] + dur && d < SPAN; d++) u[d] += crew; });
    return u;
  }
  let currentStep = 0;
  function renderStage(step, force) {
    if (!stage) return;
    if (step === currentStep && !force) return;
    currentStep = step;
    const st = STEPS[step];
    stage.dataset.step = String(step);
    stage.classList.toggle('show-float', !!st.float);
    const crit = st.crit ? CRIT[st.crit] : [];
    Object.keys(bars).forEach((id) => {
      const o = bars[id];
      o.b.style.setProperty('--s', String(st.pos[id]));
      o.b.classList.toggle('crit', crit.includes(id) && o.dur > 0);
      o.b.classList.toggle('raw', !st.crit);
      if (FLOAT[id] && st.pos === CPM) { o.fl.style.setProperty('--e', String(st.pos[id] + o.dur)); o.fl.style.setProperty('--f', String(FLOAT[id])); }
      else { o.fl.style.setProperty('--e', String(st.pos[id] + o.dur)); o.fl.style.setProperty('--f', '0'); }
    });
    if (st.finish) {
      finishLine.style.setProperty('--x', String(st.finish));
      finishLine.firstChild.textContent = tr('js.day', { n: st.finish });
      finishLine.classList.toggle('right', st.finish > 38);
      finishLine.hidden = false;
    } else finishLine.hidden = true;
    ghostLine.classList.toggle('on', !!st.ghost);
    if (st.ghost) { ghostLine.style.setProperty('--x', String(st.ghost)); ghostLine.firstChild.textContent = tr('js.day', { n: st.ghost }); ghostLine.classList.add('right'); }
    const u = usage(st.pos);
    histCols.forEach((c, i) => { c.style.setProperty('--u', String(Math.min(u[i], 5))); c.classList.toggle('over', u[i] > 3); });
    const lim = $('#hist .limit span'); if (lim) lim.textContent = tr('js.limit');
    $$('#risk .p').forEach((p) => { p.firstChild.textContent = (p.dataset.k === 'p50' ? 'P50 ' : 'P80 ') + tr('js.day', { n: p.dataset.day }); });
    const fv = $('#finish-val');
    if (st.risk) fv.textContent = 'P50 ' + tr('js.day', { n: $('#risk .p[data-k="p50"]').dataset.day }) + ' · P80 ' + tr('js.day', { n: $('#risk .p[data-k="p80"]').dataset.day });
    else if (st.finish) fv.textContent = tr('js.day', { n: st.finish }) + (st.over ? ' · ' + tr('js.overCrew') : '');
    else fv.textContent = tr('js.notyet');
    $$('#steps .step').forEach((s) => s.classList.toggle('on', Number(s.dataset.step) === step));
    $$('.step-dots i').forEach((d, i) => d.classList.toggle('on', i === step));
    $$('.lid-hasp .slot').forEach((sl, i) => sl.classList.toggle('locked', i <= step)); // one more padlock per step
    const sc = $('#step-count'); if (sc) sc.textContent = (step + 1) + ' / ' + STEPS.length;
  }
  const engineScroll = $('#engine-scroll');
  const narrow = window.matchMedia('(max-width: 920px)');
  function engineFromScroll() {
    if (!engineScroll || narrow.matches) return;
    const r = engineScroll.getBoundingClientRect();
    const total = r.height - window.innerHeight;
    const p = clamp((64 - r.top) / Math.max(1, total), 0, 0.9999);
    renderStage(Math.floor(p * STEPS.length));
  }
  // phones: the steps are a horizontal snap carousel; the card centred in it sets the stage
  const stepsEl = $('#steps');
  if (stepsEl && 'IntersectionObserver' in window) {
    const stepObs = new IntersectionObserver((entries) => {
      if (!narrow.matches) return;
      entries.forEach((en) => { if (en.isIntersecting) renderStage(Number(en.target.dataset.step)); });
    }, { root: stepsEl, threshold: 0.6 });
    $$('.step', stepsEl).forEach((s) => stepObs.observe(s));
    const tabStop = () => {
      if (narrow.matches) { stepsEl.setAttribute('tabindex', '0'); stepsEl.setAttribute('role', 'region'); stepsEl.setAttribute('aria-label', tr('js.steps')); }
      else { stepsEl.removeAttribute('tabindex'); stepsEl.removeAttribute('role'); stepsEl.removeAttribute('aria-label'); }
    };
    tabStop();
    if (narrow.addEventListener) narrow.addEventListener('change', tabStop);
  }
  // keyboard and screen-reader users can still step through the stage from the step dots' text
  if (engineScroll) engineScroll.style.setProperty('--steps', String(STEPS.length));

  /* ---------------- the permit ---------------- */
  const PERMIT_ACTS = ACTS.filter(([id]) => ['A50', 'A90', 'A100', 'A110'].includes(id));
  const miniBars = {};
  const miniHost = $('#mini');
  if (miniHost) buildGantt(miniHost, PERMIT_ACTS, 40, miniBars);
  let permitState = 'wait';
  function renderPermit() {
    if (!miniHost) return;
    const signed = permitState === 'signed';
    ['A50', 'A90', 'A100'].forEach((id) => miniBars[id].b.style.setProperty('--s', String(OPT[id])));
    miniBars.A110.b.style.setProperty('--s', String(signed ? 28 : 12));
    miniBars.A110.b.classList.toggle('crit', !signed);
    const status = $('#permit-status');
    status.textContent = tr(signed ? 'js.signed' : permitState === 'rejected' ? 'js.rejected' : 'js.wait');
    status.classList.toggle('ok', signed);
    $('#permit-sign').classList.toggle('signed', signed);
    $('#sign-btn').hidden = signed;
    $('#reject-btn').hidden = signed;
    $('#undo-btn').hidden = !signed;
  }
  const permitTag = swings.find((s) => s.el.id === 'permit-tag');
  const planSkedy = $('.permit-skedy');
  function setPose(el, pose, ms) {
    if (!el) return;
    const base = el.dataset.pose;
    el.classList.remove('pose-wave', 'pose-think', 'pose-plan', 'pose-secure', 'pose-cheer');
    el.classList.add(pose);
    if (ms) setTimeout(() => { el.classList.remove(pose); el.classList.add(base); }, ms);
  }
  if (miniHost) {
    $('#sign-btn').addEventListener('click', () => { permitState = 'signed'; renderPermit(); if (permitTag) kick(permitTag, 14); setPose(planSkedy, 'pose-cheer', 2600); $('#undo-btn').focus(); });
    $('#reject-btn').addEventListener('click', () => { permitState = 'rejected'; renderPermit(); if (permitTag) kick(permitTag, -8); });
    $('#undo-btn').addEventListener('click', () => { permitState = 'wait'; renderPermit(); $('#sign-btn').focus(); });
  }

  /* ---------------- benchmark race ---------------- */
  const race = $('#race');
  if (race && 'IntersectionObserver' in window) {
    const counts = $$('.js-count', race);
    if (motion) counts.forEach((c) => { c.textContent = '0'; });
    const rObs = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      rObs.disconnect();
      race.classList.add('in');
      if (!motion) { counts.forEach((c) => { c.textContent = c.dataset.to; }); return; }
      const t0 = performance.now();
      const step = (now) => {
        const k = clamp((now - t0) / 1400, 0, 1);
        const e = 1 - Math.pow(1 - k, 4);
        counts.forEach((c) => { c.textContent = String(Math.round(Number(c.dataset.to) * e)); });
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { threshold: 0.4 });
    rObs.observe(race);
  } else if (race) race.classList.add('in');

  /* ---------------- the form: hang your tag ---------------- */
  const form = $('#demo-form');
  const finalLock = $('#final-lock');
  const formTag = swings.find((s) => s.el === form);
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function markField(el, ok) {
    const box = el.closest('.inp, .check');
    box.classList.toggle('bad', !ok);
    const err = box.querySelector('.err');
    if (ok) { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
    else { el.setAttribute('aria-invalid', 'true'); if (err) el.setAttribute('aria-describedby', err.id); }
  }
  function fieldOk(id, test) {
    const el = $('#' + id);
    const ok = test(el.value.trim());
    markField(el, ok);
    return ok;
  }
  if (form) {
    form.noValidate = true; // without this script the browser's own required / type=email checks still run
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('#form-msg');
      msg.className = 'form-msg';
      const okName = fieldOk('f-name', (v) => v.length > 1);
      const okCo = fieldOk('f-company', (v) => v.length > 1);
      const okMail = fieldOk('f-email', (v) => EMAIL.test(v));
      const consent = $('#f-consent');
      markField(consent, consent.checked);
      if (!(okName && okCo && okMail && consent.checked)) {
        msg.textContent = tr('js.fix');
        msg.classList.add('bad');
        const first = $('.inp.bad input, .inp.bad select', form) || (!consent.checked ? consent : null);
        if (first) first.focus();
        return;
      }
      const btn = $('#submit-btn');
      btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
      msg.textContent = tr('js.sending');
      const data = new FormData(form);
      const done = (text) => {
        msg.textContent = text || tr('js.sent'); msg.classList.add('ok');
        if (finalLock) finalLock.classList.add('shut');
        if (formTag) { formTag.hold = false; kick(formTag, 6); }
        setPose($('#final-skedy'), 'pose-cheer', 3200);
        form.reset();
      };
      try {
        if (data.get('company_url')) { done(); return; } // honeypot: pretend, send nothing
        if (location.protocol === 'file:') { done(tr('js.offline') + (CONFIG.contactEmail ? ' ' + tr('js.orEmail', { email: CONFIG.contactEmail }) : '')); return; } // one-file copy opened from disk: no server, say so
        let res;
        if (CONFIG.formEndpoint) res = await fetch(CONFIG.formEndpoint, { method: 'POST', body: data, headers: { Accept: 'application/json' } });
        else res = await fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString() });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        done();
      } catch (_) {
        msg.textContent = tr('js.failed') + (CONFIG.contactEmail ? ' ' + tr('js.orEmail', { email: CONFIG.contactEmail }) : '');
        msg.classList.add('bad');
      } finally {
        btn.removeAttribute('aria-busy'); btn.disabled = false;
      }
    });
    ['f-name', 'f-company', 'f-email'].forEach((id) => $('#' + id).addEventListener('input', (ev) => markField(ev.target, true)));
    $('#f-consent').addEventListener('change', (ev) => { if (ev.target.checked) markField(ev.target, true); });
  }

  /* ---------------- Skedy: one SVG source, cloned per pose ---------------- */
  const ASSET_BASE = (() => {
    const s = doc.querySelector('script[src*="site.js"]');
    if (s && s.src) {
      try { return new URL('.', s.src).pathname; } catch (_) { /* ignore */ }
    }
    return 'assets/';
  })();
  async function loadSkedy() {
    const wraps = $$('.sk-wrap');
    if (!wraps.length) return;
    try {
      const res = await fetch(ASSET_BASE + 'skedy.svg');
      if (!res.ok) return;
      const tpl = doc.createElement('template');
      tpl.innerHTML = (await res.text()).replace(/<\?xml[^>]*>/, '');
      const svg = tpl.content.querySelector('svg');
      if (!svg) return;
      svg.querySelectorAll('style, title, script').forEach((n) => n.remove());
      ['role', 'aria-label', 'width', 'height'].forEach((a) => svg.removeAttribute(a));
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');
      wraps.forEach((w) => { w.classList.add(w.dataset.pose); w.appendChild(svg.cloneNode(true)); });
    } catch (_) { /* decorative: the page works without Skedy */ }
  }

  /* ---------------- hero: the lock snaps shut ---------------- */
  let introProgress = 1;
  function heroIntro() {
    const lock = $('#hero-lock');
    const tag = swings.find((s) => s.el.id === 'hero-tag');
    if (!motion || !lock || !lock.animate) return;
    introProgress = 0;
    const shackle = $('.shackle', lock);
    const out = 'cubic-bezier(0.16, 1, 0.3, 1)';
    shackle.animate([
      { transform: 'translateY(-26px)' },
      { transform: 'translateY(-26px)', offset: 0.7, easing: 'cubic-bezier(0.55, 0, 1, 0.45)' },
      { transform: 'translateY(2px)', offset: 0.86, easing: 'ease-out' },
      { transform: 'translateY(0)' },
    ], { duration: 1350, fill: 'backwards' });
    $$('.bar', lock).forEach((b, i) => {
      const o = Number(b.getAttribute('opacity') || 1);
      b.animate([{ transform: 'translateX(-16px)', opacity: 0 }, { transform: 'translateX(0)', opacity: o }], { duration: 700, delay: 180 + i * 90, easing: out, fill: 'backwards' });
    });
    $('.dot', lock).animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1.25)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)', opacity: 1 }], { duration: 520, delay: 640, easing: out, fill: 'backwards' });
    $$('.hero-body > *, .hero-stub > *').forEach((el, i) => {
      el.animate([{ opacity: 0, transform: 'translateY(10px)', filter: 'blur(3px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 760, delay: 120 + i * 70, easing: out, fill: 'backwards' });
    });
    if (tag) { tag.a = -1.2; tag.v = 0; wake(); }
    // the click: lock jolts, tag answers, cable starts to pay out
    setTimeout(() => {
      lock.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(3px)' }, { transform: 'translateY(0)' }], { duration: 220, easing: 'ease-out' });
      if (tag) kick(tag, 5);
      const t0 = performance.now();
      const pay = (now) => { introProgress = clamp((now - t0) / 900, 0, 1); drawCable(true); if (introProgress < 1) requestAnimationFrame(pay); };
      requestAnimationFrame(pay);
    }, 1160);
  }

  /* ---------------- start ---------------- */
  applyLang(pickLang(), false);
  updateMeter();
  frame();
  heroIntro();
  loadSkedy().then(scheduleLayout);
  if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(scheduleLayout);
  window.addEventListener('load', () => { updateMeter(); scheduleLayout(); });
})();
