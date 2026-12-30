// DFS-030 / DFS-031: the form drawings of forms/*.tsx by form key. Chart.tsx draws a form found here; the generic Series stays for line,
// histogram, stacked and banana, and Chart.tsx keeps pie, ranked (HBars), kpi, stepper, table, notes and picture.
import './forms.css';
import type { ComponentType } from 'react';
import { Scurve, Flow, Availability, Probtrend, Trigger, Mta } from './time.tsx';
import { Distribution, Scatter } from './dist.tsx';
import { Tornado, Progress, Chips, Waterfall, Bullet, Stagebar, Statusstrip } from './bars.tsx';
import { Timeloc, Network, Ganttstrip } from './struct.tsx';
import { Heatmap, Smallmultiples, Sparktable, Kpispark } from './dense.tsx';

export type FormDrawComponent = ComponentType<any>;

export const FORM_DRAW: Record<string, FormDrawComponent> = {
  scurve: Scurve, flow: Flow, availability: Availability, probtrend: Probtrend, trigger: Trigger, distribution: Distribution, scatter: Scatter,
  tornado: Tornado, progress: Progress, chips: Chips, waterfall: Waterfall, bullet: Bullet, timeloc: Timeloc, network: Network, ganttstrip: Ganttstrip,
  heatmap: Heatmap, smallmultiples: Smallmultiples, sparktable: Sparktable, kpispark: Kpispark, stagebar: Stagebar, statusstrip: Statusstrip, mta: Mta,
};
