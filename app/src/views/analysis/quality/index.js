// quality registry: sub-tab key → screen component (keys match AREAS in src/analysis/context.js).
import Quality from './Quality.jsx';
import Scorecard from './Scorecard.jsx';
import Metrics from './Metrics.jsx';
import Ribbon from './Ribbon.jsx';
import Cleanse from './Cleanse.jsx';
import Benchmark from './Benchmark.jsx';
import FuseMetrics from './FuseMetrics.jsx';

export default { quality: Quality, scorecard: Scorecard, metrics: Metrics, ribbon: Ribbon, cleanse: Cleanse, benchmark: Benchmark, fuse: FuseMetrics };
