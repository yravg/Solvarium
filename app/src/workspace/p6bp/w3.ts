// W3 tab bodies. BottomBody imports P6BP_W3 so the grids stay reachable.
import { addStrings } from '../../i18n/index.ts';
import pack from '../../i18n/ws/p6bp3.json' with { type: 'json' };
import Resources from './Resources.tsx';
import Links from './Links.tsx';
import Relationships from './Relationships.tsx';
import Grid from './Grid.tsx';

addStrings(pack);

export interface P6BpW3Bundle {
  Resources: typeof Resources;
  Links: typeof Links;
  Relationships: typeof Relationships;
  Grid: typeof Grid;
}

export const P6BP_W3: P6BpW3Bundle = { Resources, Links, Relationships, Grid };
