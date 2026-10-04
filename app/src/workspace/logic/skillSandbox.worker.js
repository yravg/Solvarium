// Skill sandbox worker (AST-008): one file, driven by skillWorkerCore.js. Started by skillSandbox.js with { type: 'module' } (the pattern Vite bundles).
import { makeSkillHandler } from './skillWorkerCore.js';

const handle = makeSkillHandler((msg) => self.postMessage(msg));
self.onmessage = (e) => handle(e.data);
