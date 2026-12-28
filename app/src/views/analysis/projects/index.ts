// projects registry: sub-tab key → screen component (keys match AREAS in src/analysis/context.js).
import Limits from './Limits.tsx';
import Setup from './Setup.tsx';
import Portfolio from './Portfolio.tsx';
import AdminPlans from './AdminPlans.tsx';

export default { portfolio: Portfolio, limits: Limits, setup: Setup, adminplans: AdminPlans };
