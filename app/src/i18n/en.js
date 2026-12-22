import base from './en.json' with { type: 'json' };
import ws from './ws/first.js';
import learn from './ws/learn.json' with { type: 'json' };

export default { ...base, ...learn.en, ...ws.en };
