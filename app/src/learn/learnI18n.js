// Pure i18n registration for Learn Mode (Practice Lessons, F221).
import { addStrings, tr } from '../i18n/index.js';
import learnStrings from '../i18n/ws/learn.json' with { type: 'json' };

addStrings(learnStrings);

export function lt(key, vals) {
  return tr(key, vals);
}
