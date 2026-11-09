// Board typography of the Intelligent Scheduling windows (F194-F197 and the F186 IFC part), from docs/design/is-canvas/project/is.css (the board frame,
// neutral skin of a2.css): owner rule, UI from the design mock keeps its font families and sizes exactly. Each row: [element, selector inside the
// window root, expected { family, size, weight, lh } in px, board source]. checkFonts(page, root) measures getComputedStyle and returns mismatches.
// Used by scripts/test-f194-ui.mjs.
export const SANS = 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif', MONO = 'ui-monospace, Consolas, monospace';
export const SPEC = [
  ['window text', ':scope', { family: SANS, size: 13, weight: 400, lh: 18.2 }, '.board 13px/1.4 var(--font)'],
  ['tab', '.c4-tab:not([aria-selected="true"])', { family: SANS, size: 13, weight: 500, lh: 18.2 }, '.tabs2 span'],
  ['tab, selected', '.c4-tab[aria-selected="true"]', { family: SANS, size: 13, weight: 600, lh: 18.2 }, '.tabs2 span.on'],
  ['section title', '.c4-sec > h4', { family: MONO, size: 10.5, weight: 600, lh: 10.5 }, '.rp h5'],
  ['heading', 'h4:not(.c4-sec > h4)', { family: SANS, size: 13, weight: 600, lh: 18.2 }, '.sec > h4'],
  ['table head', '.c4-tbl th', { family: SANS, size: 11.5, weight: 500, lh: 16.1 }, '.tbl th'],
  ['table cell', '.c4-tbl td', { family: SANS, size: 12.5, weight: 400, lh: 17.5 }, '.tbl td'],
  ['button', '.c4-btn:not(.gen-step)', { family: SANS, size: 12, weight: 600, lh: 16.8 }, '.b2'],
  ['wizard step', '.gen-step:not([aria-current])', { family: SANS, size: 12, weight: 400, lh: 16.8 }, '.wst div'],
  ['wizard step, current', '.gen-step[aria-current]', { family: SANS, size: 12, weight: 600, lh: 16.8 }, '.wst div.on'],
  ['kpi label', '.c4-kpi > span', { family: SANS, size: 11.5, weight: 400, lh: 16.1 }, '.kp4 div'],
  ['kpi value', '.c4-kpi > b', { family: SANS, size: 20, weight: 600, lh: 28 }, '.kp4 b'],
  ['field', 'input[type="text"], input[type="number"], input[type="date"], select', { family: SANS, size: 12.5, weight: 400, lh: 17.5 }, '.fl .in'],
  ['field label', 'label:not(.c4-check):not(.c4-radio label)', { family: SANS, size: 11, weight: 500, lh: 15.4 }, '.fl'],
  ['check box', '.c4-check', { family: SANS, size: 12.5, weight: 400, lh: 17.5 }, '.ck'],
  ['segment', '.c4-radio label:not(.on)', { family: SANS, size: 12, weight: 400, lh: 16.8 }, '.seg span'],
  ['segment, on', '.c4-radio label.on', { family: SANS, size: 12, weight: 600, lh: 16.8 }, '.seg span.on'],
  ['chip', '.c4-chip', { family: SANS, size: 11.5, weight: 400, lh: 16.1 }, '.chip'],
  ['alert', '[role="alert"]', { family: SANS, size: 12, weight: 400, lh: 16.8 }, '.alert'],
  ['note', 'p:not([role="alert"])', { family: SANS, size: 12, weight: 400, lh: 16.8 }, '.note-s'],
  ['chart zone label', 'svg text.gen-zl', { size: 11, weight: 400 }, 'IS11 svg text (zones) font-size 11'],
  ['chart axis label', 'svg text.gen-ax', { size: 10, weight: 400 }, 'IS11 svg text (axis) font-size 10'],
];

/** -> { n: elements measured, bad: [{ el, board, prop, want, got, text }] } */
export async function checkFonts(page, rootSel) {
  return page.evaluate(([spec, rootSel]) => {
    const root = document.querySelector(rootSel), bad = [], norm = (f) => String(f).replace(/["']/g, '').replace(/\s*,\s*/g, ',').trim();
    let n = 0;
    if (!root) return { n, bad: [{ el: 'root', prop: 'missing', want: rootSel, got: '' }] };
    for (const [el, sel, want, board] of spec) {
      const list = sel === ':scope' ? [root] : [...root.querySelectorAll(sel)];
      for (const e of list) {
        const cs = getComputedStyle(e), got = { family: norm(cs.fontFamily), size: parseFloat(cs.fontSize), weight: +cs.fontWeight, lh: parseFloat(cs.lineHeight) };
        n++;
        for (const k of Object.keys(want)) {
          const w = k === 'family' ? norm(want[k]) : want[k];
          if (k === 'family' ? got[k] !== w : Math.abs(got[k] - w) > 0.06) { bad.push({ el, board, prop: k, want: w, got: k === 'lh' ? cs.lineHeight : got[k], text: (e.textContent || e.value || '').trim().slice(0, 30) }); }
        }
      }
    }
    return { n, bad };
  }, [SPEC, rootSel]);
}
