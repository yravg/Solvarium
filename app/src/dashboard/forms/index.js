// DFS-030 / DFS-031: the form drawings of forms/*.jsx by form key. Chart.jsx draws a form found here; the generic Series stays for line,
// histogram, stacked and banana, and Chart.jsx keeps pie, ranked (HBars), kpi, stepper, table, notes and picture.
import './forms.css';
import { Scurve, Flow, Availability, Probtrend, Trigger, Mta } from './time.jsx';
import { Distribution, Scatter } from './dist.jsx';
import { Tornado, Progress, Chips, Waterfall, Bullet, Stagebar, Statusstrip } from './bars.jsx';
import { Timeloc, Network, Ganttstrip } from './struct.jsx';
import { Heatmap, Smallmultiples, Sparktable, Kpispark } from './dense.jsx';

export const FORM_DRAW = {
  scurve: Scurve, flow: Flow, availability: Availability, probtrend: Probtrend, trigger: Trigger, distribution: Distribution, scatter: Scatter,
  tornado: Tornado, progress: Progress, chips: Chips, waterfall: Waterfall, bullet: Bullet, timeloc: Timeloc, network: Network, ganttstrip: Ganttstrip,
  heatmap: Heatmap, smallmultiples: Smallmultiples, sparktable: Sparktable, kpispark: Kpispark, stagebar: Stagebar, statusstrip: Statusstrip, mta: Mta,
};
