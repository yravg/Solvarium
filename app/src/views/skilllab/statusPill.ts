// Status pill tone per skill status (CH15).
export type SkillStatus = 'production' | 'draft' | 'needs-eval';

export const STATUS_PILL: Record<SkillStatus, string> = {
  production: 'ok',
  draft: 'acc',
  'needs-eval': 'warn',
};
