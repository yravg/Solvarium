import base from './en.json' with { type: 'json' };
import ws from './ws/first.js';
export default { ...base, ...ws.en };
