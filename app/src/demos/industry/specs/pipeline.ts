import type { IndustrySpec } from '../build.ts';
import spec from './pipeline.json' with { type: 'json' };
export default spec as unknown as IndustrySpec;
