// quality registry: sub-tab key → screen component (keys match AREAS in src/analysis/context.ts).
import Quality from './Quality.jsx';
import Scorecard from './Scorecard.tsx';
import Metrics from './Metrics.tsx';
import Ribbon from './Ribbon.tsx';
import Cleanse from './Cleanse.tsx';
import Benchmark from './Benchmark.tsx';
import FuseMetrics from './FuseMetrics.jsx';

export default { quality: Quality, scorecard: Scorecard, metrics: Metrics, ribbon: Ribbon, cleanse: Cleanse, benchmark: Benchmark, fuse: FuseMetrics };
