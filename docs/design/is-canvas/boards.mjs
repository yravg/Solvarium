// Boards IS01 and IS03 to IS20 of the Intelligent Scheduling canvas (build.mjs draws IS02 and the cover). Every screen of
// docs/requirements/intelligent-scheduling.coverage.md. Layout follows the reference's editor pattern (object list left, work area
// middle, properties right, command bar top, counts bottom) inside Solvarium's own window style (dark title row, page list, footer
// buttons, as in Activity properties F01) with B1 parts (yravgUIUX/src/own/components: data-table, stepper-form, segmented-control,
// combobox, inline-diff, change-summary, date-range-picker, filter-menu, breakdown-chart, tool-call-card). Clean room: no vendor text,
// icons or images. Samples are synthetic: 2 buildings x 6 levels (structure) and the 5-section road BoQ of IS02.
export const CSS = String.raw`
.aw{background:#fff;border:1px solid #A3A3A3;border-radius:8px;box-shadow:0 10px 28px rgba(0,0,0,.14);display:flex;flex-direction:column;overflow:hidden;min-width:0}
.aw>.at{height:40px;flex:none;display:flex;align-items:center;gap:10px;padding:0 14px;background:#171717;color:#fff;font-size:13px}.aw>.at b{font-weight:600;font-size:14px}.aw>.at .s{color:#A3A3A3}.aw>.at .sp{flex:1}.aw>.at i{font-style:normal;color:#D4D4D4}
.aw>.cb{height:44px;flex:none;display:flex;align-items:center;gap:6px;padding:0 10px;border-bottom:1px solid #E5E5E5;background:#FAFAFA;font-size:12px}.cb .sep{width:1px;height:20px;background:#D4D4D4;margin:0 4px}.cb .fl{flex-direction:row;align-items:center}
.aw>.ab{flex:1;min-height:0;display:flex}
.aw .lp{width:200px;flex:none;border-right:1px solid #E5E5E5;padding:10px 8px;display:flex;flex-direction:column;gap:2px;font-size:12.5px;background:#fff}.lp .h{font:600 10.5px/1 ui-monospace,Consolas,monospace;letter-spacing:.06em;color:#737373;padding:6px 8px}.lp .it{height:28px;display:flex;align-items:center;gap:6px;padding:0 8px;border-radius:5px}.lp .it.on{background:#171717;color:#fff}.lp .it .n{margin-left:auto;color:#737373;font-size:11px}.lp .it.on .n{color:#D4D4D4}.lp .it.sub{padding-left:22px}
.aw .mp{flex:1;min-width:0;padding:12px 14px;display:flex;flex-direction:column;gap:12px;overflow:hidden}
.aw .rp{width:260px;flex:none;border-left:1px solid #E5E5E5;padding:12px;display:flex;flex-direction:column;gap:10px;background:#FCFCFC;font-size:12px}.rp h5{margin:0;font:600 10.5px/1 ui-monospace,Consolas,monospace;letter-spacing:.06em;color:#737373}
.aw>.af{height:46px;flex:none;display:flex;align-items:center;gap:8px;padding:0 14px;border-top:1px solid #E5E5E5;font-size:12px;color:#525252}.af .sp{flex:1}
.aw>.sb{height:24px;flex:none;display:flex;align-items:center;gap:16px;padding:0 12px;border-top:1px solid #E5E5E5;background:#F5F5F5;font-size:11.5px;color:#525252}.sb b{color:#171717;font-weight:600}
.fl{display:flex;flex-direction:column;gap:4px;font-size:11px;color:#737373;font-weight:500;letter-spacing:.02em}.fl .in{height:30px;border:1px solid #D4D4D4;border-radius:6px;display:flex;align-items:center;gap:8px;padding:0 9px;font-size:12.5px;color:#171717;background:#fff;letter-spacing:0;font-weight:400;justify-content:space-between}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.g3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}
.seg{display:inline-flex;padding:2px;border-radius:7px;background:rgba(0,0,0,.06);gap:2px;align-self:flex-start}.seg span{height:26px;padding:0 10px;display:inline-flex;align-items:center;border-radius:5px;font-size:12px;color:#525252}.seg span.on{background:#fff;color:#171717;font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.ck{display:flex;align-items:center;gap:7px;font-size:12.5px}.ck i{width:15px;height:15px;border:1.5px solid #737373;border-radius:4px;display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-size:10px;color:#fff;flex:none}.ck i.on{background:#171717;border-color:#171717}
.chip{height:22px;padding:0 8px;border:1px solid #D4D4D4;border-radius:11px;display:inline-flex;align-items:center;gap:5px;font-size:11.5px;background:#fff}.chip.k{background:#171717;color:#fff;border-color:#171717}
.pg>.part{margin-bottom:60px}
.wst{display:flex;border:1px solid #E5E5E5;border-radius:8px;overflow:hidden}.wst div{flex:1;padding:8px 12px;font-size:12px;color:#737373;border-right:1px solid #E5E5E5;display:flex;align-items:center;gap:8px}.wst div:last-child{border-right:0}.wst div b{width:20px;height:20px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;background:rgba(0,0,0,.06);color:#525252}.wst div.on{color:#171717;font-weight:600;background:rgba(0,96,226,.05)}.wst div.on b{background:#171717;color:#fff}.wst div.dn b{background:#1a9a52;color:#fff}
.kp4{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.kp4 div{border:1px solid #E5E5E5;border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:2px;font-size:11.5px;color:#737373}.kp4 b{font-size:20px;color:#171717;font-weight:600;font-variant-numeric:tabular-nums}
.add{background:rgba(26,154,82,.1)}.del{background:rgba(229,72,77,.08);color:rgba(0,0,0,.5);text-decoration:line-through;text-decoration-color:rgba(229,72,77,.6)}.chg{background:rgba(0,96,226,.05)}
.dot{width:9px;height:9px;border-radius:5px;display:inline-block;flex:none}
.rule{display:flex;align-items:center;gap:8px;border:1px solid #E5E5E5;border-radius:7px;padding:7px 10px;font-size:12.5px;background:#fff}.rule .lv{font:600 10.5px/1 ui-monospace,Consolas,monospace;color:#737373;width:28px}.rule.on{border-color:#171717;box-shadow:0 0 0 1px #171717}
.tc{border:1px solid #E5E5E5;border-radius:8px;padding:8px 10px;font-size:12px;display:flex;flex-direction:column;gap:4px;background:#fff}.tc code{font:500 11.5px ui-monospace,Consolas,monospace}
.bub{max-width:640px;border-radius:12px;padding:9px 12px;font-size:12.5px;line-height:18px}.bub.u{align-self:flex-end;background:#171717;color:#fff}.bub.a{background:#F5F5F5}
.menu{position:absolute;background:#fff;border:1px solid #D4D4D4;border-radius:8px;box-shadow:0 12px 28px rgba(0,0,0,.18);padding:4px;font-size:12.5px;min-width:220px;z-index:2}.menu div{height:28px;display:flex;align-items:center;padding:0 10px;border-radius:5px}.menu div.on{background:rgba(0,0,0,.06);font-weight:600}.menu hr{border:0;border-top:1px solid #E5E5E5;margin:4px 0}
.dlg{position:absolute;z-index:2}
.leg{display:flex;gap:12px;flex-wrap:wrap;font-size:11.5px;color:#525252}.leg span{display:inline-flex;align-items:center;gap:5px}
.note-s{font-size:12px;color:#525252}
`;

export function drawAll({ board, K }) {
  const { nw, pt, sn, flow, chrome, shot, b2, tbl } = K;
  // ---------------------------------------------------------------- shared parts
  const T = { FS: '#262626', SS: '#0060E2', FF: '#1A9A52', SF: '#D97706' };
  const W = ({ title, sub = '', cmd = '', left = '', main, right = '', foot = '', status = '', w = 1030, h }) => `<div class="aw" style="width:${w}px;${h ? `height:${h}px;` : ''}"><div class="at"><b>${title}</b><span class="s">${sub}</span><span class="sp"></span><i>⤢</i><i>✕</i></div>${cmd ? `<div class="cb">${cmd}</div>` : ''}<div class="ab">${left ? `<div class="lp">${left}</div>` : ''}<div class="mp">${main}</div>${right ? `<div class="rp">${right}</div>` : ''}</div>${foot ? `<div class="af">${foot}</div>` : ''}${status ? `<div class="sb">${status}</div>` : ''}</div>`;
  const it = (t, n = '', on, sub) => `<div class="it${on ? ' on' : ''}${sub ? ' sub' : ''}">${t}${n !== '' ? `<span class="n">${n}</span>` : ''}</div>`;
  const hh = (t) => `<div class="h">${t}</div>`;
  const fl = (l, v, dd) => `<div class="fl">${l}<span class="in">${v}${dd ? '<span style="color:#737373">▾</span>' : ''}</span></div>`;
  const seg = (opts, on) => `<span class="seg">${opts.map(o => `<span${o === on ? ' class="on"' : ''}>${o}</span>`).join('')}</span>`;
  const ck = (l, on) => `<span class="ck"><i class="${on ? 'on' : ''}">${on ? '✓' : ''}</i>${l}</span>`;
  const chip = (t, k) => `<span class="chip${k ? ' k' : ''}">${t}</span>`;
  const kp4 = (a) => `<div class="kp4">${a.map(([l, v]) => `<div>${l}<b>${v}</b></div>`).join('')}</div>`;
  const steps = (names, on) => `<div class="wst">${names.map((n, i) => `<div class="${i === on ? 'on' : i < on ? 'dn' : ''}"><b>${i < on ? '✓' : i + 1}</b>${n}</div>`).join('')}</div>`;
  const ok = (t) => b2(t, true), bt = (t) => b2(t);
  const note = (t) => `<span class="note-s">${t}</span>`;
  const svg = (w, h, label, g) => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" style="display:block;font-family:inherit;width:100%;max-width:${w}px;height:auto">${g}</svg>`;
  const tx = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.fs || 11}" fill="${o.c || '#404040'}" text-anchor="${o.a || 'start'}" font-weight="${o.b ? 600 : 400}">${s}</text>`;
  const mk = (id, c) => `<marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8z" fill="${c}"/></marker>`;
  const typeLeg = `<div class="leg">${Object.entries(T).map(([k, c]) => `<span><i class="dot" style="background:${c}"></i>${k}</span>`).join('')}<span>↧ copy to children</span><span>dashed + C±k = constructive offset</span></div>`;

  // ---------------------------------------------------------------- the structure sample: 2 buildings x 6 levels, one methodology
  const LV = ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5', 'Level 6'];
  const M1 = [['FND', 'Foundations'], ['COL', 'Columns'], ['BEA', 'Beams'], ['SLB', 'Slabs'], ['WAL', 'Walls'], ['STR', 'Stairs']];
  const nm = (k) => M1.find(r => r[0] === k)[1];
  const MCOL = { FND: '#7C3AED', COL: '#0060E2', BEA: '#0A7473', SLB: '#D97706', WAL: '#B91C1C', STR: '#525252' };
  const NODES = { FND: [30, 90], COL: [210, 90], BEA: [390, 90], SLB: [570, 90], WAL: [570, 220], STR: [390, 220] };
  // from, to, type, lag text, copy to children, constructive offset
  const LINKS = [['FND', 'COL', 'FS', '', 1, 0], ['COL', 'BEA', 'FS', '', 1, 0], ['BEA', 'SLB', 'SS', '8 h', 1, 0], ['SLB', 'COL', 'FS', '', 0, 1], ['SLB', 'WAL', 'FS', '16 h', 1, 0], ['SLB', 'STR', 'FS', '', 0, -1]];
  const graph = (sel = -1, w = 760, h = 290) => {
    let g = `<defs>${Object.entries(T).map(([k, c]) => mk('m' + k, c)).join('')}</defs>`;
    for (let x = 0; x < w; x += 20) g += `<line x1="${x}" x2="${x}" y1="0" y2="${h}" stroke="#F3F3F3"/>`;
    LINKS.forEach(([a, b, t, lag, cc, off], i) => {
      const [x1, y1] = NODES[a], [x2, y2] = NODES[b], c = T[t];
      let d, mx, my;
      if (a === 'SLB' && b === 'COL') { d = `M${x1 + 70} ${y1} C ${x1 + 70} ${y1 - 70}, ${x2 + 70} ${y2 - 70}, ${x2 + 70} ${y2 - 4}`; mx = (x1 + x2) / 2 + 70; my = y1 - 56; }
      else if (y1 === y2) { d = `M${x1 + 140} ${y1 + 18} L ${x2} ${y2 + 18}`; mx = (x1 + 140 + x2) / 2; my = y1 + 10; }
      else { d = `M${x1 + 70} ${y1 + 36} L ${x2 + 70} ${y2}`; mx = (x1 + x2) / 2 + 80; my = (y1 + y2) / 2 + 24; }
      g += `<path d="${d}" fill="none" stroke="${c}" stroke-width="${i === sel ? 3.2 : 1.6}"${off ? ' stroke-dasharray="6 4"' : ''} marker-end="url(#m${t})"/>`;
      g += tx(mx, my, `${t}${lag ? ' +' + lag : ''}${cc ? ' ↧' : ''}${off ? ' C' + (off > 0 ? '+' : '') + off : ''}`, { a: 'middle', fs: 10.5, c, b: i === sel });
    });
    Object.entries(NODES).forEach(([k, [x, y]]) => { g += `<rect x="${x}" y="${y}" width="140" height="36" rx="7" fill="#fff" stroke="#A3A3A3"/><rect x="${x}" y="${y}" width="5" height="36" rx="2" fill="${MCOL[k]}"/>` + tx(x + 14, y + 15, nm(k), { b: 1, c: '#171717', fs: 12 }) + tx(x + 14, y + 29, 'cost item ' + k, { fs: 10, c: '#737373' }); });
    return svg(w, h, 'Methodology graph: Foundations, Columns, Beams, Slabs, Walls, Stairs with typed links', g);
  };

  // ---------------------------------------------------------------- IS01 Schedule editor
  const GR = [['Building 01', 0, 0, 1], ['Level 1', 0, 0, 2], ['Foundations – Level 1', 0, 2, 3, 'FND'], ['Columns – Level 1', 2, 1, 3, 'COL'], ['Beams – Level 1', 3, 1, 3, 'BEA'], ['Slabs – Level 1', 3.4, 1.2, 3, 'SLB'], ['Walls – Level 1', 5, 1, 3, 'WAL'], ['Level 2', 0, 0, 2], ['Columns – Level 2', 4.6, 1, 3, 'COL'], ['Beams – Level 2', 5.6, 1, 3, 'BEA'], ['Slabs – Level 2', 6, 1.2, 3, 'SLB'], ['Stairs – Level 1', 7.2, 1, 3, 'STR'], ['Tower crane', 2, 9, 3, 'MAN']];
  const gantt = (colorBy) => { const lw = 320, w = 1000, rh = 26, h = GR.length * rh + 26, wk = (w - lw) / 12; let g = '';
    for (let i = 0; i < 12; i++) g += `<line x1="${lw + i * wk}" x2="${lw + i * wk}" y1="0" y2="${h}" stroke="#EFEFEF"/>` + tx(lw + i * wk + 4, 14, 'W' + (i + 1), { fs: 10, c: '#737373' });
    GR.forEach(([n, s, d, lv, m], i) => { const y = 22 + i * rh; g += `<rect x="0" y="${y}" width="${w}" height="${rh}" fill="${i % 2 ? '#FCFCFC' : '#fff'}"/>` + tx(10 + (lv - 1) * 14, y + 17, n, { b: lv < 3, fs: 11.5, c: '#171717' });
      g += tx(240, y + 17, m === 'MAN' ? 'manual' : lv === 3 ? 'generated' : '', { fs: 10, c: m === 'MAN' ? '#B91C1C' : '#737373' });
      if (lv === 3) g += `<rect x="${lw + s * wk}" y="${y + 7}" width="${Math.max(d * wk, 6)}" height="12" rx="2" fill="${m === 'MAN' ? '#A3A3A3' : colorBy ? MCOL[m] : '#0A7473'}"/>`;
      else g += `<rect x="${lw}" y="${y + 10}" width="${8 * wk}" height="5" fill="#404040"/>`; });
    return svg(w, h, 'Gantt of a generated schedule: generated and manual tasks', g); };
  const sched = (v) => W({ title: 'Gantt', sub: '· Building frame · Generated 1 (template "Frame by level")', h: 520,
    cmd: `${bt('Generate ▾')}${bt('Regenerate')}<span class="sep"></span>${seg(['Gantt', 'Logic', 'Line of balance'], 'Gantt')}<span class="sep"></span>${bt('Select ▾')}${bt(v === 'col' ? 'Colour: methodology ▾' : 'Colour: critical ▾')}${bt('Relations')}${bt('Critical path')}`,
    main: `<div style="position:relative">${gantt(v === 'col')}${v === 'menu' ? `<div class="menu" style="left:300px;top:120px"><div>Activity properties</div><div>Select parent</div><div class="on">Select leaf tasks</div><div>Select scope of these tasks (24 items)</div><div>Explain this link</div><hr><div>Find in schedule</div></div>` : ''}${v === 'gen' ? `<div class="menu" style="left:0;top:-4px"><div class="on">Generate from template…</div><div>BoQ to zones…</div><div>Methodology editor</div><div>Zone editor</div><div>Scope sets</div><hr><div>Library: import / export…</div></div>` : ''}</div>${v === 'col' ? `<div class="leg">${M1.map(m => `<span><i class="dot" style="background:${MCOL[m[0]]}"></i>${m[1]}</span>`).join('')}<span><i class="dot" style="background:#A3A3A3"></i>manual</span></div>` : ''}`,
    status: '<span>Selected <b>0</b></span><span>Tasks <b>151</b></span><span>Leaf <b>102</b></span><span>Relations <b>207</b></span><span>Max level <b>4</b></span><span>Generated <b>101</b> · manual <b>1</b></span><span>Relinks <b>6</b></span>' });
  board({ file: 'IS01-schedule-editor', code: 'IS01', tier: 'S3', name: 'Schedule editor: generate, colour and count a generated schedule',
    ext: 'Schedule tab Gantt (columns, filter, expand, relations, critical path), version picker, status bar',
    lives: '<b>Schedule</b> ribbon: a <b>Generate</b> menu next to Add / Link; the status bar gains generator counts; the context menu gains scope selection.',
    views: [
      { id: 'before', label: 'Before', html: shot('b-gantt', 'Gantt today', 'Today: the Gantt shows any schedule with the status bar (selected, DUR, BAC, finish). Nothing tells generated from manual tasks, there is no Generate command, no colour by zone or methodology, and the status bar has no task, leaf, relation or level counts.') },
      { id: 'gen', label: 'Generate menu', html: chrome(pt(sched('gen'), 'Gantt and its toolbar', 'Generate menu, Regenerate, generator counts'), [flow(sn('<b>Generate ▾</b>: one menu reaches every Intelligent Scheduling window: wizard, BoQ, methodology, zones, scope sets, library.'), sn('<b>Regenerate</b> is on only when the open version came from a template; it opens the diff (IS09).'))]) },
      { id: 'col', label: 'Colour by methodology', html: chrome(pt(sched('col'), 'Gantt bars, colours for critical and progress', 'colour by methodology item or zone; generated / manual marker'), [flow(sn('<b>Colour: methodology</b>: each bar takes its methodology item\'s colour; <b>Colour: zone</b> colours by zone item; legend under the chart.'), sn('<b>Status bar</b>: tasks, leaf tasks, relations, max level, generated vs manual, relinks.'), sn('<b>Logic</b> and <b>Line of balance</b> switch the view in place (IS11).'))]) },
      { id: 'menu', label: 'Context menu', html: chrome(pt(sched('menu'), 'context menu with Activity properties and find', 'select leaf tasks, select the scope of tasks, explain a link'), [flow(sn('<b>Select leaf tasks</b> under the selection, for bulk edits (custom fields, duration update).'), sn('<b>Select scope of these tasks</b>: shows the BoQ rows behind them.'), sn('<b>Explain this link</b>: which rule made it (methodology, zone, constructive, relink).'))]) },
    ],
    side: { must: ['Generate menu reaching every generator window', 'Regenerate only on a generated version', 'Generated / manual marker per task', 'Colour by methodology item or zone, with legend', 'Status bar: tasks, leaf, relations, max level, generated vs manual, relinks', 'Gantt / Logic / Line of balance switch', 'Select parent, leaf, scope; explain link'],
      motion: [['Colour switch', 'bars recolour at once'], ['Reduce Motion', 'same']],
      stories: [['SOLIS-060', 'built', 'Gantt with cost, critical path, relations', 'Schedule tab Gantt'], ['SOLIS-063', 'partial', 'Status bar counts', 'status bar with DUR, BAC, finish', 'tasks, leaf, relations, max level, generated vs manual'], ['SOLIS-061', 'partial', 'Logic view with link origin', 'Logic view', 'origin of each generated link'], ['SOLIS-012', 'partial', 'Task cost column', 'cost columns', 'activity costs under a task']],
      where: '<span><b>Screen:</b> Schedule tab, existing Gantt.</span><span><b>Code:</b> Gantt toolbar, status bar; counts from gen_key on activities.</span><span><b>Covers:</b> V16, V18, V23, V24, B001 to B004, B012, B013, B016 to B021, B028, B043.</span>' } });

  // ---------------------------------------------------------------- IS03 Methodology editor
  const relPanel = (i) => { const [a, b, t, lag, cc, off] = LINKS[i];
    return `<h5>RELATION</h5>${fl('Predecessor', nm(a), 1)}${fl('Successor', nm(b), 1)}<div class="fl">Type ${seg(['FS', 'SS', 'FF', 'SF'], t)}</div><div class="g2">${fl('Lag', lag || '0 h')}${fl('Unit', 'working h', 1)}</div>${ck('Copy to children', cc)}${note('Repeat this link inside every zone path.')}${ck('Constructive', !!off)}${off ? fl('Constructive offset', (off > 0 ? '+' : '') + off) + note(off > 0 ? 'The successor on the next level waits for this item on the level below.' : 'The successor on this level waits for this item on the level above.') + note('Needs a constructive zone set (Levels).') : ''}`; };
  const methWin = (v) => W({ title: 'Methodology editor', sub: '· Concrete frame · 2 levels', h: 560,
    cmd: `${bt('New methodology')}${bt('Duplicate')}<span class="sep"></span>${bt('New item ▾')}${bt('New relation')}${bt('Delete')}<span class="sep"></span>${seg(['Select', 'Link'], 'Select')}${bt('Fit')}${bt('Auto arrange')}${bt('−')}${bt('+')}`,
    left: hh('METHODOLOGIES') + it('Concrete frame', 6, true) + it('Road pavement', 5) + it('Site setup (no scope)', 4) + hh('LEVEL 1 GROUPS') + it('Concrete works', 5) + it('Masonry', 1),
    main: `${typeLeg}<div style="border:1px solid #E5E5E5;border-radius:8px;overflow:hidden;position:relative">${graph(v === 'cons' ? 3 : v === 'stairs' ? 5 : v === 'item' ? -1 : 2)}${v === 'new' ? `<div class="dlg" style="left:40px;top:14px"><div class="aw" style="width:500px"><div class="at"><b>New items from cost items</b><span class="sp"></span><i>✕</i></div><div class="mp">${fl('Cost items', 'Search code or name')}${tbl(['', 'Code', 'Cost item', 'Unit'], [[ck('', 1), 'FND', 'Pad foundations', 'm3'], [ck('', 1), 'COL', 'RC columns', 'm3'], [ck('', 1), 'BEA', 'RC beams', 'm3'], [ck('', 0), 'MSC', 'Site setup (no scope)', 'sum']], [40, 60, 240, 60])}<div class="fl">Make ${seg(['One item per cost item', 'One item for all'], 'One item per cost item')}</div>${fl('Level 1 group', 'Concrete works', 1)}</div><div class="af"><span class="sp"></span>${bt('Cancel')}${ok('Add 3 items')}</div></div></div>` : ''}</div>`,
    right: v === 'item' ? `<h5>ITEM</h5>${fl('Name', 'Slabs')}${fl('Level 1 group', 'Concrete works', 1)}${fl('Cost items', 'SLB · RC slabs')}${fl('Colour', '<span><i class="dot" style="background:#D97706"></i> amber</span>', 1)}${ck('No scope needed (cost item without quantities)', 0)}` : pt(relPanel(v === 'cons' ? 3 : v === 'stairs' ? 5 : 2), 'type, lag, copy to children and constructive offset in the generator input (test:gen)', 'a panel to set them', 'display:flex;flex-direction:column;gap:8px;padding-top:16px'),
    status: '<span>Items <b>6</b></span><span>Relations <b>6</b></span><span>Copy to children <b>4</b></span><span>Constructive <b>2</b></span>' });
  board({ file: 'IS03-methodology', code: 'IS03', tier: 'S3', name: 'Methodology editor: work items from cost items, typed relations, copy to children, constructive offset',
    ext: 'generator input methodology (analysis/gen/generate.js, test:gen); FS / SS / FF / SF link types of the schedule',
    lives: '<b>Schedule</b> ▸ Generate ▾ ▸ Methodology editor (new window, category Plan).',
    views: [
      { id: 'graph', label: 'Graph', html: chrome(nw(methWin('graph')), [flow(sn('<b>Left</b>: methodologies of this project and their level 1 groups. <b>Middle</b>: the graph; edge colour = type. <b>Right</b>: the selected relation.'), sn('<b>Link</b> mode: drag from one item to another to make an FS link; change type and lag on the right.'), sn('<b>Auto arrange</b> lays items left to right by order; <b>Fit</b> scales to the window.'))]) },
      { id: 'new', label: 'From cost items', html: chrome(nw(methWin('new')), [flow(sn('<b>New item ▾ ▸ From cost items</b>: pick cost items of the BoQ; one item each or one combined item.'), sn('Cost items without quantities (site setup) can be items too; the wizard option makes their tasks (IS07).'))]) },
      { id: 'cons', label: 'Constructive +1', html: chrome(nw(methWin('cons')), [flow(sn('<b>Slabs → Columns, constructive +1</b>: Columns on Level n+1 wait for Slabs on Level n (acceptance test 2).'), sn('Dashed edge = constructive. The Levels zone set must be marked constructive (IS04).'))]) },
      { id: 'stairs', label: 'Stairs −1', html: chrome(nw(methWin('stairs')), [flow(sn('<b>Slabs → Stairs, constructive −1</b>: Stairs on Level n wait for the slab of Level n+1 (acceptance test 3).'))]) },
      { id: 'item', label: 'Item', html: chrome(nw(methWin('item')), [flow(sn('<b>Select an item</b>: name, level 1 group, cost items, colour (used by the Gantt colour and the line of balance), no-scope flag.'))]) },
    ],
    side: { must: ['List of methodologies and level 1 groups', 'Graph with items and typed, coloured relations', 'New items from cost items, one each or merged', 'Relation: type, lag hours or % of duration, copy to children, constructive and offset', 'Select / link modes, fit, auto arrange, zoom, duplicate', 'Item: group, cost items, colour, no-scope', 'Keyboard: arrows move between items, Delete removes'],
      motion: [['Auto arrange', 'items slide to place, 200 ms'], ['Reduce Motion', 'items jump to place']],
      stories: [['SOLIS-020', 'partial', 'Methodology editor, two levels, items from cost codes', 'generator input (test:gen)', 'the editor window'], ['SOLIS-021', 'partial', 'Typed template relations with lag', 'generator links', 'editor'], ['SOLIS-022', 'partial', 'Copy to children', 'generator', 'editor'], ['SOLIS-023', 'partial', 'Constructive offset + or −', 'generator (acceptance 2, 3)', 'editor'], ['SOLIS-024', 'new', 'Canvas tools: new, select, zoom, fit, arrange, duplicate'], ['SOLIS-011', 'partial', 'No-scope cost items as items', 'generator allowEmpty', 'editor flag']],
      where: '<span><b>Screen:</b> new window Methodology editor.</span><span><b>Data:</b> api.setExt (methodologies), read by the wizard.</span><span><b>Covers:</b> V01, V02, V10 to V12, V21, V34, B010.</span>' } });

  // ---------------------------------------------------------------- IS04 Zone editor
  const zoneGraph = (pct) => { let g = `<defs>${mk('zFS', T.FS)}</defs>`; const xs = [20, 300];
    ['Building 01', 'Building 02'].forEach((b, i) => { g += `<rect x="${xs[i]}" y="20" width="200" height="34" rx="7" fill="#fff" stroke="#A3A3A3"/>` + tx(xs[i] + 12, 42, b, { b: 1, c: '#171717', fs: 12 }); });
    g += `<path d="M220 37 L 300 37" stroke="${T.FS}" stroke-width="${pct ? 3 : 1.6}" marker-end="url(#zFS)"/>` + tx(260, 30, pct ? 'FS +30 % DUR ↧' : 'FS ↧', { a: 'middle', fs: 10.5, c: T.FS, b: pct });
    g += tx(560, 70, 'Levels (constructive)', { fs: 10.5, c: '#737373', b: 1 });
    LV.forEach((l, i) => { const y = 260 - i * 34; g += `<rect x="560" y="${y}" width="150" height="26" rx="6" fill="#fff" stroke="#A3A3A3"/>` + tx(572, y + 17, l, { fs: 11.5, c: '#171717' }); if (i) g += `<path d="M635 ${y + 34} L 635 ${y + 28}" stroke="${T.FS}" marker-end="url(#zFS)"/>`; });
    return svg(740, 300, 'Zone sets Buildings and Levels with relations', g); };
  const zoneWin = (v) => W({ title: 'Zone editor', sub: '· 4 zone sets', h: 560,
    cmd: `${bt('New zone set')}${bt('New item ▾')}${bt('Create relations')}${bt('New relation')}${bt('Delete')}<span class="sep"></span>${bt('Fit')}${bt('Auto arrange')}`,
    left: hh('ZONE SETS') + it('Buildings', 2, v === 'pct') + it('Levels', 6, v !== 'pct') + it('Phases', 3) + it('Section (from BoQ)', 5) + hh('ITEMS · LEVELS') + LV.slice(0, 4).map((l, i) => it(l, '', v === 'ref' && i === 1, 1)).join(''),
    main: `<div style="border:1px solid #E5E5E5;border-radius:8px;position:relative">${zoneGraph(v === 'pct')}${v === 'ref' ? `<div class="dlg" style="left:60px;top:20px"><div class="aw" style="width:480px"><div class="at"><b>Zone item: Level 2</b><span class="sp"></span><i>✕</i></div><div class="mp"><div class="fl">Item is ${seg(['Tag value', 'Range', 'Scope set'], 'Tag value')}</div><div class="g2">${fl('Tag', 'Level', 1)}${fl('Value', 'L02', 1)}</div>${note('Matches <b>84</b> scope items in both buildings. Range = chainage from / to (roads); Scope set = a rule set (IS05).')}${ck('Automatic: new tag values become new items', 1)}</div><div class="af"><span class="sp"></span>${bt('Cancel')}${ok('OK')}</div></div></div>` : ''}</div>`,
    right: v === 'pct' ? pt(`<h5>RELATION</h5>${fl('From', 'Building 01', 1)}${fl('To', 'Building 02', 1)}<div class="fl">Type ${seg(['FS', 'SS', 'FF', 'SF'], 'FS')}</div><div class="g2">${fl('Lag', '30')}${fl('Unit', '% of duration', 1)}</div>${note('Each Building 02 task starts once 30 % of the matching Building 01 task\'s duration has passed after it finishes; recomputed when durations change.')}${ck('Copy to children', 1)}`, '% DUR lag and copy to children in the generator', 'a panel to set them', 'display:flex;flex-direction:column;gap:8px;padding-top:16px') : `<h5>ZONE SET</h5>${fl('Name', 'Levels')}${fl('Items', '6, in this order')}${ck('Constructive (vertical order for constructive relations)', 1)}${note('Constructive offsets count items of this set in its order: +1 = the next item.')}${fl('Made from', 'Scope tag "Level"', 1)}`,
    status: '<span>Zone sets <b>4</b></span><span>Items <b>16</b></span><span>Relations <b>9</b></span><span>Scope items without a zone <b>0</b></span>' });
  board({ file: 'IS04-zones', code: 'IS04', tier: 'S3', name: 'Zone editor: zone sets, items that reference scope, relations with % DUR lag, constructive sets',
    ext: 'Recipes (F185) Zones tab placeholder; zone sets from BoQ columns (F186, IS02); generator zone links (test:gen)',
    lives: '<b>Schedule</b> ▸ Generate ▾ ▸ Zone editor (new window). Zone sets made in BoQ to zones appear here.',
    views: [
      { id: 'before', label: 'Before', html: shot('b-f185-zones-light', 'Recipes Zones tab today', 'Today: only the Recipes window Zones tab types a placeholder model (levels and sections) by hand. Zone sets made by BoQ to zones (S2) are stored but cannot be edited, and zone items cannot reference a range or a rule set.') },
      { id: 'cons', label: 'Constructive set', html: chrome(nw(zoneWin('cons')), [flow(sn('<b>Left</b>: zone sets and the items of the selected set. <b>Middle</b>: items and relations. <b>Right</b>: the zone set.'), sn('<b>Constructive</b> on Levels: the generator reads the level order for constructive offsets.'), sn('<b>Create relations</b>: FS chain in item order; single links then editable.'))]) },
      { id: 'ref', label: 'Item reference', html: chrome(nw(zoneWin('ref')), [flow(sn('<b>Zone item</b> references a tag value, a chainage range or a scope set; the match count updates at once.'), sn('<b>Automatic</b>: new values of the tag become new items on the next update (dynamic rule).'))]) },
      { id: 'pct', label: '% DUR lag', html: chrome(nw(zoneWin('pct')), [flow(sn('<b>Building 01 → Building 02</b>, FS, lag 30 % of duration, copied to children (acceptance test 4).'))]) },
    ],
    side: { must: ['Zone sets list with ordered items', 'Item references: tag value, range from / to, scope set; match count', 'Create relations FS chain; single relations editable', 'Relation lag in hours or % of duration', 'Constructive flag on a set', 'Automatic items for new tag values', 'Count of scope items without a zone'],
      motion: [['Create relations', 'arrows draw in order'], ['Reduce Motion', 'arrows appear at once']],
      stories: [['SOLIS-030', 'partial', 'Zone sets, items = scope set, tag value or range', 'zone sets from a BoQ column (F186)', 'editor, range and scope-set items'], ['SOLIS-031', 'partial', 'Create relations, editable after', 'F186 makes and removes the chain', 'single links editable'], ['SOLIS-032', 'partial', 'Zone relations with % DUR lag', 'generator', 'editor'], ['SOLIS-033', 'partial', 'Constructive zone set', 'generator', 'editor']],
      where: '<span><b>Screen:</b> new window Zone editor.</span><span><b>Covers:</b> V03, V11, V13, V14, V17, V29, B011; Q2 (road: tag or range).</span>' } });

  // ---------------------------------------------------------------- IS05 Scope sets and location check
  const scopeWin = (v) => W({ title: 'Scope sets', sub: '· rules over scope tags and properties', h: 520,
    cmd: `${bt('New set')}${bt('New from tag values ▾')}${bt('Delete')}<span class="sep"></span>${seg(['Sets', 'Location check'], v === 'chk' ? 'Location check' : 'Sets')}`,
    left: hh('SETS') + it('Slabs above L3', 36, v !== 'chk') + it('Level 1 (both buildings)', 84) + it('Level 2 (both buildings)', 84) + it('Facade', 22) + it('Section Km 0+000', 5),
    main: v === 'chk' ? pt(`${kp4([['Scope items', '1,012'], ['No location', 3], ['Conflicting', 2], ['Fine', '1,007']])}${tbl(['Row', 'Code', 'Description', 'Problem', 'Suggested fix'], [['R118', 'WAL', 'Curtain wall panel', 'no Level', 'Level 3 (row above)'], ['R241', 'COL', 'RC column C14', 'Level L02 and L03', 'keep L02 (first value)'], ['R507', 'SUB', 'Granular subbase', 'chainage 0+180 to 0+260 crosses two sections', 'split 20 / 60'], ['R612', 'EXC', 'Excavation', 'no Section', 'none']], [60, 60, 170, 260, 190])}<div class="acts">${ok('Apply 3 fixes')}${bt('Open in BoQ to zones')}</div>`, 'F186 lists rows whose quantity is not a number', 'location check and fixes')
      : `<div style="font-weight:600;font-size:13px">Slabs above L3</div><div class="fl">Match ${seg(['All of', 'Any of'], 'All of')}</div>${tbl(['', 'Field', 'Condition', 'Value'], [['', 'Cost item', 'is', 'SLB'], ['and', 'Level', 'is after', 'L03'], ['not', 'Description', 'contains', 'temporary']], [50, 200, 160, 200])}<div class="acts">${bt('+ Condition')}${bt('+ Group')}</div>${kp4([['Matches', 36], ['Quantity', '1,440 m3'], ['Cost', '£ 201,600'], ['Re-evaluated', 'each BoQ open']])}`,
    status: '<span>Sets <b>5</b></span><span>Scope items <b>1,012</b></span>' });
  board({ file: 'IS05-scope-sets', code: 'IS05', tier: 'S3', name: 'Scope sets by rule and the location check',
    ext: 'scope items from the BoQ (F186); filter rules of the Gantt Filters (and / or)',
    lives: '<b>Schedule</b> ▸ Generate ▾ ▸ Scope sets (new window); a zone item can point at a set (IS04).',
    views: [
      { id: 'sets', label: 'Rule set', html: chrome(nw(scopeWin('sets')), [flow(sn('<b>Rule</b>: all of / any of, with and, or, not, over cost item, tags and description; matches, quantity and cost update as you type.'), sn('<b>New from tag values</b>: one set per value of a tag (Level 1, Level 2 …), across buildings.'))]) },
      { id: 'chk', label: 'Location check', html: chrome(nw(scopeWin('chk')), [flow(sn('<b>Location check</b>: scope items with no location or two locations, with a suggested fix; a road range that crosses a section is split by length.'), sn('<b>Apply fixes</b>: one undo step; a row with no fix stays listed.'))]) },
    ],
    side: { must: ['Rule builder: all / any, and / or / not, field, condition, value', 'Matches, quantity, cost live', 'Sets re-evaluated on every BoQ open', 'One set per tag value', 'Location check with suggested fixes, one undo step'],
      motion: [['Count', 'numbers update in place'], ['Reduce Motion', 'same']],
      stories: [['SOLIS-004', 'new', 'Scope sets by rule, re-evaluated on import'], ['SOLIS-005', 'partial', 'Location check with fix', 'F186 lists rows with errors', 'no / conflicting location, fixes'], ['SOLIS-003', 'partial', 'IFC elements as scope (S6)', 'ALICE ifcElements Level and Volume', 'cost-item formula, IFC as a scope source']],
      where: '<span><b>Screen:</b> new window Scope sets.</span><span><b>Covers:</b> V04, V13, V29, B040, B041.</span>' } });

  // ---------------------------------------------------------------- IS06 Schedule settings
  const setWin = W({ title: 'Scheduling options', sub: '· Solvarium day grid', h: 520,
    cmd: seg(['General', 'Reserves', 'Semantics profile', 'Resource-constrained', 'P6 options', 'Generator'], 'Generator'),
    main: `<div class="g3">${fl('Default task duration', '40 working hours (5 d)')}${fl('Lag calendar', 'Successor calendar', 1)}${fl('Constraint priority', 'As soon as possible', 1)}${fl('First day of week', 'Monday', 1)}${fl('Project start', '15/07/2024')}${fl('Name joiner', '" – " (item – zone)')}</div><div class="g2">${fl('Hours to days (day engines)', 'Round up, minimum 1 day', 1)}${fl('Spider engine', 'Minutes, exact')}</div><div class="fl">Colour bars by ${seg(['Critical', 'Methodology item', 'Zone item'], 'Methodology item')}</div>${tbl(['Hours', 'Day engines', 'Spider'], [['40 h', '5 d', '40 h'], ['6 h', '1 d', '6 h'], ['12 h', '2 d', '12 h'], ['30 % of a 40 h task', '2 d', '12 h']], [200, 200, 200])}`,
    foot: `<span>Generator defaults are saved with this version.</span><span class="sp"></span>${bt('Reset to defaults')}${bt('Cancel')}${ok('Apply')}` });
  board({ file: 'IS06-settings', code: 'IS06', tier: 'S3', name: 'Scheduling options: Generator defaults (duration, lag calendar, rounding, colours)',
    ext: 'Scheduling options window (F19) General / Reserves / Semantics / Resource-constrained / P6 tabs; Calendars (F03)',
    lives: 'Scheduling options gains a <b>Generator</b> tab; the wizard reads it (IS07).',
    views: [
      { id: 'before', label: 'Before', html: shot('b-f19', 'Scheduling options today', 'Today: Scheduling options holds CPM commands, scope, direction, durations and P6 options. There is no default duration for generated tasks, no lag calendar for generated links, no rounding rule shown and no colour by methodology or zone.') },
      { id: 'gen', label: 'Generator tab', html: chrome(pt(setWin, 'Scheduling options tabs, calendars, data date', 'Generator tab: default duration, lag calendar, constraint priority, name joiner, rounding, colours'), [flow(sn('<b>Default task duration</b>: 40 working hours; day engines show 5 d (round up, minimum 1 day).'), sn('<b>Rounding table</b>: what the day engines and Spider get from the same hours.'), sn('<b>Apply</b> saves with this version; Reset restores 40 h.'))]) },
    ],
    side: { must: ['Default duration in working hours with day-engine value', 'Lag calendar: predecessor, successor, 24 h', 'Constraint priority, first day of week, start', 'Name joiner', 'Rounding rule and table', 'Colour by critical / methodology / zone'],
      motion: [['Tab change', 'instant'], ['Reduce Motion', 'same']],
      stories: [['SOLIS-050', 'partial', 'Settings for the generator', 'Scheduling options and calendars', 'default duration, lag calendar, constraint priority'], ['SOLIS-042', 'partial', 'Default duration and naming', 'generator', 'settings']],
      where: '<span><b>Screen:</b> Scheduling options (F19), new tab.</span><span><b>Covers:</b> V06, B022, B024, B025; B8.4a.</span>' } });

  // ---------------------------------------------------------------- IS07 Creation template and wizard
  const RULES = [['L1', 'Zone set', 'Buildings'], ['L2', 'Zone set', 'Levels'], ['L3', 'Methodology level 1', 'Concrete frame groups'], ['L4', 'Methodology items', 'Concrete frame']];
  const tree = '<b>Tree this gives</b><br>Building 01<br>&nbsp;&nbsp;Level 1<br>&nbsp;&nbsp;&nbsp;&nbsp;Concrete works<br>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Foundations – Level 1<br>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Columns – Level 1 …<br>&nbsp;&nbsp;&nbsp;&nbsp;Masonry<br>&nbsp;&nbsp;Level 2 …<br>Building 02 …';
  const wiz = (v) => W({ title: 'Generate from template', sub: '· Building frame', h: 580,
    main: `${steps(['Input', 'Levels', 'Options', 'Preview'], v === 'in' ? 0 : v === 'opt' ? 2 : 1)}${v === 'in' ? `<div class="g2">${fl('Scope', 'BoQ "Frame BoQ.xlsx" · 1,012 items', 1)}${fl('Cost version', 'Tender (default)', 1)}${fl('Template', 'Frame by level', 1)}${fl('Write into', 'New version "Generated 1"', 1)}</div><div class="alert" style="background:#F5F5F5;border-color:#E5E5E5"><b style="color:#171717">How it works</b><span>Tasks = methodology items × zone paths, only where scope exists. Links come from the methodology and the zone sets; a missing item is bridged (relink).</span></div>`
      : v === 'opt' ? pt(`${ck('Create tasks for cost items without scope (site setup, admin)', 1)}${ck('Dynamic rules: new zone items or cost items make new tasks on Regenerate', 1)}${ck('Run CPM after writing', 1)}<div class="g2">${fl('Default duration', '40 working hours')}${fl('Removed scope with progress', 'Keep and flag', 1)}</div>`, 'allowEmpty and default duration in the generator', 'the options screen')
      : `<div style="display:flex;gap:12px"><div style="flex:1;display:flex;flex-direction:column;gap:6px">${RULES.map((r, i) => `<div class="rule${v === 'add' && i === 3 ? ' on' : ''}"><span class="lv">${r[0]}</span><b>${r[2]}</b><span style="color:#737373">${r[1]}</span><span style="margin-left:auto;color:#737373">↑ ↓ ✕</span></div>`).join('')}<div class="acts">${bt('New rule ▾')}${bt('Up')}${bt('Down')}${bt('Template ▾')}</div>${v === 'add' ? `<div class="menu" style="position:static;width:260px"><div>Zone set</div><div>Methodology level 1</div><div class="on">Methodology items</div><div>Cost classification level</div></div>` : ''}</div><div style="width:330px;border:1px solid #E5E5E5;border-radius:8px;padding:10px;font-size:12px;line-height:20px">${tree}</div></div>`}`,
    foot: `${bt('Save template')}<span class="sp"></span>${bt('Cancel')}${bt('Back')}${ok(v === 'opt' ? 'Preview' : 'Next')}` });
  board({ file: 'IS07-template-wizard', code: 'IS07', tier: 'S3', name: 'Creation template and wizard: input, ordered levels, options',
    ext: 'generator template.levels (test:gen); version write path of the importers',
    lives: '<b>Schedule</b> ▸ Generate ▾ ▸ Generate from template (new window, stepper).',
    views: [
      { id: 'in', label: '1 Input', html: chrome(nw(wiz('in')), [flow(sn('<b>Input</b>: scope (BoQ saved by IS02), cost version, template, target version.'), sn('A short "how it works" strip states the rule in two lines.'))]) },
      { id: 'lv', label: '2 Levels', html: chrome(nw(wiz('lv')), [flow(sn('<b>Rule order = WBS levels</b>: Buildings, Levels, methodology groups, items. Up / Down reorders; the tree on the right follows.'), sn('<b>Template ▾</b>: load, save as, duplicate.'))]) },
      { id: 'add', label: 'New rule', html: chrome(nw(wiz('add')), [flow(sn('<b>New rule ▾</b>: zone set, methodology level 1, methodology items, cost classification level.'))]) },
      { id: 'opt', label: '3 Options', html: chrome(nw(wiz('opt')), [flow(sn('<b>Options</b>: tasks for no-scope cost items, dynamic rules, CPM after writing, default duration, what happens to removed scope with progress.'))]) },
    ],
    side: { must: ['Stepper: Input, Levels, Options, Preview', 'Ordered rule list with Up / Down, tree preview', 'Rule types: zone set, methodology level 1, items, classification level', 'Save / load template', 'No-scope option, dynamic rules, CPM after write', 'Back keeps choices; Escape asks before closing'],
      motion: [['Step change', 'content slides 120 ms'], ['Reduce Motion', 'instant']],
      stories: [['SOLIS-040', 'partial', 'Creation template, ordered rules', 'generator template.levels', 'wizard screen'], ['SOLIS-043', 'partial', 'Tasks for cost items without scope', 'generator', 'option'], ['SOLIS-044', 'new', 'Preview counts, new version, save template'], ['SOLIS-042', 'partial', 'Default duration and names', 'generator', 'settings']],
      where: '<span><b>Screen:</b> new window Generate from template.</span><span><b>Covers:</b> V07, V15, V22, V34, B008, B009; W1.</span>' } });

  // ---------------------------------------------------------------- IS08 Preview and cycle report
  const prev = (v) => W({ title: 'Generate from template', sub: '· Building frame', h: 580,
    main: `${steps(['Input', 'Levels', 'Options', 'Preview'], 3)}${kp4([['Tasks', 151], ['Leaf tasks', 102], ['Relations', 207], ['Empty paths skipped', 18]])}${kp4([['Relinks', 6], ['Max level', 4], ['Duplicates dropped', 11], ['Cycles', v === 'cyc' ? 1 : 0]])}${v === 'cyc' ? `<div class="alert" role="alert"><b>1 cycle: nothing is written until it is fixed or a link is removed</b><span>Slabs – L2 → Columns – L3 → Beams – L3 → Slabs – L2</span><span>Made by: constructive +1 (Slabs → Columns), methodology FS (Columns → Beams), methodology FF −2 d set by hand (Beams → Slabs).</span></div><div class="acts">${bt('Open the link in the methodology')}${bt('Remove Beams – L3 → Slabs – L2 and continue')}</div>` : tbl(['Task', 'Zone path', 'Qty', 'Cost', 'Links in', 'Origin'], [['Foundations – Level 1', 'Building 01 / Level 1', '120 m3', '£ 16,800', 0, '—'], ['Columns – Level 1', 'Building 01 / Level 1', '40 m3', '£ 7,200', 1, 'methodology FS'], ['Columns – Level 2', 'Building 01 / Level 2', '38 m3', '£ 6,840', 2, 'constructive +1'], ['Walls – Level 4', 'Building 02 / Level 4', '0', '—', '', 'skipped: no scope'], ['Slabs – Level 5', 'Building 02 / Level 5', '62 m3', '£ 8,680', 2, 'relink (Beams missing)']], [190, 190, 80, 90, 70, 200])}`,
    foot: `<span>${v === 'cyc' ? 'Fix the cycle to write.' : 'Writes version "Generated 1" in one undo step, then one full CPM.'}</span><span class="sp"></span>${bt('Back')}${b2('Generate', true, v === 'cyc')}` });
  board({ file: 'IS08-preview', code: 'IS08', tier: 'S3', name: 'Preview and cycle report before anything is written',
    ext: 'generate() counts, relink and duplicate drop, cycle report with rules (analysis/gen, test:gen)',
    lives: 'Step 4 of the wizard (IS07).',
    views: [
      { id: 'ok', label: 'Preview', html: chrome(nw(prev('ok')), [flow(sn('<b>Counts first</b>: tasks, leaf tasks, relations, empty paths skipped, relinks, duplicates dropped, cycles.'), sn('<b>Sample rows</b> with zone path, qty, cost and the origin of their links (methodology, constructive, relink).'), sn('<b>Generate</b>: new version, one undo step, one CPM. 5,000 leaves in under 30 s.'))]) },
      { id: 'cyc', label: 'Cycle', html: chrome(nw(prev('cyc')), [flow(sn('<b>Cycle</b>: listed with every rule that made a link in it; Generate stays off.'), sn('Fix in the methodology, or remove one named link and continue.'))]) },
    ],
    side: { must: ['Counts: tasks, leaf, relations, skipped, relinks, max level, duplicates, cycles', 'Sample rows with origin of links', 'Cycle shown with its rules; write blocked', 'Generate writes a new version, one undo step, then CPM', 'Progress for large runs'],
      motion: [['Counting', 'numbers roll once'], ['Reduce Motion', 'numbers appear']],
      stories: [['SOLIS-041', 'built', 'Leaves only where scope exists; relink', 'test:gen'], ['SOLIS-044', 'new', 'Preview counts and write a version'], ['SOLIS-045', 'built', 'gen_key on every row', 'test:gen']],
      where: '<span><b>Screen:</b> wizard step 4.</span><span><b>Covers:</b> V08, V30; B8.1, B8.2, B9; AT1 to AT3, AT7.</span>' } });

  // ---------------------------------------------------------------- IS09 Regeneration diff
  const diff = (v) => W({ title: 'Regenerate', sub: '· Generated 1 → Generated 2 · BoQ rev 2', h: 560,
    main: `${kp4([['Added', 2], ['Removed', 10], ['Changed', 14], ['Kept as is', 125]])}<div class="fl">Show ${seg(['All changes', 'Added', 'Removed', 'Changed', 'Kept manual'], 'All changes')}</div>${tbl(['', 'Task', 'What changes', 'Why'], [['<span class="pill bad">−</span>', '<span class="del">Walls – Level 6 (B02)</span>', 'removed', '10 BoQ rows gone'], ['<span class="pill warn">!</span>', 'Walls – Level 5 (B02)', 'kept, flagged "scope removed"', 'progress 40 %'], ['<span class="pill ok">+</span>', '<span class="add">Parapet – Level 6 (B01)</span>', 'added', 'new cost item'], ['<span class="pill">~</span>', '<span class="chg">Slabs – Level 3 (B01)</span>', 'qty 62 → 70 m3, cost £ 8,680 → £ 9,800', 'BoQ change'], ['<span class="pill">~</span>', '<span class="chg">Columns – Level 2 (B02)</span>', v === 'pct' ? 'lag 12 h → 15 h (30 % of 50 h)' : 'duration kept 7 d (manual)', v === 'pct' ? 'predecessor duration changed' : 'manual override'], ['<span class="pill ok">=</span>', 'Tower crane (manual) + SS link', 'never touched', 'manual task']], [40, 270, 320, 230])}`,
    foot: `${ck('Remove tasks of removed scope that have no progress', 1)}<span class="sp"></span>${bt('Export diff (xlsx)')}${bt('Cancel')}${ok('Accept and write Generated 2')}` });
  board({ file: 'IS09-regenerate', code: 'IS09', tier: 'S4', name: 'Regeneration diff: keep ids, progress and manual edits',
    ext: 'gen_key on every generated row (test:gen); Save version; ALICE recipeEdit.rebuild keeps progress by id',
    lives: 'Gantt ▸ <b>Regenerate</b> (IS01) on a generated version.',
    views: [
      { id: 'diff', label: 'Diff', html: chrome(nw(diff('diff')), [flow(sn('<b>Same gen_key</b>: id, progress and manual overrides kept; qty, cost and default duration updated.'), sn('<b>Removed scope</b>: started work kept and flagged; the rest removed (option).'), sn('<b>Manual</b> tasks and links never touched (acceptance test 5).'))]) },
      { id: 'pct', label: '% lag follows', html: chrome(nw(diff('pct')), [flow(sn('<b>% DUR lag</b> recomputed from the new predecessor duration (acceptance test 4).'))]) },
    ],
    side: { must: ['Counts: added, removed, changed, kept', 'Filter by kind', 'Each row says what and why', 'Started work never deleted, flagged', 'Manual tasks and links untouched', 'Accept writes a new version + CPM; Cancel changes nothing', 'Export diff'],
      motion: [['Filter', 'rows fade 120 ms'], ['Reduce Motion', 'instant']],
      stories: [['SOLIS-073', 'new', 'Update from new scope keeping manual edits'], ['SOLIS-045', 'built', 'Stable gen_key', 'test:gen']],
      where: '<span><b>Screen:</b> new window Regenerate.</span><span><b>Covers:</b> V42, B007; B8.3, B8.4c, B8.5; AT4, AT5; W2, W5; Q6.</span>' } });

  // ---------------------------------------------------------------- IS10 Task editor
  const PAGES = ['Data', 'Additional', 'Links', 'Resources', 'Scope and quantities', 'Activities', 'Generator', 'Cost components', 'User fields', 'Notes'];
  const taskWin = (v) => W({ title: 'Activity properties', sub: 'Slabs – Level 3 · Building 01', h: 560,
    left: hh('PAGES') + PAGES.map(p => it(p, '', p === { scope: 'Scope and quantities', act: 'Activities', gen: 'Generator' }[v])).join(''),
    main: v === 'act' ? `${tbl(['Activity', 'Qty', 'Unit', 'Daily output', 'Crew', 'Unit cost', 'Days'], [['Formwork', '420', 'm2', '60', '2', '£ 18 / m2', '3.5'], ['Rebar', '8.4', 't', '2', '1', '£ 950 / t', '4.2'], ['Pour', '70', 'm3', '35', '1', '£ 140 / m3', '2'], ['Pump (time-based)', '—', 'day', '—', '1', '£ 1,000 / working day', 'follows']], [150, 50, 50, 90, 50, 160, 60])}<div class="fl">Duration from activities ${seg(['Sum', 'Max', 'Off (manual)'], 'Max')}</div>${note('Max = 4.2 d, rounded up to 5 d. Time-based cost: 5 d × £ 1,000 = £ 5,000; it updates on every CPM.')}<div class="acts">${ok('Update duration of selected leaf tasks')}</div>`
      : v === 'gen' ? `<div class="g2">${fl('gen_key', 'SLB|B01|L03')}${fl('Template', 'Frame by level')}${fl('Methodology item', 'Slabs')}${fl('Zone path', 'Building 01 / Level 3')}</div>${tbl(['Link', 'Made by'], [['Beams – L3 → Slabs – L3, SS +8 h', 'methodology, copy to children'], ['Slabs – L3 → Columns – L4, FS', 'constructive +1'], ['Slabs – L3 → Stairs – L2, FS', 'constructive −1']], [360, 300])}${ck('Duration overridden by hand (kept on Regenerate)', 1)}${ck('Linked to scope set "Slabs L3" (24 items)', 1)}`
      : `${tbl(['Row', 'Code', 'Description', 'Qty', 'Unit', 'Unit rate'], [['R301', 'SLB', 'RC slab 250 mm, B01 L03', '62', 'm3', '£ 140'], ['R302', 'SLB', 'RC slab infill, B01 L03', '8', 'm3', '£ 140']], [60, 60, 280, 60, 60, 100])}${kp4([['Scope items', 2], ['Quantity', '70 m3'], ['Cost', '£ 9,800'], ['From', 'BoQ rev 2']])}`,
    foot: `<span>Edits stay in this dialog until Apply or OK.</span><span class="sp"></span>${bt('Help')}${bt('Cancel')}${bt('Apply')}${ok('OK')}` });
  board({ file: 'IS10-task-editor', code: 'IS10', tier: 'S7', name: 'Activity properties: scope, activities with daily output, generator origin',
    ext: 'Activity properties (F01): Data, Links, Resources, Cost components, User fields; ALICE rateDurations (volume / rate)',
    lives: 'Activity properties gains pages <b>Scope and quantities</b>, <b>Activities</b>, <b>Generator</b>.',
    views: [
      { id: 'before', label: 'Before', html: shot('b-f01', 'Activity properties today', 'Today: Activity properties has Data, Additional, Links, Resources, Resource production, Cost components, Materials, User fields, Switch / Trigger and more. A task cannot list the BoQ rows behind it, hold activities with daily output and crew, cost a crane per working day, or say which rule made its links.') },
      { id: 'scope', label: 'Scope', html: chrome(pt(taskWin('scope'), 'Activity properties pages', 'Scope and quantities page'), [flow(sn('<b>Scope and quantities</b>: the BoQ rows behind the task, qty and cost.'))]) },
      { id: 'act', label: 'Activities', html: chrome(pt(taskWin('act'), 'Resources, Resource production, Cost components', 'activity rows, daily output, Sum / Max, time-based cost'), [flow(sn('<b>Activities</b>: qty, unit, daily output, crew, unit cost; time-based cost follows duration.'), sn('<b>Sum / Max</b>: d = qty / daily output / crew, rounded up; Max is the default.'), sn('<b>Update duration</b> of the selected leaf tasks; duplicate the version first to compare.'))]) },
      { id: 'gen', label: 'Generator', html: chrome(pt(taskWin('gen'), 'Links page', 'gen_key, rules behind each link, override flag, scope link'), [flow(sn('<b>Generator</b>: gen_key, template, item, zone path, which rule made each link, manual override flag.'))]) },
    ],
    side: { must: ['Scope rows behind a task with qty and cost', 'Activities: qty, unit, daily output, crew, unit cost, time-based', 'Duration mode Sum / Max / manual, rounding shown', 'Update duration for selected leaf tasks', 'Generator page: gen_key, rules of links, override flag, scope link'],
      motion: [['Page change', 'instant'], ['Reduce Motion', 'same']],
      stories: [['SOLIS-052', 'partial', 'Activities under a task', 'Materials, resources', 'activity rows'], ['SOLIS-053', 'partial', 'Duration from daily output Sum / Max', 'ALICE rateDurations', 'modes'], ['SOLIS-051', 'built', 'Manual tasks with own duration and links', 'Add / Link']],
      where: '<span><b>Screen:</b> Activity properties (F01).</span><span><b>Covers:</b> V25, V33, B026, B027, B029, B038; B8.4; W3; Q4.</span>' } });

  // ---------------------------------------------------------------- IS11 Line of balance by zone
  const lob = () => { const w = 980, h = 330, L = 90, ys = (i) => h - 30 - i * ((h - 50) / 5); let g = '';
    LV.forEach((l, i) => { g += `<line x1="${L}" x2="${w}" y1="${ys(i)}" y2="${ys(i)}" stroke="#EFEFEF"/>` + tx(L - 8, ys(i) + 4, l, { a: 'end', fs: 11 }); });
    for (let k = 0; k < 14; k++) g += tx(L + k * 62, h - 8, 'W' + (k + 1), { fs: 10, c: '#737373' });
    ['COL', 'BEA', 'SLB', 'WAL'].forEach((m, j) => { const p = LV.map((_, i) => [L + 20 + j * 40 + i * 110, ys(i)]); g += `<path d="M${p.map(q => q.join(' ')).join(' L ')}" stroke="${MCOL[m]}" stroke-width="3" fill="none"/>` + p.map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="3.5" fill="${MCOL[m]}"/>`).join(''); });
    return svg(w, h, 'Line of balance: levels up, weeks across, one line per methodology item', g); };
  const lobWin = W({ title: 'SolvaTL · Time-location chart', sub: '· line of balance', h: 500,
    cmd: `${seg(['Time-location', 'Data', '2D zones', 'Library'], 'Time-location')}<span class="sep"></span>${fl('Axis', 'Zone set: Levels', 1)}${fl('Lines', 'Methodology item', 1)}${fl('Zone', 'Building 01', 1)}${bt('Balance lines')}`,
    main: `${lob()}<div class="leg">${['COL', 'BEA', 'SLB', 'WAL'].map(m => `<span><i class="dot" style="background:${MCOL[m]}"></i>${nm(m)}</span>`).join('')}<span>drag a point: shift the task (links respected); drag the end: change its duration</span></div>` });
  board({ file: 'IS11-lob', code: 'IS11', tier: 'S5', name: 'Line of balance with the zone set as the location axis',
    ext: 'SolvaTL time-location chart (F72, workspace/logic/lob.js, lobBalance.js): location fields, series by field, balance lines',
    lives: 'F72 gains axis source <b>Zone set</b> and series <b>Methodology item</b>; the Gantt view switch opens it (IS01).',
    views: [
      { id: 'before', label: 'Before', html: shot('b-f72', 'Time-location chart today', 'Today: SolvaTL draws time against the start and finish location an activity carries, with series by field and balance lines. A generated schedule has no location fields, so nothing is drawn; the zone set order is not an axis.') },
      { id: 'lob', label: 'By zone set', html: chrome(pt(lobWin, 'F72 chart, series by field, balance lines, drag', 'axis from a zone set, one line per methodology item'), [flow(sn('<b>Axis: zone set</b>: zone items in set order (Level 1 at the bottom). <b>Lines</b>: one per methodology item.'), sn('<b>Drag</b> a point to shift a task; links and the CPM apply; Undo restores.'), sn('<b>Zone</b> picker: one building or all buildings side by side.'))]) },
    ],
    side: { must: ['Axis from a zone set in order', 'One line per methodology item, its colour', 'Filter by building / zone path', 'Drag to shift, drag end to stretch, undoable', 'Balance lines kept'],
      motion: [['Drag', 'line follows pointer'], ['Reduce Motion', 'line jumps on drop']],
      stories: [['SOLIS-062', 'partial', 'Line of balance by zone', 'F72 time-location chart', 'zone-set axis, methodology lines']],
      where: '<span><b>Screen:</b> F72 (a mode, not a new view; Q7).</span><span><b>Covers:</b> V19, V23, V31, B014.</span>' } });

  // ---------------------------------------------------------------- IS12 Look-ahead
  const sp = (n) => '&nbsp;'.repeat(n);
  const laWin = W({ title: 'Look-ahead', sub: '· 4 weeks from the data date', h: 520,
    cmd: `${fl('', '04/11/2026 – 01/12/2026', 1)}${seg(['2 weeks', '4 weeks', '6 weeks', 'Month'], '4 weeks')}<span class="sep"></span>Group by ${chip('Month', 1)}${chip('Subcontractor', 1)}${chip('Building', 1)}${chip('Level', 1)}${chip('+')}`,
    main: tbl(['Group / task', 'Start', 'Finish', 'Qty in period', 'Cost in period'], [['<b>November 2026</b>', '', '', '', '<b>£ 214,300</b>'], [sp(3) + '<b>Concrete Co</b>', '', '', '', '£ 162,000'], [sp(6) + 'Building 01 / Level 3', '', '', '', ''], [sp(9) + 'Slabs – Level 3', '06/11', '12/11', '70 m3', '£ 9,800'], [sp(9) + 'Columns – Level 4', '13/11', '19/11', '30 of 38 m3 (pro-rated)', '£ 5,400'], [sp(3) + '<b>Masonry Ltd</b>', '', '', '', '£ 52,300'], [sp(6) + 'Building 01 / Level 1', '', '', '', ''], [sp(9) + 'Walls – Level 1', '04/11', '15/11', '310 m2', '£ 18,600']], [360, 80, 80, 220, 150]),
    foot: `<span>Tasks overlapping the period; quantities pro-rated by overlap.</span><span class="sp"></span>${bt('Save as filters')}${bt('Export xlsx')}${ok('Share')}` });
  board({ file: 'IS12-lookahead', code: 'IS12', tier: 'S5', name: 'Look-ahead for a period, grouped by any fields',
    ext: 'analysis/lookahead (period selection), Skedy next-month look-ahead preset',
    lives: '<b>Schedule</b> ribbon ▸ Look-ahead (new window); the Skedy preset opens it.',
    views: [{ id: 'la', label: 'Grouped', html: chrome(pt(laWin, 'look-ahead period selection and Skedy preset', 'group by any fields, pro-rated qty, saved filters, xlsx'), [flow(sn('<b>Period</b>: date range or a preset from the data date.'), sn('<b>Group by</b> chips in order: Month, Subcontractor, Building, Level; drag to reorder.'), sn('<b>Save as filters</b>, one per group; <b>Export xlsx</b> as shown.'))]) }],
    side: { must: ['Date range and presets', 'Group by ordered field chips', 'Qty and cost pro-rated by overlap', 'Save groups as filters', 'Export xlsx'],
      motion: [['Regroup', 'rows reorder 150 ms'], ['Reduce Motion', 'instant']],
      stories: [['SOLIS-071', 'partial', 'Look-ahead grouped by fields', 'analysis/lookahead, Skedy preset', 'grouping, pro-rating, filters, xlsx']],
      where: '<span><b>Screen:</b> new window Look-ahead.</span><span><b>Covers:</b> V37, V38, B034; B8.6; W4; Q8.</span>' } });

  // ---------------------------------------------------------------- IS13 Range levelling
  const lvWin = W({ title: 'Resource-constrained scheduling options', sub: '· level a range', h: 500,
    main: `<div class="g2">${fl('Range', '04/11/2026 – 31/01/2027', 1)}<div class="fl">Mode ${seg(['Delay (today)', 'Stretch'], 'Stretch')}</div></div>${tbl(['', 'Resource', 'Max available', 'Peak now'], [[ck('', 1), 'Carpenters', '8', '<b style="color:#B91C1C">12</b>'], [ck('', 1), 'Concrete crew', '2', '3'], [ck('', 0), 'Tower crane', '1', '1']], [40, 300, 150, 150])}<div class="fl">Affected tasks ${seg(['All', 'Selected (24)', 'Filter'], 'Selected (24)')}</div>${note('Tasks outside the range or the subset are frozen. Stretch lengthens a task and lowers its rate so total work stays the same.')}`,
    foot: `<span>One undo step; histogram before and after.</span><span class="sp"></span>${bt('Cancel')}${ok('Level range')}` });
  board({ file: 'IS13-level-range', code: 'IS13', tier: 'S7', name: 'Levelling on a range, a resource subset and a task subset, delay or stretch',
    ext: 'Resource-constrained scheduling options (F18), Level now, Levelling results (F44)',
    lives: 'F18 gains <b>Range</b>, resource and task subsets and mode; Level now ▾ ▸ Level a range.',
    views: [
      { id: 'before', label: 'Before', html: shot('b-f18', 'Resource-constrained options today', 'Today: levelling works on the whole schedule and delays tasks. There is no date range, no resource subset, no task subset and no stretch mode.') },
      { id: 'rng', label: 'Range', html: chrome(pt(lvWin, 'whole-schedule levelling (delay)', 'range, resource and task subsets, stretch mode'), [flow(sn('<b>Range</b> and <b>affected tasks</b>: everything else is frozen.'), sn('<b>Stretch</b>: duration up, rate down, same work; <b>Delay</b> = today\'s behaviour.'))]) },
    ],
    side: { must: ['Date range', 'Resource subset with limits and current peak', 'Task subset: all, selected, filter', 'Delay or stretch', 'One undo step, before / after histogram'],
      motion: [['Run', 'progress bar'], ['Reduce Motion', 'same, no travel']],
      stories: [['SOLIS-070', 'partial', 'Level on a range and subsets, delay or stretch', 'whole-schedule Level (F18)', 'range, subsets, stretch']],
      where: '<span><b>Screen:</b> F18.</span><span><b>Covers:</b> V32, B030; B8.7.</span>' } });

  // ---------------------------------------------------------------- IS14 Custom fields
  const cfWin = W({ title: 'User fields & formulas', sub: '· saved on the project with every version', h: 460,
    cmd: seg(['User fields', 'Formula editor', 'Change values in tables', 'Standard fields'], 'User fields'),
    main: `<div style="display:flex;gap:14px"><div style="flex:1">${tbl(['Code', 'Name', 'Type'], [['SUB', 'Subcontractor', 'List'], ['ZON', 'Zone path (generated)', 'Text, read-only'], ['MET', 'Methodology item (generated)', 'Text, read-only']], [80, 240, 140])}</div><div style="width:360px;display:flex;flex-direction:column;gap:8px">${fl('Name', 'Subcontractor')}${fl('Type', 'List', 1)}${fl('Values', 'Concrete Co · Masonry Ltd · Steel Ltd')}<div class="alert" style="background:#F5F5F5;border-color:#E5E5E5"><b style="color:#171717">Set on 24 selected tasks</b>${fl('', 'Concrete Co', 1)}${ok('Set value')}</div>${ck('Show as Gantt column', 1)}${ck('Use in filters and group by', 1)}</div></div>` });
  board({ file: 'IS14-custom-fields', code: 'IS14', tier: 'S5', name: 'Custom task fields: Subcontractor, bulk set on a selection, generated zone and methodology fields',
    ext: 'User fields & formulas (F49), Gantt columns, filters, group',
    lives: 'F49 gains <b>Set on selected tasks</b>; the generator adds read-only Zone path and Methodology item fields.',
    views: [
      { id: 'before', label: 'Before', html: shot('b-f49', 'User fields today', 'Today: user fields can be made and edited per activity. There is no bulk set on the Gantt selection, and generated tasks carry no zone path or methodology field.') },
      { id: 'cf', label: 'Bulk set', html: chrome(pt(cfWin, 'user fields with types and formulas', 'bulk set on selection, generated read-only fields'), [flow(sn('<b>Set on selected tasks</b>: one value to every selected task, one undo step.'), sn('<b>Generated fields</b> Zone path and Methodology item: read-only, exported as activity codes (IS19).'))]) },
    ],
    side: { must: ['Text, number, list fields', 'Bulk set on selection, one undo step', 'Gantt column, filter, group', 'Read-only generated fields'],
      motion: [['Set', 'cells flash once'], ['Reduce Motion', 'no flash']],
      stories: [['SOLIS-054', 'partial', 'Custom task fields with bulk set', 'F49 user fields', 'bulk set on selection, generated fields']],
      where: '<span><b>Screen:</b> F49.</span><span><b>Covers:</b> V36, V45; W4.</span>' } });

  // ---------------------------------------------------------------- IS15 Library exchange
  const exWin = (v) => W({ title: 'Library', sub: '· methodologies, zone sets, templates', h: 480,
    cmd: seg(['Export', 'Import'], v === 'im' ? 'Import' : 'Export'),
    main: v === 'im' ? `${fl('Package', 'company-library.json · 3 methodologies, 2 zone sets, 2 templates')}${tbl(['', 'Object', 'Kind', 'In this project', 'Action'], [[ck('', 1), 'Concrete frame', 'Methodology', 'exists', 'Keep both ("Concrete frame 2")'], [ck('', 1), 'Road pavement', 'Methodology', '—', 'Add'], [ck('', 1), 'Frame by level', 'Template', '—', 'Add'], [ck('', 0), 'Levels', 'Zone set', 'exists', 'Skip']], [40, 200, 130, 130, 260])}${note('Cost items the package needs but this project lacks: <b>2</b> (MSC, PAR). They are listed, not created.')}`
      : `${tbl(['', 'Object', 'Kind', 'Uses'], [[ck('', 1), 'Concrete frame', 'Methodology', '6 items, 6 relations'], [ck('', 1), 'Road pavement', 'Methodology', '5 items'], [ck('', 1), 'Levels', 'Zone set', '6 items'], [ck('', 0), 'Section (from BoQ)', 'Zone set', 'project-specific'], [ck('', 1), 'Frame by level', 'Template', '4 rules']], [40, 300, 160, 280])}${ck('Include cost item codes and daily outputs', 1)}`,
    foot: `<span class="sp"></span>${bt('Cancel')}${ok(v === 'im' ? 'Import 3' : 'Export package')}` });
  board({ file: 'IS15-library', code: 'IS15', tier: 'S7', name: 'Library exchange: export and import methodologies, zone sets and templates',
    ext: 'project import / export (XER, XML, xlsx)',
    lives: 'Generate ▾ ▸ Library (new window).',
    views: [{ id: 'ex', label: 'Export', html: chrome(nw(exWin('ex')), [flow(sn('<b>Export</b>: pick objects; one JSON package; cost codes and daily outputs optional.'))]) },
      { id: 'im', label: 'Import', html: chrome(nw(exWin('im')), [flow(sn('<b>Import</b>: per object add, keep both, replace or skip; missing cost items listed.'), sn('The package is checked first: an unknown kind, a broken link or a cycle gives a message and nothing changes.'))]) }],
    side: { must: ['Export chosen objects as one package', 'Import with add / keep both / replace / skip', 'Missing cost items listed', 'Package validated before import, one undo step'],
      motion: [['Import', 'progress then summary'], ['Reduce Motion', 'summary only']],
      stories: [['SOLIS-025', 'new', 'Library with import / export package']],
      where: '<span><b>Screen:</b> new window Library.</span><span><b>Covers:</b> V20, V28, B005, B037, B042; Q5 (open: where libraries live).</span>' } });

  // ---------------------------------------------------------------- IS16 Scope update
  const upWin = W({ title: 'Update scope', sub: '· BoQ rev 1 → BoQ rev 2', h: 480,
    main: `${tbl(['Old source', 'New source', 'Match'], [['Frame BoQ rev 1.xlsx · sheet BoQ', 'Frame BoQ rev 2.xlsx · sheet BoQ', '<span class="pill ok">same headers</span>'], ['Facade BoQ.csv', '(none)', '<span class="pill warn">no new file</span>']], [360, 360, 160])}${kp4([['Rows matched', 998], ['Changed qty', 14], ['New rows', 6], ['Missing rows', 10]])}<div class="fl">Missing rows ${seg(['Delete', 'Keep', 'Keep and tag "removed"'], 'Keep and tag "removed"')}</div>${note('Rows match by code and zone tags; a changed description does not break a match.')}`,
    foot: `<span>Then: re-price into a new cost version (IS17) and Regenerate (IS09).</span><span class="sp"></span>${bt('Cancel')}${ok('Update scope')}` });
  board({ file: 'IS16-scope-update', code: 'IS16', tier: 'S7', name: 'Scope update: match old and new sources, decide on missing rows',
    ext: 'BoQ to zones (F186) saved mapping by header names',
    lives: 'BoQ to zones ▸ <b>Update scope</b>.',
    views: [{ id: 'up', label: 'Match', html: chrome(nw(upWin), [flow(sn('<b>Match sources</b> old to new; counts of matched, changed, new, missing rows.'), sn('<b>Missing rows</b>: delete, keep, or keep and tag.'))]) }],
    side: { must: ['Old to new source matching', 'Counts matched / changed / new / missing', 'Missing policy: delete, keep, keep and tag', 'One undo step; next steps named'],
      motion: [['Match', 'counts roll'], ['Reduce Motion', 'counts appear']],
      stories: [['SOLIS-072', 'new', 'Scope update with match sources and missing policy']],
      where: '<span><b>Screen:</b> BoQ to zones window, new mode.</span><span><b>Covers:</b> V39, V40; W5.</span>' } });

  // ---------------------------------------------------------------- IS17 Cost versions and snapshots
  const cvWin = W({ title: 'Storage, Save as and versions', sub: '· cost versions and snapshots', h: 520,
    cmd: seg(['Versions', 'Cost versions', 'Monthly snapshots', 'Compare'], 'Cost versions'),
    main: `${tbl(['Cost version', 'Source', 'Items', 'Total', 'Schedules bound'], [['Tender', 'BoQ rev 1', '1,012', '£ 2,410,000', 'Generated 1'], ['Design rev 2', 'BoQ rev 2', '1,008', '£ 2,456,300', 'Generated 2'], ['Snapshot Oct 2026', 'frozen', '1,012', '£ 2,410,000', 'Update 3 (Oct)']], [200, 160, 100, 160, 260])}<div class="g2">${fl('Bind this schedule to', 'Design rev 2', 1)}${fl('Compare', 'Tender ↔ Design rev 2: +£ 46,300', 1)}</div>${tbl(['Cost item', 'Tender', 'Design rev 2', 'Change'], [['SLB slabs', '£ 512,000', '£ 548,000', '+£ 36,000'], ['WAL walls', '£ 310,000', '£ 296,000', '−£ 14,000'], ['PAR parapet', '—', '£ 24,300', 'new']], [240, 180, 180, 180])}`,
    foot: `${bt('Save monthly snapshot')}<span class="sp"></span>${bt('Export compare')}${ok('Bind')}` });
  board({ file: 'IS17-cost-versions', code: 'IS17', tier: 'S7', name: 'Cost versions, binding a schedule, monthly snapshots and compare',
    ext: 'Storage, Save as and versions (F05), baseline, side-by-side versions (U08), BAC and activity cost',
    lives: 'F05 gains <b>Cost versions</b> and <b>Monthly snapshots</b> tabs.',
    views: [
      { id: 'before', label: 'Before', html: shot('b-f05', 'Versions today', 'Today: versions and Save as exist, with a baseline and side-by-side compare. Cost lives on each activity; there is no cost version a schedule binds to, no cost compare between BoQ revisions, and snapshots are plain Save as.') },
      { id: 'cv', label: 'Cost versions', html: chrome(pt(cvWin, 'versions, Save as, baseline, compare', 'cost versions, binding, monthly snapshots, cost compare'), [flow(sn('<b>Cost versions</b> from BoQ revisions; a schedule binds one and its task costs follow.'), sn('<b>Monthly snapshot</b>: a frozen copy for claims; <b>Compare</b> by cost item.'))]) },
    ],
    side: { must: ['Cost versions with source, total, bound schedules', 'Bind a schedule', 'Compare two cost versions by item', 'Monthly snapshot (frozen)', 'Export compare'],
      motion: [['Bind', 'costs recalc, counts update'], ['Reduce Motion', 'same']],
      stories: [['SOLIS-010', 'partial', 'Cost versions; schedule bound to one', 'activity cost, BAC', 'versions, binding'], ['SOLIS-074', 'partial', 'Monthly snapshots and compare', 'Save version, baseline', 'snapshots, cost compare']],
      where: '<span><b>Screen:</b> F05.</span><span><b>Covers:</b> V00b, V05, V41, V42, V45, B015, B032, B035, B036, B039; Q3 (open).</span>' } });

  // ---------------------------------------------------------------- IS18 Period map and task report
  const pm = () => { const w = 600, h = 240, L = 90, cw = (w - L) / 8; let g = '';
    LV.forEach((l, i) => { const y = h - 50 - i * 32; g += tx(L - 8, y + 18, l, { a: 'end', fs: 11 }); for (let k = 0; k < 8; k++) { const s = k > i + 2 ? 2 : k > i ? 1 : 0; g += `<rect x="${L + k * cw + 1}" y="${y}" width="${cw - 2}" height="28" rx="3" fill="${['#1A9A52', '#0060E2', '#E5E5E5'][s]}"/>`; } });
    for (let k = 0; k < 8; k++) g += tx(L + k * cw + cw / 2, h - 6, 'M' + (k + 1), { a: 'middle', fs: 10, c: '#737373' });
    return svg(w, h, 'Period map: levels by months, coloured done, in progress, not started', g); };
  const bars = () => { const v = [40, 90, 160, 220, 260, 210, 150, 80]; let g = ''; v.forEach((x, i) => { g += `<rect x="${20 + i * 44}" y="${200 - x * 0.7}" width="30" height="${x * 0.7}" fill="#0A7473"/>` + tx(35 + i * 44, 214, 'M' + (i + 1), { a: 'middle', fs: 10, c: '#737373' }); }); return svg(380, 220, 'Cost per month', g); };
  const pmWin = W({ title: 'Period map', sub: '· Building 01 · 4D stand-in', h: 460,
    cmd: `${fl('Rows', 'Zone set: Levels', 1)}${seg(['Week', 'Month'], 'Month')}${bt('▶ Play')}${bt('Compare with baseline')}`,
    main: `<div style="display:flex;gap:16px"><div>${pm()}<div class="leg"><span><i class="dot" style="background:#1A9A52"></i>done</span><span><i class="dot" style="background:#0060E2"></i>in progress</span><span><i class="dot" style="background:#E5E5E5"></i>not started</span></div></div>${pt(`<div style="display:flex;flex-direction:column;gap:6px"><b style="font-size:12.5px">Task report · cost per month</b>${bars()}${seg(['Cost', 'Labour', 'Quantity'], 'Cost')}</div>`, 'Reports and earned value charts', 'per-task cost, labour, quantity per month')}</div>` });
  board({ file: 'IS18-period-map', code: 'IS18', tier: 'S6', name: 'Period map (zones x periods) and task report per month',
    ext: 'Reports, earned value charts, Simulate playback',
    lives: 'Analyse ▸ Period map (new window); Task report from the Gantt context menu.',
    views: [{ id: 'pm', label: 'Period map', html: chrome(nw(pmWin), [flow(sn('<b>Rows</b> = zone items, <b>columns</b> = periods; colour = status of the work in that zone and period.'), sn('<b>Play</b> steps through periods; baseline compare side by side.'), sn('<b>Task report</b>: cost, labour, quantity per month for the selection.'))]) }],
    side: { must: ['Zones x periods grid by status', 'Play through periods; baseline compare', 'Task report cost / labour / qty per month', 'Legend; keyboard steps periods'],
      motion: [['Play', 'one period per 600 ms'], ['Reduce Motion', 'step buttons only']],
      stories: [['SOLIS-065', 'new', 'Period map as 4D stand-in'], ['SOLIS-064', 'partial', 'Task report per month', 'Reports, EV charts', 'per-task cost / labour / qty']],
      where: '<span><b>Screen:</b> new window Period map.</span><span><b>Covers:</b> V09, V26, V27, V43, B023, B033.</span>' } });

  // ---------------------------------------------------------------- IS19 Export codes and BI
  const xWin = W({ title: 'Export to P6', sub: '· generated schedule', h: 440,
    main: `${tbl(['Solvarium field', 'P6', 'Values'], [['Zone path', 'Activity code "ZONE" (project)', '14'], ['Methodology item', 'Activity code "METH"', '6'], ['gen_key', 'UDF "GENKEY" (text)', 'one per task'], ['WBS', 'WBS (template order)', '22 nodes']], [220, 320, 160])}${nw(ck('Also write flat BI tables (tasks, cost by zone, EV by period) as xlsx', 1))}${note('A re-import of this XER gives the same activity count, links and codes.')}`,
    foot: `<span class="sp"></span>${bt('Cancel')}${ok('Export')}` });
  board({ file: 'IS19-export', code: 'IS19', tier: 'S5', name: 'Export with zone and methodology as activity codes, and BI tables',
    ext: 'Export to P6 (XER / P6 XML write activity codes), xlsx export',
    lives: 'The Export to P6 dialog gains a generator mapping; Report ▸ BI tables.',
    views: [{ id: 'x', label: 'Mapping', html: chrome(pt(xWin, 'XER / P6 XML / xlsx export with activity codes', 'zone and methodology codes, gen_key UDF, BI tables'), [flow(sn('<b>Mapping</b>: zone path and methodology item become P6 activity codes; gen_key a UDF; WBS in template order.'), sn('<b>BI tables</b>: flat xlsx for dashboards.'))]) }],
    side: { must: ['Zone and methodology as activity codes', 'gen_key as UDF', 'WBS in template order', 'Round trip keeps count, links, codes', 'Flat BI tables'],
      motion: [['Export', 'progress'], ['Reduce Motion', 'same']],
      stories: [['SOLIS-075', 'partial', 'Generator codes on export', 'XER / P6 XML activity codes', 'zone / methodology mapping'], ['SOLIS-076', 'new', 'BI flat tables']],
      where: '<span><b>Screen:</b> Export to P6 dialog.</span><span><b>Covers:</b> V35, B006; AT6.</span>' } });

  // ---------------------------------------------------------------- IS20 Skedy generator tools
  const skWin = W({ title: 'Skedy', sub: '· Assist', h: 540,
    main: `<div class="bub u">Build a schedule for this BoQ, level by level, both buildings.</div><div class="tc"><code>list_templates()</code><span>2 templates: Frame by level, Road by section</span></div><div class="tc"><code>preview_generation(template: "Frame by level")</code><span>151 tasks · 102 leaf · 207 relations · 18 empty paths skipped · 0 cycles</span></div><div class="bub a">"Frame by level" gives 151 tasks. Columns on each level wait for the slab below (constructive +1). Six links bridge items a level does not have, for example Beams on Level 5 of Building 02. Write it as "Generated 1"?</div><div class="acts">${ok('Generate')}${bt('Open the wizard')}${bt('Explain a link')}</div><div class="tc"><code>explain_link("SLB|B01|L03>COL|B01|L04:FS")</code><span>constructive +1 from the methodology link Slabs → Columns on zone set Levels</span></div>` });
  board({ file: 'IS20-skedy', code: 'IS20', tier: 'S3', name: 'Skedy builds and explains a generated schedule',
    ext: 'Skedy "Build a schedule"; tool calls pass normalizeArgs and resolveEditIntent',
    lives: 'Assist ▸ Skedy; tools list_templates, preview_generation, generate, explain_link.',
    views: [{ id: 'sk', label: 'Chat', html: chrome(pt(skWin, 'Skedy chat, Build a schedule button', 'generator tools, preview before writing, link explanation'), [flow(sn('<b>Tools</b>: list templates, preview, generate, explain a link; each call shown as a card.'), sn('<b>Generate</b> needs the user\'s click; Skedy never writes by itself.'))]) }],
    side: { must: ['Tool cards for each call', 'Preview counts before writing', 'Generate only on the user\'s click', 'Explain any link by gen_key'],
      motion: [['Reply', 'text streams'], ['Reduce Motion', 'text appears']],
      stories: [['SOLIS-046', 'partial', 'Skedy calls the generator and explains', 'Build a schedule button', 'generator tools']],
      where: '<span><b>Screen:</b> Assist ▸ Skedy.</span><span><b>Rule:</b> args pass normalizeArgs then resolveEditIntent.</span>' } });
}
