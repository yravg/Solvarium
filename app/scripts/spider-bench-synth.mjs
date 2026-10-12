// Synthetic Spider networks of a chosen size for timing runs (RSC drag performance, test-spider-app.mjs). Seeded, no client data:
// layers of ~8 activities, each linked to 1-2 activities of the layer before, resources R1..R<nRes> (default 6; capacity 2-4) booked by about 2 of 3 activities.
import { build, act, link } from './spider-synth.mjs';

export function benchSpiderFile(n, seed = 7, nRes = 6) {
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const acts = [], links = [], assigns = [], W = 8;
  for (let i = 0; i < n; i++) {
    const code = 'T' + String(i + 1).padStart(4, '0');
    acts.push(act(code, 8 * (1 + Math.floor(rnd() * 4))));
    const layer = Math.floor(i / W);
    if (layer > 0) {
      const base = (layer - 1) * W, k = 1 + (rnd() < 0.5 ? 1 : 0);
      const used = new Set();
      for (let j = 0; j < k; j++) { const p = base + Math.floor(rnd() * W); if (!used.has(p) && p < i) { used.add(p); links.push(link('T' + String(p + 1).padStart(4, '0'), code)); } }
    }
    if (rnd() < 0.67) assigns.push({ OperCode: code, ResCode: 'R' + (1 + Math.floor(rnd() * nRes)), Number: String(1 + Math.floor(rnd() * 2)), Load: '100' });
  }
  const resources = Array.from({ length: nRes }, (_, i) => ({ Code: 'R' + (i + 1), Name: 'Res ' + (i + 1), Number: String(2 + (i % 3)), Calen: 'CAL' }));
  return build({ acts, links, over: { resources, assigns } });
}
