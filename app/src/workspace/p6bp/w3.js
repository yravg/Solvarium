// W3 tab bodies. BottomBody imports P6BP_W3 so the grids stay reachable.
import { addStrings } from '../../i18n/index.js';
import pack from '../../i18n/ws/p6bp3.json' with { type: 'json' };
import Resources from './Resources.jsx';
import Links from './Links.jsx';
import Relationships from './Relationships.jsx';
import Grid from './Grid.jsx';

addStrings(pack);
export const P6BP_W3 = { Resources, Links, Relationships, Grid };
