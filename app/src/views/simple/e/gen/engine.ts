import { bestEffort } from '../../../../util/safe.js';
export const GENERATED = 'by tools/simple-e/port.mjs from docs/design/pipeline-canvas-mockups.html + tools/simple-e/ext.js: do not edit, re-run the script';
export interface SimpleEngineHost {
  storeKey?: string;
  window?: boolean;
  width?: () => number;
  data?: () => any;
  startToast?: string;
  onDraw?: () => void;
  onMode?: (mode: string) => void;
  openScreen?: (screen: string) => void;
  openFull?: () => void;
  openSample?: () => void;
  reset?: () => void;
  leave?: () => void;
  xlsx?: (fileName: string, sheetName: string, rows: unknown[][]) => void;
  ask?: (q: string) => void;
  note?: (msg: string) => void;
  rename?: (name: string) => void;
  run?: () => void;
  [key: string]: any;
}

export interface SimpleEngineApi {
  redraw: () => void;
  state: () => Record<string, unknown>;
  setData: (ds: any) => void;
  setChat: (list: any[]) => void;
  setRun: (st: any) => void;
  select: (id: string) => void;
}

export interface SimpleEngineInstance {
  destroy: () => void;
  api: SimpleEngineApi;
}

export function createEngine(root: HTMLElement, host: SimpleEngineHost): SimpleEngineInstance {
const RD: any = globalThis.document, RW: any = globalThis.window, subs: any[] = [];
let dead = false; let doRun: any;
const inRoot = (e: any) => !e || !e.target || !e.target.nodeType || root.contains(e.target);
const GATED: any = { click: 1, dblclick: 1, contextmenu: 1, pointerdown: 1, wheel: 1, input: 1 };
const keyOk = () => { const a = RD.activeElement; return !a || a === RD.body || root.contains(a); };
const document = {
  addEventListener(t: any, fn: any, o?: any) {
    const h = (e: any) => { if (dead) return; if (GATED[t] && !inRoot(e)) return; if (t === 'keydown' && !keyOk()) return; return fn(e); };
    RD.addEventListener(t, h, o); subs.push(() => RD.removeEventListener(t, h, o));
  },
  getElementById: (i: any) => RD.getElementById(i),
  querySelector: (s: any) => root.querySelector(s),
  querySelectorAll: (s: any) => root.querySelectorAll(s),
  createElement: (t: any) => RD.createElement(t),
  get body() { return RD.body; },
  get documentElement() { return RD.documentElement; },
};
const addEventListener = (t: any, fn: any, o?: any) => { const h = (e: any) => { if (!dead) fn(e); }; RW.addEventListener(t, h, o); subs.push(() => RW.removeEventListener(t, h, o)); };
const TKC: any = {};
const TK = (n: any) => TKC[n] || (TKC[n] = (RW.getComputedStyle(root).getPropertyValue('--sm-' + n) || '').trim());
const appb = RD.createElement('span'), v = RD.createElement('span'), w = RD.createElement('span'), why = RD.createElement('p');
const f = RD.createElement('div'); f.className = 'sme-f'; root.appendChild(f);

const IMG: any={cl:{before:'',top:'',rail:'',rrail:'',st:''},sv:{before:'',top:'',rail:'',rrail:'',st:''}};
const KIND: any={wi:'Instruction',letter:'Letter',clause:'Contract',rate:'Exhibit B rate',evidence:'Evidence',sheet:'Excel sheet',part:'Word part',report:'Report',
 source:'Source',rule:'Calendar / rule',run:'Engine run',check:'Check',view:'View',link:'Link out',snap:'Snapshot',chart:'Chart'};
const PT: any={wi:'Instruction',letter:'Letter',clause:'Clause',rate:'Rate',evidence:'Evidence',sheet:'Table',part:'Narrative',report:'Report',source:'Dataset',rule:'Calendar',run:'Engine result',check:'Check result',view:'View',link:'Fragnet',snap:'Locked table',chart:'Chart'};
const FLAG: any={verified:'Verified',disclosed:'Disclosed in Att / Contract',excelOnly:'In Excel only, not in Word',neverShared:'Never shared with CPY, needs justification',wordOnly:'In Word only, not in Excel',risk:'Risk',warn:'Check',done:'Done'};
const usd=(n: any)=>'USD '+n.toLocaleString('en-US');

const APPS: any={
cl:{name:'Clausarium',W:1707,H:932,top:113,rail:25,rr:25,st:24,
 title:'Pipeline · COP-014 Additional riser clamp fabrication, WHP-B',sub:'Meridian Field Phase 2 · MFD-24-017 · REV.0 in preparation',
 url:'clausarium://pipeline/COP-014',agent:{task:'Updating COP-014 after the paint change',steps:[['d','Read the response deadline in LTR-0151','L151'],['d','Re-price sheet 04 Coating & NDE','S04'],['w','Add the painting system to Part 3','P3'],['t','Re-run and rebuild the REV.0 report','REP']]},fail:{},notes:[{id:'N1',x:1120,y:600,h:'Open question',t:'Does the 38 mh/t norm need a yard benchmark before REV.0 goes out?'}],changed:['PAINT'],todo:['P2'],run:{id:142,seed:'20261210',fp:'9f3a…c21'},
 edit:'Painting system edited (DFT 320 µm) after the last run',
 before:'<b>Before:</b> Home today. COP-014\'s Excel breakdown, the References tab (P01) and the note graph are separate screens, so tracing one sheet line back to its rate, clause and letter means jumping between them, and nothing assembles the trail into the COP pack.',
 stages:['Instruction & notice','Contract basis','Rates & evidence','Price breakdown (Excel)','Narrative (Word)','Report'],
 off:[0,24,0,0,18,150],
 nodes:[
  {id:'WI031',st:0,k:'wi',l:'WI-031',s:'Additional riser clamps at WHP-B',why:'COMPANY Work Instruction that adds the clamps. It is the trigger for the whole COP.'},
  {id:'L142',st:0,k:'letter',l:'LTR-0142',s:'Notice of additional fabrication',why:'CONTRACTOR notice raised against WI-031.'},
  {id:'L151',st:0,k:'letter',l:'LTR-0151',s:'Rejection: notice out of time (Art. 14.2)',f:'risk',why:'COMPANY says the notice was late. Part 2 has to answer this before the price is argued.'},
  {id:'A324',st:1,k:'clause',l:'Exh. A 3.2.4',s:'Riser clamp scope',why:'Scope baseline that WI-031 changes. Part 1 cites it.'},
  {id:'A142',st:1,k:'clause',l:'Art. 14.2',s:'Notice of variation',why:'Notice rule that LTR-0142 relies on and LTR-0151 disputes.'},
  {id:'A145',st:1,k:'clause',l:'Art. 14.5 (a)',s:'Valuation at Exhibit B rates',why:'Says the variation is valued at Exhibit B rates where they apply. Every rate node hangs from it.'},
  {id:'A93',st:1,k:'clause',l:'Art. 9.3',s:'Extension of time',why:'Basis for the schedule impact in Part 4.'},
  {id:'R6',st:2,k:'rate',l:'Exh. B Tbl 4.2 row 6',s:'Fabrication, USD 85/mh',f:'verified',why:'Contract rate for fabrication labour. Used as is on sheet 02.'},
  {id:'R7',st:2,k:'rate',l:'Exh. B Tbl 4.2 row 7',s:'Welding & NDE rate',f:'disclosed',why:'Rate for weld inspection, carried on sheet 04.'},
  {id:'R61',st:2,k:'rate',l:'Exh. B Tbl 6.1 row 2',s:'Marine spread, USD 12,000/day',f:'verified',why:'Day rate for the spread during load-out and installation of the clamps.'},
  {id:'MU',st:2,k:'rate',l:'Exh. B mark-up',s:'Overhead and profit',f:'disclosed',why:'Contract mark-up applied on sheet 06.'},
  {id:'MTO',st:2,k:'evidence',l:'MTO riser clamps',s:'52 t plate and forgings',f:'disclosed',why:'Quantity source for sheets 02 and 03. Attached in Part 6.'},
  {id:'NORM',st:2,k:'evidence',l:'Productivity norm',s:'38 mh per tonne',f:'neverShared',why:'Internal norm that turns tonnes into manhours. Never sent to CPY, so it needs a written justification before issue.'},
  {id:'PAINT',st:2,k:'evidence',l:'Painting system (Exh. E)',s:'3 coats, DFT 320 µm',f:'excelOnly',why:'Priced on sheet 04 but not mentioned in the Word narrative. Part 3 should state it.'},
  {id:'S01',st:3,k:'sheet',l:'01 Summary',v:412600,why:'Sum of sheets 02 to 06, carried to Part 3.'},
  {id:'S02',st:3,k:'sheet',l:'02 Fabrication manhours',v:167960,why:'52 t × 38 mh/t = 1,976 mh × USD 85/mh. Rate from Tbl 4.2 row 6, tonnage from the MTO, norm is internal.'},
  {id:'S03',st:3,k:'sheet',l:'03 Material',v:96000,why:'Plate and forgings from the MTO at supplier quotes.'},
  {id:'S04',st:3,k:'sheet',l:'04 Coating & NDE',v:41000,why:'Painting system per Exh. E plus weld NDE at Tbl 4.2 row 7.'},
  {id:'S05',st:3,k:'sheet',l:'05 Marine spread',v:54000,why:'4.5 days × USD 12,000/day from Tbl 6.1 row 2.'},
  {id:'S06',st:3,k:'sheet',l:'06 Mark-up',v:53640,why:'Exhibit B mark-up on sheets 02 to 05.'},
  {id:'P1',st:4,k:'part',l:'Part 1 Description',s:'What changed and why',why:'Describes WI-031 against the Exh. A 3.2.4 scope.'},
  {id:'P2',st:4,k:'part',l:'Part 2 Justification',s:'Entitlement and notice',f:'warn',why:'Must answer LTR-0151 on timing of notice.'},
  {id:'P3',st:4,k:'part',l:'Part 3 Contract price',s:'USD 412,600',why:'States the total from 01 Summary and the rates used.'},
  {id:'P4',st:4,k:'part',l:'Part 4 Schedule impact',s:'From the Solvarium fragnet',why:'EOT under Art. 9.3. The marine days on sheet 05 should match the fragnet.'},
  {id:'P6',st:4,k:'part',l:'Part 6 Attachments',s:'MTO, rate extracts, WI-031',why:'Lists what is disclosed to CPY.'},
  {id:'SNAP',st:5,k:'snap',l:'Snapshot REV.0 workbook',s:'Checksum locked at issue',why:'Locks a checksum of the price breakdown as issued, so a later edit shows up as REV.1 instead of quietly changing REV.0.'},
  {id:'REP',st:5,k:'report',l:'COP-014 REV.0 pack',s:'Word + Excel + attachments',why:'The one report: narrative, price breakdown and attachments built from everything upstream.'}
 ],
 edges:[['WI031','A324','WI-031 changes the scope in Exh. A 3.2.4'],['WI031','L142','Notice raised against the instruction'],['L142','A142','Notice served under Art. 14.2'],['L151','A142','COMPANY disputes timing under Art. 14.2','risk'],
  ['A145','R6','Valued at Exhibit B rates'],['A145','R7','Valued at Exhibit B rates'],['A145','R61','Valued at Exhibit B rates'],['A145','MU','Mark-up per Exhibit B'],['A324','MTO','Scope quantity from the MTO'],
  ['R6','S02','USD 85/mh'],['MTO','S02','52 t'],['NORM','S02','38 mh/t','gap'],['MTO','S03','Plate and forgings'],['R7','S04','NDE rate'],['PAINT','S04','Painting system'],['R61','S05','4.5 days'],['MU','S06','Mark-up'],
  ['S02','S01','USD 167,960'],['S03','S01','USD 96,000'],['S04','S01','USD 41,000'],['S05','S01','USD 54,000'],['S06','S01','USD 53,640'],
  ['A324','P1','Scope cited in Part 1'],['A142','P2','Notice argument'],['L151','P2','Rejection to answer','risk'],['S01','P3','Total carried to Part 3'],['A93','P4','EOT basis'],['S05','P4','Marine days must match the fragnet'],['MTO','P6','Attached'],
  ['P1','REP',''],['P2','REP',''],['P3','REP',''],['P4','REP',''],['P6','REP',''],['S01','SNAP','Workbook as issued'],['SNAP','REP','Checksum on the cover sheet']],
 sheets:[
  {name:'02 Fabrication manhours',head:['Line','Item','Qty','Unit','Rate','Amount (USD)','Reference'],rows:[
    ['3.1','Riser clamp shells, cut and roll','22','t','38 mh/t → 836 mh','71,060','MTO; norm; Tbl 4.2 r6'],
    ['3.2','Clamp bolting lugs, fit-up and weld','18','t','38 mh/t → 684 mh','58,140','MTO; norm; Tbl 4.2 r6'],
    ['3.3','Hinge forgings, machine and fit','12','t','38 mh/t → 456 mh','38,760','MTO; norm; Tbl 4.2 r6']],
   trace:{0:['S02','NORM','MTO','R6','A145'],1:['S02','MTO','R6','A145'],2:['S02','MTO','R6','A145']}},
  {name:'04 Coating & NDE',head:['Line','Item','Qty','Unit','Rate','Amount (USD)','Reference'],rows:[
    ['3.6','Blast and paint to Exh. E system','410','m²','USD 62/m²','25,420','Painting system; Exh. E'],
    ['3.7','Weld NDE, UT and MPI','1','lot','Tbl 4.2 r7','15,580','Tbl 4.2 r7']],
   trace:{0:['S04','PAINT'],1:['S04','R7','A145']}},
  {name:'05 Marine spread',head:['Line','Item','Qty','Unit','Rate','Amount (USD)','Reference'],rows:[
    ['3.8','Spread days for clamp installation','4.5','day','USD 12,000/day','54,000','Tbl 6.1 r2; Art. 9.3']],
   trace:{0:['S05','R61','A145']}},
  {name:'01 Summary',head:['Sheet','Item','','','','Amount (USD)','Reference'],rows:[
    ['02','Fabrication manhours','','','','167,960','Sheet 02'],['03','Material','','','','96,000','Sheet 03'],['04','Coating & NDE','','','','41,000','Sheet 04'],['05','Marine spread','','','','54,000','Sheet 05'],['06','Mark-up','','','','53,640','Sheet 06'],['','Total to Part 3','','','','412,600','Part 3']],
   trace:{0:['S01','S02'],1:['S01','S03'],2:['S01','S04'],3:['S01','S05'],4:['S01','S06'],5:['P3','S01']}}],
 crs:'Sheet 02 uses the Exhibit B Table 4.2 row 6 fabrication rate of USD 85/mh on 1,976 manhours. The manhours come from the 52 t in the MTO (Attachment 6.1) at 38 mh/t.',
 chat:[['u','Why is sheet 02 USD 167,960?'],['a','52 t from the MTO × 38 mh/t = 1,976 mh, priced at USD 85/mh from Exhibit B Table 4.2 row 6. The 38 mh/t norm has never been shared with CPY, so Part 3 needs a line justifying it.',['S02','MTO','NORM','R6']],['u','Is anything priced but not in the Word draft?'],['a','The painting system on sheet 04 is in the Excel only. Part 3 does not mention it yet.',['PAINT','S04','P3']]],
 tabs:['Pipeline · COP-014','Price breakdown.xlsx','Part 3.docx','LTR-0151.pdf'],
 report:{title:'COP-014 REV.0: Additional riser clamp fabrication, WHP-B',sub:'Built from the pipeline · sample data',secs:[
  ['1.0 Description','WI-031 adds riser clamps at WHP-B beyond the scope in Exh. A 3.2.4.',['WI031','A324']],
  ['2.0 Justification','Notice LTR-0142 under Art. 14.2. Response to LTR-0151 on timing still to write.',['L142','A142','L151']],
  ['3.0 Contract price','USD 412,600 at Exhibit B rates (Art. 14.5 (a)). Two references still need work: productivity norm, painting system.',['S01','R6','NORM','PAINT']],
  ['4.0 Schedule impact','4.5 marine days, EOT under Art. 9.3, from the Solvarium fragnet.',['S05','A93']],
  ['6.0 Attachments','MTO, Exhibit B extracts, WI-031, and the locked REV.0 workbook.',['MTO','P6','SNAP']]]}
},
sv:{name:'Solvarium',W:1600,H:1000,top:255,rail:25,rr:25,st:24,
 title:'Pipeline · Riverside Depot, new build',sub:'30 activities · data date 15-Jul-24 · sample project',
 url:'solvarium://pipeline/riverside-depot',agent:{task:'Updating the July schedule',steps:[['d','Import the XER update','XER'],['d','Re-run the critical path','CPM'],['w','Level resources against the crew pool','LEV'],['t','Rebuild the Gantt and status report','GANTT']]},notes:[{id:'N1',x:240,y:520,h:'To agree',t:'Client has not accepted the August rain days yet. Raise at the progress meeting.'}],fail:{LEV:'2 activities need a crew that the resource pool does not have'},changed:['WX'],todo:['LEV'],run:{id:37,seed:'20240715',fp:'4c1e…7b0'},
 edit:'Weather calendar edited (2 rain days in Aug) after the last run',
 before:'<b>Before:</b> Schedule tab today. It shows the activities and the results (93 wd, finish 20-Nov-24, BAC £223k, overload 29), but not which import, calendar or engine run produced each number, or how they flow into the progress report.',
 stages:['Sources','Calendars & rules','Engine runs','Checks','Views','Report'],
 off:[0,0,30,40,0,120],
 nodes:[
  {id:'XER',st:0,k:'source',l:'P6 import (.xer)',s:'Riverside baseline, 30 activities',why:'Baseline programme imported from P6.'},
  {id:'SPRJ',st:0,k:'source',l:'Spider .sprj',s:'Same project, for parity',why:'SDPM Layout file kept beside the import so results can be compared.'},
  {id:'UPD',st:0,k:'source',l:'Progress update',s:'Data date 15-Jul-24',why:'Actuals and remaining durations for this period.'},
  {id:'RES',st:0,k:'source',l:'Resource pool',s:'Crews, plant, rates',why:'Feeds levelling and cost loading.'},
  {id:'CAL',st:1,k:'rule',l:'Work calendar',s:'5 days a week',why:'Working days that every duration counts in.'},
  {id:'WX',st:1,k:'rule',l:'Weather calendar',s:'Rain allowance in Aug',f:'warn',why:'Assumed weather days. Not yet agreed with the client.'},
  {id:'LOGIC',st:1,k:'rule',l:'Logic and lags',s:'FS links, 3 lags',why:'Relationships between activities.'},
  {id:'MS',st:1,k:'rule',l:'Contract milestone',s:'Completion 20-Nov-24',why:'Target the CPM finish is checked against.'},
  {id:'CPM',st:2,k:'run',l:'CPM',s:'93 wd, finish 20-Nov-24',why:'Forward and backward pass over the logic, on the work calendar, from the data date.'},
  {id:'LEV',st:2,k:'run',l:'Level resources',s:'Overload 29',f:'warn',why:'Levelling has not been run on this version, so 29 overloads remain.'},
  {id:'COST',st:2,k:'run',l:'Cost loading',s:'BAC £223k',why:'Resource rates spread over the CPM dates.'},
  {id:'DCMA',st:3,k:'check',l:'DCMA 14-point',s:'2 checks to review',f:'warn',why:'Lags and high float flagged.'},
  {id:'PAR',st:3,k:'check',l:'Spider parity',s:'Finish dates match',f:'done',why:'CPM finish compared with Spider\'s JSON export.'},
  {id:'GANTT',st:4,k:'view',l:'Gantt',s:'Critical path shown',why:'Bars from the CPM run.'},
  {id:'SC',st:4,k:'view',l:'S-curve',s:'Planned vs earned',why:'From cost loading and the progress update.'},
  {id:'LA',st:4,k:'view',l:'3-week look-ahead',s:'Piling and pile caps',why:'Near-term activities from the CPM dates.'},
  {id:'TIA',st:4,k:'link',l:'Delay fragnet → Clausarium',s:'COP Part 4 schedule impact',why:'A delay fragnet run against this baseline. Its days go to the COP\'s Part 4 in Clausarium.'},
  {id:'SNAP',st:4,k:'snap',l:'Period snapshot',s:'Dates locked at 15-Jul-24',why:'Locks the dates and progress as reported this period, so next month can be compared against exactly what was sent.'},
  {id:'REP',st:5,k:'report',l:'Monthly progress report',s:'One PDF / Word',why:'The one report: status, critical path, S-curve, look-ahead and checks, each traced to its run.'}
 ],
 edges:[['XER','LOGIC','Relationships'],['XER','CAL','Calendars'],['SPRJ','PAR','Spider JSON export'],['UPD','CPM','Actuals at data date'],['RES','LEV','Limits'],['RES','COST','Rates'],
  ['CAL','CPM','Working days'],['WX','CPM','Weather days','gap'],['LOGIC','CPM','Network'],['MS','CPM','Target finish'],['CPM','LEV','Early dates'],['CPM','COST','Dates'],['CPM','DCMA','Network'],['CPM','PAR','Finish 20-Nov-24'],
  ['CPM','GANTT','Dates'],['LEV','GANTT','Levelled dates'],['COST','SC','BAC £223k'],['UPD','SC','Earned value'],['CPM','LA','Next 3 weeks'],['CPM','TIA','Baseline for the fragnet'],
  ['GANTT','REP',''],['SC','REP',''],['LA','REP',''],['DCMA','REP','Checks section'],['PAR','REP',''],['CPM','SNAP','Dates as reported'],['UPD','SNAP','Actuals'],['SNAP','REP','Checksum on the report']],
 sheets:[
  {name:'Gantt · Groundworks',head:['ID','Activity','Dur','Start','Finish','TF','Driven by'],rows:[
    ['A1010','Bulk excavation, zone A','8wd','30-Jul-24','08-Aug-24','0wd','Logic; work calendar'],
    ['A1030','Drainage trenching','6wd','02-Aug-24','09-Aug-24','10wd','Logic; weather calendar'],
    ['A1040','Piling, zone A','9wd','09-Aug-24','21-Aug-24','0wd','Logic; resource pool'],
    ['A1060','Pile caps & beams A','7wd','22-Aug-24','30-Aug-24','0wd','Logic; work calendar']],
   trace:{0:['GANTT','CPM','LOGIC','XER'],1:['GANTT','CPM','WX'],2:['GANTT','LEV','RES'],3:['GANTT','CPM','CAL','XER']}},
  {name:'S-curve',head:['Month','Item','','','','Planned','Source'],rows:[
    ['Jul-24','Set-up & enabling','','','','£18k','Cost loading'],['Aug-24','Groundworks & foundations','','','','£71k','Cost loading']],
   trace:{0:['SC','COST','RES'],1:['SC','COST','CPM','UPD']}},
  {name:'DCMA checks',head:['Check','Result','','','','Count','Source'],rows:[
    ['03','Lags','','','','3','Logic and lags'],['06','High float','','','','2','CPM']],
   trace:{0:['DCMA','CPM','LOGIC','XER'],1:['DCMA','CPM']}}],
 crs:'Piling, zone A is critical (0 wd float). It starts 09-Aug-24 after bulk excavation and is limited by the piling rig in the resource pool. Levelling has not been run on this version.',
 chat:[['u','Why does the finish land on 20-Nov-24?'],['a','The CPM run over the imported logic and the 5-day calendar from the 15-Jul-24 data date gives 93 wd. The weather calendar adds rain days in August that the client has not agreed yet.',['CPM','LOGIC','CAL','WX']],['u','Can I send the delay days to the COP?'],['a','Yes. The fragnet node links to Part 4 of the COP in Clausarium, so its days carry across with the trail.',['TIA']]],
 tabs:['Pipeline · Riverside Depot','Gantt','S-curve','Progress report.docx'],
 report:{title:'Riverside Depot: monthly progress report',sub:'Built from the pipeline · sample data',secs:[
  ['Status','Finish 20-Nov-24 on 93 wd, data date 15-Jul-24.',['CPM','UPD','SNAP']],
  ['Critical path','Excavation, piling and pile caps in zone A.',['GANTT','CPM']],
  ['Cost','BAC £223k, planned against earned.',['SC','COST']],
  ['Look-ahead','Next three weeks of groundworks.',['LA']],
  ['Checks','DCMA: 2 to review. Spider parity: finish dates match.',['DCMA','PAR']]]}
}};


APPS.cl.charts={nodes:[
 {id:'CW',st:5,k:'chart',l:'Price build-up',s:'Waterfall · sheets 02 to 06',ch:{t:'waterfall',unit:'usd',cats:['02 Fab','03 Material','04 Coating','05 Marine','06 Mark-up'],vals:[167960,96000,41000,54000,53640],total:'01 Total'},why:'Adds sheets 02 to 06 one step at a time up to the USD 412,600 on 01 Summary, so a reviewer sees which sheet drives the price. Goes into Part 3 as a figure.'},
 {id:'CP',st:5,k:'chart',l:'Cost by sheet, 80/20',s:'Pareto · share of the total',ch:{t:'pareto',unit:'usd',cats:['02 Fab','03 Material','05 Marine','06 Mark-up','04 Coating'],vals:[167960,96000,54000,53640,41000],thr:80},why:'Three sheets make up about 77% of the price. Shows where a CPY query is most likely to land.'},
 {id:'CT',st:5,k:'chart',l:'Price sensitivity',s:'Tornado · sample ranges',ch:{t:'tornado',unit:'usd',rows:[['Productivity norm ±10%',-16796,16796],['Marine days ±1 day',-12000,12000],['Material quotes ±5%',-4800,4800],['Coating rate ±10%',-4100,4100]]},why:'How far the price moves if each input is off. Kept internal: it uses the productivity norm, which has never been shared with CPY.'},
 {id:'CD',st:5,k:'chart',l:'Price mix',s:'Donut · labour, material, marine',ch:{t:'donut',unit:'usd',cats:['Labour','Material','Marine spread','Mark-up','Coating & NDE'],vals:[167960,96000,54000,53640,41000]},why:'What the USD 412,600 is made of, for the cover page of the pack.'}],
 edges:[['S02','CW','USD 167,960'],['S03','CW','USD 96,000'],['S04','CW','USD 41,000'],['S05','CW','USD 54,000'],['S06','CW','USD 53,640'],['CW','P3','Figure in Part 3'],
  ['S01','CP','Sheet totals'],['CP','REP','Appendix figure'],['NORM','CT','38 mh/t ±10%','gap'],['R61','CT','Day rate'],['S03','CT','Quotes'],['PAINT','CT','Coating rate'],['S01','CD','Sheet totals'],['CD','REP','Cover page']]};
APPS.sv.charts={nodes:[
 {id:'RH',st:5,k:'chart',l:'Crew demand by week',s:'Resource histogram · limit 10',ch:{t:'hist',ylab:'Crews',cats:['W31','W32','W33','W34','W35','W36','W37','W38','W39','W40'],vals:[6,8,11,14,12,9,13,10,7,5],limit:10},why:'Crews needed each week against the pool of 10. Four weeks go over, which is why levelling is needed.'},
 {id:'FD',st:5,k:'chart',l:'Total float spread',s:'Histogram · 30 activities',ch:{t:'hist',ylab:'Activities',cats:['0 wd','1–5','6–10','11–20','21+'],vals:[9,7,6,5,3]},why:'How much float the 30 activities carry. Nine are critical with no float at all.'},
 {id:'DR',st:5,k:'chart',l:'DCMA 14-point',s:'Radar · target 95%',ch:{t:'radar',axes:['Logic','Leads','Lags','Rel. types','Hard constraints','High float','Neg. float','High duration'],vals:[100,100,82,96,100,78,100,97],thr:95},why:'Pass rate for each DCMA check. Lags and high float fall under the 95% target.'},
 {id:'MC',st:5,k:'chart',l:'Finish date risk',s:'Monte Carlo · P50 03-Dec · P80 10-Dec',ch:{t:'hist',ylab:'Runs',cats:['18-Nov','25-Nov','02-Dec','09-Dec','16-Dec','23-Dec'],vals:[120,310,280,170,85,35],marks:[[0.3,'Plan'],[2.15,'P50'],[3.25,'P80']],note:'Sample run, 1,000 iterations'},why:'1,000 runs with duration ranges and the rain days as a range. The planned 20-Nov-24 finish comes out in about 12% of runs.'}],
 edges:[['LEV','RH','Levelled demand'],['RES','RH','Crew limit'],['RH','REP','Resources section'],['CPM','FD','Total float'],['FD','REP','Checks section'],['DCMA','DR','Check results'],['DR','REP','Checks section'],['CPM','MC','Network'],['WX','MC','Rain days as a range','gap'],['MC','REP','Risk section']]};
const CHX: any={cl:{},sv:{SC:{t:'line',ylab:'£k',cats:['May','Jun','Jul','Aug','Sep','Oct','Nov'],ser:[['Planned',[10,32,60,105,155,200,223]],['Earned',[9,27,52]]],mark:[2.5,'Data date']}}};
const TKST: any={cl:{wi:0,letter:0,clause:1,rate:2,evidence:2,check:2,link:2,sheet:3,part:4,chart:5,report:5,snap:5,source:0,rule:1,run:3,view:4},sv:{source:0,rule:1,run:2,check:3,view:4,link:4,chart:5,report:5,snap:5,sheet:3,evidence:0,clause:1}};
const TPL: any={cl:{cats:['Change orders','Notices & claims','Price checks'],list:[
 {id:'cop',c:'Change orders',f:1,n:'COP price breakdown',d:'From a site instruction to a priced COP: contract basis, Exhibit B rates, the Excel sheets and the Part 3 narrative, with a price build-up chart.',steps:[['wi','Site instruction'],['clause','Scope clause'],['rate','Exhibit B rates'],['sheet','Price breakdown'],['chart','Price build-up','waterfall'],['part','Part 3 Contract price']]},
 {id:'delay',c:'Notices & claims',f:1,n:'Delay claim (EOT)',d:'Takes the Solvarium fragnet, ties it to the time clause and prices the extra marine days for Part 4.',steps:[['link','Fragnet from Solvarium'],['clause','Time extension clause'],['sheet','Marine spread days'],['chart','Delay days by cause','pareto'],['part','Part 4 Schedule impact']]},
 {id:'notice',c:'Notices & claims',n:'Notice compliance check',d:'Counts the days from each event to its notice and flags any that miss the contract period.',steps:[['letter','Incoming letter'],['clause','Notice clause'],['evidence','Dates and days counted'],['chart','Days to notice','hist'],['report','Compliance note']]},
 {id:'rate',c:'Price checks',f:1,n:'Rate build-up audit',d:'Checks every rate on the price sheets against Exhibit B and shows which lines carry most of the price.',steps:[['rate','Exhibit B rates'],['sheet','Price sheets'],['chart','Cost by line, 80/20','pareto'],['report','Audit note']]},
 {id:'sens',c:'Price checks',n:'Price sensitivity',d:'Shows how far the price moves if a norm, a quantity or a rate is off.',steps:[['evidence','Norms and quantities'],['sheet','Price sheets'],['chart','Price sensitivity','tornado'],['report','Internal note']]},
 {id:'mgo',c:'Price checks',n:'Fuel rise and fall',d:'Prices the fuel adjustment from delivery notes and the price index, month by month.',steps:[['evidence','Delivery notes'],['rate','Fuel price index'],['sheet','Adjustment sheet'],['chart','Adjustment by month','hist'],['report','Claim summary']]},
 {id:'reg',c:'Change orders',n:'Monthly change register',d:'Lists every COP raised this month with its status and value, ready for the progress meeting.',steps:[['letter','Letters this month'],['sheet','COP register'],['chart','Status mix','donut'],['report','Register for the meeting']]}]},
 sv:{cats:['Progress & reporting','Schedule health','Forecast & risk','Resources'],list:[
 {id:'mpr',c:'Progress & reporting',f:1,n:'Monthly progress report',d:'Imports the update, runs the critical path and builds the Gantt, the S-curve and the report.',steps:[['source','XER update'],['run','CPM'],['view','Gantt'],['chart','S-curve','line'],['report','Progress report']]},
 {id:'dcma',c:'Schedule health',f:1,n:'DCMA health check',d:'Runs the 14-point check on the network and shows each check against the 95% target.',steps:[['source','XER export'],['run','CPM'],['check','DCMA 14-point'],['chart','DCMA radar','radar'],['report','Health check note']]},
 {id:'mc',c:'Forecast & risk',f:1,n:'Schedule risk (Monte Carlo)',d:'Puts ranges on durations and weather, runs 1,000 iterations and gives P50 and P80 finish dates.',steps:[['source','Duration ranges'],['rule','Weather calendar'],['run','Simulation, 1,000 runs'],['chart','Finish date risk','mc'],['report','Risk note']]},
 {id:'look',c:'Progress & reporting',n:'3-week look-ahead',d:'Pulls the next three weeks of work from the CPM dates for the site team.',steps:[['source','XER update'],['run','CPM'],['view','Look-ahead'],['report','Look-ahead sheet']]},
 {id:'lev',c:'Resources',n:'Resource levelling study',d:'Levels against the crew pool and shows the weeks that go over the limit.',steps:[['source','Resource pool'],['run','Level resources'],['chart','Crew demand by week','hist'],['view','Levelled Gantt']]},
 {id:'tia',c:'Forecast & risk',n:'Fragnet and time impact',d:'Inserts a delay fragnet, reruns the dates and sends the result to Clausarium for the claim.',steps:[['source','Delay event'],['run','Impacted CPM'],['chart','Delay by cause','waterfall'],['link','Fragnet to Clausarium']]},
 {id:'float',c:'Schedule health',n:'Float erosion trend',d:'Compares total float across past updates to show where the schedule is losing slack.',steps:[['source','Past updates'],['run','CPM per update'],['chart','Float by update','line'],['report','Trend note']]}]}};
const CHT=[['Comparison',[['bars','Bars'],['lollipop','Lollipop']]],['Trend',[['line','Line'],['area','Area'],['sparkline','Sparkline']]],['Distribution',[['hist','Histogram'],['box','Box plot']]],['Relationship',[['scatter','Scatter'],['heatmap','Heatmap']]],['Composition',[['donut','Donut'],['waterfall','Waterfall'],['pareto','Pareto'],['sankey','Sankey']]],['Specialised',[['tornado','Tornado'],['radar','Radar'],['mc','Monte Carlo']]]];
const CHOK: any={bars:'hist',hist:'hist',line:'line',donut:'donut',waterfall:'waterfall',pareto:'pareto',tornado:'tornado',radar:'radar',mc:'mc'};
const CHNAME: any={hist:'Histogram',line:'Line',donut:'Donut',waterfall:'Waterfall',pareto:'Pareto',tornado:'Tornado',radar:'Radar',mc:'Monte Carlo'};
const CHSUG: any={cl:['waterfall','pareto','tornado','donut'],sv:['line','hist','radar','mc']};
const cpy=(o: any)=>o?JSON.parse(JSON.stringify(o)):null;
let sampleCh: any = function(t: any){const a=APPS[APP],pick=(id: any)=>cpy((a.charts.nodes.find((n: any)=>n.id==id)||{}).ch);
 if(APP=='cl'){const m: Record<string, string>={waterfall:'CW',pareto:'CP',tornado:'CT',donut:'CD'};if(m[t])return pick(m[t]);
  if(t=='hist')return {t:'hist',ylab:'USD k',cats:['02','03','04','05','06'],vals:[168,96,41,54,54]};
  if(t=='line')return {t:'line',ylab:'USD k',cats:['REV.A','REV.B','REV.0'],ser:[['Price',[388,401,413]]]};
  if(t=='radar')return {t:'radar',axes:['Scope','Notice','Rates','Evidence','Narrative','Schedule'],vals:[100,70,100,80,90,85],thr:90};
  if(t=='mc')return {t:'hist',ylab:'Runs',cats:['395k','405k','415k','425k','435k'],vals:[90,260,380,200,70],marks:[[2.3,'P50'],[3.1,'P80']],note:'Sample run, 1,000 iterations'}}
 else{const m: Record<string, string>={hist:'RH',radar:'DR',mc:'MC'};if(m[t])return pick(m[t]);
  if(t=='line')return cpy(CHX.sv.SC);
  if(t=='waterfall')return {t:'waterfall',unit:'wd',cats:['Baseline','Weather','Piling','Design'],vals:[80,5,6,2],total:'Forecast'};
  if(t=='pareto')return {t:'pareto',unit:'wd',cats:['Piling','Weather','Design','Access'],vals:[6,5,2,1],thr:80};
  if(t=='tornado')return {t:'tornado',unit:'wd',rows:[['Piling rate ±10%',-4,4],['Rain days ±3',-3,3],['Crew size ±1',-2,2]]};
  if(t=='donut')return {t:'donut',unit:'',cats:['Critical','Near-critical','Float 6+ wd'],vals:[9,7,14]}}
 return null}
const EV: any={cl:null,sv:null};const ADD: any={cl:{n:[],e:[],t:[]},sv:{n:[],e:[],t:[]}};let XN=0,TCAT='all',CVIEW='chart';
function eview(app: any){if(EV[app])return EV[app];const b=APPS[app],last=b.stages.length-1,cx=CHX[app],mp=(n: any)=>cx[n.id]?{...n,ch:cx[n.id]}:n;
 return EV[app]={...b,stages:b.stages.map((s: any,i: any)=>i==last?'Charts & report':s),nodes:[...b.nodes.filter((n: any)=>n.st<last).map(mp),...b.charts.nodes,...b.nodes.filter((n: any)=>n.st>=last).map(mp),...ADD[app].n],edges:[...b.edges,...b.charts.edges,...ADD[app].e],notes:[...(b.notes||[]),...ADD[app].t]}}
const CC: any={s1:TK('x-257de0'),s2:TK('x-f47230'),tot:TK('x-3d4650'),grid:TK('x-e6e9ee'),bad:TK('x-dc3c3d'),over:TK('x-f18a59')},CAT=[TK('x-257de0'),TK('x-f47230'),TK('x-00b894'),TK('x-f2a600'),TK('x-ee7fac')];
const fmtV=(v: any,u: any)=>{const a=Math.abs(v),sg=v<0?'−':'';if(u=='usd')return sg+'USD '+(a>=1000?Math.round(a/1000)+'k':a);return sg+a.toLocaleString('en-US')+(u?' '+u:'')};
function chartSvg(c: any,big?: any){if(!c)return '';const W2=big?520:160,H2=big?232:52,L=big?(c.t=='tornado'?150:46):3,R=big?16:3,Tp=big?24:3,B=big?(['radar','donut'].includes(c.t)?6:30):3,iw=W2-L-R,ih=H2-Tp-B,base=Tp+ih,f1=(x: any)=>(+x).toFixed(1);
 const tx=(x: any,y: any,t: any,a='middle',k='ax')=>big?`<text x="${f1(x)}" y="${f1(y)}" text-anchor="${a}" class="${k}">${t}</text>`:'';
 const rc=(x: any,y: any,w: any,h: any,f: any,tip?: any)=>`<rect x="${f1(x)}" y="${f1(y)}" width="${f1(Math.max(.5,w))}" height="${f1(Math.max(.5,h))}" rx="${big?3:1}" fill="${f}">${tip?`<title>${tip}</title>`:''}</rect>`;
 const ln=(x1: any,y1: any,x2: any,y2: any,st: any,da?: any,wd?: any)=>`<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${st}" stroke-width="${wd||(big?1.5:1)}"${da?' stroke-dasharray="4 3"':''}/>`;
 const axis=(mx: any,fm: any)=>{if(!big)return '';let o='';for(const k of [0,.5,1]){const y=base-ih*k;o+=ln(L,y,L+iw,y,CC.grid,0,1)+tx(L-6,y+3,fm(mx*k),'end')}return o};
 const key=(items: any)=>big?items.map((it: any,i: any)=>`<rect x="${L+i*130}" y="4" width="10" height="10" rx="2" fill="${it[1]}"/>${tx(L+i*130+14,13,it[0],'start','lg')}`).join(''):'';
 let g='';const u=c.unit;
 if(c.t=='waterfall'){const n=c.vals.length,tot=c.vals.reduce((p: any,q: any)=>p+q,0),bw=iw/(n+1),y=(v: any)=>base-ih*v/tot;g+=axis(tot,(v: any)=>fmtV(Math.round(v),u));let run=0;
  c.vals.forEach((v: any,i: any)=>{const x=L+i*bw+bw*.15;g+=rc(x,y(run+v),bw*.7,y(run)-y(run+v),CC.s1,c.cats[i]+': '+fmtV(v,u))+tx(x+bw*.35,y(run+v)-4,fmtV(v,u),'middle','vl')+tx(x+bw*.35,base+14,c.cats[i]);if(big)g+=ln(x+bw*.7,y(run+v),x+bw,y(run+v),TK('x-9aa4b0'),1,1);run+=v});
  const x=L+n*bw+bw*.15;g+=rc(x,y(tot),bw*.7,base-y(tot),CC.tot,c.total+': '+fmtV(tot,u))+tx(x+bw*.35,y(tot)-4,fmtV(tot,u),'middle','vl')+tx(x+bw*.35,base+14,c.total);g+=key([['Each step',CC.s1],['Total',CC.tot]])}
 else if(c.t=='pareto'){const tot=c.vals.reduce((p: any,q: any)=>p+q,0),n=c.vals.length,bw=iw/n,y=(p: any)=>base-ih*p/100;g+=axis(100,(v: any)=>Math.round(v)+'%');let cum=0;const pts: any[]=[];
  c.vals.forEach((v: any,i: any)=>{const p=v/tot*100,x=L+i*bw+bw*.18;cum+=p;g+=rc(x,y(p),bw*.64,base-y(p),CC.s1,c.cats[i]+': '+fmtV(v,u)+', '+Math.round(p)+'% of the total')+tx(x+bw*.32,base+14,c.cats[i]);pts.push([L+i*bw+bw/2,y(cum),cum])});
  g+=ln(L,y(c.thr),L+iw,y(c.thr),CC.bad,1)+tx(L+iw,y(c.thr)-4,c.thr+'% line','end','vl');
  g+=`<polyline points="${pts.map((p: any)=>f1(p[0])+','+f1(p[1])).join(' ')}" fill="none" stroke="${CC.s2}" stroke-width="2"/>`+pts.map((p: any)=>`<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${big?4:1.6}" fill="${CC.s2}" stroke="${TK('panel')}" stroke-width="${big?2:.6}"><title>Cumulative ${Math.round(p[2])}%</title></circle>`).join('');g+=key([['Share of the total',CC.s1],['Cumulative',CC.s2]])}
 else if(c.t=='tornado'){const n=c.rows.length,mx=Math.max(...c.rows.map((r: any)=>Math.max(Math.abs(r[1]),Math.abs(r[2])))),x0=L+iw/2,rh=ih/n,sc=(v: any)=>(iw/2-(big?44:0))*v/mx;
  c.rows.forEach((r: any,i: any)=>{const y=Tp+i*rh+rh*.2,h=rh*.6;g+=rc(x0-sc(-r[1]),y,sc(-r[1]),h,CC.s1,r[0]+': '+fmtV(r[1],u))+rc(x0,y,sc(r[2]),h,CC.s2,r[0]+': +'+fmtV(r[2],u))+tx(L-8,y+h/2+3,r[0],'end')+tx(x0-sc(-r[1])-4,y+h/2+3,fmtV(r[1],u),'end','vl')+tx(x0+sc(r[2])+4,y+h/2+3,'+'+fmtV(r[2],u),'start','vl')});
  g+=ln(x0,Tp-2,x0,base+2,CC.tot,0,1.5);g+=key([['Lower',CC.s1],['Higher',CC.s2]])}
 else if(c.t=='donut'){const tot=c.vals.reduce((p: any,q: any)=>p+q,0),cx=big?L+80:W2/2,cy=Tp+ih/2,r1=ih/2,r0=r1*.58;let a0=-Math.PI/2;
  const pt=(r: any,a: any)=>f1(cx+r*Math.cos(a))+' '+f1(cy+r*Math.sin(a));
  c.vals.forEach((v: any,i: any)=>{const a1=a0+v/tot*Math.PI*2,lg=a1-a0>Math.PI?1:0;g+=`<path d="M${pt(r1,a0)} A${f1(r1)} ${f1(r1)} 0 ${lg} 1 ${pt(r1,a1)} L${pt(r0,a1)} A${f1(r0)} ${f1(r0)} 0 ${lg} 0 ${pt(r0,a0)} Z" fill="${CAT[i%5]}" stroke="${TK('panel')}" stroke-width="${big?2:1}"><title>${c.cats[i]}: ${fmtV(v,u)}, ${Math.round(v/tot*100)}%</title></path>`;a0=a1});
  if(big){g+=tx(cx,cy+4,fmtV(tot,u),'middle','vl');c.cats.forEach((k: any,i: any)=>{const y=Tp+14+i*22;g+=`<rect x="${L+190}" y="${y-9}" width="10" height="10" rx="2" fill="${CAT[i%5]}"/>`+tx(L+206,y,k,'start','lg')+tx(W2-R,y,fmtV(c.vals[i],u)+' · '+Math.round(c.vals[i]/tot*100)+'%','end','vl')})}}
 else if(c.t=='hist'){const n=c.vals.length,mx=Math.max(...c.vals,c.limit||0)*1.12,bw=iw/n,y=(v: any)=>base-ih*v/mx;g+=axis(mx,(v: any)=>Math.round(v));
  c.vals.forEach((v: any,i: any)=>{const x=L+i*bw+bw*.12,ov=c.limit&&v>c.limit;g+=rc(x,y(v),bw*.76,base-y(v),ov?CC.over:CC.s1,c.cats[i]+': '+v+' '+(c.ylab||'').toLowerCase()+(ov?', over the limit':''))+tx(x+bw*.38,base+14,c.cats[i])+(big?tx(x+bw*.38,y(v)-4,v,'middle','vl'):'')});
  if(c.limit)g+=ln(L,y(c.limit),L+iw,y(c.limit),CC.bad,1)+tx(L+2,y(c.limit)-4,'Limit '+c.limit,'start','vl');
  for(const m of c.marks||[]){const x=L+m[0]*bw;g+=ln(x,Tp-6,x,base,CC.tot,1,big?1.5:.8)+tx(x+3,Tp-1,m[1],'start','vl')}
  g+=c.limit?key([['Within the limit',CC.s1],['Over the limit',CC.over]]):(c.note?tx(W2-R,12,c.note,'end','lg'):'')}
 else if(c.t=='radar'){const n=c.axes.length,cx=W2/2,cy=Tp+ih/2,r=Math.min(iw,ih)/2-(big?4:1),P=(v: any,i: any)=>{const a=-Math.PI/2+i*2*Math.PI/n;return [cx+r*v/100*Math.cos(a),cy+r*v/100*Math.sin(a)]};
  const ring=(v: any)=>c.axes.map((_: any,i: any)=>P(v,i).map(f1).join(',')).join(' ');
  g+=`<polygon points="${ring(100)}" fill="none" stroke="${CC.grid}"/><polygon points="${ring(50)}" fill="none" stroke="${CC.grid}"/><polygon points="${ring(c.thr)}" fill="none" stroke="${CC.bad}" stroke-dasharray="4 3"/>`;
  c.axes.forEach((k: any,i: any)=>{const p=P(100,i),q=P(110,i);g+=ln(cx,cy,p[0],p[1],CC.grid,0,1)+tx(q[0],q[1]+3,k,q[0]<cx-5?'end':q[0]>cx+5?'start':'middle')});
  g+=`<polygon points="${c.vals.map((v: any,i: any)=>P(v,i).map(f1).join(',')).join(' ')}" fill="${CC.s1}" fill-opacity=".14" stroke="${CC.s1}" stroke-width="2"/>`;
  c.vals.forEach((v: any,i: any)=>{const p=P(v,i),lo=v<c.thr;g+=`<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${big?(lo?4.5:3):(lo?1.8:1)}" fill="${lo?CC.bad:CC.s1}" stroke="${TK('panel')}" stroke-width="${big?1.5:.5}"><title>${c.axes[i]}: ${v}%${lo?', under the '+c.thr+'% target':''}</title></circle>`});
  if(big)g+=tx(6,14,'Dashed ring: '+c.thr+'% target','start','lg')}
 else if(c.t=='line'){const n=c.cats.length,mx=Math.max(...c.ser.flatMap((s: any)=>s[1]))*1.08,sx=(i: any)=>L+iw*i/(n-1),y=(v: any)=>base-ih*v/mx;g+=axis(mx,(v: any)=>Math.round(v));
  c.cats.forEach((k: any,i: any)=>{g+=tx(sx(i),base+14,k)});
  if(c.mark){const x=L+iw*c.mark[0]/(n-1);g+=ln(x,Tp-6,x,base,CC.tot,1,big?1.5:.8)+tx(x+3,Tp-1,c.mark[1],'start','vl')}
  c.ser.forEach((s: any,j: any)=>{const col=j?CC.s2:CC.s1;g+=`<polyline points="${s[1].map((v: any,i: any)=>f1(sx(i))+','+f1(y(v))).join(' ')}" fill="none" stroke="${col}" stroke-width="${big?2:1.4}"/>`+(big?s[1].map((v: any,i: any)=>`<circle cx="${f1(sx(i))}" cy="${f1(y(v))}" r="4" fill="${col}" stroke="${TK('panel')}" stroke-width="2"><title>${s[0]}, ${c.cats[i]}: ${v} ${c.ylab||''}</title></circle>`).join(''):'')});
  g+=c.ser.length>1?key(c.ser.map((s: any,j: any)=>[s[0],j?CC.s2:CC.s1])):''}
 return `<svg class="${big?'cbig':'cmini'}" viewBox="0 0 ${W2} ${H2}" role="img" aria-label="${big?'Chart':'Chart preview'}" preserveAspectRatio="${big?'xMidYMid meet':'none'}">${g}</svg>`}
function chartRows(c: any){const u=c.unit;if(c.t=='waterfall'){let r=0;const rows=c.vals.map((v: any,i: any)=>{r+=v;return [c.cats[i],fmtV(v,u),fmtV(r,u)]});rows.push([c.total,fmtV(r,u),'']);return [['Step','Amount','Running total'],rows]}
 if(c.t=='pareto'){const t=c.vals.reduce((p: any,q: any)=>p+q,0);let cm=0;return [['Item','Amount','Share','Cumulative'],c.vals.map((v: any,i: any)=>{cm+=v;return [c.cats[i],fmtV(v,u),Math.round(v/t*100)+'%',Math.round(cm/t*100)+'%']})]}
 if(c.t=='tornado')return [['Driver','Lower','Higher'],c.rows.map((r: any)=>[r[0],fmtV(r[1],u),'+'+fmtV(r[2],u)])];
 if(c.t=='donut'){const t=c.vals.reduce((p: any,q: any)=>p+q,0);return [['Part','Amount','Share'],c.vals.map((v: any,i: any)=>[c.cats[i],fmtV(v,u),Math.round(v/t*100)+'%'])]}
 if(c.t=='hist')return [['Bin',c.ylab||'Count'].concat(c.limit?['Against the limit']:[]),c.vals.map((v: any,i: any)=>[c.cats[i],String(v)].concat(c.limit?[v>c.limit?'Over by '+(v-c.limit):'Within']:[]))];
 if(c.t=='radar')return [['Check','Pass rate','Target'],c.axes.map((k: any,i: any)=>[k,c.vals[i]+'%',c.vals[i]<c.thr?'Under '+c.thr+'%':'Met'])];
 if(c.t=='line')return [['Point'].concat(c.ser.map((s: any)=>s[0]+(c.ylab?' ('+c.ylab+')':''))),c.cats.map((k: any,i: any)=>[k].concat(c.ser.map((s: any)=>s[1][i]!=null?String(s[1][i]):'–')))];
 return [[],[]]}
function chartTable(c: any){const [h,rows]=chartRows(c);return `<table><thead><tr>${h.map((x: any,i: any)=>`<th class="${i?'n':''}">${x}</th>`).join('')}</tr></thead><tbody>${rows.map((r: any)=>`<tr>${r.map((x: any,i: any)=>`<td class="${i?'n':''}">${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`}
const chartAct=(n: any)=>APP=='cl'?`<button class="btn" data-share="Added ${n.l} to Part 3 Contract price as a figure">Insert into Part 3</button>`:`<button class="btn" data-share="Added ${n.l} to the July status report">Add to status report</button>${n.id=='MC'?'<button class="btn" data-sim="1">Run 1,000 again</button>':''}`;
function chartPop(n: any,st: any){const a=A(),srcs=a.edges.filter((e: any)=>e[1]==n.id).map((e: any)=>N(e[0])).filter(Boolean);
 return `<div class="npop chartpop" role="dialog" aria-label="${n.l}" style="${place(NPOP,560,440)}"><div class="k" style="color:var(--k-chart)">Chart · <span class="rs-${st}" style="position:static">${RS[st]}</span></div><h4><b>${n.l}</b><span class="seg cseg"><button data-cview="chart" aria-pressed="${CVIEW=='chart'}">Chart</button><button data-cview="data" aria-pressed="${CVIEW=='data'}">Data</button></span><button class="ib" data-npclose="1" aria-label="Close">${IC.x}</button></h4>${CVIEW=='data'?chartTable(n.ch):chartSvg(n.ch,true)}<div class="src">From ${srcs.map((m: any)=>m.l).join(', ')||'this step'} · ${n.ch.note||'sample data'}</div><div class="why">${n.why}</div><div class="acts">${chartAct(n)}<button class="btn" data-share="Saved ${n.l} as PNG (2x)">PNG</button><button class="btn" data-share="Saved ${n.l} as SVG">SVG</button><button class="btn" data-open="${n.id}">Open in a tab</button></div></div>`}
let addChart: any = function(t: any){const a=A(),src=N(SEL[APP])||a.nodes[0],ch=sampleCh(t);if(!ch)return;const id='X'+(++XN),k=CHNAME[t]||'Chart';
 if(!POS[APP])tidy();
 ADD[APP].n.push({id,st:a.stages.length-1,k:'chart',l:`${k} of ${src.l}`,s:'New chart · run to build it',ch,why:`Added from the chart menu. It reads ${src.l} and draws it as a ${k.toLowerCase()} chart. Sample data until the next run.`});
 ADD[APP].e.push([src.id,id,'Chart input']);EV[APP]=null;STALE[APP].add(id);const p=POS[APP][src.id];POS[APP][id]={x:(p?p.x:40)+220,y:(p?p.y:56)+40};SEL[APP]=id;ETAB[APP]='pipe';TOAST=`Added a ${k.toLowerCase()} chart from ${src.l}. Run to build it`}
let useTpl: any = function(tid: any){const t=TPL[APP].list.find((x: any)=>x.id==tid);if(!t)return;const a=A();if(!POS[APP])tidy();const y0=worldH()+30,ids: any[]=[],cnt: any={},g=++XN;
 t.steps.forEach((s: any,i: any)=>{const id='T'+g+'_'+i,st=TKST[APP][s[0]]??Math.min(i,a.stages.length-1),ch=s[2]?sampleCh(s[2]):null,y=cnt[st]??(y0+96);cnt[st]=y+(ch?150:104);
  ADD[APP].n.push({id,st,k:ch?'chart':s[0],l:s[1],s:'From the template · run to build it',...(ch?{ch}:{}),why:`Step ${i+1} of the ${t.n} template. ${t.d}`});ids.push(id);STALE[APP].add(id);POS[APP][id]={x:colX(st),y};
  if(i)ADD[APP].e.push([ids[i-1],id,''])});
 const nid='TN'+g;ADD[APP].t.push({id:nid,x:40,y:y0,h:'Template · '+t.n,t:'Added from the template store. Wire it to your own steps, then run.'});POS[APP][nid]={x:40,y:y0};
 EV[APP]=null;SEL[APP]=ids[0];ETAB[APP]='pipe';fitView();TOAST=`Added the ${t.n} template, ${t.steps.length} steps. Run to build it`}
const tplPat=(t: any)=>t.steps.map((s: any)=>`<span style="--kc:var(--k-${s[2]?'chart':s[0]})">${s[1]}</span>`).join('<b style="color:var(--ink3)">→</b>');
function tplCard(t: any){return `<div class="tcard"><div class="tc">${t.c}${t.f?'<span class="feat">Featured</span>':''}</div><h4>${t.n}</h4><p>${t.d}</p><div class="pat">${tplPat(t)}</div><div class="ft"><small>${t.steps.length} steps${t.steps.some((s: any)=>s[2])?' · with a chart':''}</small><button class="btn pri" data-tpluse="${t.id}">Use template</button></div></div>`}
function tplStore(){const T=TPL[APP],L=T.list.filter((t: any)=>TCAT=='all'||t.c==TCAT);
 return `<div class="tstore" role="dialog" aria-label="Templates"><div class="th"><h3>${A().name} templates</h3><span class="ph3">Search ${T.list.length} templates…</span><button class="ib" data-tog="tpl" aria-label="Close templates">${IC.x}</button></div><div class="cats">${['all',...T.cats].map((c: any)=>`<button data-tcat="${c}" aria-pressed="${TCAT==c}">${c=='all'?'All ('+T.list.length+')':c+' ('+T.list.filter((t: any)=>t.c==c).length+')'}</button>`).join('')}</div><div class="tg">${L.map(tplCard).join('')}</div></div>`}
function chartMenu(){const sug=CHSUG[APP],src=N(SEL[APP]);
 return `<div class="cpop" style="left:10px" role="menu" aria-label="Add a chart"><h4><b>Add a chart</b><button class="ib" data-tog="chart" aria-label="Close">${IC.x}</button></h4><div style="color:var(--ink2)">Reads from <b>${src?src.l:'the selected card'}</b>. Select another card first to chart that instead.</div><div class="grp">Suggested for ${A().name}</div><div class="row">${sug.map((t: any)=>`<button data-addchart="${t}">${CHNAME[t]}</button>`).join('')}</div>${CHT.map((gp: any)=>`<div class="grp">${gp[0]}</div><div class="row">${gp[1].map((x: any)=>CHOK[x[0]]?`<button data-addchart="${CHOK[x[0]]}">${x[1]}</button>`:`<button aria-disabled="true" title="In Full mode">${x[1]}</button>`).join('')}</div>`).join('')}<div style="color:var(--ink3);font-size:11px">Dashed types open in Full mode.</div></div>`}
let appPop: any = function(){const a=A();if(APP=='cl'){const bad=a.nodes.filter((n: any)=>['excelOnly','wordOnly','neverShared'].includes(n.f));
  return `<div class="cpop" style="right:10px" role="dialog" aria-label="Excel and Word check"><h4><b>Excel ↔ Word check</b><button class="ib" data-tog="recon" aria-label="Close">${IC.x}</button></h4><div class="li ok"><i>✓</i><span>01 Summary total USD 412,600 matches Part 3 Contract price.</span></div><div class="li ok"><i>✓</i><span>Marine days on sheet 05 (4.5) match the Solvarium fragnet.</span></div>${bad.map((n: any)=>`<button class="li w" data-open="${n.id}"><i>!</i><span><b>${n.l}</b><br>${FLAG[n.f]}</span></button>`).join('')}<div style="color:var(--ink3);font-size:11px">Click an item to open it as a tab.</div></div>`}
 return `<div class="cpop" style="right:10px" role="dialog" aria-label="Schedule risk"><h4><b>Schedule risk</b><button class="ib" data-tog="sim" aria-label="Close">${IC.x}</button></h4><div class="kv"><span>Iterations</span><b>1,000</b><span>Planned finish</span><b>20-Nov-24, about 12% of runs</b><span>P50</span><b>03-Dec-24</b><span>P80</span><b>10-Dec-24</b><span>Biggest driver</span><b>Rain days in August</b></div><div style="color:var(--ink3);font-size:11px">Sample run. The weather calendar is not agreed yet, so read these dates as a range.</div><div style="display:flex;gap:6px"><button class="btn pri" data-sim="1">Run 1,000 iterations</button><button class="btn" data-open="MC">Open the chart</button></div></div>`}

let EMODE='simple',FOCUS=false,VF='all',FINDQ='',PRE: any=null,FITNEXT=false,RVINIT=false;
const MSEL: any={cl:new Set(),sv:new Set()};const HIST: any={cl:null,sv:null};const UNDO: any={cl:[],sv:[]};const REDO: any={cl:[],sv:[]};const RUNBAR: any={cl:'',sv:''};const RUNS: any={cl:[],sv:[]};const REVD: any={cl:new Set(),sv:new Set()};const CMT: any={cl:{},sv:{}};
const LSK=host.storeKey||'solvarium.simple.sample.v1',DLI='<svg viewBox="0 0 16 16"><path d="M8 2v8M5 7l3 3 3-3M3 12.5h10"/></svg>';
const VFN: any={all:'All',att:'Needs attention',edit:'Edited or re-run',charts:'Charts'};
const $id=(i: any)=>document.getElementById?document.getElementById(i):null;
const escH=(s: any)=>String(s).replace(/[&<>"]/g,(c: any)=>(({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'} as Record<string, string>)[c]));
const smode=()=>V=='E'&&EMODE=='simple';
let geo: any = function(){const a=A();return smode()?{top:46,rail:0,rr:0}:{top:a.top,rail:a.rail,rr:a.rr}}
function canvasSize(){const ic=document.querySelector?document.querySelector('[data-ic]'):null;if(ic&&ic.clientWidth)return{w:ic.clientWidth,h:ic.clientHeight};
 const a=A(),g=geo(),fw=W==1600?a.W:1024;return{w:Math.max(300,fw-g.rail-g.rr-(CHATON&&!FOCUS?(W==1600?360:300):0)-(PINON[APP]&&!FOCUS?(W==1600?300:250):0)),h:Math.max(200,a.H-g.top-a.st-(smode()?90:128))}}
const flagged=()=>A().nodes.filter((n: any)=>WARNF.includes(n.f));
const removable=(id: any)=>!!id&&ADD[APP].n.some((x: any)=>x.id==id);
function hist(){if(!HIST[APP])HIST[APP]={b:[],f:[],cur:ETAB[APP]};return HIST[APP]}
const validTab=(t: any)=>t=='pipe'||(t=='home'&&HOME[APP])||OPEN[APP].includes(t);
function navTab(k: any){const h=hist(),from=k<0?h.b:h.f,to=k<0?h.f:h.b;while(from.length){const t=from.pop();if(validTab(t)&&t!=ETAB[APP]){to.push(ETAB[APP]);ETAB[APP]=t;h.cur=t;return}}TOAST=k<0?'Nothing to go back to':'Nothing to go forward to'}
function snapObj(){return{pos:POS[APP]?JSON.parse(JSON.stringify(POS[APP])):null,n:ADD[APP].n.slice(),e:ADD[APP].e.slice(),t:ADD[APP].t.slice(),st:[...STALE[APP]]}}
function pushUndo(s: any){UNDO[APP].push(s);if(UNDO[APP].length>50)UNDO[APP].shift();REDO[APP]=[]}
function restoreSnap(s: any){POS[APP]=s.pos;ADD[APP].n=s.n;ADD[APP].e=s.e;ADD[APP].t=s.t;STALE[APP]=new Set(s.st);EV[APP]=null}
function undo(){const s=UNDO[APP].pop();if(!s){TOAST='Nothing to undo';return}REDO[APP].push(snapObj());restoreSnap(s);TOAST='Undone. Ctrl+Y redoes it'}
function redo(){const s=REDO[APP].pop();if(!s){TOAST='Nothing to redo';return}UNDO[APP].push(snapObj());restoreSnap(s);TOAST='Redone'}
function freeSpot(x: any,y: any,self: any){const P=POS[APP]||{};for(let i=0;i<40;i++){const hit=Object.keys(P).some((k: any)=>k!=self&&Math.abs(P[k].x-x)<184&&Math.abs(P[k].y-y)<112);if(!hit)break;y+=120}return{x,y}}
const _addChart=addChart;addChart=function(t: any){_addChart(t);const id='X'+XN,p=POS[APP]&&POS[APP][id];if(p){const q=freeSpot(p.x,p.y,id);p.x=q.x;p.y=q.y}};
function removeCard(id: any){if(!removable(id))return;const n=N(id),l=n?n.l:'the card';pushUndo(snapObj());ADD[APP].n=ADD[APP].n.filter((x: any)=>x.id!=id);ADD[APP].e=ADD[APP].e.filter((e: any)=>e[0]!=id&&e[1]!=id);
 if(POS[APP])delete POS[APP][id];STALE[APP].delete(id);OPEN[APP]=OPEN[APP].filter((x: any)=>x!=id);if(ETAB[APP]==id)ETAB[APP]='pipe';MSEL[APP].delete(id);EV[APP]=null;TOAST=`Removed ${l}. Ctrl+Z brings it back`}
function goCard(id: any){if(!N(id))return;SEL[APP]=id;ETAB[APP]='pipe';POP='';FINDQ='';VF='all';if(MODE[APP]!='free')return;if(!POS[APP])tidy();if(!VIEWS[APP])fitView();
 const v=VIEWS[APP],c=canvasSize(),p=POS[APP][id];if(p){v.z=Math.max(v.z,.8);v.x=c.w/2-(p.x+88)*v.z;v.y=c.h/2-(p.y+40)*v.z}}
function nudge(d: any){const ids=MSEL[APP].size?[...MSEL[APP]]:[SEL[APP]],st=SNAPG?20:4;if(!POS[APP])return;pushUndo(snapObj());for(const id of ids){const p=POS[APP][id];if(p){p.x+=d[0]*st;p.y+=d[1]*st}}}
function align(k: any){if(k=='clear'){MSEL[APP].clear();return}const ids=[...MSEL[APP]].filter((id: any)=>POS[APP]&&POS[APP][id]);if(ids.length<2)return;pushUndo(snapObj());const P=POS[APP];
 if(k=='left'){const m=Math.min(...ids.map((i: any)=>P[i].x));ids.forEach((i: any)=>P[i].x=m);TOAST='Aligned left'}
 else if(k=='top'){const m=Math.min(...ids.map((i: any)=>P[i].y));ids.forEach((i: any)=>P[i].y=m);TOAST='Aligned top'}
 else{const sy=ids.slice().sort((a: any,b: any)=>P[a].y-P[b].y),y0=P[sy[0]].y,y1=P[sy[sy.length-1]].y;
  if(y1-y0>=40){const g=(y1-y0)/(sy.length-1);sy.forEach((i: any,j: any)=>P[i].y=Math.round(y0+g*j))}
  else{const sx=ids.slice().sort((a: any,b: any)=>P[a].x-P[b].x),x0=P[sx[0]].x,x1=Math.max(P[sx[sx.length-1]].x,x0+200*(sx.length-1)),g=(x1-x0)/(sx.length-1);sx.forEach((i: any,j: any)=>P[i].x=Math.round(x0+g*j))}TOAST='Spaced out evenly'}}
const hhmm=()=>{const d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
function vfOk(n: any){if(VF=='att')return inAtt(n);if(VF=='edit'){const s=status(n.id);return s=='changed'||s=='stale'||s=='todo'}if(VF=='charts')return n.k=='chart';return true}
const icnCls=(n: any)=>(MSEL[APP].has(n.id)?' msel':'')+(vfOk(n)?'':' dimf');
function icnExtra(n: any){const c=CMT[APP][n.id]||0,r=REVD[APP].has(n.id);return r||c?`<span class="bdg">${r?'<span class="rv">✓ reviewed</span>':''}${c?`<span>${c} comment${c>1?'s':''}</span>`:''}</span>`:''}
function mmGeo(){const P=POS[APP]||{};let mx=0,my=0;for(const k in P){mx=Math.max(mx,P[k].x+196);my=Math.max(my,P[k].y+130)}return{s:Math.min(150/Math.max(mx,1),96/Math.max(my,1))}}
function mmRect(){const g=mmGeo(),v=VIEWS[APP]||{x:0,y:0,z:1},c=canvasSize();const x=Math.max(0,-v.x/v.z*g.s),y=Math.max(0,-v.y/v.z*g.s),w=Math.max(6,Math.min(150-x,c.w/v.z*g.s)),h=Math.max(6,Math.min(96-y,c.h/v.z*g.s));
 return `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px`}
function mmUpdate(){const r=$id('mmv');if(r&&r.setAttribute&&V=='E'&&POS[APP])r.setAttribute('style',mmRect())}
function miniMap(){if(!POS[APP])return '';const g=mmGeo(),f=(v: any)=>v.toFixed(1)+'px';
 return `<button class="mmap" data-mm="1" aria-label="Minimap: click to move the view there">${A().nodes.map((n: any)=>{const p=POS[APP][n.id];if(!p)return '';return `<b class="${n.k=='chart'?'c':inAtt(n)?'a':''}${n.id==SEL[APP]?' s':''}" style="left:${f(p.x*g.s)};top:${f(p.y*g.s)};width:${f(176*g.s)};height:${f(64*g.s)}"></b>`}).join('')}<span class="vp" id="mmv" style="${mmRect()}"></span></button>`}
function mmJump(e: any,t: any){if(!t||!t.getBoundingClientRect||!VIEWS[APP])return;const r=t.getBoundingClientRect(),g=mmGeo(),v=VIEWS[APP],c=canvasSize();const wx=(e.clientX-r.left)/g.s,wy=(e.clientY-r.top)/g.s;v.x=c.w/2-wx*v.z;v.y=c.h/2-wy*v.z}
function keysPop(){const K=[['Ctrl+K or /','Search cards'],['Ctrl+Enter','Run what changed'],['Ctrl+Z, Ctrl+Y','Undo, redo'],['Shift+click','Pick several cards'],['Arrow keys','Move the picked cards'],['Delete','Remove a card you added'],['Double-click','Quick look'],['Right-click','Card menu'],['Esc','Close, leave Focus'],['?','This list']];
 return `<div class="pop keysp" style="top:auto;bottom:48px;left:10px" role="dialog" aria-label="Legend and shortcuts"><h4>What the labels mean</h4>${['done','changed','stale','todo','failed','skip','bypass','warn'].map((k: any)=>`<div class="kr"><span class="rs rs-${k}">${RS[k]}</span><span>${STXT[k]||''}</span></div>`).join('')}<h4 style="margin-top:8px">Shortcuts</h4>${K.map((k: any)=>`<div class="kr"><kbd>${k[0]}</kbd><span>${k[1]}</span></div>`).join('')}</div>`}
function vfPop(){return `<div class="pop vfp" style="top:6px;left:10px" role="menu" aria-label="Show">${Object.keys(VFN).map((k: any)=>`<button data-vf="${k}" aria-pressed="${VF==k}">${VF==k?'✓ ':''}${VFN[k]}<span>${A().nodes.filter((n: any)=>{const o=VF;VF=k;const r=vfOk(n);VF=o;return r}).length}</span></button>`).join('')}</div>`}
const vfBtn=()=>`<button class="t" data-tog="vf" aria-pressed="${VF!='all'||POP=='vf'}">Show: ${VFN[VF]} ▾</button>`;
function rvCanvas(free: any){const a=A(),k=MSEL[APP].size,v=VIEWS[APP]||{z:1};
 const run=RUNBAR[APP]?`<div class="runsum" role="status"><b>✓</b><span>${RUNBAR[APP]}</span>${N('REP')?'<button data-open="REP">Open report</button>':''}<button data-tog="hist">History</button><button data-rbx="1" aria-label="Dismiss">×</button></div>`:'';
 if(!free)return run+(POP=='keys'?keysPop():'');
 const sel=k>=2?`<div class="selbar" role="toolbar" aria-label="Selected cards"><span>${k} selected</span><button data-align="left">Align left</button><button data-align="top">Align top</button><button data-align="dist">Space evenly</button><button data-align="clear">Clear</button></div>`:'';
 const pill=`<div class="zpill" role="toolbar" aria-label="Canvas controls"><button data-undo="1" aria-label="Undo" title="Undo (Ctrl+Z)"${UNDO[APP].length?'':' disabled'}>↶</button><button data-redo="1" aria-label="Redo" title="Redo (Ctrl+Y)"${REDO[APP].length?'':' disabled'}>↷</button><i></i><button data-zoom="0.8" aria-label="Zoom out">−</button><span id="zl">${Math.round(v.z*100)}%</span><button data-zoom="1.25" aria-label="Zoom in">+</button><button data-fit="1">Fit</button><i></i><button data-tog="keys" aria-label="Legend and shortcuts" aria-pressed="${POP=='keys'}">?</button></div>`;
 const empty=VF!='all'&&!a.nodes.some(vfOk)?`<div class="vfempty">No cards match "${VFN[VF]}". <button data-vf="all">Show all</button></div>`:'';
 return (sel||run)+pill+miniMap()+empty+(POP=='keys'?keysPop():POP=='vf'?vfPop():'')}
function rvDet(n: any){const r=REVD[APP].has(n.id),c=CMT[APP][n.id]||0;
 return `<div class="rvd"><button class="btn${r?' on':''}" data-rev="${n.id}">${r?'✓ Reviewed':'Mark reviewed'}</button><button class="btn" data-cmt="${n.id}">Add a comment</button>${removable(n.id)?`<button class="btn" data-rm="${n.id}">Remove</button>`:''}</div>${c?`<div class="cmts">${Array.from({length:c},(_: any,i: any)=>`<div><b>You</b> · today<br>${['Please check this against the source before issue.','Agreed with the last run.','Ask Claude to trace this again after the next update.'][i%3]}</div>`).join('')}</div>`:''}`}
function rvCtx(n: any){return `<hr><button data-rev="${n.id}">${REVD[APP].has(n.id)?'Mark not reviewed':'Mark reviewed'}</button><button data-cmt="${n.id}">Add a comment</button>${removable(n.id)?`<button data-rm="${n.id}">Remove card<span>Delete</span></button>`:''}`}
const modeSw=()=>`<span class="msw" role="group" aria-label="Simple or Full mode"><button data-em="simple" aria-pressed="${EMODE=='simple'}">Simple</button><button data-em="full" aria-pressed="${EMODE=='full'}">Full</button></span>`;
function findList(q: any){q=String(q||'').trim().toLowerCase();const a=A();return a.nodes.filter((n: any)=>!q||(n.l+' '+(n.s||'')+' '+KIND[n.k]+' '+n.id).toLowerCase().includes(q)).slice(0,8)}
function findRes(q: any){const a=A(),L=findList(q);return L.length?L.map((n: any)=>`<button data-go="${n.id}">${n.l}<span>${a.stages[n.st]}</span></button>`).join(''):`<div class="psub">No card matches "${escH(q)}"</div>`}
function tbPops(){const a=A(),k=rerunSet().length,fl=flagged(),un=fl.filter((n: any)=>!REVD[APP].has(n.id)).length,sm=smode(),T=sm?'top:42px;':'top:40px;';
 if(POP=='find')return `<div class="pop findp" style="${T}left:50%;transform:translateX(-50%)" role="dialog" aria-label="Search"><input id="fq" value="${escH(FINDQ)}" placeholder="Search cards by name, kind or step" aria-label="Search cards" autocomplete="off"><div id="fres">${findRes(FINDQ)}</div><div class="psub">Enter opens the first match · Esc closes</div></div>`;
 if(POP=='proj')return `<div class="pop" style="${T}left:${sm?'110px':'10px'};width:320px" role="dialog" aria-label="Project"><h4>${a.title}</h4><div class="psub">${a.sub}</div>${projPick()}<button data-em="full">Open in Full mode<span>ribbon and side rails</span></button><button data-share="Link copied">Copy link<span>${a.url.replace(/^\w+:\/\//,'')}</span></button><button data-reset="1">Reset this layout<span>positions, zoom, marks</span></button></div>`;
 if(POP=='hist')return `<div class="pop" style="${T}left:${sm?'360px':'60px'}" role="menu" aria-label="Run history"><h4>Runs in this session</h4>${RUNS[APP].length?RUNS[APP].slice(0,8).map((r: any)=>`<button ${N('REP')?'data-open="REP"':'data-share="Opened '+r.id+'"'}>${r.id} at ${r.t}<span>${r.n} step${r.n==1?'':'s'}${r.f?` · ${r.f} failed`:''}</span></button>`).join(''):'<div class="psub">No runs yet. Run or Ctrl+Enter adds one here.</div>'}</div>`;
 if(POP=='runm')return `<div class="pop" style="${T}right:${sm?'118px':'10px'}" role="menu" aria-label="Run options"><button data-run="1">Run what changed<span>${k} step${k==1?'':'s'} · Ctrl+Enter</span></button><button data-branch="${SEL[APP]}">Run up to ${N(SEL[APP]).l}</button>${N('REP')?'<button data-open="REP">Open the report</button>':''}<button data-tog="hist">Run history</button></div>`;
 if(POP=='exp')return `<div class="pop" style="${T}right:${sm?'84px':'10px'};width:300px" role="menu" aria-label="Export"><button data-share="Report saved as PDF">Export the report as PDF<span>.pdf</span></button><button data-share="Trace saved to Excel">Export the trace to Excel<span>.xlsx</span></button><button data-dl="1">Download this page as one file<span>works offline</span></button><hr>${un?`<button disabled>Issue ${APP=='cl'?'COP-014 REV.0':'the monthly report'}<span>${un} flagged not reviewed</span></button><button data-side="att">Review the flagged items</button>`:`<button data-share="Issued (mock-up)">Issue ${APP=='cl'?'COP-014 REV.0':'the monthly report'}<span>all flagged items reviewed</span></button>`}</div>`;
 if(POP=='rev')return revPop(T,sm);
 return ''}
function topBar(){const a=A(),h=hist(),k=rerunSet().length,fl=flagged(),rv=fl.filter((n: any)=>REVD[APP].has(n.id)).length;
 const chip=APP=='cl'?'COP-014 · USD 412,600':(a.chip||'Riverside Depot · Data date 15-Jul-24');
 return `<span class="logo"><i>${APP=='cl'?'C':'S'}</i><b>${a.name}</b></span><button class="pchip" data-tog="proj" aria-pressed="${POP=='proj'}" title="${a.title}">${chip} ▾</button>${modeSw()}<span class="navg"><button class="ib" data-nav="-1" aria-label="Back"${h.b.some(validTab)?'':' disabled'}>←</button><button class="ib" data-nav="1" aria-label="Forward"${h.f.some(validTab)?'':' disabled'}>→</button><button class="ib" data-tog="hist" aria-label="Run history" aria-pressed="${POP=='hist'}">⌄</button></span><button class="srch" data-tog="find" aria-label="Search cards">Search<kbd>Ctrl+K</kbd></button><span class="sp"></span>${fl.length?`<button class="rvc" data-side="att" title="Flagged items marked reviewed">Reviewed ${rv}/${fl.length}</button>`:''}<span class="rung"><button class="runb" data-run="1">Run${k?`<span class="n">${k}</span>`:''}</button><button class="rund" data-tog="runm" aria-label="Run options" aria-pressed="${POP=='runm'}">▾</button></span><button class="ib" data-tog="exp" aria-label="Export" aria-pressed="${POP=='exp'}">${DLI}</button><button class="ib" data-tog="rev" aria-label="What changed in this version" aria-pressed="${POP=='rev'}">${IC.dots}</button><button class="tb2" data-focus="1" aria-pressed="${FOCUS}">Focus</button>${tbPops()}`}
const REVL=()=>[
 ['Slim top bar in Simple mode: project, mode, back and forward, search, Run, export, Focus','data-em="simple"'],
 ['Simple | Full switch: the app ribbon and both side rails return only in Full','data-em="full"'],
 ['Project chip with the key figure, its details and Reset layout','data-tog="proj"'],
 ['One Run button with the count of steps to re-run, plus a Run menu','data-tog="runm"'],
 ['The address row is gone in Simple, so the canvas is taller',''],
 ['Back and forward between tabs','data-open="'+SEL[APP]+'"'],
 ['Search any card with Ctrl+K or /, Enter jumps to it','data-tog="find"'],
 ['Focus hides the chat and pinned summary, Esc brings them back','data-focus="1"'],
 ['Export menu, with a one-file download that opens offline','data-tog="exp"'],
 ['Issue stays locked until every flagged item is marked reviewed','data-tog="exp"'],
 ['Mark reviewed on any card, with a Reviewed count in the bar','data-side="att"'],
 ['Comments on cards, counted on the card and listed in Details','data-cmt="'+SEL[APP]+'"'],
 ['Run shows a summary strip instead of covering the canvas','data-run="1"'],
 ['Run history for this session, next to back and forward','data-tog="hist"'],
 ['Floating canvas controls: undo, redo, zoom, Fit and legend','data-fit="1"'],
 ['Minimap with the visible area; click it to move there','data-fit="1"'],
 ['Undo and redo (Ctrl+Z, Ctrl+Y) for moves, tidy, add and remove',''],
 ['Remove a chart or template card you added (Delete key)','data-addchart="'+CHSUG[APP][0]+'"'],
 ['New charts land in free space, not on top of other cards','data-addchart="'+CHSUG[APP][1]+'"'],
 ['Shift-click picks several cards, then align or space them','data-msdemo="1"'],
 ['Arrow keys move the picked cards by one grid step','data-tog="keys"'],
 ['Show filter: needs attention, edited, or charts only','data-tog="vf"'],
 ['Charts waiting for a re-run look faded until the next run','data-vf="charts"'],
 ['Legend of run labels and a shortcuts list (?)','data-tog="keys"'],
 ['Layout, zoom, review marks and comments are kept for your next visit',''],
 ['Long tab names are cut short, with the full name on hover','']];
function revPop(T: any,sm: any){const L=REVL();return `<div class="pop revp" style="${T}right:${sm?'50px':'10px'}" role="dialog" aria-label="What changed"><h4>What changed in this version (${L.length})</h4>${L.map((r: any,i: any)=>`<div class="ri"><b>${i+1}</b><span>${r[0]}</span>${r[1]?`<button class="btn" ${r[1]}>Show me</button>`:''}</div>`).join('')}</div>`}
function rvClick(d: any,e: any,t: any){
 if(d.tidy||d.addchart||d.tpluse)pushUndo(snapObj());
 if(d.n&&V=='E'){if(e&&e.shiftKey&&MODE[APP]=='free'&&ETAB[APP]=='pipe'){const s=MSEL[APP];if(!s.size&&SEL[APP])s.add(SEL[APP]);if(s.has(d.n))s.delete(d.n);else s.add(d.n);return true}MSEL[APP].clear()}
 if(d.em){if(EMODE!=d.em){EMODE=d.em;FITNEXT=true}return true}
 if(d.nav){navTab(+d.nav);return true}
 if(d.vf){VF=d.vf;MODE[APP]='free';ETAB[APP]='pipe';return true}
 if(d.mm){mmJump(e,t);return true}
 if(d.rm){removeCard(d.rm);return true}
 if(d.rev){const s=REVD[APP],n=N(d.rev);if(!n)return true;if(s.has(d.rev)){s.delete(d.rev);TOAST=`${n.l} is no longer marked reviewed`}else{s.add(d.rev);TOAST=`Marked ${n.l} reviewed`}return true}
 if(d.cmt){const n=N(d.cmt);if(!n)return true;CMT[APP][d.cmt]=(CMT[APP][d.cmt]||0)+1;SEL[APP]=d.cmt;SIDEON=true;SIDE='det';TOAST=`Comment added to ${n.l} (mock-up)`;return true}
 if(d.align){align(d.align);return true}
 if(d.undo){undo();return true}
 if(d.redo){redo();return true}
 if(d.focus){FOCUS=!FOCUS;FITNEXT=true;return true}
 if(d.dl){download();return true}
 if(d.go){goCard(d.go);return true}
 if(d.msdemo){if(!POS[APP])tidy();ETAB[APP]='pipe';MODE[APP]='free';const st=(N(SEL[APP])||A().nodes[0]).st,ns=A().nodes.filter((n: any)=>n.st==st).slice(0,3);MSEL[APP]=new Set(ns.map((n: any)=>n.id));TOAST='Shift-click picks several cards. Try Align left';return true}
 if(d.reset){try{if(typeof localStorage!='undefined')localStorage.removeItem(LSK)}catch(x){bestEffort('simple sample board: storage, clipboard or print window')(x)}POS[APP]=null;VIEWS[APP]=null;REVD[APP].clear();CMT[APP]={};UNDO[APP]=[];REDO[APP]=[];MSEL[APP].clear();TOAST='Layout reset';return true}
 if(d.rbx){RUNBAR[APP]='';return true}
 return false}
function download_board(){const html='<!DOCTYPE html>\n'+document.documentElement.outerHTML,name='Pipeline Canvas Mockups.html';const plain=()=>{try{const b=new Blob([html],{type:'text/html'}),u=URL.createObjectURL(b),l=document.createElement('a');l.href=u;l.download=name;document.body.appendChild(l);l.click();l.remove()}catch(x){bestEffort('simple sample board: storage, clipboard or print window')(x)}};
 const c=typeof window!='undefined'&&(window as any).claude&&(window as any).claude.use;if(!c){plain();TOAST='Download started';return}
 TOAST='Preparing the download';(window as any).claude.use('downloads').then((dl: any)=>{if(!dl){TOAST='This viewer cannot save files. Use the browser menu to save the page';draw();return}return dl.save({filename:name,data:html}).then(()=>{TOAST='Saved '+name;draw()},()=>{TOAST='Download cancelled';draw()})}).catch(()=>{TOAST='This viewer cannot save files';draw()})}
function rvInit(){if(RVINIT)return;RVINIT=true;try{if(typeof localStorage=='undefined')return;const s=JSON.parse(localStorage.getItem(LSK)||'null');if(!s)return;
 for(const app of ['cl','sv']){const ev=eview(app),ids=[...ev.nodes.map((n: any)=>n.id),...(ev.notes||[]).map((t: any)=>t.id)],p=s.pos&&s.pos[app];
  if(p&&ids.every((i: any)=>p[i]&&isFinite(p[i].x)&&isFinite(p[i].y))){POS[app]={};for(const i of ids)POS[app][i]={x:+p[i].x,y:+p[i].y};const v=s.views&&s.views[app];if(v&&isFinite(v.x)&&isFinite(v.y)&&isFinite(v.z))VIEWS[app]=v}
  if(s.mode&&(s.mode[app]=='free'||s.mode[app]=='lanes'))MODE[app]=s.mode[app];if(s.revd&&Array.isArray(s.revd[app]))REVD[app]=new Set(s.revd[app].filter((i: any)=>ids.includes(i)));
  if(s.cmt&&s.cmt[app])for(const i of ids)if(+s.cmt[app][i]>0)CMT[app][i]=Math.min(9,+s.cmt[app][i]);if(s.pin&&typeof s.pin[app]=='boolean')PINON[app]=s.pin[app]}
 if(s.emode=='simple'||s.emode=='full')EMODE=s.emode;if(typeof s.snap=='boolean')SNAPG=s.snap}catch(x){bestEffort('simple sample board: storage, clipboard or print window')(x)}}
function rvSave(){if(V!='E'||typeof localStorage=='undefined')return;try{localStorage.setItem(LSK,JSON.stringify({pos:POS,views:VIEWS,mode:MODE,snap:SNAPG,emode:EMODE,pin:PINON,revd:{cl:[...REVD.cl],sv:[...REVD.sv]},cmt:CMT}))}catch(x){bestEffort('simple sample board: storage, clipboard or print window')(x)}}
function rvAfter(){if(V!='E')return;const h=hist();if(ETAB[APP]!=h.cur){h.b.push(h.cur);if(h.b.length>30)h.b.shift();h.f=[];h.cur=ETAB[APP]}
 if(FITNEXT){FITNEXT=false;if(typeof requestAnimationFrame=='function')requestAnimationFrame(()=>{if(V=='E'&&MODE[APP]=='free'&&POS[APP]){fitView();applyView()}})}
 if(POP=='find'){const i=$id('fq');if(i&&i.focus){i.focus();if(i.setSelectionRange){const L=i.value.length;i.setSelectionRange(L,L)}}}
 mmUpdate();rvSave()}
document.addEventListener('input',(e: any)=>{if(e.target&&e.target.id=='fq'){FINDQ=e.target.value;const r=$id('fres');if(r)r.innerHTML=findRes(FINDQ)}});
document.addEventListener('keydown',(e: any)=>{if(V!='E')return;const tg=e.target||{},k=e.key,mod=e.ctrlKey||e.metaKey,inp=tg.tagName=='INPUT'||tg.tagName=='TEXTAREA';
 if(inp){if(tg.id=='fq'){if(k=='Enter'){const m=findList(tg.value)[0];if(m){goCard(m.id);draw()}}else if(k=='Escape'){POP='';FINDQ='';draw()}}return}
 if(mod&&(k=='k'||k=='K')||(k=='/'&&!mod)){e.preventDefault();POP='find';FINDQ='';draw();return}
 if(k=='?'){POP=POP=='keys'?'':'keys';draw();return}
 if(mod&&(k=='z'||k=='Z')&&!e.shiftKey){e.preventDefault();undo();draw();return}
 if(mod&&(k=='y'||k=='Y'||((k=='z'||k=='Z')&&e.shiftKey))){e.preventDefault();redo();draw();return}
 if(k=='Escape'){if(POP||NPOP||CTX||MSEL[APP].size||FOCUS){POP='';NPOP=null;CTX=null;MSEL[APP].clear();FOCUS=false;FITNEXT=true;draw()}return}
 if((k=='Delete'||k=='Backspace')&&ETAB[APP]=='pipe'&&removable(SEL[APP])){e.preventDefault();removeCard(SEL[APP]);draw();return}
 const dir=({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]} as Record<string, number[]>)[k];
 if(dir&&ETAB[APP]=='pipe'&&MODE[APP]=='free'&&tg.closest&&tg.closest('.ic')){e.preventDefault();nudge(dir);draw()}});

const OPTS: any={
 A:['A · Flow canvas',(a: any)=>`<b>Ref:</b> Transformlite 0.1.0 (Apache 2.0), from its docs and its installed app: typed input and output ports on every node, run states Done / Warn / Failed / Skip / Stale / Bypass, a failed step skips everything downstream, Run selected branch, a per-node run record (time, cache, summary, warnings), a Snapshot node that locks a table checksum, and a Report node that compiles findings and provenance and ${a.name=='Clausarium'?"Clausarium's own note graph (core/graph.js)":'the Solvarium engine runs'}. <b>Changes:</b> the work is a left-to-right flow of nodes on a dotted canvas; click any node and its whole upstream and downstream chain lights up while the Inspector says why it exists. Each node shows whether it is up to date, edited, waiting, failed, skipped or bypassed; Run (Ctrl+Enter) rebuilds only those, Run this branch rebuilds just one chain, and the report carries the run number and the locked snapshot. <b>Best for:</b> building and auditing a ${a.name=='Clausarium'?'COP':'schedule'} from scratch. <b>Weak at:</b> crowded past about 40 nodes, so it needs auto-arrange and grouping.`],
 B:['B · Lineage lanes',(a: any)=>`<b>Ref:</b> ${a.name=='Clausarium'?'the P01 References tab (provenance on both Excel and Word sides)':'the Solvarium ribbon groups (Screens, Calculate, Layout)'} and Scenalite's stage sidebar. <b>Changes:</b> fixed full-height lanes, one per stage, and a path bar along the bottom that spells out the chain for the selected item. <b>Best for:</b> reviewers asking where a number came from. <b>Weak at:</b> an item that feeds many lanes draws long crossing lines.`],
 C:['C · Guided stages',(a: any)=>`<b>Ref:</b> Scenalite's seven guided stages that end in a board-ready report. <b>Changes:</b> a numbered stepper on the left; each stage is a page of cards with its own checklist, and the last stage is the report. <b>Best for:</b> repeatable ${a.name=='Clausarium'?'COPs':'monthly updates'} and newer engineers. <b>Weak at:</b> you never see the whole network at once.`],
 D:['D · Sheet trace',(a: any)=>`<b>Ref:</b> ${a.name=='Clausarium'?"the COP price breakdown workbook tabs plus the References tab's CPY challenge card":'the Gantt and S-curve views'}. <b>Changes:</b> the ${a.name=='Clausarium'?'workbook':'view'} stays the main surface; pick a row and a trace column shows its chain back to the source, with flags and a copy-ready answer. <b>Best for:</b> daily ${a.name=='Clausarium'?'COP Excel work and answering CPY comments':'schedule review and answering client questions'}. <b>Weak at:</b> one ${a.name=='Clausarium'?'sheet':'view'} at a time, no whole-project picture.`],
 E:['E · Simple mode tab',(a: any)=>`<b>New in this version:</b> Simple mode has one slim top bar (project, Simple | Full, back and forward, search, Run, export, Focus) and hides the app ribbon and both side rails; Full brings them back. The ••• button in that bar lists the 26 fixes from the review, each with Show me. <b>Ref:</b> the ${a.name} Simple mode mock-ups (chat left, browser-style tabs right). <b>Changes:</b> the pipeline opens as one tab beside the Excel, Word and PDF tabs. It is a free canvas: drag to pan, scroll to zoom, drag any card or sticky note, with snap to grid. Tidy up puts every card back into its stage column, and Lanes switches to a fixed, aligned layout. A right column shows the selected item's Details, its Trace back to the source, and what Needs attention by stage. Double-click a card for a quick look in a pop-up beside it. Right-click for a menu that can show it in the right pane, trace it, run up to it or open it as its own tab. The right pane is off until you ask for it, from that menu or the toggle next to Free canvas | Lanes. Chat answers carry chips that light up the canvas. Like Aside, the bar on top has Share, a pinned summary toggle and a side panel toggle. The pinned summary is a column that pushes the canvas left and shows what Claude is working on: a live preview of the item it has open (click to open it as a tab), the task and its steps, and where that step sits on a mini map, with the card marked "Claude is here" on the canvas. The + tab opens a new tab page to search or ask. Charts are steps on the canvas, as in Transformlite 0.1.0 (Apache 2.0, its chart nodes and Template Store): each chart card shows a small preview, double-click shows it large with a Data view and PNG / SVG export, + Chart adds one from the selected card, and Templates loads a ready-made chain. ${a.name=='Clausarium'?'Clausarium charts the money: the price build-up waterfall, cost by sheet (80/20), price sensitivity and the price mix, with COP, notice and price-check templates, an Excel ↔ Word check, and Insert into Part 3.':'Solvarium charts time and resources: the S-curve, crew demand against the limit, float spread, DCMA against the 95% target and a Monte Carlo finish date, with progress, schedule health, risk and resource templates, a Risk panel, and Add to status report.'} Scenalite was used only from its public page. <b>Best for:</b> chat-first work that still needs the full picture. <b>Weak at:</b> at 1024 the canvas gets narrow beside the chat and the right column.`]
};

let NPOP: any=null,CTX: any=null,CHATON=true,SIDEON=false,POP='',TOAST='',HQ='ask',HOMEV='recent';const PINON: any={cl:true,sv:true};const HOME: any={cl:false,sv:false};
let SNAPG=true,SIDE='det',DRAG: any=null,MOVED=false,SUPPRESS=0;const MODE: any={cl:'free',sv:'free'};const VIEWS: any={cl:null,sv:null};const POS: any={cl:null,sv:null};const OPEN: any={cl:[],sv:[]};const ETAB: any={cl:'pipe',sv:'pipe'};
let ITAB='why',APP='cl',V='A',W=1600,REPORT=false;const CHG: any={cl:new Set(APPS.cl.changed),sv:new Set(APPS.sv.changed)};const BYP: any={cl:new Set(),sv:new Set()};const FAILED: any={cl:new Set(),sv:new Set()};const STALE: any={cl:new Set(),sv:new Set()};const REC: any={cl:{},sv:{}};const LAST: any={cl:'',sv:''};const RAN: any={cl:null,sv:null};const SEL: any={cl:'S02',sv:'CPM'};const STAGE: any={cl:3,sv:2};const SHEET: any={cl:0,sv:0};const ROW: any={cl:0,sv:0};
const A=()=>V=='E'?eview(APP):APPS[APP];
const N=(id: any)=>A().nodes.find((n: any)=>n.id==id);
function chain(id: any){const a=A(),up=new Set([id]),dn=new Set([id]);let ch=true;
 while(ch){ch=false;for(const[x,y]of a.edges){if(up.has(y)&&!up.has(x)){up.add(x);ch=true}if(dn.has(x)&&!dn.has(y)){dn.add(y);ch=true}}}
 return new Set([...up,...dn])}
function ups(id: any){const a=A(),s=new Set();let fr=[id];while(fr.length){const n=fr.pop();for(const[x,y]of a.edges)if(y==n&&!s.has(x)){s.add(x);fr.push(x)}}return s}
function dns(id: any){const a=A(),s=new Set();let fr=[id];while(fr.length){const n=fr.pop();for(const[x,y]of a.edges)if(x==n&&!s.has(y)){s.add(y);fr.push(y)}}return s}
function status(id: any){const a=A();if(BYP[APP].has(id))return 'bypass';if(FAILED[APP].has(id))return 'failed';if(a.todo.includes(id))return 'todo';if(CHG[APP].has(id))return 'changed';if(STALE[APP].has(id))return 'stale';const u=ups(id);for(const x of u)if(CHG[APP].has(x))return 'stale';for(const x of u)if(FAILED[APP].has(x))return 'skip';return 'done'}
const RS: any={done:'✓',changed:'● edited',stale:'↻ re-run',todo:'○ not built',bypass:'⤳ bypass',failed:'✕ failed',skip:'– skipped',warn:'! warn'};
const WARNF=['risk','neverShared','excelOnly','wordOnly','warn'];
const badge=(n: any)=>{const st=status(n.id);return st=='done'&&WARNF.includes(n.f)?'warn':st};
const STXT: any={done:'Up to date with the last run',changed:'Edited since the last run',stale:'Will re-run: an input changed',todo:'Not built yet',bypass:'Bypassed: its inputs pass straight through to the next step',failed:'Failed on the last run',skip:'Skipped: an upstream step failed',warn:'Up to date, with warnings'};
function rerunSet(){const a=A();return a.nodes.filter((n: any)=>{const st=status(n.id);return ['changed','stale','skip','failed'].includes(st)||(st=='todo'&&n.k=='run')})}
const msOf=(id: any)=>{let h=7;for(const c of id)h=(h*31+c.charCodeAt(0))%997;return 40+h*2};
function runNodes(list: any){const a=A(),ids=new Set(list.map((n: any)=>n.id));
 for(const id of [...BYP[APP]])if(CHG[APP].has(id)){CHG[APP].delete(id);REC[APP][id]={ms:1,cached:false,sum:'Bypassed: inputs passed through unchanged'}}
 for(const n of [...a.nodes].sort((x: any,y: any)=>x.st-y.st)){if(!ids.has(n.id))continue;const ti=a.todo.indexOf(n.id);
  if([...ups(n.id)].some((u: any)=>FAILED[APP].has(u))){CHG[APP].delete(n.id);STALE[APP].delete(n.id);REC[APP][n.id]={ms:0,cached:false,sum:'Skipped: an upstream step failed'};continue}
  if(ti>=0)a.todo.splice(ti,1);CHG[APP].delete(n.id);STALE[APP].delete(n.id);
  if(a.fail&&a.fail[n.id]){FAILED[APP].add(n.id);REC[APP][n.id]={ms:msOf(n.id),cached:false,sum:'Failed: '+a.fail[n.id]}}
  else{FAILED[APP].delete(n.id);REC[APP][n.id]={ms:msOf(n.id),cached:false,sum:n.s||'Built'}}}}
function checks(n: any){const a=A(),c=[],ins=a.edges.filter((e: any)=>e[1]==n.id);
 const F: Record<string, any>={verified:['ok','Value matches the contract table'],disclosed:['ok','Disclosed to the other party in an attachment'],neverShared:['bad','Never shared with CPY: add a justification line in Part 3'],excelOnly:['warn','Priced in the Excel but not stated in Word Part 3'],wordOnly:['warn','Stated in Word but not priced in the Excel'],risk:['bad','Open dispute: answer it before issue'],warn:['warn',n.s||'Needs review'],done:['ok',n.s||'Passed']};
 if(n.f)c.push(F[n.f]);
 if(n.id=='S01')c.push(['ok','Sheets 02 to 06 add up to USD 412,600']);else if(n.v!=null)c.push(['ok','Total carried to 01 Summary']);
 if(n.st>0)c.push(ins.length?['ok',ins.length+' input'+(ins.length>1?'s':'')+' linked, types match']:['warn','No source linked yet']);
 const st=status(n.id);if(st=='stale')c.push(['warn','An input changed since the last run: re-run to refresh']);if(st=='changed')c.push(['warn','Edited since the last run']);if(st=='todo')c.push(['warn','Not built yet']);if(st=='failed')c.push(['bad','Failed: '+A().fail[n.id]]);if(st=='skip')c.push(['warn','Skipped because an upstream step failed']);if(st=='bypass')c.push(['warn','Bypassed: the next step gets this step\'s inputs unchanged']);
 return c}
function flag(f: any){return f?`<span class="flag f-${f}">${FLAG[f]}</span>`:''}
function node(n: any,o: any={}){const on=o.on?' on':'',sel=n.id==SEL[APP]?' sel':'',st=status(n.id);
 return `<button class="node${on}${sel} st-${st}" data-n="${n.id}" style="--kc:var(--k-${n.k})" aria-pressed="${n.id==SEL[APP]}">${o.ports?'<i class="port i"></i><i class="port o"></i>':''}<span class="rs rs-${badge(n)}">${RS[badge(n)]}</span><div class="k">${KIND[n.k]}</div><div class="l">${n.l}</div>${n.s?`<div class="s">${n.s}</div>`:''}${n.v!=null?`<div class="v">${usd(n.v)}</div>`:''}${n.f?`<div class="fl">${flag(n.f)}</div>`:''}${V=='E'&&n.ch?`<span class="mini">${chartSvg(n.ch)}</span>`:''}</button>`}
function head(extra=''){const a=A();return `<div class="ph"><h1>${a.title}</h1><span class="sub hide">${a.sub}</span><span class="chip sample">Sample data</span><span class="sp"></span>${extra}<button class="btn pri" data-run="1">Run → one report</button></div>`}
function insp(cls='hide',top=''){const a=A(),n=N(SEL[APP]);const ins=a.edges.filter((e: any)=>e[1]==n.id),outs=a.edges.filter((e: any)=>e[0]==n.id);
 const li=(e: any,i: any)=>{const m=N(e[i]);return `<li><b><span class="pt">${PT[m.k]}</span>${m.l}</b>${e[2]?`<span>${e[2]}</span>`:''}${e[3]=='risk'?flag('risk'):e[3]=='gap'?flag('warn'):''}</li>`};
 return `<aside class="insp ${cls}" aria-label="Inspector">${top}<h3>Inspector</h3><div><div style="color:var(--k-${n.k});font-size:11px;text-transform:uppercase">${KIND[n.k]}</div><div style="font-weight:600;font-size:14px">${n.l}</div>${n.s?`<div style="color:var(--ink2)">${n.s}</div>`:''}${n.v!=null?`<div style="font-weight:600">${usd(n.v)}</div>`:''}${n.f?`<div style="margin-top:4px">${flag(n.f)}</div>`:''}</div>
 <div class="itabs" role="tablist">${[['why','Why'],['io','I/O'],['checks','Checks'],['run','Run']].map((t: any)=>`<button role="tab" data-itab="${t[0]}" class="${ITAB==t[0]?'on':''}" aria-selected="${ITAB==t[0]}">${t[1]}${t[0]=='checks'?` (${checks(n).filter((c: any)=>c[0]!='ok').length})`:''}</button>`).join('')}</div>
 ${ITAB=='why'?`<div class="why">${n.why}</div><h3>Comes from (${ins.length})</h3><ul>${ins.map((e: any)=>li(e,0)).join('')||'<li><span>Start of the chain</span></li>'}</ul>`
 :ITAB=='io'?`<div style="font-size:12px;color:var(--ink2)">Gives <span class="pt">${PT[n.k]}</span>${ins.length?` · takes ${[...new Set(ins.map((e: any)=>PT[N(e[0]).k]))].map((t: any)=>`<span class="pt">${t}</span>`).join('')}`:''}</div><h3>Comes from (${ins.length})</h3><ul>${ins.map((e: any)=>li(e,0)).join('')||'<li><span>Start of the chain</span></li>'}</ul><h3>Feeds (${outs.length})</h3><ul>${outs.map((e: any)=>li(e,1)).join('')||'<li><span>End of the chain</span></li>'}</ul>`
 :ITAB=='checks'?`<div style="display:flex;flex-direction:column;gap:5px">${checks(n).map((c: any)=>`<div class="ck ${c[0]}"><i>${c[0]=='ok'?'✓':c[0]=='warn'?'!':'✕'}</i><span>${c[1]}</span></div>`).join('')}</div>`
 :(()=>{const b=badge(n),rec=REC[APP][n.id],wn=checks(n).filter((c: any)=>c[0]!='ok').length;return `<div class="ck ${b=='done'?'ok':b=='failed'?'bad':'warn'}"><i>${b=='done'?'✓':b=='failed'?'✕':'!'}</i><span>${STXT[b]}${b=='failed'?': '+a.fail[n.id]:''}</span></div><div class="runrec">Last run R-${String(a.run.id).padStart(4,'0')} · seed ${a.run.seed} · fingerprint ${a.run.fp}<br>${rec?`${rec.sum} · ${rec.ms} ms · re-ran`:`${n.s||'Built'} · from cache`}${wn?` · ${wn} warning${wn>1?'s':''}`:''}</div><div style="color:var(--ink2);font-size:12px">Only steps whose inputs changed run again. ${rerunSet().length} of ${a.nodes.length} steps are waiting.</div><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-branch="${n.id}">Run this branch</button>${n.k!='report'?`<button class="btn" data-byp="${n.id}">${BYP[APP].has(n.id)?'Turn bypass off':'Bypass this step'}</button>`:''}</div>`})()}
 <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn">Open source</button><button class="btn">Ask chat why</button></div></aside>`}

const R: any={
 A(){const a=A(),on=chain(SEL[APP]);const groups=[...new Set(a.nodes.map((n: any)=>n.k))];
  return head(`<span class="chip hide">${a.nodes.length} nodes · ${a.edges.length} links</span>`)+
  `<div class="tools"><button class="t on">Nodes</button><button class="t">Arrange</button><button class="t">Auto-draft from ${APP=='cl'?'WI':'import'}</button><button class="t">Templates</button><button class="t hide">Group by stage</button><span class="sp"></span><button class="t" aria-label="Zoom out">−</button><span style="color:var(--ink2)">80%</span><button class="t" aria-label="Zoom in">+</button><button class="t">Fit</button></div>
  <div style="display:flex;flex:1;min-height:0"><aside class="palette hide" aria-label="Node list"><div class="search">Search nodes…</div>${groups.map((k: any)=>`<div class="pg">${KIND[k]}</div>`+a.nodes.filter((n: any)=>n.k==k).slice(0,3).map((n: any)=>`<div class="pi" style="--kc:var(--k-${k})"><i></i>${n.l}</div>`).join('')).join('')}</aside>
  <div class="cv dim" data-wires="1"><svg class="wires"></svg><div class="cols" style="grid-template-columns:repeat(${a.stages.length},minmax(0,1fr))">${a.stages.map((s: any,i: any)=>`<div class="col" style="--off:${a.off[i]}px">${a.nodes.filter((n: any)=>n.st==i).map((n: any)=>node(n,{on:on.has(n.id),ports:true})).join('')}</div>`).join('')}</div><div class="zoom"><span class="chip">Click a node to trace it</span></div><div class="runbar"><b>Logs</b><span>Checks: ${a.nodes.reduce((t: any,n: any)=>t+checks(n).filter((c: any)=>c[0]!='ok').length,0)} to review</span><span>${FAILED[APP].size?`${FAILED[APP].size} failed · ${a.nodes.filter((n: any)=>status(n.id)=='skip').length} skipped · `:''}${rerunSet().length?`${rerunSet().length} steps need re-run${CHG[APP].size?' · '+a.edit:''}`:'All steps up to date'}</span>${LAST[APP]?`<span>${LAST[APP]}</span>`:''}<span class="sp"></span><span class="hide">R-${String(a.run.id).padStart(4,'0')} · seed ${a.run.seed} · Ctrl+Enter to run</span></div></div>${insp()}</div>`},
 B(){const a=A(),on=chain(SEL[APP]);const path=[...on].map(N).sort((x: any,y: any)=>x.st-y.st);
  return head()+`<div class="lanes dim" data-wires="1" style="grid-template-columns:repeat(${a.stages.length},minmax(0,1fr))"><svg class="wires"></svg>${a.stages.map((s: any,i: any)=>{const ns=a.nodes.filter((n: any)=>n.st==i);return `<section class="lane"><div class="lh">${s}<span>${ns.length}</span></div><div class="lb">${ns.map((n: any)=>node(n,{on:on.has(n.id)})).join('')}</div></section>`}).join('')}</div>
  <div class="pathbar"><b>Path</b>${path.map((n: any,i: any)=>`${i?'<span class="ar">→</span>':''}<span class="chip">${n.l}</span>`).join('')}</div>`},
 C(){const a=A(),cur=STAGE[APP];const ns=a.nodes.filter((n: any)=>n.st==cur);const bad=(n: any)=>n.f&&['risk','neverShared','excelOnly','warn','wordOnly'].includes(n.f);const issues=a.nodes.filter(bad);
  const step=(s: any,i: any)=>{const c=a.nodes.filter((n: any)=>n.st==i),b=c.filter(bad).length;return `<button class="step${i==cur?' on':i<cur?' done':''}" data-stage="${i}"><span class="n">${i<cur?'✓':String(i+1).padStart(2,'0')}</span><span>${s}<small>${c.length} items${b?` · ${b} to fix`:''}</small></span></button>`};
  const last=cur==a.stages.length-1;
  const body=last?`<div class="rep" style="width:auto;max-height:none;box-shadow:none;border:1px solid var(--line)">${report()}</div>`:
   `<div class="cards">${ns.map((n: any)=>`<div class="card">${node(n,{on:true})}<div class="why2">${n.why}</div><div style="display:flex;gap:4px;flex-wrap:wrap">${a.edges.filter((e: any)=>e[1]==n.id).map((e: any)=>`<span class="chip">← ${N(e[0]).l}</span>`).join('')}</div></div>`).join('')}</div>
   <div class="chk"><b>Before moving on</b>${ns.map((n: any)=>`<div><span>${bad(n)?'○':'✓'}</span><span>${n.l}${bad(n)?' · '+FLAG[n.f]:''}</span></div>`).join('')}</div>
   <div style="display:flex;gap:8px"><button class="btn" data-stage="${Math.max(0,cur-1)}">Back</button><button class="btn pri" data-stage="${cur+1}">Next: ${a.stages[cur+1]}</button></div>`;
  return head()+`<div class="stg"><nav class="stepper" aria-label="Stages">${a.stages.map(step).join('')}<div style="margin-top:auto;color:var(--ink3);font-size:11.5px;padding:6px">${issues.length} items need attention before issue</div></nav><div class="stgbody"><div><div style="color:var(--ink3);font-size:11px;text-transform:uppercase;letter-spacing:.05em">Stage ${String(cur+1).padStart(2,'0')}</div><h2 style="margin:0;font-size:17px">${a.stages[cur]}</h2></div>${body}</div></div>`},
 D(){const a=A(),sh=a.sheets[SHEET[APP]],r=ROW[APP]<sh.rows.length?ROW[APP]:0,tr=(sh.trace[r]||[]).map(N);
  const lab=(x: any,y: any)=>{const e=a.edges.find((e: any)=>(e[0]==y.id&&e[1]==x.id)||(e[0]==x.id&&e[1]==y.id));return e&&e[2]?e[2]:'from'};
  const chainHtml=tr.map((n: any,i: any)=>node(n,{on:true})+(tr[i+1]?`<div class="arr"><span>← ${lab(n,tr[i+1])}</span></div>`:'')).join('');
  const sflag=(s: any)=>Object.values(s.trace).flat().map(N).find((n: any)=>n.f&&['neverShared','excelOnly','risk','warn'].includes(n.f));
  return head()+`<div class="wbtabs" role="tablist">${a.sheets.map((s: any,i: any)=>{const fl=sflag(s);return `<button role="tab" class="${i==SHEET[APP]?'on':''}" data-sheet="${i}" aria-selected="${i==SHEET[APP]}">${s.name}${fl?`<span class="flag f-${fl.f} fl" title="${FLAG[fl.f]}">!</span>`:''}</button>`}).join('')}</div>
  <div class="sheetwrap"><div class="grid"><table><thead><tr>${sh.head.map((h: any,i: any)=>`<th class="${i==5?'n':''}${i>=2&&i<=4?' hide':''}">${h}</th>`).join('')}</tr></thead><tbody>${sh.rows.map((row: any,i: any)=>`<tr class="${i==r?'sel':''}" data-row="${i}" tabindex="0">${row.map((c: any,j: any)=>`<td class="${j==5?'n':''}${j>=2&&j<=4?' hide':''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>
  <div style="padding:10px 12px;color:var(--ink2);font-size:12px">Pick a row to see where it comes from. A red or amber flag means the reference needs a justification before issue.</div></div>
  <aside class="trace" aria-label="Trace"><h3 style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--ink3)">Trace for ${sh.rows[r][0]} · ${sh.rows[r][1]}</h3><div class="tchain">${chainHtml}</div>
  <h3 style="margin:6px 0 0;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--ink3)">${APP=='cl'?'Answer if CPY asks':'Answer if the client asks'}</h3><div class="crs">${a.crs}</div><div style="display:flex;gap:6px"><button class="btn">Copy answer</button><button class="btn" data-v="A">Open on canvas</button></div></aside></div>`},
 E(){const a=A(),on=chain(SEL[APP]),et=ETAB[APP];if(!POS[APP])tidy();if(!VIEWS[APP])fitView();
  const items=OPEN[APP].map(N).filter(Boolean),att=attention();
  const tabs=`<button class="tab${et=='pipe'?' on':''}" role="tab" aria-selected="${et=='pipe'}" data-etab="pipe">${a.tabs[0]}</button>${a.tabs.slice(1).map((t: any,i: any)=>xTab(t,i,et)).join('')}${items.map((n: any)=>`<span class="tabw"><button class="tab it${et==n.id?' on':''}" role="tab" aria-selected="${et==n.id}" data-etab="${n.id}" title="${n.l}">${n.l}</button><button class="tabx" data-closetab="${n.id}" aria-label="Close ${n.l}">×</button></span>`).join('')}${HOME[APP]?`<span class="tabw"><button class="tab it${et=='home'?' on':''}" role="tab" aria-selected="${et=='home'}" data-etab="home">New tab</button><button class="tabx" data-closetab="home" aria-label="Close New tab">×</button></span>`:''}<button class="tab" data-home="1" aria-label="New tab">+</button>`;
  const chatH=`<section class="chat" aria-label="Chat"><div class="ph" style="padding:8px 12px"><b>Chat</b><span class="sp"></span></div><div class="msgs">${a.chat.map((m: any,i: any)=>`<div class="msg ${m[0]}">${m[0]=='a'&&!REAL?`<div class="worked">Worked for ${4+i*3}s ▾</div>`:''}${m[1]}${m[2]?`<div class="refs">${m[2].map((id: any)=>`<button data-n="${id}">${N(id).l}</button>`).join('')}</div>`:''}</div>`).join('')}</div><div class="composer2">${composerIn()}<div class="row"><button class="ib" aria-label="Add context" title="Add context: search a card to talk about" data-tog="find">${IC.plus}</button>${askChip()}<span class="sp"></span><span class="chip">${SEL[APP]?'@ '+N(SEL[APP]).l:'No item'}</span><button class="ib" aria-label="Dictate" title="Not built yet: dictation" disabled>${IC.mic}</button><button class="send" aria-label="Send" data-send="1"><i></i></button></div>${askPop()}</div></section>`;
  let body;
  if(et=='home'&&HOME[APP])body=homePage();
  else if(XT.includes(et))body=xtBody(et,att);
  else if(et!='pipe'&&N(et))body=`<div class="addr"><span class="u">${a.url}/${et}</span><button class="btn" data-etab="pipe" data-n="${et}">Show on canvas</button>${smode()?'':'<button class="btn pri" data-run="1">Run → report</button>'}</div><div class="ebody"><div class="cvw">${itemPage(N(et))}</div>${FOCUS?'':pinCard()}${SIDEON?sidePanel(att):''}</div>`;
  else{const v=VIEWS[APP];
   const canvas=MODE[APP]=='free'
    ?`<div class="ic dim" data-wires="1" data-ic="1" aria-label="Pipeline canvas"><svg class="wires"></svg><div class="icw" style="transform:${xf(v)}">${a.stages.map((st: any,i: any)=>{const k=a.nodes.filter((n: any)=>n.st==i&&inAtt(n)).length;return `<div class="band" style="left:${colX(i)-12}px;height:${worldH()}px"><b>${st}${k?`<i>${k}</i>`:''}</b></div>`}).join('')}${a.nodes.map((n: any)=>{const p=POS[APP][n.id];return `<div class="icn${agentAt()==n.id?' ag':''}${icnCls(n)}" data-id="${n.id}" style="left:${p.x}px;top:${p.y}px">${node(n,{on:on.has(n.id),ports:true})}${icnExtra(n)}</div>`}).join('')}${(a.notes||[]).map((t: any)=>{const p=POS[APP][t.id];return `<div class="sticky icn" data-id="${t.id}" style="left:${p.x}px;top:${p.y}px"><b>${t.h}</b>${t.t}</div>`}).join('')}</div><span class="ichint">Drag to pan · scroll to zoom · drag a card to move it · double-click for a quick look · right-click for more</span></div>`
    :`<div class="lanes dim" data-wires="1" style="flex:1;grid-template-columns:repeat(${a.stages.length},minmax(0,1fr))"><svg class="wires"></svg>${a.stages.map((s: any,i: any)=>`<section class="lane"><div class="lh">${s}</div><div class="lb">${a.nodes.filter((n: any)=>n.st==i).map((n: any)=>node(n,{on:on.has(n.id)})).join('')}</div></section>`).join('')}</div>`;
   const free=MODE[APP]=='free';
   body=`${smode()?'':`<div class="addr"><span class="u">${a.url}</span><button class="btn" data-em="simple">Back to Simple</button><button class="btn pri" data-run="1">Run → report</button></div>`}
   <div class="etools"><span class="seg" role="group" aria-label="Layout"><button data-emode="free" aria-pressed="${free}">Free canvas</button><button data-emode="lanes" aria-pressed="${!free}">Lanes</button></span><button class="ib" data-tog="side" aria-pressed="${SIDEON}" aria-label="Right pane" title="Right pane">${IC.panel}</button>${free?`<button class="t" data-tidy="1">Tidy up</button><button class="t" data-snap="1" aria-pressed="${SNAPG}">Snap to grid</button>${vfBtn()}`:''}<button class="tb" data-tog="tpl" aria-pressed="${POP=='tpl'}">Templates</button><button class="tb" data-tog="chart" aria-pressed="${POP=='chart'}">+ Chart</button>${APP=='cl'?`<button class="tb" data-tog="recon" aria-pressed="${POP=='recon'}">Excel ↔ Word</button>`:`<button class="tb" data-tog="sim" aria-pressed="${POP=='sim'}">Risk</button>`}<span class="sp"></span><span class="appchip">${APP=='cl'?'COP-014 · USD 412,600':(A().appchip||'Data date 15-Jul-24 · finish 20-Nov-24')}</span><button class="attn" data-side="att">${att.length} need attention</button></div>
   <div class="ebody"><div class="cvw">${canvas}${rvCanvas(free)}${nodePop()}${ctxMenu()}${POP=='chart'?chartMenu():POP=='recon'||POP=='sim'?appPop():''}</div>${FOCUS?'':pinCard()}${SIDEON?sidePanel(att):''}</div>`}
  const ttl=XT.includes(et)?xtTitle(et):et=='home'?'New tab':et!='pipe'&&N(et)?N(et).l:a.tabs[0];
  const bar=`<div class="ebar"><button class="ib" data-tog="chat" aria-pressed="${CHATON}" aria-label="Show chat">${IC.side}</button>${ttlH(ttl)}<button class="ib" data-tog="more" aria-pressed="${POP=='more'}" aria-label="More">${IC.dots}</button>${EMODE=='full'?modeSw():''}<span class="sp"></span><button class="ib" data-tog="share" aria-pressed="${POP=='share'}" aria-label="Share">${IC.share}</button><button class="ib" data-tog="pin" aria-pressed="${PINON[APP]}" aria-label="Pinned summary">${IC.pin}</button><button class="ib" data-tog="side" aria-pressed="${SIDEON}" aria-label="Side panel">${IC.panel}</button>${POP=='share'?sharePop():POP=='more'?morePop():''}</div>`;
  return `<div class="simplew">${bar}<div class="simple">${CHATON&&!FOCUS?chatH:''}<section class="ws" style="position:relative"><div class="tabstrip" role="tablist">${tabs}</div>${body}${POP=='tpl'?tplStore():''}${smode()?'':tbPops()}${TOAST?`<div class="toast" role="status">${TOAST}</div>`:''}</section></div></div>`}
};
const colX=(i: any)=>40+i*220;
function worldH(){const a=A();let m=0;for(const n of a.nodes){const p=POS[APP]&&POS[APP][n.id];if(p)m=Math.max(m,p.y)}for(const t of a.notes||[]){const p=POS[APP]&&POS[APP][t.id];if(p)m=Math.max(m,p.y)}return m+150}
function tidy(){const a=A(),old=POS[APP]||{},p: any={},cnt: any={};for(const n of a.nodes){const y=cnt[n.st]??56;p[n.id]={x:colX(n.st),y};cnt[n.st]=y+(n.ch?150:104)}for(const t of a.notes||[])p[t.id]=old[t.id]||{x:t.x,y:t.y};POS[APP]=p}
const xf=(v: any)=>`translate(${Math.round(v.x)}px,${Math.round(v.y)}px) scale(${v.z.toFixed(3)})`;
let fitView: any = function(){const a=A(),ic=document.querySelector?document.querySelector('[data-ic]'):null,fw=W==1600?a.W:1024;
 const cs=canvasSize(),w=cs.w,h=cs.h;
 let mx=0,my=0;for(const k in POS[APP]){mx=Math.max(mx,POS[APP][k].x+196);my=Math.max(my,POS[APP][k].y+150)}
 const z=Math.max(.3,Math.min(1,(w-20)/(mx+20),(h-20)/(my+20)));VIEWS[APP]={z,x:Math.max(10,(w-mx*z)/2),y:10}}
function applyView(){const ic=document.querySelector?document.querySelector('[data-ic]'):null;if(!ic)return;ic.querySelector('.icw').style.transform=xf(VIEWS[APP]);const zl=document.getElementById('zl');if(zl)zl.textContent=Math.round(VIEWS[APP].z*100)+'%';wires();mmUpdate()}
function zoomBy(k: any,cx?: any,cy?: any){const v=VIEWS[APP],ic=document.querySelector?document.querySelector('[data-ic]'):null;const w=ic?ic.clientWidth:800,h=ic?ic.clientHeight:600;cx=cx==null?w/2:cx;cy=cy==null?h/2:cy;const nz=Math.max(.3,Math.min(2,v.z*k));v.x=cx-(cx-v.x)*nz/v.z;v.y=cy-(cy-v.y)*nz/v.z;v.z=nz}
const inAtt=(n: any)=>{const b=badge(n);return b!='done'||WARNF.includes(n.f)};
function attention(){return A().nodes.filter(inAtt)}
const attWhy=(n: any)=>{const st=status(n.id);return st!='done'?STXT[st]+(st=='failed'?': '+A().fail[n.id]:''):FLAG[n.f]};
function tracePath(id: any){const a=A(),u=[...ups(id)].map(N).sort((x: any,y: any)=>y.st-x.st);const out=[N(id)];for(const n of u)out.push(n);return out}
function sidePanel(att: any){const a=A(),n=N(SEL[APP]);
 const tabs=`<div class="stabs" role="tablist">${[['det','Details'],['trace','Trace'],['att','Needs attention ('+att.length+')']].map((t: any)=>`<button role="tab" data-side="${t[0]}" class="${SIDE==t[0]?'on':''}" aria-selected="${SIDE==t[0]}">${t[1]}</button>`).join('')}</div>`;
 if(SIDE=='det')return insp('eside',tabs+`<div style="display:flex;gap:6px"><button class="btn" data-open="${n.id}">Open in a tab</button><button class="btn" data-side="trace">Trace it</button></div>${rvDet(n)}`);
 if(SIDE=='trace'){const tr=tracePath(n.id);const lab=(x: any,y: any)=>{const e=a.edges.find((e: any)=>e[0]==y.id&&e[1]==x.id);return e?(e[2]||'feeds'):'upstream'};
  return `<aside class="insp eside" aria-label="Trace">${tabs}<h3>Where ${n.l} comes from</h3><div class="tchain">${tr.map((m: any,i: any)=>node(m,{on:true})+(tr[i+1]?`<div class="arr"><span>← ${lab(m,tr[i+1])}</span></div>`:'')).join('')}</div><div style="color:var(--ink2);font-size:12px">${tr.length-1} upstream item${tr.length==2?'':'s'} · feeds ${dns(n.id).size} downstream</div><div style="display:flex;gap:6px"><button class="btn">Copy trace</button><button class="btn" data-open="${n.id}">Open in a tab</button></div></aside>`}
 const by=a.stages.map((s: any,i: any)=>[s,att.filter((m: any)=>m.st==i)]).filter((g: any)=>g[1].length);
 return `<aside class="insp eside" aria-label="Needs attention">${tabs}<div style="font-weight:600">${att.length} item${att.length==1?'':'s'} need attention before issue</div><div class="att">${by.map((g: any)=>`<div class="ag"><span>${g[0]}</span><span>${g[1].length} of ${a.nodes.filter((m: any)=>m.st==a.stages.indexOf(g[0])).length}</span></div>${g[1].map((m: any)=>`<button data-n="${m.id}" class="${m.id==SEL[APP]?'sel':''}" style="--kc:var(--k-${m.k})"><b>${m.l}</b><span>${attWhy(m)}</span></button>`).join('')}`).join('')||'<div style="color:var(--ok)">Nothing needs attention.</div>'}</div></aside>`}
function itemPage(n: any){const a=A(),ins=a.edges.filter((e: any)=>e[1]==n.id),outs=a.edges.filter((e: any)=>e[0]==n.id),st=badge(n),rec=REC[APP][n.id];
 const sh=a.sheets.find((x: any)=>x.trace[0]&&x.trace[0][0]==n.id);
 const li=(e: any,i: any)=>{const m=N(e[i]);return `<li><button data-open="${m.id}"><b><span class="pt">${PT[m.k]}</span>${m.l}</b>${e[2]?`<span>${e[2]}</span>`:''}</button></li>`};
 return `<div class="ipage"><div><div style="color:var(--k-${n.k});font-size:11px;text-transform:uppercase;letter-spacing:.05em">${KIND[n.k]} · <span class="rs-${st}" style="position:static">${RS[st]}</span></div><h2>${n.l}</h2>${n.s?`<div style="color:var(--ink2)">${n.s}</div>`:''}${n.v!=null?`<div style="font-weight:600;font-size:15px;margin-top:2px">${usd(n.v)}</div>`:''}${n.f?`<div style="margin-top:4px">${flag(n.f)}</div>`:''}</div>
 <div class="why" style="background:${TK('x-f7faf9')};border:1px solid ${TK('x-d6ebe7')};border-radius:6px;padding:9px 11px;color:${TK('x-21403c')}">${n.why}</div>
 ${sh?`<div><h3>${sh.name}</h3><table><thead><tr>${sh.head.map((h: any)=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${sh.rows.map((r: any)=>`<tr>${r.map((c: any,j: any)=>`<td class="${j==5?'n':''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:''}
 ${n.ch?`<div class="ctab"><h3>Chart</h3>${chartSvg(n.ch,true)}<div style="display:flex;gap:6px;margin:6px 0">${chartAct(n)}<button class="btn" data-share="Saved ${n.l} as PNG (2x)">Export PNG</button><button class="btn" data-share="Saved ${n.l} as SVG">Export SVG</button></div>${chartTable(n.ch)}</div>`:''}
 ${n.k=='report'?`<div class="rep" style="width:auto;max-height:none;box-shadow:none;border:1px solid var(--line)">${report()}</div>`:''}
 <div class="cols2"><div><h3>Comes from (${ins.length})</h3><ul>${ins.map((e: any)=>li(e,0)).join('')||'<li style="color:var(--ink2)">Start of the chain</li>'}</ul></div><div><h3>Feeds (${outs.length})</h3><ul>${outs.map((e: any)=>li(e,1)).join('')||'<li style="color:var(--ink2)">End of the chain</li>'}</ul></div></div>
 <div class="cols2"><div><h3>Checks</h3><div style="display:flex;flex-direction:column;gap:5px">${checks(n).map((c: any)=>`<div class="ck ${c[0]}"><i>${c[0]=='ok'?'✓':c[0]=='warn'?'!':'✕'}</i><span>${c[1]}</span></div>`).join('')}</div></div><div><h3>Last run</h3><div class="runrec">R-${String(a.run.id).padStart(4,'0')} · seed ${a.run.seed} · fingerprint ${a.run.fp}<br>${rec?`${rec.sum} · ${rec.ms} ms · re-ran`:`${n.s||'Built'} · from cache`}</div></div></div>
 <div style="display:flex;gap:6px"><button class="btn" data-etab="pipe" data-n="${n.id}">Show on canvas</button><button class="btn">Open source</button><button class="btn">Ask chat why</button></div></div>`}
const IC: any={side:'<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M6 2.5v11"/></svg>',
 dots:'<svg viewBox="0 0 16 16"><circle cx="3.5" cy="8" r=".6"/><circle cx="8" cy="8" r=".6"/><circle cx="12.5" cy="8" r=".6"/></svg>',
 share:'<svg viewBox="0 0 16 16"><path d="M8 10V2M5 4.5 8 1.8l3 2.7M3.5 7.5v5.5h9V7.5"/></svg>',
 pin:'<svg viewBox="0 0 16 16"><path d="M2.5 4h2M2.5 8h2M2.5 12h2M7 4h6.5M7 8h6.5M7 12h6.5"/></svg>',
 panel:'<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M10 2.5v11"/></svg>',
 plus:'<svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>',
 mic:'<svg viewBox="0 0 16 16"><rect x="6" y="1.8" width="4" height="8" rx="2"/><path d="M3.5 8a4.5 4.5 0 0 0 9 0M8 12.5v2"/></svg>',
 x:'<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
 globe:'<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12"/></svg>'};
function sharePop(){const a=A();return `<div class="pop" style="right:66px" role="dialog" aria-label="Share"><h4>Share ${a.tabs[0]}</h4><button data-share="Link copied">Copy link<span>${a.url.replace(/^\w+:\/\//,'')}</span></button><button data-share="Report saved as PDF">Export the report as PDF<span>.pdf</span></button><button data-share="Trace saved to Excel">Export the trace to Excel<span>.xlsx</span></button><button data-share="Snapshot added to chat">Send a snapshot to chat</button><div class="who"><span>Who can open</span><b>Only you</b></div></div>`}
function morePop(){return `<div class="pop" style="left:40%" role="menu" aria-label="More"><button data-rename="1">Rename</button><button data-share="Duplicated as a new pipeline">Duplicate as a new pipeline</button><button data-host="full">Open in Full mode</button><button data-tidy="1">Tidy up the canvas</button><button data-share="Pinned to the sidebar">Pin to the sidebar</button></div>`}
const agentAt=()=>{const g=A().agent;const w=g&&g.steps.find((x: any)=>x[0]=='w');return w?w[2]:''};
function pinCard(){if(!PINON[APP])return '';const a=A(),g=a.agent;if(!POS[APP])tidy();let mx=0,my=0;for(const k in POS[APP]){mx=Math.max(mx,POS[APP][k].x+196);my=Math.max(my,POS[APP][k].y+100)}
 const att=attention(),wait=rerunSet().length,rep=N('REP'),at=agentAt(),cur=g&&g.steps.find((x: any)=>x[0]=='w');
 const rects=a.nodes.map((n: any)=>{const p=POS[APP][n.id];return `<rect data-mmgo="${n.id}" x="${p.x}" y="${p.y}" width="176" height="74" rx="8" fill="var(--k-${n.k})" fill-opacity="${n.id==at?.95:n.id==SEL[APP]?.7:.3}" ${n.id==at?'stroke="'+TK('x-f59e0b')+'" stroke-width="14"':inAtt(n)?'stroke="'+TK('warn')+'" stroke-width="6"':''}/>`}).join('');
 const done=g?g.steps.filter((x: any)=>x[0]=='d').length:0;
 const it=at?N(at):pinSel(),file=it&&it.k=='part'?it.l+'.docx':it&&it.k=='sheet'?'Price breakdown.xlsx · '+it.l:it&&it.k=='run'?it.l:it?it.l:a.tabs[0];
 return `<aside class="pin" aria-label="Pinned summary: what Claude is working on">
 <div class="pc"><div class="ph2">${IC.globe}<b>${file}</b><button class="ib" data-tog="pin" aria-label="Close pinned summary">${IC.x}</button></div>${it?`<div class="thumb" role="button" tabindex="0" data-open="${it.id}" aria-label="Open ${it.l} in a tab"><div class="tw"><div class="ti" aria-hidden="true" inert>${itemPage(it)}</div></div></div>`:''}</div>
 ${g?`<div class="agent"><div class="now">${agentNow(done,g)}</div><h5>${g.task}</h5><div class="steps">${g.steps.map((x: any)=>`<button class="${x[0]}" data-n="${x[2]}"><i>${x[0]=='d'?'✓':x[0]=='w'?'✱':x[0]=='x'?'✕':'○'}</i><span>${x[1]}</span></button>`).join('')}</div>${agentCtl()}</div>`:''}
 <div class="lbl">Where it is on the canvas</div><div class="pc"><button class="mm" data-etab="pipe" data-fit="1" aria-label="Show the whole canvas" style="margin:8px;width:calc(100% - 16px)"><svg viewBox="0 0 ${mx} ${my}" preserveAspectRatio="xMidYMid meet">${rects}</svg></button><div class="ps"><div><b>${a.nodes.length}</b>items</div><div class="${att.length?'w':''}"><b>${att.length}</b>need attention</div><div class="${wait?'w':''}"><b>${wait}</b>to re-run</div></div><div class="pl">${rep?`Report: ${RS[badge(rep)]}`:''} · run R-${String(a.run.id).padStart(4,'0')}${LAST[APP]?' · '+LAST[APP]:''}</div></div></aside>`}
function homePage(){const a=A(),ago=['4 minutes ago','16 minutes ago','1 hour ago','yesterday','2 days ago','3 days ago'];
 const list=HQV.trim()&&HQ=='search'?homeHits():HOMEV=='recent'?a.nodes.filter((n: any)=>['sheet','letter','part','report','view','run'].includes(n.k)).slice(0,6):attention().slice(0,6);
 return `<div class="home"><div class="logo">${a.name[0]}</div><div class="q">${homeIn()}<kbd>Tab</kbd><small style="color:var(--ink3)">to switch</small><span class="seg"><button data-hq="search" aria-pressed="${HQ=='search'}">Search</button><button data-hq="ask" aria-pressed="${HQ=='ask'}">Ask</button></span></div>
 <div class="tpls"><div class="ch"><b>Start from a template</b><span class="sp"></span><button class="t" data-tog="tpl" style="border:0;background:none;color:var(--ink2)">Browse all ${TPL[APP].list.length} templates ›</button></div><div class="grid3">${TPL[APP].list.filter((t: any)=>t.f).map(tplCard).join('')}</div></div>
 <div class="cards"><div class="ch"><span class="seg"><button data-homev="recent" aria-pressed="${HOMEV=='recent'}">Recent</button><button data-homev="att" aria-pressed="${HOMEV=='att'}">Needs attention</button></span><span class="sp"></span><button class="t" data-etab="pipe" style="border:0;background:none;color:var(--ink2)">All items ›</button></div>
 <div class="grid3">${list.map((n: any,i: any)=>`<button class="card" data-open="${n.id}"><small>${HOMEV=='recent'&&!REAL?ago[i]:KIND[n.k]}</small><b>${n.l}</b><span>${HOMEV=='recent'?n.why:attWhy(n)}</span></button>`).join('')||(HQV.trim()&&HQ=='search'?'<div style="color:var(--ink3)">No card matches.</div>':'<div style="color:var(--ok)">Nothing needs attention.</div>')}</div></div>${homeMore()}</div>`}
function place(o: any,w: any,h: any){const W2=o.bw||900,H2=o.bh||600;return `left:${Math.max(8,Math.min(o.x+10,W2-w-8))}px;top:${Math.max(8,Math.min(o.y+10,H2-h-8))}px`}
function nodePop(){if(!NPOP||!N(NPOP.id))return '';const n=N(NPOP.id),a=A(),st=badge(n),ins=a.edges.filter((e: any)=>e[1]==n.id).length,outs=a.edges.filter((e: any)=>e[0]==n.id).length;
 if(n.ch)return chartPop(n,st);
 return `<div class="npop" role="dialog" aria-label="${n.l}" style="${place(NPOP,290,300)}"><div class="k" style="color:var(--k-${n.k})">${KIND[n.k]} · <span class="rs-${st}" style="position:static">${RS[st]}</span></div><h4><b>${n.l}</b><button class="ib" data-npclose="1" aria-label="Close">${IC.x}</button></h4>${n.s?`<div style="color:var(--ink2)">${n.s}</div>`:''}${n.v!=null?`<div style="font-weight:600">${usd(n.v)}</div>`:''}${n.f?`<div>${flag(n.f)}</div>`:''}${inAtt(n)&&badge(n)!='done'?`<div style="color:var(--warn)">${attWhy(n)}</div>`:''}<div class="why">${n.why}</div><div class="io"><span>Comes from ${ins}</span><span>Feeds ${outs}</span><span>${ups(n.id).size} upstream in all</span></div><div class="acts"><button class="btn" data-open="${n.id}">Open in a tab</button><button class="btn" data-pane="det" data-n="${n.id}">Show in right pane</button><button class="btn" data-pane="trace" data-n="${n.id}">Trace</button></div></div>`}
function ctxMenu(){if(!CTX||!N(CTX.id))return '';const n=N(CTX.id);
 return `<div class="cmenu" role="menu" aria-label="${n.l}" style="${place(CTX,220,350)}"><button data-pane="det" data-n="${n.id}">Show in right pane<span>Details</span></button><button data-pane="trace" data-n="${n.id}">Show trace in right pane</button><button data-npop="${n.id}" data-x="${CTX.x}" data-y="${CTX.y}" data-bw="${CTX.bw||''}" data-bh="${CTX.bh||''}">Quick look<span>Double-click</span></button><button data-open="${n.id}">Open in a tab</button>${n.ch?'':'<button data-tog="chart">Add a chart from this</button>'}<hr><button data-branch="${n.id}">Run up to here</button>${n.k!='report'?`<button data-byp="${n.id}">${BYP[APP].has(n.id)?'Stop bypassing':'Bypass'}</button>`:''}<button data-share="Copied a link to ${n.l}">Copy link</button>${rvCtx(n)}</div>`}
function report(){const a=A(),r=a.report,rr=RAN[APP];return `<h2>${r.title}</h2><div style="color:var(--ink2)">${r.sub}</div><div class="runrec">Built from run R-${String(a.run.id).padStart(4,'0')} · seed ${a.run.seed} · fingerprint ${a.run.fp}${rr!=null?(rr?` · ${rr} of ${a.nodes.length} steps re-ran, the rest came from cache`:' · nothing changed, so every step came from cache'):''}</div>${['skip','failed'].includes(status('REP'))?`<div class="gapnote">This report was not rebuilt: ${[...FAILED[APP]].map((id: any)=>N(id).l).join(', ')} failed, so ${a.nodes.filter((n: any)=>status(n.id)=='skip').map((n: any)=>n.l).join(', ')} were skipped. Fix or bypass the failed step, then run again. The sections below are from the last good run.</div>`:''}${[...BYP[APP]].length?`<div class="gapnote" style="background:${TK('x-f4f6f8')};border-color:var(--line);color:var(--ink2)">Bypassed in this run: ${[...BYP[APP]].map((id: any)=>N(id).l).join(', ')}. Their inputs were passed straight through.</div>`:''}${r.secs.map((s: any)=>`<div class="sec"><b>${s[0]}</b><div>${s[1]}<div class="src">${s[2].map((id: any)=>{const n=N(id);const w=n.f&&!['verified','disclosed','done'].includes(n.f);return `<button class="chip" data-n="${id}" data-close="1">${n.l}${w?' ⚠':''}</button>`}).join('')}</div></div></div>`).join('')}`}

function wires(){document.querySelectorAll('[data-wires]').forEach((box: any)=>{const svg=box.querySelector('svg.wires');if(!svg)return;const b=box.getBoundingClientRect();const on=chain(SEL[APP]);let h='';
 for(const e of A().edges){const x=box.querySelector(`.node[data-n="${e[0]}"]`),y=box.querySelector(`.node[data-n="${e[1]}"]`);if(!x||!y)continue;const p=x.getBoundingClientRect(),q=y.getBoundingClientRect();
  let x1=p.right-b.left,y1=p.top+p.height/2-b.top,x2=q.left-b.left,y2=q.top+q.height/2-b.top;
  if(q.left<p.right-2&&q.right>p.left+2){x1=p.left-b.left;x2=q.left-b.left;const dx=-22;h+=`<path class="e${on.has(e[0])&&on.has(e[1])?' on':''}${e[3]?' '+e[3]:''}" d="M${x1},${y1} C${x1+dx},${y1} ${x2+dx},${y2} ${x2},${y2}"><title>${e[2]||''}</title></path>`;continue}
  if(x2<x1){x1=p.left-b.left;x2=q.right-b.left}const dx=Math.max(24,Math.abs(x2-x1)/2)*(x2>=x1?1:-1);
  h+=`<path class="e${on.has(e[0])&&on.has(e[1])?' on':''}${e[3]?' '+e[3]:''}" d="M${x1},${y1} C${x1+dx},${y1} ${x2-dx},${y2} ${x2},${y2}"><title>${e[2]||''}</title></path>`}
 svg.innerHTML=h})}

let draw: any = function(){rvInit();const a=A();if(!a.nodes.some((n: any)=>n.id==SEL[APP])){const e=EV[APP]&&EV[APP].edges.find((x: any)=>x[1]==SEL[APP]);SEL[APP]=(e&&a.nodes.some((n: any)=>n.id==e[0]))?e[0]:a.nodes[0].id;NPOP=null;CTX=null}
 appb.innerHTML=Object.keys(APPS).map((k: any)=>`<button data-app="${k}" aria-pressed="${k==APP}">${APPS[k].name}</button>`).join('');
 v.innerHTML=['Before',...Object.keys(OPTS)].map((k: any)=>`<button data-v="${k}" aria-pressed="${k==V}">${k=='Before'?'Before':OPTS[k][0]}</button>`).join('');
 w.innerHTML=[1600,1024].map((k: any)=>`<button data-w="${k}" aria-pressed="${k==W}">${k==1600?'Full width':'1024'}</button>`).join('');
 why.innerHTML=V=='Before'?a.before:OPTS[V][1](a);
 const fw=W==1600?a.W:1024;
 if(V=='Before'){f.innerHTML=`<img class="before" width="${a.W}" height="${a.H}" alt="${a.name} today" src="${IMG[APP].before}">`;return}
 f.innerHTML=`<div class="frame w${W}${smode()?' sm':''}" style="width:100%;height:100%;grid-template-rows:${geo().top}px minmax(0,1fr) 0px">
 ${smode()?`<div class="top stop" role="banner">${topBar()}</div>`:`<div class="top" style="background-image:url(${IMG[APP].top})"></div>`}
 <div class="mid" style="grid-template-columns:${geo().rail}px minmax(0,1fr) ${geo().rr}px"><div class="rail" style="background-image:url(${IMG[APP].rail})"></div><main class="page">${R[V]()}</main><div class="rrail" style="background-image:url(${IMG[APP].rrail})"></div></div>
 <div class="st"></div>
 ${REPORT?`<div class="ov" data-close="1"><div class="rep" role="dialog" aria-label="Report preview">${report()}<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button class="btn" data-close="1">Close</button><button class="btn pri">${APP=='cl'?'Build COP pack':'Export report'}</button></div></div></div>`:''}</div>`;
 rvAfter();requestAnimationFrame(wires)}

document.addEventListener('click',(e: any)=>{const t=e.target.closest('[data-v],[data-w],[data-app],[data-n],[data-stage],[data-sheet],[data-row],[data-run],[data-close],[data-itab],[data-branch],[data-byp],[data-etab],[data-closetab],[data-open],[data-emode],[data-tidy],[data-snap],[data-fit],[data-zoom],[data-side],[data-tog],[data-share],[data-home],[data-hq],[data-homev],[data-npop],[data-npclose],[data-pane],[data-cview],[data-addchart],[data-tpluse],[data-tcat],[data-sim],[data-em],[data-nav],[data-vf],[data-mm],[data-rm],[data-rev],[data-cmt],[data-align],[data-undo],[data-redo],[data-focus],[data-dl],[data-go],[data-msdemo],[data-reset],[data-rbx]');if(!t)return;const d=t.dataset;
 if(d.close&&!d.n&&t.classList.contains('ov')&&e.target!==t)return;
 if(Date.now()-SUPPRESS<300&&t.closest&&t.closest('[data-ic]'))return;
 if(e.detail===2&&V=='E'&&d.n&&t.closest&&t.closest('.cvw')&&t.classList.contains('node')){SEL[APP]=d.n;CTX=null;POP='';NPOP={id:d.n,...evPos(e)};draw();return}
 const keepPop=NPOP;TOAST='';if(!d.tog)POP='';NPOP=null;CTX=null;if(rvClick(d,e,t)){draw();return}
 if(d.v){V=d.v;REPORT=false}else if(d.w)W=+d.w;else if(d.app){APP=d.app;REPORT=false;TCAT='all'}
 else if(d.npclose){}
 else if(d.cview){CVIEW=d.cview;NPOP=keepPop}
 else if(d.addchart){addChart(d.addchart)}
 else if(d.tpluse){useTpl(d.tpluse)}
 else if(d.tcat){TCAT=d.tcat;POP='tpl'}
 else if(d.sim){const m=N('MC');if(APP=='sv'&&m){STALE[APP].add('MC');runNodes([m]);SEL[APP]='MC';TOAST='Ran 1,000 iterations: P50 03-Dec-24, P80 10-Dec-24 (sample)'}}
 else if(d.pane){SIDEON=true;SIDE=d.pane;SEL[APP]=d.n}
 else if(d.npop){SEL[APP]=d.npop;NPOP={id:d.npop,x:+d.x,y:+d.y,bw:+d.bw||0,bh:+d.bh||0}}
 else if(d.tog){const k=d.tog;if(k=='chat')CHATON=!CHATON;else if(k=='pin')PINON[APP]=!PINON[APP];else if(k=='side')SIDEON=!SIDEON;else POP=POP==k?'':k}
 else if(d.share)TOAST=shareToast(d.share);
 else if(d.home){HOME[APP]=true;ETAB[APP]='home'}else if(d.hq)HQ=d.hq;else if(d.homev)HOMEV=d.homev;
 else if(d.etab!=null){ETAB[APP]=d.etab;if(d.n)SEL[APP]=d.n;if(d.fit){if(!VIEWS[APP])fitView();else fitView()}}
 else if(d.closetab){if(d.closetab=='home')HOME[APP]=false;OPEN[APP]=OPEN[APP].filter((x: any)=>x!=d.closetab);if(ETAB[APP]==d.closetab)ETAB[APP]='pipe'}
 else if(d.open){if(!OPEN[APP].includes(d.open))OPEN[APP].push(d.open);ETAB[APP]=d.open;SEL[APP]=d.open}
 else if(d.emode)MODE[APP]=d.emode;else if(d.tidy){tidy();fitView()}else if(d.snap)SNAPG=!SNAPG;else if(d.fit)fitView();else if(d.zoom)zoomBy(+d.zoom);
 else if(d.side){SIDE=d.side;SIDEON=true}
 else if(d.n){if(V=='E'&&SIDE=='att')SIDE='det';SEL[APP]=d.n;const n=N(d.n);if(n)STAGE[APP]=n.st;if(d.close)REPORT=false}
 else if(d.stage!=null)STAGE[APP]=Math.min(+d.stage,A().stages.length-1);else if(d.sheet!=null){SHEET[APP]=+d.sheet;ROW[APP]=0}else if(d.row!=null)ROW[APP]=+d.row;
 else if(d.itab)ITAB=d.itab;else if(d.branch)runBranch(d.branch);else if(d.byp)toggleByp(d.byp);else if(d.run)doRun();else if(d.close)REPORT=false;
 draw()});
document.addEventListener('keydown',(e: any)=>{if(e.key=='Enter'&&e.target.matches('tr[data-row]')){ROW[APP]=+e.target.dataset.row;draw()}if(e.key=='Escape'&&REPORT){REPORT=false;draw()}});
doRun = function () {
  const steps = rerunSet();
  runNodes(steps);
  RAN[APP] = steps.length;
  const a = A();
  a.run.id++;
  LAST[APP] = '';
  REPORT = V !== 'E';
  if (REPORT) return;
  const f = FAILED[APP].size;
  const id = 'R-' + String(a.run.id).padStart(4, '0');
  const n = steps.length;
  RUNBAR[APP] = `${n ? `Ran ${n} step${n > 1 ? 's' : ''}` : 'Nothing needed a re-run'} · run ${id}${f ? ` · ${f} failed` : ''}`;
  RUNS[APP].unshift({ id, n, f, t: hhmm() });
};
function runBranch(id: any){const br=ups(id);br.add(id);const rs=rerunSet().filter((n: any)=>br.has(n.id));
 for(const c of [...CHG[APP]])if(br.has(c))for(const d of dns(c))if(!br.has(d))STALE[APP].add(d);
 runNodes(rs);if(rs.length)A().run.id++;LAST[APP]=rs.length?`Ran ${rs.length} step${rs.length>1?'s':''} up to ${N(id).l}`:`${N(id).l} and its inputs were already up to date`}
function toggleByp(id: any){if(BYP[APP].has(id))BYP[APP].delete(id);else{BYP[APP].add(id);FAILED[APP].delete(id)}CHG[APP].add(id)}
document.addEventListener('keydown',(e: any)=>{if(e.key=='Enter'&&(e.ctrlKey||e.metaKey)&&V!='Before'){doRun();draw()}});
addEventListener('resize',()=>requestAnimationFrame(wires));
document.addEventListener('pointerdown',(e: any)=>{if(V!='E'||MODE[APP]!='free'||e.button>0)return;const ic=e.target.closest&&e.target.closest('[data-ic]');if(!ic)return;const card=e.target.closest('.icn'),v=VIEWS[APP];
 DRAG=card?{k:'card',id:card.dataset.id,sx:e.clientX,sy:e.clientY,ox:POS[APP][card.dataset.id].x,oy:POS[APP][card.dataset.id].y,el:card}:{k:'pan',sx:e.clientX,sy:e.clientY,ox:v.x,oy:v.y,el:ic.querySelector('.icw')};MOVED=false;PRE=DRAG.k=='card'?snapObj():null});
document.addEventListener('pointermove',(e: any)=>{if(!DRAG)return;const dx=e.clientX-DRAG.sx,dy=e.clientY-DRAG.sy;if(!MOVED&&Math.abs(dx)+Math.abs(dy)<4)return;MOVED=true;const v=VIEWS[APP];
 if(DRAG.k=='pan'){v.x=DRAG.ox+dx;v.y=DRAG.oy+dy;DRAG.el.style.transform=xf(v)}else{const p=POS[APP][DRAG.id];p.x=DRAG.ox+dx/v.z;p.y=DRAG.oy+dy/v.z;DRAG.el.style.left=p.x+'px';DRAG.el.style.top=p.y+'px'}wires()});
document.addEventListener('pointerup',()=>{if(!DRAG)return;if(MOVED){SUPPRESS=Date.now();if(DRAG.k=='card'&&SNAPG){const p=POS[APP][DRAG.id];p.x=Math.round(p.x/20)*20;p.y=Math.round(p.y/20)*20;DRAG.el.style.left=p.x+'px';DRAG.el.style.top=p.y+'px';wires()}if(DRAG.k=='card'&&PRE)pushUndo(PRE)}PRE=null;DRAG=null;mmUpdate();rvSave()});
document.addEventListener('wheel',(e: any)=>{const ic=V=='E'&&e.target.closest&&e.target.closest('[data-ic]');if(!ic)return;e.preventDefault();const r=ic.getBoundingClientRect();zoomBy(Math.exp(-e.deltaY*0.0015),e.clientX-r.left,e.clientY-r.top);applyView()},{passive:false});
function evPos(e: any){const w=e.target.closest&&e.target.closest('.cvw'),r=w&&w.getBoundingClientRect?w.getBoundingClientRect():{left:0,top:0,width:0,height:0};return {x:Math.round(e.clientX-r.left),y:Math.round(e.clientY-r.top),bw:Math.round(r.width),bh:Math.round(r.height)}}
document.addEventListener('dblclick',(e: any)=>{if(V!='E')return;const b=e.target.closest&&e.target.closest('.cvw .node');if(!b)return;const id=b.dataset.n;SEL[APP]=id;CTX=null;NPOP={id,...evPos(e)};draw()});
document.addEventListener('contextmenu',(e: any)=>{if(V!='E')return;const b=e.target.closest&&e.target.closest('.cvw .node');if(!b)return;e.preventDefault();const id=b.dataset.n;SEL[APP]=id;NPOP=null;CTX={id,...evPos(e)};draw()});


const REALSHARE = new Set(['Link copied', 'Report saved as PDF', 'Trace saved to Excel', 'Snapshot added to chat', 'Renamed']);
let CHATQ = '', HQV = '', ASKM = 'ask', ASKPOP = false, RENAMING = false, RNQ = '';
let AG = 'acting';        // acting | paused (you took over) | stopped
let PENDING: any = null;       // a change waiting for Allow / Deny: { q, steps }
let REAL = false;         // stage 2: the board shows the open project (host.data)
let RUNST: any = null;         // the host's run: { status, i, steps, run, task, phase, changes, note }
const sfx = () => (REAL ? '' : ' (sample)');
function shareToast(s: any) { return REALSHARE.has(s) ? s : REAL ? s + ': not built yet on a real project' : s + ' (sample)'; }
function pinSel() { return REAL ? N(SEL[APP]) || null : null; }
const REALSTARTERS = ['Why does the finish land where it does?', 'What is critical?', 'Which checks fail?', 'What is overloaded?'];
const STARTERS = ['Why does the finish land on 20-Nov-24?', 'Which checks need attention?', 'What is critical?', 'trace Gantt'];
const SCREENS = [['res', 'Resources', 'Resource Gantt, crews and limits'], ['timeline', 'Timeline', 'Time-scaled logic'], ['dash', 'Dashboard', 'KPIs and charts'], ['data', 'Data', 'Activities, links, calendars'], ['checks', 'Checks', 'DCMA 14-point and Solvarium checks'], ['pipeline', 'Pipeline (F207)', 'The pipeline as a Full mode window']];
const XT = ['x1', 'x2', 'x3'];
const h = escH;

function composerIn() {
  return `<textarea id="cq" class="ph3 cq" rows="1" aria-label="Message" placeholder="Reply, @ for an item, or &quot;trace line 3.1&quot;…">${h(CHATQ)}</textarea>`;
}
function projPick() {
  if (REAL) return `<div class="smx projpick" role="group" aria-label="Project"><button data-cur="1" aria-pressed="true">${h(A().chip || '')}<span>open · ${A().nodes.length} cards</span></button><button data-sample="1" title="Open the read-only sample project, as the canvas shows it">Riverside Depot (canvas sample)<span>read-only sample</span></button><button data-sleave="1" title="Open the Projects page">Your projects<span>pick another project</span></button></div>`;
  return `<div class="smx projpick" role="group" aria-label="Project"><button data-sample="1" aria-pressed="true">Riverside Depot (canvas sample)<span>open · read-only</span></button><button data-sreset="1" title="Puts the sample back as the canvas shows it: cards, chat, tabs, layout">Reset the sample<span>as on the canvas</span></button><button data-sleave="1" title="Leave the sample and open your own projects">Your projects<span>leave the sample</span></button></div>`;
}
function xTab(t: any, i: any, et: any) { if (!t) return ''; const id = XT[i]; return `<button class="tab hide${et == id ? ' on' : ''}" role="tab" aria-selected="${et == id}" data-etab="${id}">${t}</button>`; }
function xtTitle(et: any) { return A().tabs[XT.indexOf(et) + 1]; }
function xtBody(et: any, att: any) {
  const side = `${FOCUS ? '' : pinCard()}${SIDEON ? sidePanel(att) : ''}`;
  if (et == 'x3') return `<div class="ebody"><div class="cvw sme-xrepw"><div class="rep sme-xrep">${report()}</div></div>${side}</div>`;
  return `<div class="ebody"><div class="cvw"><div class="sme-xt" data-xt="${et == 'x1' ? 'gantt' : 'scurve'}"></div></div>${side}</div>`;
}
function askChip() {
  return `<button class="chip askc" data-askm="1" aria-expanded="${ASKPOP}" aria-haspopup="menu" title="When Claude wants to change something">${ASKM == 'ask' ? 'Ask before changes' : 'Act without asking'} ▾</button>`;
}
function askPop() {
  if (!ASKPOP) return '';
  if (REAL) return `<div class="pop askp" role="menu" aria-label="When Claude changes something"><button data-askset="ask" aria-pressed="true">Ask before changes<span>Run and Claude show the changes first; the project changes only after Apply</span></button><button data-askset="auto" aria-pressed="false" disabled title="A real project always asks">Act without asking<span>Not on a real project: every change waits for Apply</span></button></div>`;
  return `<div class="pop askp" role="menu" aria-label="When Claude changes something"><button data-askset="ask" aria-pressed="${ASKM == 'ask'}">Ask before changes<span>Claude shows the plan; nothing changes before Allow</span></button><button data-askset="auto" aria-pressed="${ASKM == 'auto'}">Act without asking<span>Claude changes the sample straight away</span></button></div>`;
}
function homeIn() {
  return `<input id="hq2" class="ph3 hqin" value="${h(HQV)}" autocomplete="off" aria-label="${HQ == 'ask' ? 'Ask about this pipeline' : 'Search items, sheets and letters'}" placeholder="${HQ == 'ask' ? 'Ask about this pipeline…' : 'Search items, sheets and letters…'}">`;
}
function homeHits() {
  const q = HQV.trim().toLowerCase();
  return A().nodes.filter((n: any) => (n.l + ' ' + n.id + ' ' + (n.s || '') + ' ' + (KIND[n.k] || '')).toLowerCase().includes(q)).slice(0, 9);
}
function homeMore() {
  const starters = REAL ? REALSTARTERS : STARTERS;
  return `<div class="cards smx"><div class="ch"><b>Ask or open</b><span class="sp"></span></div><div class="grid3">${starters.map((s: any) => `<button class="card" data-ask="${h(s)}"><small>Ask</small><b>${h(s)}</b><span>${REAL ? 'Asks Claude about this project' : 'Answered from the canvas sample'}</span></button>`).join('')}${SCREENS.map(([k, l, d]: any) => `<button class="card" data-screen="${k}"><small>Full mode</small><b>${l}</b><span>${d}</span></button>`).join('')}</div></div>`;
}
function ttlH(t: any) {
  if (!RENAMING) return `<span class="ttl">${t}</span>`;
  return `<input id="rnq" class="ttl rnq" value="${h(RNQ)}" aria-label="New name" autocomplete="off">`;
}
function agentNow(done: any, g: any) {
  if (REAL && RUNST) return runNow();
  if (AG == 'acting') return `<span class="spin" aria-hidden="true"></span><span>Claude is working · step ${done + 1} of ${g.steps.length}</span>`;
  if (AG == 'paused') return `<span class="agst">You have control · Claude waits at step ${done + 1} of ${g.steps.length}</span>`;
  return `<span class="agst">Stopped at step ${done + 1} of ${g.steps.length} · nothing more will change</span>`;
}
function agentCtl() {
  if (REAL && RUNST) return runCtl();
  if (AG == 'acting') return `<div class="agctl"><button class="btn" data-ag="take">Take over</button><button class="btn" data-ag="stop">Stop</button></div>`;
  if (AG == 'paused') return `<div class="agctl"><button class="btn pri" data-ag="back">Hand back</button><button class="btn" data-ag="stop">Stop</button></div>`;
  return `<div class="agctl"><button class="btn" data-ag="resume">Resume</button></div>`;
}

const CHANGE = /\b(update|change|add|remove|fix|re-?run|rebuild|re-?price|insert|issue)\b/i;
function findNodes(q: any) {
  const a = A(), lc = q.toLowerCase();
  const ids = a.nodes.filter((n: any) => lc.includes(n.id.toLowerCase()) || (n.l.length > 3 && lc.includes(n.l.toLowerCase()))).map((n: any) => n.id);
  if (ids.length) return ids.slice(0, 5);
  const words = lc.split(/[^a-z0-9.\-]+/).filter((w: any) => w.length > 3 && !['what', 'which', 'where', 'show', 'open', 'trace', 'line', 'does', 'from', 'this', 'that', 'with', 'about', 'still', 'need', 'needs'].includes(w));
  return a.nodes.filter((n: any) => words.some((w: any) => (n.l + ' ' + (n.s || '')).toLowerCase().includes(w))).map((n: any) => n.id).slice(0, 5);
}
function say(role: any, html: any, ids?: any) { if (REAL) { if (role == 'a' && host.note) host.note(html.replace(/<[^>]+>/g, '')); return; } APPS[APP].chat.push(ids ? [role, html, ids] : [role, html]); }
function ask(q: any) {
  q = String(q || '').trim();
  if (!q) return;
  CHATON = true; FOCUS = false;
  if (REAL) { if (host.ask) host.ask(q); return; }
  say('u', h(q));
  const a = A(), lc = q.toLowerCase(), ids = findNodes(q);
  const tr = lc.match(/^trace\s+(.+)/);
  if (tr) {
    const id = ids[0];
    if (id) { SEL[APP] = id; SIDEON = true; SIDE = 'trace'; say('a', `Here is where ${h(N(id).l)} comes from. The trace is open in the right pane.`, [id]); }
    else say('a', `No card on this pipeline matches “${h(tr[1])}”. Try a card name, such as “trace Gantt”.`);
    return;
  }
  if (CHANGE.test(lc)) {
    const target = ids[0] ? N(ids[0]).l : 'the pipeline';
    const steps = ['Read the cards it depends on', 'Make the change on ' + target, 'Re-run the steps after it', 'Show what changed'];
    if (ASKM == 'ask') { PENDING = { q, steps, ids, at: APPS[APP].chat.length }; say('a', `I would change ${h(target)} on the sample. Plan:<ol class="agplan">${steps.map((s: any) => `<li>${h(s)}</li>`).join('')}</ol><div class="agok"><button class="btn pri" data-allow="1">Allow</button><button class="btn" data-deny="1">Deny</button></div>`, ids.length ? ids : null); }
    else { startAgent(q, steps); say('a', `Working on it: ${h(target)}. Progress is in the pinned summary.`, ids.length ? ids : null); }
    return;
  }
  if (/finish|20-nov|critical/.test(lc)) { say('a', h(a.crs), ['CPM', 'LOGIC', 'CAL', 'WX', 'GANTT'].filter(N)); return; }
  if (/check|dcma|attention/.test(lc)) {
    const l = attention();
    say('a', `${l.length} card${l.length == 1 ? '' : 's'} need attention on this pipeline: ${l.slice(0, 6).map((n: any) => h(n.l)).join(', ')}${l.length > 6 ? '…' : ''}. The list is in the side panel under Needs attention.`, l.map((n: any) => n.id).slice(0, 5));
    return;
  }
  if (ids.length) { say('a', `${ids.length == 1 ? 'This card matches' : 'These cards match'}: ${ids.map((id: any) => h(N(id).l) + (N(id).why ? ' — ' + h(N(id).why) : '')).join('; ')}.`, ids); return; }
  say('a', 'In this sample I can answer about the cards on the Riverside Depot pipeline. Try “trace Gantt”, “why does the finish land on 20-Nov-24?” or “re-run the report”.');
}
function answered(p: any, word: any) { const m = APPS[APP].chat[p.at]; if (m) m[1] = String(m[1]).replace(/<div class="agok">[\s\S]*?<\/div>/, `<div class="agok"><small>${word}</small></div>`); }
function startAgent(q: any, steps: any) {
  const a = APPS[APP];
  if (a.agent) { a.agent = { ...a.agent, task: q.charAt(0).toUpperCase() + q.slice(1), steps: steps.map((s: any, i: any) => [i == 0 ? 'w' : 'n', s, (a.agent.steps[i] || a.agent.steps[0])[2]]) }; }
  EV[APP] = null; AG = 'acting'; PINON[APP] = true;
}
function save(name: any, type: any, text: any) {
  try { const b = new Blob([text], { type }), u = URL.createObjectURL(b), l = RD.createElement('a'); l.href = u; l.download = name; RD.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); } catch(x){bestEffort('simple sample board: storage, clipboard or print window')(x)}
}
function cssText() { let s = ''; for (const sh of RD.styleSheets) { try { for (const r of sh.cssRules) if (/\.sme\b/.test(r.cssText)) s += r.cssText + '\n'; } catch(x){bestEffort('simple sample board: storage, clipboard or print window')(x)} } return s; }
function download() {
  const fr = root.querySelector('.frame');
  const page = '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>' + h(A().tabs[0]) + ' (' + (REAL ? 'snapshot' : 'sample snapshot') + ')</title><style>html,body{margin:0;height:100%}' + cssText() + '</style></head><body><div class="sme" style="height:100vh">' + (fr ? fr.outerHTML : '') + '</div></body></html>';
  save(A().tabs[0].replace(/[^\w.\- ·]+/g, '') + sfx() + '.html', 'text/html', page);
  TOAST = 'Download started';
}
function traceXlsx() {
  const a = A(), rows = [['Stage', 'Card', 'Kind', 'Status', 'Comes from', 'Feeds', 'Why']];
  for (const n of a.nodes) rows.push([a.stages[n.st] || '', n.l, KIND[n.k] || n.k, RS[badge(n)] || '', a.edges.filter((e: any) => e[1] == n.id).map((e: any) => N(e[0]) ? N(e[0]).l : e[0]).join('; '), a.edges.filter((e: any) => e[0] == n.id).map((e: any) => N(e[1]) ? N(e[1]).l : e[1]).join('; '), n.why || '']);
  (host as any).xlsx(a.tabs[0].replace(/[^\w.\- ·]+/g, '') + ' trace' + sfx() + '.xlsx', 'Trace', rows);
}
function reportPdf() {
  const wdw = RW.open('', '_blank');
  if (!wdw) { TOAST = 'The browser blocked the print window'; return; }
  wdw.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + h(A().tabs[0]) + ' report' + sfx() + '</title><style>' + cssText() + 'body{margin:24px}</style></head><body class="sme"><div class="rep" style="position:static;max-width:none">' + report() + '</div></body></html>');
  wdw.document.close(); try { wdw.focus(); wdw.print(); } catch(x){bestEffort('simple sample board: storage, clipboard or print window')(x)}
}
function copyText(t: any) {
  const fb = () => { const ta = RD.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; RD.body.appendChild(ta); ta.select(); try { RD.execCommand('copy'); } catch(x){bestEffort('simple sample board: storage, clipboard or print window')(x)} ta.remove(); };
  try { if (RW.navigator.clipboard && RW.isSecureContext) RW.navigator.clipboard.writeText(t).catch(fb); else fb(); } catch (x) { fb(); }
}
function link() { return REAL ? RW.location.href : RW.location.origin + RW.location.pathname + '?simple=sample'; }

root.addEventListener('click', (e: any) => {
  if (dead) return;
  const t = e.target.closest && e.target.closest('[data-mmgo],[data-host],[data-screen],[data-askm],[data-askset],[data-send],[data-allow],[data-deny],[data-ag],[data-rename],[data-ask],[data-share],[data-em],[data-dl],[data-sample],[data-sreset],[data-sleave],[data-cur],[data-run],[data-branch],[data-byp]');
  if (!t) { if (ASKPOP) { ASKPOP = false; queueMicrotask(draw); } return; }
  const d = t.dataset;
  if (d.em && d.em === EMODE) return; // the board's own handler (Show me #1 closes the list)
  if (d.host || d.screen || d.em) {
    e.stopPropagation(); e.preventDefault(); POP = '';
    if (d.screen) (host as any).openScreen(d.screen);
    else if (d.host == 'full') (host as any).openFull();
    else (host as any).onMode(d.em);
    return;
  }
  if (d.mmgo && REAL) { e.stopPropagation(); e.preventDefault(); goCard(d.mmgo); draw(); return; } // the pinned minimap on a real project: a card goes to the card (the sample keeps the canvas: the whole minimap fits)
  if (REAL && (d.run || d.branch)) { e.stopPropagation(); e.preventDefault(); POP = ''; startRun(); draw(); return; }
  if (REAL && d.byp) { e.stopPropagation(); e.preventDefault(); TOAST = 'Bypass: not built yet on a real project'; draw(); return; }
  if (d.run || d.branch || d.byp) return; // the sample: the board's own run
  if (d.cur) { e.stopPropagation(); POP = ''; draw(); return; }
  if (d.dl) { e.stopPropagation(); POP = ''; download(); queueMicrotask(draw); return; }
  if (d.sample) { e.stopPropagation(); POP = ''; if (REAL) { (host as any).openSample(); return; } TOAST = 'Riverside Depot (canvas sample) is open'; draw(); return; }
  if (d.sreset) { e.stopPropagation(); e.preventDefault(); POP = ''; (host as any).reset(); return; }
  if (d.sleave) { e.stopPropagation(); e.preventDefault(); POP = ''; (host as any).leave(); return; }
  if (d.share) {
    if (d.share == 'Link copied') copyText(link());
    else if (d.share == 'Report saved as PDF') reportPdf();
    else if (d.share == 'Trace saved to Excel') traceXlsx();
    else if (d.share == 'Snapshot added to chat') { const a = A(); CHATON = true; say(REAL ? 'a' : 'a', `Snapshot of ${h(a.tabs[0])}: ${a.nodes.length} cards, ${attention().length} need attention, ${rerunSet().length} to re-run.`); }
    return; // the board's own handler shows the toast and closes the menu
  }
  e.stopPropagation();
  if (d.askm) ASKPOP = !ASKPOP;
  else if (d.askset) { if (!REAL) ASKM = d.askset; ASKPOP = false; }
  else if (d.send) { const q = CHATQ; CHATQ = ''; ask(q); }
  else if (d.ask) ask(d.ask);
  else if (d.allow && PENDING) { const p = PENDING; PENDING = null; answered(p, 'Allowed'); startAgent(p.q, p.steps); say('a', 'Allowed. Claude is working on it; the pinned summary shows each step, with Take over and Stop.'); }
  else if (d.deny && PENDING) { answered(PENDING, 'Denied'); PENDING = null; say('a', 'OK, nothing was changed.'); }
  else if (REAL && d.ag) runAct(d.ag);
  else if (d.ag == 'take') AG = 'paused';
  else if (d.ag == 'back') AG = 'acting';
  else if (d.ag == 'stop') AG = 'stopped';
  else if (d.ag == 'resume') AG = 'acting';
  else if (d.rename) { POP = ''; RENAMING = true; RNQ = A().tabs[0]; }
  draw();
}, true);
root.addEventListener('input', (e: any) => {
  if (e.target.id == 'cq') CHATQ = e.target.value;
  else if (e.target.id == 'rnq') RNQ = e.target.value;
  else if (e.target.id == 'hq2') { HQV = e.target.value; if (HQ == 'search') draw(); }
});
root.addEventListener('keydown', (e: any) => {
  const id = e.target && e.target.id;
  if (id == 'cq' && e.key == 'Enter' && !e.shiftKey) { e.preventDefault(); const q = CHATQ; CHATQ = ''; ask(q); draw(); }
  else if (id == 'hq2' && e.key == 'Tab') { e.preventDefault(); HQ = HQ == 'ask' ? 'search' : 'ask'; draw(); }
  else if (id == 'hq2' && e.key == 'Enter') {
    e.preventDefault();
    if (HQ == 'ask') { const q = HQV; HQV = ''; ask(q); ETAB[APP] = 'pipe'; }
    else { const hit = homeHits()[0]; if (hit) { if (!OPEN[APP].includes(hit.id)) OPEN[APP].push(hit.id); ETAB[APP] = hit.id; SEL[APP] = hit.id; } }
    draw();
  } else if (id == 'rnq' && (e.key == 'Enter' || e.key == 'Escape')) {
    e.preventDefault();
    if (e.key == 'Enter' && RNQ.trim()) { APPS[APP].tabs[0] = RNQ.trim(); EV[APP] = null; TOAST = 'Renamed'; if (REAL && host.rename) host.rename(RNQ.trim()); }
    RENAMING = false; draw();
  } else if (e.key == 'Escape' && ASKPOP) { ASKPOP = false; draw(); }
});
const __draw = draw;
draw = function () {
  const ae = RD.activeElement, fid = ae && root.contains(ae) ? ae.id : '', pos = ae && typeof ae.selectionStart == 'number' ? ae.selectionStart : null;
  __draw();
  if (fid) { const el = RD.getElementById(fid); if (el && el.focus) { el.focus(); if (pos != null && el.setSelectionRange) { try { el.setSelectionRange(pos, pos); } catch(x){bestEffort('simple sample board: storage, clipboard or print window')(x)} } } }
  if (RENAMING) { const el = RD.getElementById('rnq'); if (el && RD.activeElement !== el) { el.focus(); el.select(); } }
  if (REAL) skedy();
  if (host.onDraw) host.onDraw();
};
function skedy() {
  const w = RD.createTreeWalker(root, 4);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.indexOf('Claude') >= 0) n.nodeValue = n.nodeValue.replace(/Claude/g, 'Skedy');
  for (const el of root.querySelectorAll('[aria-label*="Claude"],[title*="Claude"],[placeholder*="Claude"]')) {
    for (const k of ['aria-label', 'title', 'placeholder']) { const v = el.getAttribute(k); if (v && v.indexOf('Claude') >= 0) el.setAttribute(k, v.replace(/Claude/g, 'Skedy')); }
  }
}

const __geo = geo;
geo = function () { return host.window ? { top: 0, rail: 0, rr: 0 } : __geo(); };

let FIRSTFIT = true;
const __fitView = fitView;
fitView = function () {
  const first = FIRSTFIT; FIRSTFIT = false;
  if (!first || W != 1024) return __fitView();
  W = 1600;
  try { return __fitView(); } finally { W = 1024; }
};

function runNow() {
  const R: any = RUNST, n = (R.steps || []).length, i = Math.min((R.i || 0) + 1, n), w = (R.steps || []).some((x: any) => x.state == 'w');
  if (R.status == 'running') return `<span class="spin" aria-hidden="true"></span><span>Claude is working · step ${i} of ${n}</span>`;
  if (R.status == 'paused') return `<span class="agst">You have control · Claude ${w ? 'finishes step ' + i + ', then waits' : 'waits at step ' + i + ' of ' + n}</span>`;
  if (R.status == 'stopped') return `<span class="agst">Stopped at step ${i} of ${n} · nothing was changed</span>`;
  return `<span class="agst">${R.phase == 'applied' ? 'Applied' : R.phase == 'undone' ? 'Undone' : 'Finished'} · ${h(R.run || '')}</span>`;
}
function runCtl() {
  const R: any = RUNST, btn = (k: any, l: any, pri?: any) => `<button class="btn${pri ? ' pri' : ''}" data-ag="${k}">${l}</button>`;
  if (R.status == 'running') return `<div class="agctl">${btn('take', 'Take over')}${btn('stop', 'Stop')}</div>`;
  if (R.status == 'paused') return `<div class="agctl">${btn('back', 'Hand back', 1)}${btn('stop', 'Stop')}</div>`;
  if (R.status == 'stopped') return `<div class="agctl">${btn('rerun', 'Run again')}${btn('close', 'Close')}</div>`;
  const rows = (R.changes || []).map((r: any) => `<div><b>${h(r[0])}</b> ${h(r[1])}${r[2] != null ? ' → ' + h(r[2]) : ''}</div>`).join('');
  if (R.phase == 'applied') return `<div class="agres ok">${h(R.note || '')}</div><div class="agctl">${btn('undo', 'Undo')}${btn('close', 'Close')}</div>`;
  if (R.phase == 'proposed') return `<div class="agres">${rows}<div>${h(R.note || '')}</div></div><div class="agctl">${btn('apply', 'Apply', 1)}${btn('side', 'Side by side')}${btn('discard', 'Discard')}</div>`;
  return `<div class="agres">${rows}<div>${h(R.note || '')}</div></div><div class="agctl">${btn('rerun', 'Run again')}${btn('close', 'Close')}</div>`;
}
function runAct(k: any) {
  const m = ({ take: 'runPause', back: 'runResume', stop: 'runStop', rerun: 'run', resume: 'run', apply: 'apply', side: 'side', discard: 'discard', undo: 'undo', close: 'runClose' } as Record<string, string>)[k];
  if (m && host[m]) host[m]();
}
function startRun() {
  if (RUNST && (RUNST.status == 'running' || RUNST.status == 'paused')) { TOAST = 'A run is already going: Take over or Stop it first'; return; }
  if (host.run) host.run();
}
function agentOfRun() {
  if (!RUNST || RUNST.phase == 'closed') return null;
  return { task: RUNST.task, steps: (RUNST.steps || []).map((x: any) => [x.state, x.label + (x.sum ? ' · ' + x.sum : x.error ? ' · ' + x.error : ''), x.node]) };
}
function setRun(st: any) {
  const a = APPS.sv, prev = RUNST;
  RUNST = st && st.phase != 'closed' ? st : null;
  for (const x of (st && st.steps) || []) {
    if (!x.node || !N(x.node)) continue;
    if (x.state == 'd') { FAILED.sv.delete(x.node); REC.sv[x.node] = { ms: x.ms, cached: false, sum: x.sum || x.label }; const ti = a.todo.indexOf(x.node); if (ti >= 0) a.todo.splice(ti, 1); CHG.sv.delete(x.node); STALE.sv.delete(x.node); }
    else if (x.state == 'x') { FAILED.sv.add(x.node); REC.sv[x.node] = { ms: x.ms, cached: false, sum: 'Failed: ' + x.error }; a.fail[x.node] = x.error; }
  }
  if (st && st.status == 'done' && (!prev || prev.status != 'done' || prev.run != st.run)) {
    const ran = st.steps.filter((x: any) => x.state == 'd' || x.state == 'x').length, f = st.steps.filter((x: any) => x.state == 'x').length;
    a.run.id = st.no || a.run.id; RAN.sv = ran; LAST.sv = '';
    RUNBAR.sv = `Ran ${ran} step${ran == 1 ? '' : 's'} · run ${st.run}${f ? ` · ${f} failed` : ''}`; RUNS.sv.unshift({ id: st.run, n: ran, f, t: hhmm() }); REPORT = false; // the changes wait in the pinned summary; the report opens from the run strip
  }
  a.agent = agentOfRun(); EV.sv = null; PINON.sv = PINON.sv || !!RUNST;
  draw();
}
function applyData(ds: any) {
  const a = APPS.sv, keep = { W: a.W, H: a.H, top: a.top, rail: a.rail, rr: a.rr, st: a.st }, chat = REAL ? a.chat : [], first = !REAL;
  for (const k of Object.keys(a)) delete a[k];
  Object.assign(a, ds, keep, { chat: chat || [] });
  REAL = true;
  CHX.sv = {}; CHSUG.sv = ['hist', 'line', 'radar', 'donut'];
  if (first) { CHG.sv = new Set(); FAILED.sv = new Set(); STALE.sv = new Set(); BYP.sv = new Set(); REC.sv = {}; RUNS.sv = []; RUNBAR.sv = ''; }
  a.agent = agentOfRun(); EV.sv = null;
  if (!N(SEL.sv)) SEL.sv = (a.nodes.find((n: any) => n.id == 'CPM') || a.nodes[0] || {}).id;
  OPEN.sv = OPEN.sv.filter((id: any) => XT.includes(id) ? !!a.tabs[XT.indexOf(id) + 1] : !!N(id));
  if (!validTab(ETAB.sv)) ETAB.sv = 'pipe';
  if (POS.sv && A().nodes.some((n: any) => !POS.sv[n.id])) tidy();
}
const __sampleCh = sampleCh;
sampleCh = function (t: any) {
  if (!REAL) return __sampleCh(t);
  const nd = (id: any) => { const n = N(id); return n && n.ch ? JSON.parse(JSON.stringify(n.ch)) : null; };
  if (t == 'hist') return nd('RH') || nd('FD');
  if (t == 'radar') return nd('DR');
  if (t == 'line') return nd('SC');
  if (t == 'donut') { const f = (nd('FD') || {}).vals; return f ? { t: 'donut', unit: '', cats: ['Critical', 'Near-critical', 'More float'], vals: [f[0] || 0, f[1] || 0, f.slice(2).reduce((x: any, y: any) => x + y, 0)] } : null; }
  return null;
};
const __useTpl = useTpl;
useTpl = function (tid: any) { if (REAL) { TOAST = 'Templates: not built yet on a real project'; POP = ''; return; } return __useTpl(tid); };
const __appPop = appPop;
appPop = function () {
  if (!REAL) return __appPop();
  return `<div class="cpop" style="right:10px" role="dialog" aria-label="Schedule risk"><h4><b>Schedule risk</b><button class="ib" data-tog="sim" aria-label="Close">${IC.x}</button></h4><div style="color:var(--ink2)">Monte Carlo is not run from this board yet. The Risk screen in Full mode runs it on this project.</div><div style="display:flex;gap:6px"><button class="btn" data-screen="F66">Open Risk in Full mode</button></div></div>`;
};
const __doRun = doRun;
doRun = function () { if (REAL) { startRun(); return; } return __doRun(); };

const EXT_API = {
  redraw() { const nw = (host as any).width() <= 1100 ? 1024 : 1600; if (nw != W) { W = nw; } draw(); },
  state() { return { APP, V, W, EMODE, ETAB: ETAB[APP], SEL: SEL[APP], CHATON, PINON: PINON[APP], SIDEON, SIDE, POP, AG, ASKM, MODE: MODE[APP], FOCUS, chat: APPS[APP].chat.length, title: APPS[APP].tabs[0], REAL, run: RUNST ? { status: RUNST.status, phase: RUNST.phase, i: RUNST.i } : null, cards: REAL ? A().nodes.map((n: any) => n.id) : null }; },
  setData(ds: any) { applyData(ds); draw(); },
  setChat(list: any) { APPS.sv.chat = list; EV.sv = null; draw(); },
  setRun,
  select(id: any) { if (N(id)) { SEL[APP] = id; draw(); } },
};
function __start() {
  APP = 'sv'; V = 'E'; EMODE = host.window ? 'full' : 'simple'; W = (host as any).width() <= 1100 ? 1024 : 1600;
  if (host.data) applyData(host.data());
  if (host.startToast) TOAST = host.startToast;
  draw();
  if (EMODE != (host.window ? 'full' : 'simple')) { EMODE = host.window ? 'full' : 'simple'; draw(); }
  addEventListener('resize', () => EXT_API.redraw());
}

__start();
return { destroy() { dead = true; subs.forEach((u: any) => u()); f.remove(); }, api: EXT_API };
}
