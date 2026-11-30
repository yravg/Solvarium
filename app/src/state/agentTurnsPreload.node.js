// Node only (package.json "imports" #agent-turns-preload): the tests call agentDecide and friends synchronously, so the turns are there before agentChat.js runs.
import { loadTurns } from './agentTurnsLoader.js';
await loadTurns();
