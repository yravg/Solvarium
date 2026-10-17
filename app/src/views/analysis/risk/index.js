// risk registry: sub-tab key → screen component (keys match AREAS in src/analysis/context.js).
import Inputs from './Inputs.jsx';
import Register from './Register.jsx';
import Results from './Results.jsx';
import Paths from './Paths.jsx';
import Exposure from './Exposure.jsx';
import CostRisk from './CostRisk.jsx';
import Scenarios from './Scenarios.jsx';
import Weather from './Weather.jsx';
import Benchmark from './Benchmark.jsx';
import { AcumenTab } from './AcumenRun.jsx';

export default { inputs: Inputs, register: Register, results: Results, paths: Paths, exposure: Exposure, costrisk: CostRisk, scenarios: Scenarios, weather: Weather, benchmark: Benchmark, acumen: AcumenTab };
