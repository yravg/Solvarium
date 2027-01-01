// PLG-030: the engine-rule worker. One run per worker; the host (plugins/engineHost.js) terminates it at the end or at the time budget.
import { makeRuleHandler } from './engineRuleCore.ts';
import { preloadAgentWasm } from '../engine/agentWasmBridge.ts';

const handle = makeRuleHandler((msg) => self.postMessage(msg));
self.onmessage = async ({ data }) => {
  if (data?.type !== 'run') return;
  if (!data.wasm && !await preloadAgentWasm()) {
    self.postMessage({ type: 'error', error: 'The Rust rule scanner could not be initialized.' });
    return;
  }
  await handle(data);
};
