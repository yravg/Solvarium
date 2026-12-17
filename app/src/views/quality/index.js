// Quality pages UI seam (docs/architecture/chat-contract.md "UI seams"; boards CH22-CH24). Settings › Quality mounts these in its scroll
// area; each renders its own title, column and styles and works offline (local runs and checks only).
//
//   <BenchmarkPage api onOpen? />            Accuracy benchmark (CH22). onOpen('lab', { skillId }) after "Send to Skill Lab".
//   <SolversPage api solver? />              Solvers (CH23); solver = 'cpm' | 'level' | 'opt' | 'spider' | 'gen' opens that solver.
//   <ReadinessPage api onOpen? focus? />     Readiness (CH24); focus = a check id to open (the header readout passes the failing one:
//                                            firstFailing(buildChecks(readinessInput(api))) from analysis/quality/pages.js and ./ReadinessPage.jsx).
//   api: workspace api (api.t, api.project, api.role, api.app for model setup). onOpen(page, detail): Settings navigation, page ids
//   'accounts' | 'billing' | 'integ' | 'bench' | 'solvers' | 'ready' | 'lab'; without it a 'solv:settings-open' window event is sent.
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/quality.json' with { type: 'json' };
import lab from '../../i18n/ws/skilllab.json' with { type: 'json' };

addStrings(strings);
addStrings(lab);

export { BenchmarkPage } from './BenchmarkPage.jsx';
export { SolversPage } from './SolversPage.jsx';
export { ReadinessPage } from './ReadinessPage.jsx';
