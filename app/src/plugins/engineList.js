// PLG-031: the engine rules of the installed extensions, as plugins/boot.js found them. Tiny and import-free on purpose: the Level menu, the
// Validation tab, the field catalog and the calc stamp read it on every render; the rule host (engineRules.js) loads only when a rule runs.
//
//   engineRules(point?)            -> [{ key, version, id, name, extName, point, code, hash }]   (empty until boot, and with nothing installed)
//   setEngineRules(list, app)      boot.js, after every install / update / uninstall
//   pointResults(point, project)   -> [{ rule, ok, error, output }] | null   check.pack / field.calc on this project; null until computed (the first
//                                     read starts the run off the render and refreshes the app when it lands)
//   usedRules(project) / missingRules(project)   the rules recorded on a version (project.ext.PLG.engine) / those not installed here
//   rulesBooted()                  false until the first setEngineRules: before that a recorded rule is unverified, not installed
let rules = [], booted = false, host = null, rev = 0;
const cache = new WeakMap();
const refresh = () => { if (host && host.setState) host.setState(s => ({ extRev: (s.extRev || 0) + 1 })); };

export const engineRules = (point) => (point ? rules.filter(r => r.point === point) : rules);
export function setEngineRules(list, app) { rules = Array.isArray(list) ? list : []; booted = true; rev++; if (app) host = app; refresh(); if (host && host.ruleMissNotify) host.ruleMissNotify(); }
export const rulesBooted = () => booted;

export function pointResults(point, project) {
  const list = engineRules(point);
  if (!project || !list.length || !host) return null;
  let m = cache.get(project);
  if (!m) cache.set(project, (m = new Map()));
  const k = point + '#' + rev, hit = m.get(k);
  if (hit) return hit.results;
  m.set(k, { results: null });
  import('./engineRules.js').then(x => x.computePoint(host, point, project, list))
    .then(results => { m.set(k, { results }); refresh(); }, (e) => { m.set(k, { results: list.map(rule => ({ rule, ok: false, error: String((e && e.message) || e), output: null })) }); refresh(); });
  return null;
}

// a saved or shared version file is untrusted: the ref goes into the CSV / XER stamp, so key, id, version and hash must be plain tokens
const safeRef = (u) => !!u && /^[a-z0-9][a-z0-9.-]{0,170}$/.test(u.key) && /^[a-z][a-z0-9_-]{0,39}$/.test(u.id) && /^[0-9A-Za-z.-]{1,40}$/.test(u.version) && /^[0-9a-f]{8}$/.test(u.hash);
export const usedRules = (project) => { const u = project && project.ext && project.ext.PLG && project.ext.PLG.engine; return Array.isArray(u) ? u.filter(safeRef) : []; };
export const missingRules = (project) => (booted ? usedRules(project).filter(u => !rules.some(r => r.key === u.key && r.id === u.id && r.hash === u.hash)) : []);

/** PLG-031: the priority-rule part of the Level menu (Header.jsx). Empty with no priority.rule installed, so the menu stays as it was. */
export function ruleMenuItems(app, tr) {
  const list = engineRules('priority.rule');
  if (!list.length || !app) return [];
  const cur = app.orderRule || 'LST', level = (k) => () => { app.setRule(k); app.runLevel(false); };
  return [
    { type: 'head', title: tr('ws.plgr.menu_head') },
    ...['LST', 'MTS'].map(k => ({ type: 'item', key: 'rule-' + k, testid: 'hdr-menu-rule-' + k, label: k, note: tr('ws.plgr.built_in'), on: cur === k, run: level(k) })),
    ...list.map(r => ({ type: 'item', key: 'rule-x-' + r.key + '/' + r.id, testid: 'hdr-menu-rule-x-' + r.id, label: r.name, note: r.extName + ' ' + r.version, on: cur === 'x:' + r.key + '/' + r.id,
      run: () => { import('./engineRules.js').then(x => x.usePriorityRule(app, r, tr)).catch(e => app.toastUndo(tr('ws.plgr.fallback', { name: r.name, error: String((e && e.message) || e) }), 15000)); } })),
    { type: 'item', key: 'rule-compare', testid: 'hdr-menu-rule-compare', label: tr('ws.plgr.compare'), run: () => app.wsOpen('F179') },
  ];
}

/** PLG-031: one read-only activity column per field.calc rule (tableEngine.js catalog), once its values landed; key x.<key>/<id>, alt X_<id> */
export const fieldCalcCols = (project) => (pointResults('field.calc', project) || []).filter(r => r.ok)
  .map(r => ({ key: 'x.' + r.rule.key + '/' + r.rule.id, name: r.output.name || r.rule.name, alt: 'X_' + String(r.rule.id).replace(/\W+/g, '_'), type: r.output.type, values: r.output.values }));

/** WindowHost, after bootExtensions: follow the extension registry. The rule glue (engineRules.js) loads only when some record ships engine
 *  rules, or when rules just went away. Returns off(). */
export function watchEngineRules(app, reg) {
  const sync = async () => { if ((await reg.list()).some(r => r.manifest && r.manifest.engine && r.manifest.engine.length) || rules.length) await (await import('./engineRules.js')).syncEngineRules(app, reg); };
  const off = reg.onChange(() => { sync().catch(() => { /* the rules stay as they were */ }); });
  sync().catch(() => { /* no engine rules: the built-in rules only */ });
  return off;
}
