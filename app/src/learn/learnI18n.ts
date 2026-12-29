// Pure i18n registration for Learn Mode (Practice Lessons, F221).
import { addStrings, tr } from '../i18n/index.ts';
import learnStrings from '../i18n/ws/learn.json' with { type: 'json' };

addStrings(learnStrings);

export function lt(key: string, vals?: Record<string, unknown>): string {
  return tr(key, vals);
}
