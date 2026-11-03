// PLG-011 / PLG-012: one extension registry for the session. The window host boots the windows (boot.js) and the Spider-script commands
// (commands.js) on the same registry, and the Installed list (F171) installs through it, so an install, update or uninstall shows at once.
//
//   sharedRegistry()  -> the registry of this browser (localRegistry.js), opened once
//   bootAll(app)      -> Promise<{ registry, off }>
import { openRegistry } from './localRegistry.js';
import { bootExtensions } from './boot.js';
import { bootCommands } from './commands.js';
import { startWebMcp } from './webmcpSwitch.js';

let shared = null;
export const sharedRegistry = () => shared || (shared = openRegistry());
export async function bootAll(app) {
  const registry = sharedRegistry();
  const [w, c] = await Promise.all([bootExtensions(app, { registry }), bootCommands(app, { registry })]);
  startWebMcp(app); // CPA-043: the WebMCP switch (F173 Agent access) is off by default; on, this tab registers its tools again
  return { registry, off: () => { w.off(); c.off(); } };
}
