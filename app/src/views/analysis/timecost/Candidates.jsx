import React from 'react';
import { useCrash } from './useCrash.js';
import Acceleration from './Acceleration.jsx';

// Time–Cost · Candidates (AccelCandidates.dc.html): the acceleration cut editor and plan on their own screen.
export default function Candidates({ ctx }) {
  return <div style={{ height: '100%', minHeight: 0, overflow: 'auto' }} data-testid="tc-candidates"><Acceleration ctx={ctx} C={useCrash(ctx)} full /></div>;
}
