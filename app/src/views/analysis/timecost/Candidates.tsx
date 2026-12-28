import type { ReactElement } from 'react';
import { useCrash } from './useCrash.ts';
import Acceleration from './Acceleration.jsx';

const AccelView = Acceleration as (props: { ctx: Record<string, any>; C: ReturnType<typeof useCrash>; full?: boolean }) => ReactElement;

// Time–Cost · Candidates (AccelCandidates.dc.html): the acceleration cut editor and plan on their own screen.
export default function Candidates({ ctx }: { ctx: Record<string, any> }): ReactElement {
  return <div className="tc-page sc-page" data-testid="tc-candidates"><AccelView ctx={ctx} C={useCrash(ctx)} full /></div>;
}
