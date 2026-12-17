import base from './id.json' with { type: 'json' };
import ws from './ws/first.js';
export default { ...base, ...ws.id };
