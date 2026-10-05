// CODE-09: dependency direction. The agent layer and the pure analysis layer never import a view (React / JSX); agent/ never imports the
// engine (that is test:pl5-worker AGT-001). What the agent needs from the risk and forensic screens lives in analysis/ (runState.js, stores.js).
import { readFileSync, readdirSync } from 'node:fs';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) fails++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const root = new URL('../src/', import.meta.url);
const list = (dir) => readdirSync(new URL(dir, root), { recursive: true }).map(f => dir + String(f).replace(/\\/g, '/')).filter(f => /\.(js|jsx|mjs)$/.test(f));
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
const specs = (f) => [...strip(readFileSync(new URL(f, root), 'utf8')).matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map(m => m[1]);

const bad = (dir, test) => list(dir).flatMap(f => specs(f).filter(test).map(s => f + ' -> ' + s));
{
  const v = bad('agent/', (s) => /(^|\/)views\/|\.jsx$/.test(s));
  ok(!v.length, 'agent/ imports no view and no JSX module' + (v.length ? ': ' + v.join('; ') : ''));
  const a = bad('analysis/', (s) => /(^|\/)views\/|\.jsx$/.test(s));
  ok(!a.length, 'analysis/ imports no view and no JSX module' + (a.length ? ': ' + a.join('; ') : ''));
}
{
  const live = readFileSync(new URL('agent/analysisLive.js', root), 'utf8');
  ok(live.includes("import('../analysis/risk/runState.js')") && live.includes("import('../analysis/forensics/stores.js')"), 'the live chat answers load the risk run state and the TIA store from analysis/');
  const RS = await import('../src/analysis/risk/runState.js'), C = await import('../src/analysis/forensics/stores.js');
  ok(['riskState', 'buildCfg', 'pricedCost', 'scheduleSig'].every(k => typeof RS[k] === 'function') && ['tiaStoreFor', 'recordsFor', 'projectKey'].every(k => typeof C[k] === 'function'), 'runState.js and stores.js export the moved helpers');
  ok(C.projectKey({ isDemo: true }) === 'demo' && RS.scheduleSig(null) === null, 'and they work headless (no React)');
}
console.log(fails ? `\n${fails} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
