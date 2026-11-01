// Writes vendor/yravg-b1/atoms.css: real B1 rules, read from the vendored sources, published on the app's class names at `html X`, the
// specificity the rules they replace had, so page sheets win where they won before. Only the alias map below is typed by hand; test:b1-atoms holds it to the sources.
//   node scripts/gen-b1-atoms.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const postcss = createRequire(import.meta.url)('postcss');
export const VENDOR = join(dirname(fileURLToPath(import.meta.url)), '../vendor/yravg-b1');
const SHELL = new Set('tray card page panel line line-soft line-strong ink text muted faint placeholder chip chip-hover hover select subtle accent accent-soft shadow ease on-ink'.split(' ')); // app-shell's names; the app has its own --card, --line, so they read --b1-*
const cssOf = (file, name) => { const m = readFileSync(join(VENDOR, file), 'utf8').match(new RegExp('const ' + name + ' = `([\\s\\S]*?)`;')); if (!m) throw new Error(file + ' ' + name); return m[1]; };
const SECONDARY = '.btn:where(:not(.primary, .ghost, .on, .ink))'; // :where so it stays at the weight of .btn

// One entry per piece: [B1 selector as in the source, our selector, { only | skip: properties }]. Skipped: what today's sheets set for a reason (layout of 1,040 sites, page overrides at the same weight).
export const P = [
  { atom: '.btn', file: '_affect/button.tsx', css: 'BUTTON_CSS', map: [
    ['.ui-button', '.btn', { skip: ['position', 'display', 'align-items', 'justify-content', 'gap', '--gap', 'margin', 'font-family', 'max-width', 'min-width', 'white-space', 'cursor', 'overflow', 'border'] }], ['.ui-button[data-size="sm"]', '.btn.sm', { skip: ['--gap'] }],
    ['.ui-button[data-variant="primary"]', '.btn.primary'], ['.ui-button[data-variant="primary"]:hover:not(:disabled)', '.btn.primary:hover:not(:disabled)'],
    ['.ui-button[data-variant="secondary"]', SECONDARY, { only: ['background'] }], ['.ui-button[data-variant="secondary"]:hover:not(:disabled)', SECONDARY + ':hover:not(:disabled)'],
    ['.ui-button[data-variant="ghost"]', '.btn.ghost'], ['.ui-button[data-variant="ghost"]:hover:not(:disabled)', '.btn.ghost:hover:not(:disabled)'],
    ['.ui-button:active:not(:disabled):not([data-loading])', '.btn:active:not(:disabled)'], ['.ui-button:focus-visible', '.btn:focus-visible'], ['.ui-button:disabled', '.btn:disabled'] ] },
  { atom: 'Select', file: 'components/billing-schedule.t1.tsx', css: 'CSS', vars: '.ui-bsc', map: [ // the select stays native: only its box, hover and focus; `background` would wipe the chevron
    ['.ui-bsc__select', 'select.ui-select', { only: ['box-shadow', 'transition'] }], ['.ui-bsc__select:hover', 'select.ui-select:hover:not(:disabled)'],
    ['.ui-bsc select:focus-visible', 'select.ui-select:focus-visible'], ['.ui-bsc__timing', 'select.ui-select.quiet', { only: ['transition'] }] ] },
  { atom: 'Input, Field', file: 'components/stepper-form.t1.tsx', css: 'CSS', vars: '.ui-sfc', map: [
    ['.ui-sfc__input', 'input.ui-input', { only: ['box-shadow', 'transition'] }], ['.ui-sfc__input:hover', 'input.ui-input:hover:not(:disabled)'], ['.ui-sfc__input:focus-within', 'input.ui-input:focus'],
    ['.ui-sfc__input[data-invalid]:focus-within', 'input.ui-input[aria-invalid="true"]:focus'], ['.ui-sfc__input input::placeholder', 'input.ui-input::placeholder'],
    ['.ui-sfc__field', '.ui-field', { only: ['min-width'] }], ['.ui-sfc__label', '.ui-field > span', { only: ['font-weight', 'color'] }], ['.ui-sfc__hint', '.ui-field small', { only: ['color'] }],
    ['.ui-sfc__step-btn', '.ui-steps button', { only: ['border-radius', 'transition'] }], ['button.ui-sfc__step-btn:hover', '.ui-steps button:hover:not(:disabled)'] ] },
  { atom: 'FilterChips, SideNav', file: '_affect/app-shell.tsx', css: 'APP_SHELL_CSS', map: [
    ['.ui-as-tool', '.ui-chip', { only: ['background', 'box-shadow', 'color', 'transition'] }], ['.ui-as-tool:hover', '.ui-chip:hover:not(:disabled)'],
    ['.ui-as-side__item', '.ui-sidenav button', { only: ['border-radius', 'color', 'transition'] }], ['.ui-as-side__item:hover', '.ui-sidenav button:hover:not(:disabled)'], ['.ui-as-side__item[aria-current="page"]', '.ui-sidenav button[aria-current]'],
    ['.ui-as-side__label', '.ui-sidenav h4', { only: ['color'] }],
    ['.ui-as-empty', '.ui-empty', { only: ['border'] }], ['.ui-as-empty__title', '.ui-empty .ui-as-empty__title', { only: ['font-weight', 'color'] }], ['.ui-as-empty__text', '.ui-empty .ui-as-empty__text', { only: ['color'] }] ] },
  { atom: 'Table, StatusPill', file: 'screens/evals.t1.tsx', css: 'CSS', vars: '.ui-ev', map: [ // td keeps no B1 background or colour: rows and cells carry data colours through them
    ['.ui-ev__table', '.ui-table', { only: ['width', 'border-collapse', 'border-spacing', 'table-layout'] }], ['.ui-ev__table th', '.ui-table th', { only: ['position', 'z-index', 'top', 'background', 'color'] }], ['.ui-ev__table td', '.ui-table td', { only: ['transition'] }],
    ['.ui-ev__table tbody tr:hover td', '.ui-table tbody tr:hover td'], ['.ui-ev__table tbody tr[aria-selected="true"] td', '.ui-table tbody tr[aria-selected="true"] td'], ['.ui-ev__table tbody tr:focus-visible', '.ui-table tbody tr:focus-visible'],
    ['.ui-ev__pill', '.ui-pill', { only: ['display', 'align-items', 'gap', 'white-space', 'font-weight'] }], ['.ui-ev__pill[data-v="pass"]', '.ui-pill.ok'], ['.ui-ev__pill[data-v="partial"]', '.ui-pill.warn'], ['.ui-ev__pill[data-v="fail"]', '.ui-pill.bad'], ['.ui-ev__pill[data-v="queued"]', '.ui-pill:where(:not(.ok, .warn, .bad))', { only: ['background'] }],
    ['.ui-ev__stat small', '.ui-kpi-v small', { only: ['font-weight', 'letter-spacing'] }], ['.ui-ev__cases-head', '.ui-section-head', { only: ['display', 'flex', 'align-items'] }], ['.ui-ev__cases-head h2', '.ui-section-head h3', { only: ['margin', 'font-weight', 'letter-spacing', 'color'] }], ['.ui-ev__cases-head h2 span', '.ui-section-head .ui-section-meta', { only: ['color'] }] ] },
  { atom: 'Meter', file: 'components/usage-meter.t1.tsx', css: 'CSS', vars: '.ui-umc', map: [['.ui-umc__track', '.ui-meter', { only: ['overflow', 'background'] }]] },
  { atom: 'Th', file: 'components/data-table.t1.tsx', css: 'CSS', vars: '.ui-dtc', map: [['.ui-dtc__th:hover', '.ui-th-sort:hover', { only: ['color'] }]] },
  { atom: 'KpiTile, KpiBand', file: 'screens/analytics.t1.tsx', css: 'CSS', map: [ // no card rules: the ruled band stays (review decision 6)
    ['.ui-as-rev__stats', '.ui-kpis', { only: ['display'] }], ['.ui-as-rev__cap', '.ui-kpi-l > span:first-child', { only: ['color'] }], ['.ui-as-rev__stat strong', '.ui-kpi-v', { only: ['font-weight', 'letter-spacing', 'color', 'font-variant-numeric'] }] ] },
  { atom: 'Fold', file: '_affect/setup-guide.tsx', css: 'CSS', vars: '.ui-sg', map: [['.ui-sg__chevron', '.ui-foldblock-head i', { only: ['color'] }]] },
];

export function generate() {
  const out = [], vars = [], missing = [];
  for (const p of P) {
    const root = postcss.parse(cssOf(p.file, p.css)), used = new Set();
    for (const [from, to, o = {}] of p.map) {
      let found = 0;
      root.walkRules(r => {
        if (r.parent.type === 'atrule' && !/hover: hover/.test(r.parent.params)) return;
        if (!r.selectors.includes(from)) return;
        found++;
        const decls = r.nodes.filter(n => n.type === 'decl' && (o.only ? o.only.includes(n.prop) : !(o.skip || []).includes(n.prop)));
        if (!decls.length) return;
        const body = decls.map(d => '  ' + d.prop + ': ' + d.value.replace(/var\(--([a-z0-9-]+)/g, (m, n) => { used.add(n); return SHELL.has(n) ? 'var(--b1-' + n : m; }) + ';').join('\n');
        out.push('/* ' + p.file + ' ' + from + ' */\nhtml ' + to + ' {\n' + body + '\n}');
      });
      if (!found) missing.push(p.atom + ': ' + from);
    }
    if (p.vars) { // the piece's root is not rendered, so its variables come along: only the ones a taken rule reads
      const defs = {}; root.walkRules(r => { if (r.selector === p.vars) r.walkDecls(/^--/, d => { defs[d.prop.slice(2)] = d.value; }); });
      const need = new Set(), add = n => { if (need.has(n) || !defs[n]) return; need.add(n); for (const m of defs[n].matchAll(/var\(--([a-z0-9-]+)/g)) add(m[1]); };
      used.forEach(add);
      if (need.size) vars.push('/* ' + p.file + ' ' + p.vars + ' */\nhtml {\n' + [...need].map(n => '  --' + n + ': ' + defs[n] + ';').join('\n') + '\n}');
    }
  }
  return { css: '/* Generated by scripts/gen-b1-atoms.mjs from the vendored sources. Do not edit. */\n' + [...vars, ...out].join('\n') + '\n', missing };
}

// The piece's own sheet, whole, once per page instead of once per control (src/design/ui/segmented.jsx).
export const segmentedCss = () => '/* Generated by scripts/gen-b1-atoms.mjs: SEGMENTED_CSS of _affect/segmented-control.tsx. Do not edit. */' + cssOf('_affect/segmented-control.tsx', 'SEGMENTED_CSS') + '\n';

if (process.argv[1]?.endsWith('gen-b1-atoms.mjs')) {
  const g = generate();
  if (g.missing.length) { console.error('no source rule: ' + g.missing.join('; ')); process.exit(1); }
  writeFileSync(join(VENDOR, 'atoms.css'), g.css);
  writeFileSync(join(VENDOR, 'segmented.css'), segmentedCss());
  console.log('vendor/yravg-b1/atoms.css', g.css.length, 'bytes');
}
