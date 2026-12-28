// Feature-window strings (clusters c01..c12): loaded the first time a feature window opens (workspace/strings.js), not in the main bundle.
import type { WsLocaleBundle } from './c06.ts';
import c01 from './c01.json' with { type: 'json' };
import c02 from './c02.json' with { type: 'json' };
import c03 from './c03.json' with { type: 'json' };
import c04 from './c04.json' with { type: 'json' };
import c05 from './c05.json' with { type: 'json' };
import c06 from './c06.ts';
import c07 from './c07.json' with { type: 'json' };
import c08 from './c08.json' with { type: 'json' };
import c09 from './c09.json' with { type: 'json' };
import c10 from './c10.json' with { type: 'json' };
import c11 from './c11.json' with { type: 'json' };
import c12 from './c12.json' with { type: 'json' };
import w3 from './w3.js';
import pls from './pls.json' with { type: 'json' };
import alerts from './alerts.json' with { type: 'json' };
import kb from './kb.json' with { type: 'json' };
import pl2s from './pl2s.json' with { type: 'json' };
import w66 from './w66.json' with { type: 'json' };
import grp002 from './grp002.json' with { type: 'json' };
import finui from './finui.json' with { type: 'json' };
import uia from './uia.json' with { type: 'json' };
import imex from './imex.json' with { type: 'json' };
import e8 from './e8.json' with { type: 'json' };
import fx2 from './fx2.json' with { type: 'json' };
import xlgmap from './xlgmap.json' with { type: 'json' };
import xlgcd from './xlgcd.json' with { type: 'json' };
import fieldbook from './fieldbook.json' with { type: 'json' };
import xlgdsv from './xlgdsv.json' with { type: 'json' };
import plg from './plg.json' with { type: 'json' };
import com from './com.json' with { type: 'json' };

const ALL: readonly WsLocaleBundle[] = [
  w3 as WsLocaleBundle, pls, alerts, kb, pl2s, w66, grp002, finui, uia, imex, e8, fx2, xlgmap, xlgcd, fieldbook,
  xlgdsv, plg, com, c01, c02, c03, c04, c05, c06, c07, c08, c09, c10, c11, c12,
];

const bundle: WsLocaleBundle = {
  en: Object.assign({}, ...ALL.map((m) => m.en)) as Record<string, string>,
  id: Object.assign({}, ...ALL.map((m) => m.id)) as Record<string, string>,
};

export default bundle;
