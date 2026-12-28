// risk registry: sub-tab key → screen component (keys match AREAS in src/analysis/context.js).
import Inputs from './Inputs.tsx';
import Register from './Register.tsx';
import Results from './Results.tsx';
import Paths from './Paths.tsx';
import Exposure from './Exposure.tsx';
import CostRisk from './CostRisk.tsx';
import Scenarios from './Scenarios.tsx';
import Weather from './Weather.tsx';
import Benchmark from './Benchmark.tsx';
import { AcumenTab } from './AcumenRun.tsx';

export default { inputs: Inputs, register: Register, results: Results, paths: Paths, exposure: Exposure, costrisk: CostRisk, scenarios: Scenarios, weather: Weather, benchmark: Benchmark, acumen: AcumenTab };
