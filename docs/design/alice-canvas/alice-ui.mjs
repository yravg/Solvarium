// ALICE screen geometry (drawer pages, icon tabs, pill inputs, task card, recipe graph nodes, step dialog) redrawn in
// Solvarium tokens: Inter, neutral greys, teal #0A7473 where ALICE uses blue, ok-green where ALICE uses green. Layout and
// proportions follow the reference frames in project/ref/ (refs.py); no ALICE artwork, logo or colours are copied.
export const CSS = String.raw`
/* ---- ALICE geometry, Solvarium tokens */
.al{--acc:#0A7473;--acc-soft:#E6F2F1;--acc-line:#8CC5C3;--grn:#15803D;--grn-soft:#ECF8F0;--grn-line:#A7D8B8;--bad:#B91C1C;--ink:#171717;--line:#DADADA;position:relative;font:13px/1.4 Inter,system-ui,sans-serif;color:var(--ink)}
.al *{box-sizing:border-box}
.al-stage{position:relative;height:780px;border:1px solid #D4D4D4;border-radius:6px;overflow:hidden;background:#F4F4F4}
.al-model{position:absolute;inset:0;filter:blur(3px);opacity:.45}
.al-drawer{position:absolute;top:0;right:0;bottom:0;background:#fff;box-shadow:-12px 0 32px -18px rgba(0,0,0,.35);display:flex;flex-direction:column}
.al-tab{position:absolute;left:-44px;top:20px;width:52px;height:52px;border-radius:50% 0 0 50%;background:#fff;box-shadow:-6px 0 14px -8px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;font-size:22px;color:#525252}
.al-in{padding:16px 26px;overflow:hidden;display:flex;flex-direction:column;gap:12px;flex:1;min-height:0}
.al-head{display:flex;gap:16px;align-items:center;padding-bottom:12px;border-bottom:1px solid #EDEDED}
.al-head h2{margin:0;font-size:20px;font-weight:600}.al-head p{margin:2px 0 0;color:#525252;font-size:12.5px}
.al-note{display:inline-block;margin-top:4px;background:var(--acc-soft);color:#2F5F5E;font-size:11.5px;padding:2px 6px;border-radius:3px}
.al-ill{width:64px;height:64px;flex:none}
.al-itabs{display:flex;justify-content:space-around;padding:6px 0 10px;border-bottom:1px solid #EDEDED}
.al-it{display:flex;flex-direction:column;align-items:center;gap:6px;font:600 10.5px/1 Inter,sans-serif;letter-spacing:.04em;color:#404040;position:relative;min-width:76px}
.al-it .ic{width:42px;height:42px;display:flex;align-items:center;justify-content:center;border-radius:50%;color:#525252}
.al-it.on .ic{outline:2px solid var(--acc);color:var(--acc)}
.al-it.on b{background:var(--acc);color:#fff;padding:3px 6px;border-radius:3px}
.al-it b{font-weight:600}
.al-it .bdg{position:absolute;top:-2px;right:14px;min-width:16px;height:16px;border-radius:8px;background:var(--bad);color:#fff;font:700 10px/16px Inter;text-align:center}
.al-it .ydot{position:absolute;top:2px;right:18px;width:10px;height:10px;border-radius:50%;background:#EAB308;border:2px solid #fff}
.al-f{white-space:nowrap;display:flex;flex-direction:column;gap:3px;font-size:10.5px;color:#525252}
.al-i{font-family:Inter,system-ui,sans-serif !important;height:30px;border:1px solid #CFCFCF;border-radius:15px;padding:0 12px;display:flex;align-items:center;background:#fff;font-size:12.5px;color:var(--ink);white-space:nowrap;overflow:hidden}
.al-i.ph{color:#A3A3A3}.al-i.c{justify-content:center}.al-i.fill{background:var(--acc-soft);border-color:var(--acc-line)}
.al-i.dd{border-radius:4px}.al-i.dd::after{content:"";margin-left:auto;border:4px solid transparent;border-top-color:#525252;margin-top:4px}
.al-i.dd.pl{border-radius:15px}
.al-b{height:30px;padding:0 16px;border-radius:15px;border:1px solid transparent;font:600 12px Inter,sans-serif;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;background:var(--acc);color:#fff}
.al-b.g{background:var(--grn)}.al-b.o{background:#fff;color:var(--acc);border-color:var(--acc)}.al-b.q{background:#fff;color:#404040;border-color:#CFCFCF}
.al-b.sq{border-radius:3px}.al-b[aria-disabled=true]{opacity:.45}
.al-del{color:var(--bad);font-size:12px}
.al-card{border:1px solid var(--line);border-radius:4px;padding:10px 12px;background:#fff}
.al-row{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap}
.al-h3{font-size:13.5px;font-weight:600;margin:4px 0}
.al-seg{display:inline-flex;border:1px solid #333;border-radius:2px;overflow:hidden;font-size:11px}.al-seg span{padding:2px 10px}.al-seg span.on{background:#333;color:#fff}
.al-gear{color:#525252;font-size:12px;margin-left:auto}
.al-t{width:100%;border-collapse:collapse;font-size:12.5px}
.al-t th{font-weight:600;font-size:12px;color:#404040;text-align:left;padding:8px;border-bottom:1px solid #DADADA;white-space:nowrap}
.al-t th .s{color:#A3A3A3;margin-left:6px;font-size:10px}
.al-t td{padding:0 8px;height:42px;border-bottom:1px solid #EDEDED;white-space:nowrap}
.al-t .n{text-align:right;font-variant-numeric:tabular-nums}
.al-t a{color:var(--acc)}
.al-tri{display:inline-block;width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-bottom:12px solid #EA8A1A}
.al-tri.r{border-bottom-color:var(--bad)}
.al-badge{font:600 11px Inter;padding:3px 8px;border-radius:3px}
.al-badge.c{background:#E3F4E8;color:#166534}.al-badge.t{background:#F1E6FB;color:#6B21A8}.al-badge.d{background:#FDF0D5;color:#92400E}
.al-cbx{width:14px;height:14px;border:1.5px solid #A3A3A3;border-radius:2px;display:inline-block;position:relative;vertical-align:middle;flex:none}
.al-cbx.on{background:var(--acc);border-color:var(--acc)}.al-cbx.on::after{content:"";position:absolute;left:3.5px;top:0;width:4px;height:8px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}
.al-cbx.mid{background:var(--acc);border-color:var(--acc)}.al-cbx.mid::after{content:"";position:absolute;left:2px;top:5px;width:7px;height:2px;background:#fff}
.al-graph{position:relative;flex:1;min-height:0}
.al-node{position:absolute;width:104px;height:68px;border:1px solid var(--acc-line);background:#EEF6F6;border-radius:3px;padding:5px 6px;font-size:9.5px;line-height:1.25}
.al-node b{display:block;font-size:10px}.al-node .p{position:absolute;left:0;right:0;top:26px;text-align:center;color:#525252;font-size:9px;line-height:1.1}
.al-node .h{position:absolute;left:6px;bottom:5px;font-weight:600}.al-node .d{position:absolute;right:5px;bottom:5px;width:9px;height:9px;border-radius:50%;background:var(--acc)}
.al-node.lk{background:var(--grn-soft);border-color:var(--grn-line)}.al-node.lk .h{color:var(--grn);font-weight:500}.al-node.lk .d{background:var(--grn)}
.al-node.yd .d{background:#EAB308}.al-node.er{border-color:var(--bad)}.al-node.er .h{color:var(--bad)}
.al-node.sel{outline:2px solid var(--acc);outline-offset:1px}
.al-node.loe{background:#fff;border-style:dashed;border-color:#A3A3A3}
.al-term{position:absolute;width:76px;height:34px;border:1px solid #CFCFCF;background:#fff;border-radius:3px;font-size:9.5px;text-align:center;padding-top:3px}.al-term::after{content:"";display:block;width:9px;height:9px;border-radius:50%;background:var(--acc);margin:3px auto 0}
.al-lab{position:absolute;display:flex;border:1px solid #CFCFCF;background:#fff;border-radius:2px;font:600 9px/14px Inter,sans-serif}.al-lab span{padding:0 5px}.al-lab span+span{border-left:1px solid #CFCFCF;font-weight:400}.al-lab.w span:first-child{background:#FDE68A}
.al-gtb{display:flex;align-items:center;gap:8px;padding:6px 8px;background:#F7F7F7;border-bottom:1px solid #EDEDED}
.al-tc{position:absolute;background:#fff;border-radius:6px;box-shadow:0 14px 40px -12px rgba(0,0,0,.35);border:1px solid #E5E5E5;display:flex;flex-direction:column}
.al-tch{display:flex;justify-content:space-between;padding:8px 12px 0;font-size:10.5px;color:#525252}
.al-tcb{padding:10px 14px;display:flex;flex-direction:column;gap:10px}
.al-res{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--line);border-radius:4px;height:170px;overflow:hidden}
.al-res .fx{display:flex;flex-direction:column;border-right:1px solid var(--line)}.al-res .fx code{flex:1;padding:8px;font:12px "JetBrains Mono",monospace}
.al-res .fx div{background:#FBF2C4;text-align:center;padding:10px 4px;font-size:16px;font-weight:600}.al-res .fx div small{display:block;font-size:10px;font-weight:400;color:#525252}
.al-res .fx.er div{background:#FDECEC;color:var(--bad)}
.al-tg{display:inline-block;width:28px;height:16px;border-radius:8px;background:#D9D9D9;position:relative;vertical-align:middle}.al-tg::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.3)}
.al-tg.on{background:var(--grn)}.al-tg.on::after{left:14px}.al-tg.off{opacity:.5}
.al-chip{display:inline-flex;border:1px solid var(--line);border-radius:14px;overflow:hidden;font-size:10.5px;margin:0 6px 6px 0}.al-chip span{padding:4px 8px}.al-chip span+span{border-left:1px solid var(--line);color:var(--acc);font-variant-numeric:tabular-nums}
.al-lbl{font-size:10px;color:#525252}
.al-scrim{position:absolute;inset:0;background:rgba(80,80,80,.35);display:flex;align-items:center;justify-content:center}
.al-dlg{width:480px;background:#fff;border-radius:4px;box-shadow:0 16px 40px -10px rgba(0,0,0,.4);display:flex;flex-direction:column}
.al-dlg .t{display:flex;justify-content:space-between;padding:14px 18px;font-size:13px;border-bottom:1px solid #EDEDED}
.al-steps{display:flex;align-items:center;gap:8px;padding:12px 18px;font-size:11px;color:#A3A3A3}
.al-steps i{width:20px;height:20px;border-radius:50%;border:1.5px solid #CFCFCF;display:inline-flex;align-items:center;justify-content:center;font:600 10px Inter,sans-serif;font-style:normal}
.al-steps .dn{color:#525252}.al-steps .dn i{border-color:var(--acc);color:var(--acc)}.al-steps .on{color:var(--ink)}.al-steps .on i{background:var(--acc);border-color:var(--acc);color:#fff}
.al-steps hr{flex:1;border:0;border-top:1px solid #DADADA;margin:0}
.al-info{background:var(--acc-soft);border-radius:3px;padding:8px 10px;font-size:11.5px;display:flex;gap:8px}
.al-ok{background:#E3F4E8;border:1px solid #BBE3C8;border-radius:3px;padding:10px;font-size:11.5px;color:#14532D}
.al-err{background:#FDECEC;border:1px solid #F5C2C2;border-radius:3px;padding:10px;font-size:11.5px;color:#7F1D1D}
.al-tree div{height:22px;display:flex;align-items:center;gap:6px;font-size:11.5px}
.al-drop{border:1px dashed #BDBDBD;border-radius:3px;padding:26px;text-align:center;color:#525252;font-size:11.5px;background:#FAFAFA}
`;

const P = { // 24-unit line icons (own drawings)
  INFO: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9',
  LABOR: 'M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 21v-2a6 6 0 0 1 12 0v2M17 11a2.5 2.5 0 1 0 0-5M17 14a5 5 0 0 1 4 5v2',
  EQUIPMENT: 'M4 20l8-8M14 4a4 4 0 0 0 5 5l-3 3-5-5zM6 4l4 4-2 2-4-4zM14 14l6 6',
  CRANES: 'M4 21h7M7 21V4h12M7 4L4 8M18 4v5M16 9h4v3h-4zM7 9h11',
  MATERIALS: 'M3 8h18l-2 9H5zM7 8l2-3h6l2 3M8 20a1 1 0 1 0 0-.1M16 20a1 1 0 1 0 0-.1',
  RATES: 'M12 21a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12 14l3-3M10 3h4M12 3v4',
  DURATION: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 8v4l3 2',
  SPACES: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  WORKWEEKS: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4M12 14v3l2 1',
  MILESTONES: 'M5 21V4h11l-2 4 2 4H5',
};
export const ico = (k, s = 30) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[k]}"/></svg>`;
export const ill = (kind) => kind === 'res'
  ? `<svg class="al-ill" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31" fill="#E6F2F1"/><circle cx="26" cy="36" r="13" fill="none" stroke="#0A7473" stroke-width="5" stroke-dasharray="5 3"/><circle cx="26" cy="36" r="5" fill="#0A7473"/><circle cx="43" cy="22" r="8" fill="none" stroke="#5FA3A1" stroke-width="4" stroke-dasharray="4 3"/></svg>`
  : `<svg class="al-ill" viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="6" width="34" height="44" rx="2" fill="#B9DCDA"/><rect x="18" y="12" width="34" height="46" rx="2" fill="#fff" stroke="#8CC5C3"/><path d="M24 22h22M24 29h22M24 36h16" stroke="#0A7473" stroke-width="2.5"/><path d="M24 45h12" stroke="#EAB308" stroke-width="2.5"/></svg>`;
export const itabs = (list, on, o = {}) => `<div class="al-itabs" role="tablist">${list.map(t => `<span class="al-it${t === on ? ' on' : ''}" role="tab" aria-selected="${t === on}"><span class="ic">${ico(t)}</span><b>${t}</b>${o.badge && o.badge[t] ? `<span class="bdg">${o.badge[t]}</span>` : ''}${o.ydot === t ? '<span class="ydot"></span>' : ''}</span>`).join('')}</div>`;
export const fi = (label, v, w = 160, k = '') => `<span class="al-f" style="width:${w}px">${label}<span class="al-i ${k}">${v}</span></span>`;
export const btn = (t, k = '', dis) => `<span class="al-b ${k}"${dis ? ' aria-disabled="true"' : ''}>${t}</span>`;
export const cbx = (s = '') => `<span class="al-cbx ${s}" aria-hidden="true"></span>`;
export const tg = (on, dis) => `<span class="al-tg${on ? ' on' : ''}${dis ? ' off' : ''}" role="switch" aria-checked="${!!on}"></span>`;
export const chip = (k, v) => `<span class="al-chip"><span>${k}</span><span>${v}</span></span>`;
// a page drawer over the faded model; tab: '×' (Resources, Recipes list) or '‹' (recipe editor)
export const drawer = (model, inner, o = {}) => `<div class="al"><div class="al-stage" style="height:${o.h || 780}px"><div class="al-model">${model}</div><div class="al-drawer" style="width:${o.w || 76}%"><span class="al-tab">${o.tab || '×'}</span>${inner}</div>${o.over || ''}</div></div>`;
export const head = (kind, title, sub, note) => `<div class="al-head">${ill(kind)}<div><h2>${title}</h2><p>${sub}</p>${note ? `<span class="al-note">${note}</span>` : ''}</div></div>`;
export const node = (x, y, t, crew, n, h, k = '', extra = '') => `<div class="al-node ${k}" style="left:${x}px;top:${y}px"><b>${t}</b>${crew}${n != null ? `<span class="p">${ico('LABOR', 14)}<br>${n}${extra}</span>` : ''}<span class="h">${h}</span><span class="d"></span></div>`;
export const lab = (x, y, t, v = '0', w) => `<span class="al-lab${w ? ' w' : ''}" style="left:${x}px;top:${y}px"><span>${t}</span><span>${v}</span></span>`;
export const term = (x, y, t) => `<div class="al-term" style="left:${x}px;top:${y}px">${t}</div>`;
export const arrows = (w, h, list) => `<svg width="${w}" height="${h}" style="position:absolute;left:0;top:0" aria-hidden="true"><defs><marker id="aa" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L6 3L0 6z" fill="#0A7473"/></marker><marker id="ag" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L6 3L0 6z" fill="#15803D"/></marker></defs>${list.map(([d, g]) => `<path d="${d}" fill="none" stroke="${g ? '#15803D' : '#0A7473'}" stroke-width="1.6" marker-end="url(#${g ? 'ag' : 'aa'})"/>`).join('')}</svg>`;
export const dialog = (title, step, body, foot) => `<div class="al-scrim"><div class="al-dlg"><div class="t"><span>${title}</span><span>×</span></div>${step ? `<div class="al-steps">${['Upload Excel File', 'Select Recipes', 'Finish and Reload'].map((s, i) => `${i ? '<hr>' : ''}<span class="${i + 1 === step ? 'on' : i + 1 < step ? 'dn' : ''}" style="display:flex;align-items:center;gap:6px"><i>${i + 1 < step ? '✓' : i + 1}</i>${s}</span>`).join('')}</div>` : ''}<div style="padding:4px 18px 12px;display:flex;flex-direction:column;gap:10px">${body}</div><div style="display:flex;justify-content:flex-end;gap:8px;padding:12px 18px;border-top:1px solid #EDEDED">${foot}</div></div></div>`;
