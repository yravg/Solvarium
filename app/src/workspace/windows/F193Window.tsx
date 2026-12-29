// G36 Site canvas window. Canvas data lives in ext.F193 (api.setExt, one Undo per edit); the only schedule edit is "Apply to the schedule",
// which is one api.commit. Pure logic: src/site/canvas.js, paint.js, upload.js. Boards: docs/design/site-canvas (SC01..SC11).
import React, { useState, useRef, useEffect, useMemo } from 'react';
import '../../site/strings.ts';
import './site.css';
import { Root, Strip, Panel, Btn, Seg, Check, Note, Tag } from './c02ui.tsx';
import { clearFilter } from '../logic/appOps.js';
import { cleanCanvas, addBlock, moveBlock, resizeBlock, setShape, setText, renameBlock, removeBlock, tieTasks, untieTasks, blocksOf, addSequence, removeSequence,
  sequenceChains, setImage, setLock, setPage, setSnap, blocksFromProperty, BOARD, GRID, TEXT_MIN, TEXT_MAX, MIN_SIZE } from '../../site/canvas.ts';
import { blockPaint, readable, stepDay, groupByBlock, filterByBlocks, staleTies, applySequence, STATUS_COLOURS } from '../../site/paint.ts';
import { extOf, computeTable, display } from '../logic/userFields.js';
import { solutionLapse } from '../../site/lapse.ts';
import { checkUpload, MAX_PAGES } from '../../site/upload.ts';
import { SAMPLE_NAME, sampleBytes } from '../../site/sample.ts';
import type { WinWindowProps } from './winApi.ts';

const MIME: any = { png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', pdf: 'application/pdf' };
const toDataUrl: any = (bytes: any, kind: any) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return 'data:' + (MIME as any)[kind] + ';base64,' + btoa(s); };
const fromDataUrl: any = (url: any) => { const b = atob(url.slice(url.indexOf(',') + 1)), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const isoAt: any = (iso: any, d: any) => { const b = Date.parse(iso + 'T00:00:00Z'); return Number.isNaN(b) ? '' : new Date(b + d * 86400000).toISOString().slice(0, 10); };
const center: any = (b: any) => [b.x + b.w / 2, b.y + b.h / 2];
// keep a label inside its block: about 0.58 em per character
const fit: any = (text: any, w: any, size: any) => { const max = Math.max(3, Math.floor((w - 8) / (size * 0.66))); return text.length > max ? text.slice(0, max - 1) + '…' : text; };

export default function F193Window({ api }: WinWindowProps) {
  const t: any = (k: any, v?: any) => api.t('ws.sc.' + k, v);
  const project: any = api.project();
  const raw: any = api.ext('F193');
  const canvas: any = useMemo(() => cleanCanvas(raw), [raw]);
  const [tool, setTool] = useState('select');
  const [sel, setSel] = useState<any>(null);
  const [from, setFrom] = useState<any>(null);
  const [draft, setDraft] = useState<any>(null);
  const [box, setBox] = useState<any>(null);
  const [msg, setMsg] = useState<any>(null);
  const [ticked, setTicked] = useState<any[]>([]);
  const [lapse, setLapse] = useState(false);
  const [day, setDay] = useState(0);
  const [unit, setUnit] = useState('week');
  const [playing, setPlaying] = useState(false);
  const [pdfUrl, setPdfUrl] = useState('');
  const [over, setOver] = useState(false);
  const [source, setSource] = useState('wbs');
  const [whatIfs, setWhatIfs] = useState<any[]>([]), [whatIf, setWhatIf] = useState(''), [sols, setSols] = useState<any[]>([]), [solIx, setSolIx] = useState(-1), [finding, setFinding] = useState(false);
  const svgRef: any = useRef(null), fileRef: any = useRef(null), drag: any = useRef(null), dayRef: any = useRef(0);
  dayRef.current = day;
  const cpm: any = project ? api.cpm() : null;
  const solLevers: any = (whatIfs.find((w: any) => w.id === whatIf) || {}).levers || {};
  const sl: any = useMemo(() => (() => { try { return solIx >= 0 && sols[solIx] ? solutionLapse(project, sols[solIx].levers, sols[solIx].sol) : null; } catch { return null; } })(), [project, sols, solIx]);
  const lapseProject: any = sl ? sl.project : project, lapseCpm: any = sl ? sl.cpm : cpm;
  const last: any = useMemo(() => (sl ? sl.last : cpm && cpm.F ? Math.max(0, ...(Object.values(cpm.F).filter(Number.isFinite) as number[])) : 0), [cpm, sl]);
  const viewer: any = api.role() === 'viewer';
  const view: any = draft || canvas;
  const say: any = (kind: any, text: any) => setMsg({ kind, text });
  const save: any = (next: any, what: any) => {
    const r: any = api.setExt('F193', next, t('title') + ': ' + t('l_' + what));
    if (r && r.ok === false) { say('bad', r.error || t('err_save')); return false; }
    return true;
  };
  const blk: any = view.blocks.find((b: any) => b.id === sel) || null;
  const known: any = useMemo(() => new Set(((project && project.activities) || []).map((a: any) => a.id)), [project]);
  const nameOf: any = (id: any) => { const b = canvas.blocks.find((x: any) => x.id === id); return b ? (b.name || b.id) : id; };

  // PDF page -> PNG, rendered on demand; the file itself stays in the project
  const img: any = canvas.image;
  useEffect(() => {
    if (!img || img.kind !== 'pdf') { setPdfUrl(''); return undefined; }
    let live: any = true;
    import('../../site/pdfRender.ts').then((m: any) => m.renderPage(fromDataUrl(img.data), img.page)).then((u: any) => { if (live) setPdfUrl(u); }).catch(() => { if (live) say('bad', t('err_read', { name: img.name })); });
    return () => { live = false; };
  }, [img && img.data, img && img.page]); // eslint-disable-line react-hooks/exhaustive-deps
  const imgUrl: any = img ? (img.kind === 'pdf' ? pdfUrl : img.data) : '';

  useEffect(() => {
    if (!playing) return undefined;
    const id: any = setInterval(() => { const n = stepDay(dayRef.current, unit, 1, last); setDay(n); if (n >= last) setPlaying(false); }, 700);
    return () => clearInterval(id);
  }, [playing, unit, last]);

  if (!project) return <Root testid="f193"><div className="sc-none">{t('none')}</div></Root>;

  const paint: any = blockPaint(lapseProject, lapseCpm, view, { by: lapse ? 'status' : view.by, day });
  const paintOf: any = (id: any) => paint.blocks.find((p: any) => p.id === id);
  const toPlan: any = (e: any) => { const s = svgRef.current, pt = s.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(s.getScreenCTM().inverse()); return { x: q.x, y: q.y }; };

  // upload (C-01): type by content, size, pages; nothing is added on a refusal
  const upload: any = async (file: any) => {
    if (!file) return;
    if (viewer) { say('bad', t('viewer')); return; }
    if (img && img.locked) { say('bad', t('err_locked')); return; }
    const name: any = file.name, bytes: any = new Uint8Array(await file.arrayBuffer());
    let c: any = checkUpload({ bytes, size: file.size }), pages: any = 1;
    if (c.ok && c.kind === 'pdf') {
      try { pages = await (await import('../../site/pdfRender.ts')).countPages(bytes); } catch { say('bad', t('err_t') + '. ' + t('err_read', { name })); return; }
      c = checkUpload({ bytes, size: file.size, pages });
    }
    if (!c.ok) {
      const v: any = { name, limit: c.reason === 'size' ? Math.round(c.limit / 1048576) : c.limit, pages };
      say('bad', t('err_' + c.reason, v));
      return;
    }
    if (save(setImage(canvas, { name, kind: c.kind, pages: Math.min(pages, MAX_PAGES), data: toDataUrl(bytes, c.kind) }), 'image')) say('ok', name);
  };
  const useSample: any = () => { const b = sampleBytes(); if (save(setImage(canvas, { name: SAMPLE_NAME, kind: 'svg', pages: 1, data: toDataUrl(b, 'svg') }), 'image')) setMsg(null); };

  // pointer: move a block, draw a block
  const blockDown: any = (e: any, b: any) => {
    e.stopPropagation();
    if (tool === 'seq') {
      if (!from) { setFrom(b.id); return; }
      const r: any = addSequence(canvas, from, b.id);
      setFrom(null);
      if (!r.ok) say('bad', t('seq_' + r.reason)); else if (save(r.canvas, 'seq')) setMsg(null);
      return;
    }
    setSel(b.id);
    if (tool !== 'select' || viewer) return;
    const p: any = toPlan(e);
    drag.current = { kind: 'move', id: b.id, x0: p.x, y0: p.y, base: canvas };
    svgRef.current.setPointerCapture(e.pointerId);
  };
  const bgDown: any = (e: any) => {
    if (tool === 'block' && !viewer) { const p = toPlan(e); drag.current = { kind: 'draw', x0: p.x, y0: p.y }; setBox({ x: p.x, y: p.y, w: 0, h: 0 }); svgRef.current.setPointerCapture(e.pointerId); } else { setSel(null); setFrom(null); }
  };
  const move: any = (e: any) => {
    const d: any = drag.current; if (!d) return;
    const p: any = toPlan(e);
    if (d.kind === 'move') setDraft(moveBlock(d.base, d.id, p.x - d.x0, p.y - d.y0));
    else setBox({ x: Math.min(d.x0, p.x), y: Math.min(d.y0, p.y), w: Math.abs(p.x - d.x0), h: Math.abs(p.y - d.y0) });
  };
  const up: any = () => {
    const d: any = drag.current; drag.current = null;
    if (!d) return;
    if (d.kind === 'move') {
      const a: any = d.base.blocks.find((b: any) => b.id === d.id), b: any = draft && draft.blocks.find((x: any) => x.id === d.id);
      if (draft && a && b && (a.x !== b.x || a.y !== b.y)) save(draft, 'move');
      setDraft(null);
    } else {
      const bx: any = box; setBox(null);
      if (bx && bx.w >= MIN_SIZE && bx.h >= MIN_SIZE) { const r = addBlock(canvas, bx); if (r.id && save(r.canvas, 'draw')) setSel(r.id); }
      setTool('select');
    }
  };
  const key: any = (e: any, b: any) => {
    const s: any = canvas.snap ? GRID : 1;
    const dir: any = ({ ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] } as any)[e.key];
    if (dir && !viewer) { e.preventDefault(); save(moveBlock(canvas, b.id, dir[0], dir[1]), 'move'); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !viewer) { e.preventDefault(); if (save(removeBlock(canvas, b.id), 'delete')) setSel(null); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); blockDown({ stopPropagation() {}, pointerId: 0 }, b); }
  };

  const showOnGantt: any = (ids: any, label: any) => { if (api.app && api.app.showInGantt) api.app.showInGantt(ids, label); else api.goTab('gantt'); };
  const ctx: any = (e: any, b: any) => {
    e.preventDefault(); e.stopPropagation(); setSel(b.id);
    const acts: any = new Map(project.activities.map((a: any) => [a.id, a]));
    const items: any = b.tasks.slice(0, 12).map((id: any) => {
      const other: any = blocksOf(canvas, id).filter((x: any) => x !== b.id);
      return { id: 't-' + id, label: id + ' ' + ((acts.get(id) || {}).name || '') + (other.length ? ' · ' + t('also_on', { names: other.map(nameOf).join(', ') }) : ''), run: () => api.select([id]) };
    });
    if (b.tasks.length) items.push({ id: 'zoom', label: t('zoom'), run: () => showOnGantt(b.tasks.filter((x: any) => known.has(x)), b.name || b.id) });
    api.contextMenu({ x: e.clientX, y: e.clientY, title: b.name || b.id, items });
  };

  const tie: any = () => {
    const ids: any = api.selection().filter((x: any) => known.has(x));
    if (!ids.length) { say('warn', t('tie_none')); return; }
    save(tieTasks(canvas, sel, ids), 'tie');
  };
  const fields: any = extOf(project).fields;
  const fieldDef: any = source.startsWith('f:') ? fields.find((f: any) => f.code === source.slice(2)) : null;
  const srcName: any = fieldDef ? t('src_f', { name: fieldDef.name || fieldDef.code }) : t(source === 'code' ? 'src_code' : 'src_wbs');
  const generate: any = async () => {
    if (source === 'markup') {
      if (!img || img.kind !== 'pdf') { say('info', t('gen_no_pdf')); return; }
      let rects;
      try { rects = await (await import('../../site/pdfRender.ts')).readMarkups(fromDataUrl(img.data), img.page); } catch { say('bad', t('err_markup', { name: img.name })); return; }
      if (!rects.length) { say('info', t('gen_empty_markup')); return; }
      const m: any = blocksFromProperty(canvas, project, { kind: 'markup', rects });
      if (!m.added) { say('info', t('gen_none_markup')); return; }
      if (save(m.canvas, 'gen')) say('ok', t('gen_done_markup', { n: m.added }) + (m.skipped ? ' ' + t('gen_more', { n: m.skipped }) : ''));
      return;
    }
    let src: any = { kind: source === 'code' ? 'code' : 'wbs' };
    if (fieldDef) {
      const rows: any = computeTable(project, { cpm, day0: 0 }).values, values: any = {};
      for (const a of project.activities) { const v = display(fieldDef, (rows.get(a.id) || {})[fieldDef.code]); if (v) values[a.id] = v; }
      src = { kind: 'field', values };
    }
    const r: any = blocksFromProperty(canvas, project, src);
    if (!r.added) {
      const any: any = src.kind === 'wbs' ? project.activities.some((a: any) => a.wbs) : src.kind === 'code' ? project.activities.some((a: any) => (a.codes || []).length) : Object.keys(src.values).length > 0;
      say('info', any ? t(src.kind === 'wbs' ? 'gen_none' : 'gen_none_x') : t(src.kind === 'wbs' ? 'gen_empty' : src.kind === 'code' ? 'gen_empty_code' : 'gen_empty_field')); return;
    }
    if (save(r.canvas, 'gen')) say('ok', (src.kind === 'wbs' ? t('gen_done', { n: r.added }) : t('gen_done_x', { n: r.added, src: srcName })) + (r.skipped ? ' ' + t('gen_more', { n: r.skipped }) : ''));
  };
  // C-07: solutions of the open plan, replayed one at a time for the timelapse (nothing is written to the plan)
  const loadWhatIfs: any = async () => { if (whatIfs.length) return; const m = await import('../../agent/workflow/explore.js'); setWhatIfs(m.planWhatIfs(project)); };
  const findSols: any = async () => {
    setFinding(true); setMsg(null);
    try {
      const m: any = await import('../../agent/workflow/explore.js'), levers: any = solLevers;
      const found: any = m.findSolutions(project, levers, { seed: 1, n: 8, budget: 60 });
      setSols(found.map((sol: any, i: any) => ({ n: i + 1, sol, levers, label: t('sol_n', { n: i + 1, days: sol.calendarDays, cost: Math.round(sol.cost).toLocaleString() }) })));
      setSolIx(found.length ? 0 : -1); setLapse(found.length > 0); setDay(0); setPlaying(false);
      if (!found.length) say('info', t('sols_none'));
    } catch (e: any) { say('bad', t('sols_err', { why: String((e && e.message) || e) })); } finally { setFinding(false); }
  };
  const groupGantt: any = (structure: any) => {
    if (!api.app || !api.app.gtSet) { api.goTab('gantt'); return; }
    api.app.gtSet('structure', structure); api.goTab('gantt');
    if (structure === 'block') say('ok', t('group_gantt_done'));
  };
  const apply: any = () => {
    const r: any = applySequence(project, cpm, canvas);
    const why: any = r.skipped.map((s: any) => t('skip_' + s.reason, { from: nameOf(s.from), to: nameOf(s.to) })).join(' ');
    if (!r.added.length) { say('info', t('applied_none') + ' ' + why); return; }
    const c: any = api.commit(r.project, t('title') + ': ' + t('l_apply'));
    if (!c || !c.ok) { say('bad', (c && c.error) || t('err_save')); return; }
    say('ok', t('applied', { n: r.added.length }) + ' ' + why);
  };
  const groups: any = groupByBlock(project, canvas), stale: any = staleTies(project, canvas);
  const filterIds: any = filterByBlocks(project, canvas, ticked);
  const chains: any = sequenceChains(canvas);
  const lead: any = view.days, other: any = lead === 'working' ? 'calendar' : 'working';
  const dayText: any = (p: any, k: any) => (p[k] == null ? '' : t(k === 'working' ? 'wd' : 'cd', { n: p[k] }));
  const startIso: any = (api.app && api.app.state && api.app.state.startDate) || '';
  const dateLabel: any = (startIso && isoAt(startIso, day)) || t('tl_label', { n: day });
  const dis: any = viewer;

  return (
    <Root testid="f193">
      <div className="sc">
        <Strip title={t('title')} sub={t('sub')}>
          {img && img.name === SAMPLE_NAME ? <Tag testid="sc-sample">{t('sample')}</Tag> : null}
          <input ref={fileRef} type="file" hidden data-testid="sc-file" accept=".png,.jpg,.jpeg,.svg,.pdf,image/png,image/jpeg,image/svg+xml,application/pdf" onChange={(e: any) => { upload(e.target.files[0]); e.target.value = ''; }} />
          <Btn testid="sc-upload" disabled={dis} title={dis ? t('viewer') : ''} onClick={() => fileRef.current.click()}>{t('upload')}</Btn>
          <Btn testid="sc-lock" disabled={dis || !img} onClick={() => { const r = setLock(canvas, !(img && img.locked)); if (r.ok) save(r.canvas, 'image'); }}>{img && img.locked ? t('unlock') : t('lock')}</Btn>
          {img && !img.locked ? <Btn testid="sc-remove-img" disabled={dis} onClick={() => save({ ...canvas, image: null }, 'image')}>{t('remove_img')}</Btn> : null}
          <select className="sc-select" data-testid="sc-source" aria-label={t('source')} value={source} disabled={dis} onChange={(e: any) => setSource(e.target.value)}>
            <option value="wbs">{t('src_wbs')}</option><option value="code">{t('src_code')}</option>
            <option value="markup">{t('src_markup')}</option>
            {fields.map((f: any) => <option key={f.code} value={'f:' + f.code}>{t('src_f', { name: f.name || f.code })}</option>)}
          </select>
          <Btn testid="sc-generate" disabled={dis} onClick={generate}>{t('generate')}</Btn>
        </Strip>
        <div className="sc-bar">
          <Seg testid="sc-tool" value={tool} onChange={(k: any) => { setTool(k); setFrom(null); }} options={[{ k: 'select', label: t('tool_select') }, { k: 'block', label: t('tool_block'), disabled: dis }, { k: 'seq', label: t('tool_seq') }]} />
          <Check testid="sc-snap" checked={canvas.snap} disabled={dis} onChange={(v: any) => save(setSnap(canvas, v), 'edit')}>{t('snap')}</Check>
          <span className="sc-lbl">{t('colour_by')}</span>
          <Seg testid="sc-by" value={canvas.by} disabled={dis} onChange={(k: any) => save({ ...canvas, by: k }, 'paint')} options={['crew', 'equipment', 'material', 'status'].map((k: any) => ({ k, label: t('by_' + k) }))} />
          <Seg testid="sc-days" value={canvas.days} disabled={dis} onChange={(k: any) => save({ ...canvas, days: k }, 'paint')} options={[{ k: 'working', label: t('days_working') }, { k: 'calendar', label: t('days_calendar') }]} />
        </div>
        <div className="sc-main">
          <div className="sc-left">
            {msg ? <Note kind={msg.kind} testid="sc-msg">{msg.kind === 'bad' && /Nothing was added|Tidak ada yang ditambahkan/.test(msg.text) ? <b>{t('err_t')}. </b> : null}{msg.text}</Note> : null}
            {img && img.pages > 1 ? (
              <div className="sc-row">
                <Btn testid="sc-prev" disabled={img.page <= 1} onClick={() => save(setPage(canvas, img.page - 1), 'image')}>{t('prev')}</Btn>
                <span className="sc-muted" data-testid="sc-info">{t('img_info', { name: img.name, kind: img.kind.toUpperCase(), page: img.page, pages: img.pages })}</span>
                <Btn testid="sc-next" disabled={img.page >= img.pages} onClick={() => save(setPage(canvas, img.page + 1), 'image')}>{t('next')}</Btn>
              </div>
            ) : img ? <span className="sc-muted" data-testid="sc-info">{t('img_info', { name: img.name, kind: img.kind.toUpperCase(), page: 1, pages: 1 })} · {img.locked ? t('locked') : t('unlocked')}</span> : null}
            <div className={'sc-stage' + (over ? ' sc-drop' : '')} data-testid="sc-stage"
              onDragOver={(e: any) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e: any) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]); }}>
              <svg ref={svgRef} className="sc-board" viewBox={'0 0 ' + BOARD.w + ' ' + BOARD.h} role="group" aria-label={t('board')} data-testid="sc-board"
                onPointerDown={bgDown} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
                <defs>
                  <pattern id="sc-g" width={GRID * 5} height={GRID * 5} patternUnits="userSpaceOnUse"><path d={'M ' + GRID * 5 + ' 0 H 0 V ' + GRID * 5} fill="none" className="sc-grid" /></pattern>
                  <marker id="sc-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" className="sc-arrow" /></marker>
                </defs>
                <rect width={BOARD.w} height={BOARD.h} className="sc-paper" />
                {imgUrl ? <image href={imgUrl} x="0" y="0" width={BOARD.w} height={BOARD.h} preserveAspectRatio="xMidYMid meet" /> : null}
                {view.snap ? <rect width={BOARD.w} height={BOARD.h} fill="url(#sc-g)" pointerEvents="none" /> : null}
                {view.seq.map((s: any) => {
                  const a: any = view.blocks.find((b: any) => b.id === s.from), b: any = view.blocks.find((b2: any) => b2.id === s.to);
                  if (!a || !b) return null;
                  const [x1, y1] = center(a), [x2, y2] = center(b), dx = x2 - x1, dy = y2 - y1, n = Math.hypot(dx, dy) || 1;
                  const cut: any = (blk: any, sgn: any) => Math.min(blk.w / 2 / (Math.abs(dx / n) || 1e-9), blk.h / 2 / (Math.abs(dy / n) || 1e-9)) * sgn;
                  return <line key={s.from + s.to} className="sc-seq" markerEnd="url(#sc-ar)" x1={x1 + dx / n * cut(a, 1)} y1={y1 + dy / n * cut(a, 1)} x2={x2 - dx / n * (cut(b, 1) + 3)} y2={y2 - dy / n * (cut(b, 1) + 3)} />;
                })}
                {view.blocks.map((b: any) => {
                  const p: any = paintOf(b.id) || { colour: STATUS_COLOURS.none }, { fill, fg } = readable(p.colour), [cx, cy] = center(b);
                  const label: any = (b.name || b.id) + (p.label ? ', ' + p.label : '') + ', ' + t('wd', { n: p.working == null ? 0 : p.working });
                  return (
                    <g key={b.id} className={'sc-blk' + (sel === b.id ? ' on' : '')} tabIndex={0} role="button" aria-pressed={sel === b.id} aria-label={label} data-testid={'sc-block-' + b.id}
                      onPointerDown={(e: any) => blockDown(e, b)} onContextMenu={(e: any) => ctx(e, b)} onKeyDown={(e: any) => key(e, b)}>
                      <title>{label}</title>
                      {b.shape === 'circle' ? <ellipse className="sc-shape" cx={cx} cy={cy} rx={b.w / 2} ry={b.h / 2} fill={fill} />
                        : b.shape === 'custom' ? <polygon className="sc-shape" fill={fill} points={b.pts.map(([u, v]: any) => (b.x + u * b.w) + ',' + (b.y + v * b.h)).join(' ')} />
                          : <rect className="sc-shape" x={b.x} y={b.y} width={b.w} height={b.h} rx="4" fill={fill} />}
                      <text className="sc-txt" x={cx} y={cy - 6} fontSize={b.text.size} fill={fg}>{fit(b.text.value || b.name, b.w, b.text.size)}</text>
                      {p.working != null ? <text className="sc-txt sc-days" x={cx} y={cy + 6 + b.text.size / 2} fill={fg}>{fit(dayText(p, lead) + ' · ' + dayText(p, other), b.w, 12)}</text> : null}
                    </g>
                  );
                })}
                {box ? <rect className="sc-draw" x={box.x} y={box.y} width={box.w} height={box.h} /> : null}
              </svg>
              {!img && !view.blocks.length ? (
                <div className="sc-empty" data-testid="sc-empty">
                  <b>{t('empty_t')}</b><span>{t('empty_d')}</span>
                  <div className="sc-actions"><Btn kind="primary" disabled={dis} onClick={() => fileRef.current.click()}>{t('upload')}</Btn><Btn testid="sc-sample-btn" disabled={dis} onClick={useSample}>{t('use_sample')}</Btn></div>
                </div>
              ) : null}
            </div>
            {tool === 'seq' ? <span className="sc-muted" data-testid="sc-seq-hint">{from ? t('seq_pick', { name: nameOf(from) }) : t('seq_hint')}</span> : null}
            <div className="sc-legend" data-testid="sc-legend">
              {paint.legend.map((l: any) => <span key={l.key}><i style={{ background: l.colour }} />{lapse || view.by === 'status' ? t('st_' + l.key) : l.label}</span>)}
            </div>
            <div className="sc-row" data-testid="sc-lapse-src">
              <span className="sc-lbl">{t('lapse_src')}</span>
              <select className="sc-select" data-testid="sc-lapse-pick" aria-label={t('lapse_src')} value={solIx} onChange={(e: any) => { setSolIx(+e.target.value); setDay(0); setPlaying(false); }}>
                <option value={-1}>{t('lapse_plan')}</option>
                {sols.map((s: any, i: any) => <option key={s.n} value={i}>{s.label}</option>)}
              </select>
              <select className="sc-select" data-testid="sc-whatif" aria-label={t('whatif')} value={whatIf} onFocus={loadWhatIfs} onChange={(e: any) => setWhatIf(e.target.value)}>
                <option value="">{t('whatif_base')}</option>
                {whatIfs.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
              <Btn testid="sc-sols-find" disabled={finding || !(cpm && cpm.ok)} onClick={findSols}>{finding ? t('sols_busy') : t('sols_find')}</Btn>
            </div>
            {sl ? <span className="sc-muted" data-testid="sc-sol-note">{t('sols_of', { n: sols[solIx].n, what: whatIf ? (whatIfs.find((w: any) => w.id === whatIf) || {}).name : t('whatif_base') })}</span> : null}
            <div className="sc-tl" data-testid="sc-tl">
              <Btn testid="sc-back" onClick={() => { setLapse(true); setDay(stepDay(day, unit, -1, last)); }}>{t('tl_back')}</Btn>
              <Btn testid="sc-play" kind="primary" onClick={() => { setLapse(true); if (!playing && day >= last) setDay(0); setPlaying(!playing); }}>{playing ? t('tl_pause') : t('tl_play')}</Btn>
              <Btn testid="sc-fwd" onClick={() => { setLapse(true); setDay(stepDay(day, unit, 1, last)); }}>{t('tl_fwd')}</Btn>
              <Seg testid="sc-unit" value={unit} onChange={setUnit} options={['day', 'week', 'month'].map((k: any) => ({ k, label: t('tl_' + k) }))} />
              <input type="range" min="0" max={last} value={Math.min(day, last)} aria-label={t('tl_slider')} data-testid="sc-slider" onChange={(e: any) => { setLapse(true); setDay(+e.target.value); }} />
              <span className="sc-date" data-testid="sc-date">{dateLabel}</span>
              {lapse ? <Btn testid="sc-stop" onClick={() => { setLapse(false); setPlaying(false); setDay(0); }}>{t('tl_reset')}</Btn> : <span className="sc-muted">{t('tl_plan')}</span>}
            </div>
          </div>
          <div className="sc-side">
            <Panel testid="sc-inspector" title={t('block')}>
              {!blk ? <span className="sc-muted">{t('pick')}</span> : (
                <div className="sc-stack">
                  <label className="sc-field"><span>{t('name')}</span><input type="text" data-testid="sc-name" disabled={dis} defaultValue={blk.name} key={blk.id + blk.name} onBlur={(e: any) => e.target.value !== blk.name && save(renameBlock(canvas, blk.id, e.target.value), 'edit')} /></label>
                  <div className="sc-field"><span>{t('shape')}</span><Seg testid="sc-shape" value={blk.shape} disabled={dis} onChange={(k: any) => save(setShape(canvas, blk.id, k), 'edit')} options={['rect', 'circle', 'custom'].map((k: any) => ({ k, label: t('sh_' + k) }))} /></div>
                  <label className="sc-field"><span>{t('text')}</span><input type="text" data-testid="sc-text" disabled={dis} defaultValue={blk.text.value} key={blk.id + 'x' + blk.text.value} onBlur={(e: any) => e.target.value !== blk.text.value && save(setText(canvas, blk.id, e.target.value, blk.text.size), 'edit')} /></label>
                  <div className="sc-row">
                    <label className="sc-field sc-field-size"><span>{t('size')}</span><input type="number" data-testid="sc-size" min={TEXT_MIN} max={TEXT_MAX} disabled={dis} value={blk.text.size} onChange={(e: any) => save(setText(canvas, blk.id, blk.text.value, +e.target.value || TEXT_MIN), 'edit')} /></label>
                    <label className="sc-field sc-field-dim"><span>{t('width')}</span><input type="number" data-testid="sc-w" step={GRID} min={MIN_SIZE} disabled={dis} value={blk.w} onChange={(e: any) => save(resizeBlock(canvas, blk.id, +e.target.value, blk.h), 'edit')} /></label>
                    <label className="sc-field sc-field-dim"><span>{t('height')}</span><input type="number" data-testid="sc-h" step={GRID} min={MIN_SIZE} disabled={dis} value={blk.h} onChange={(e: any) => save(resizeBlock(canvas, blk.id, blk.w, +e.target.value), 'edit')} /></label>
                  </div>
                  <div className="sc-field"><span>{t('tasks')}</span>
                    {blk.tasks.length ? <ul className="sc-list" data-testid="sc-tasks">{blk.tasks.map((id: any) => (
                      <li key={id}><b>{id}</b><span>{((project.activities.find((a: any) => a.id === id) || {}).name) || ''}</span>
                        <button type="button" className="sc-x" disabled={dis} aria-label={t('untie') + ' ' + id} onClick={() => save(untieTasks(canvas, blk.id, [id]), 'tie')}>×</button></li>))}</ul> : <span className="sc-muted">{t('no_tasks')}</span>}
                  </div>
                  <div className="sc-row">
                    <Btn testid="sc-tie" disabled={dis} onClick={tie}>{t('tie')}</Btn>
                    <Btn testid="sc-zoom" disabled={!blk.tasks.length} onClick={() => showOnGantt(blk.tasks.filter((x: any) => known.has(x)), blk.name || blk.id)}>{t('zoom')}</Btn>
                    <Btn testid="sc-del" disabled={dis} onClick={() => { if (save(removeBlock(canvas, blk.id), 'delete')) setSel(null); }}>{t('del')}</Btn>
                  </div>
                </div>
              )}
            </Panel>
            <Panel testid="sc-seq-panel" title={t('seq_t')}>
              {chains.length || canvas.seq.length ? (
                <ul className="sc-list" data-testid="sc-seq-list">{canvas.seq.map((s: any) => (
                  <li key={s.from + s.to}><b>{nameOf(s.from)}</b>→<b>{nameOf(s.to)}</b>
                    <button type="button" className="sc-x" disabled={dis} aria-label={t('seq_remove', { from: nameOf(s.from), to: nameOf(s.to) })} onClick={() => save(removeSequence(canvas, s.from, s.to), 'seq')}>×</button></li>))}</ul>
              ) : <span className="sc-muted">{t('seq_none')}</span>}
              <div className="sc-row sc-mt"><Btn testid="sc-apply" kind="primary" disabled={dis || !canvas.seq.length} onClick={apply}>{t('seq_apply')}</Btn></div>
            </Panel>
            <Panel testid="sc-group" title={t('group_t')}>
              {groups.groups.length ? (
                <ul className="sc-list" data-testid="sc-group-list">{groups.groups.map((g: any) => (
                  <li key={g.id}><Check testid={'sc-tick-' + g.id} checked={ticked.includes(g.id)} onChange={(v: any) => setTicked(v ? [...ticked, g.id] : ticked.filter((x: any) => x !== g.id))}>{g.name}</Check><span className="sc-muted sc-push">{t('group_n', { n: g.ids.length })}</span></li>))}</ul>
              ) : <span className="sc-muted">{t('group_none')}</span>}
              {groups.groups.length ? <span className="sc-muted">{t('ungrouped', { n: groups.ungrouped.length })}</span> : null}
              {stale.length ? <div className="sc-stale"><Note kind="warn" testid="sc-stale">{t('stale', { n: stale.length })}</Note></div> : null}
              <div className="sc-row sc-mt">
                <Btn testid="sc-group-gantt" disabled={!groups.groups.length} onClick={() => groupGantt('block')}>{t('group_gantt')}</Btn>
                <Btn testid="sc-group-wbs" onClick={() => groupGantt('wbs')}>{t('group_wbs')}</Btn>
              </div>
              <div className="sc-row sc-mt">
                <Btn testid="sc-filter" kind="primary" disabled={!filterIds || !filterIds.size} title={!filterIds ? t('filter_none') : ''} onClick={() => showOnGantt([...filterIds], ticked.map(nameOf).join(', '))}>{t('filter_show')}</Btn>
                <Btn testid="sc-filter-all" onClick={() => api.app && clearFilter(api.app)}>{t('filter_all')}</Btn>
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </Root>
  );
}
