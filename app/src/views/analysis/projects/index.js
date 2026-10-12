// projects registry: sub-tab key → screen component (keys match AREAS in src/analysis/context.js).
import Limits from './Limits.jsx';
import Setup from './Setup.jsx';
import Portfolio from './Portfolio.jsx';
import AdminPlans from './AdminPlans.jsx';

export default { portfolio: Portfolio, limits: Limits, setup: Setup, adminplans: AdminPlans };
