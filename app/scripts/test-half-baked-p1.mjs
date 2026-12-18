import assert from 'node:assert/strict';
import fs from 'node:fs';
import { addStrings, tr, setLocale } from '../src/i18n/index.js';
import benchStrings from '../src/i18n/ws/benchmark.json' with { type: 'json' };
import w1Strings from '../src/i18n/ws/w1.json' with { type: 'json' };

assert.ok(benchStrings.en && typeof benchStrings.en === 'object', 'benchmark.json must have en table');
assert.ok(benchStrings.id && typeof benchStrings.id === 'object', 'benchmark.json must have id table');
addStrings(benchStrings);
addStrings(w1Strings);

const f212Src = fs.readFileSync(new URL('../src/workspace/windows/F212Window.jsx', import.meta.url), 'utf8');
const benchKeys = [...new Set([...f212Src.matchAll(/tr\(\s*'(ws\.bench\.[a-z0-9_]+)'/g)].map(m => m[1]))];
assert.ok(benchKeys.length >= 30, `expected >= 30 ws.bench keys, got ${benchKeys.length}`);

for (const loc of ['en', 'id']) {
  setLocale(loc);
  for (const k of benchKeys) {
    const val = tr(k);
    assert.notEqual(val, k, `missing ${loc} translation for ${k}`);
    assert.ok(val.trim().length > 0, `empty ${loc} translation for ${k}`);
  }
  for (const z of ['left', 'right', 'bottom', 'center', 'home']) {
    const zk = `ws.wm.zone_${z}`;
    const val = tr(zk);
    assert.notEqual(val, zk, `missing ${loc} translation for ${zk}`);
  }
}

const chromeSrc = fs.readFileSync(new URL('../src/workspace/ShellChrome.jsx', import.meta.url), 'utf8');
assert.ok(chromeSrc.includes("gRow('auto', tr('ws.lay.g_auto'), !gl, () => gApply(''))"), 'Layout menu Auto button must call gApply("")');
assert.ok(!chromeSrc.includes("gRow('auto', tr('ws.lay.g_auto'), !gl, () => {})"), 'Layout menu Auto button must not be a no-op');

console.log(`PASS test-half-baked-p1: ${benchKeys.length} ws.bench keys (en/id), 5 ws.wm.zone_* keys (en/id), Layout Auto handler wired`);
