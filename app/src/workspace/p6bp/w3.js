// Reachability for the W3 tabs until the W1 registry is on main. App.jsx imports P6BP_W3.
import { addStrings } from '../../i18n/index.js';
import pack from '../../i18n/ws/p6bp3.js';
import Resources from './Resources.jsx';
import Links from './Links.jsx';
import Relationships from './Relationships.jsx';
import Grid from './Grid.jsx';

addStrings(pack);
export const P6BP_W3 = { Resources, Links, Relationships, Grid };
