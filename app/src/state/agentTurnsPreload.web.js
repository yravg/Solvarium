// Browser: the turns load when the browser is idle after first paint; an earlier call waits for them (see agentTurnsLoader.js).
import { loadTurns } from './agentTurnsLoader.js';
(typeof requestIdleCallback === 'function' ? requestIdleCallback : (g) => setTimeout(g, 1500))(() => loadTurns());
