// forensics registry: sub-tab key → screen component (keys match AREAS in src/analysis/context.js).
import Compare from './Compare.tsx';
import Windows from './Windows.tsx';
import HalfStep from './HalfStep.tsx';
import Tia from './Tia.tsx';
import Trend from './Trend.tsx';
import EotRegister from './EotRegister.tsx';
import Monthly from './Monthly.tsx';

export default { compare: Compare, windows: Windows, halfstep: HalfStep, tia: Tia, trend: Trend, eot: EotRegister, monthly: Monthly };
