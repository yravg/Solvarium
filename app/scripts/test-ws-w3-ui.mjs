// UI smoke for the workspace quick-access cluster (W3): command palette + hotkeys (F28), quick access (U06), drag and drop (U07),
// multi-project tabs (U08), presets and focus mode (U09), discoverability (U12). Runs against a served build or the dev server.
// Usage: node scripts/test-ws-w3-ui.mjs   (UI_URL=http://localhost:33132  SHOT_DIR=... keeps screenshots  SECTIONS=f28,u06 runs some)
import { start } from './ws-w3-ui/lib.mjs';

const h = await start();
const sections = (process.env.SECTIONS || 'f28,u06,u12,tips,u09,u08,u07,u07b,audit,wire,navmodes').split(',').filter(Boolean);
try {
  for (const s of sections) await (await import('./ws-w3-ui/' + s + '.mjs')).default(h);
} catch (e) {
  h.ok(false, 'test crashed: ' + (e && e.stack || e));
}
await h.finish();
