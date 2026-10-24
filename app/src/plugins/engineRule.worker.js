// PLG-030: the engine-rule worker. One run per worker; the host (plugins/engineHost.js) terminates it at the end or at the time budget.
import { makeRuleHandler } from './engineRuleCore.js';

const handle = makeRuleHandler((msg) => self.postMessage(msg));
self.onmessage = (e) => handle(e.data);
