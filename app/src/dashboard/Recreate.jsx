// AUTO-DASH A05 (AD-80..84): "Recreate from…" under + Page. Drop or paste an image, a video (key frames by scene change, video element +
// canvas) or a link (server/linkSnap.mjs). Consent line before sending; the picture goes to the active model only as input and is not kept.
// The spec table shows form, binding and confidence per tile; below 0.6 the user picks the binding; Accept adds the page (one undo step).
// Logic: recreate.js. Viewers can preview; Accept needs edit rights.
import React from 'react';
import { tr } from '../i18n/index.js';
import * as R from './recreate.js';

const RW = 96, RH = 64, MAXPX = 1600;
const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(tr('ws.wc.rec_bad_img'))); i.src = src; });
const canvasOf = (el, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(el, 0, 0, w, h); return c; };
// every picture is re-encoded through a canvas: what reaches the model is pixels, never the original file bytes
const encode = (el, w0, h0) => { const k = Math.min(1, MAXPX / Math.max(w0, h0)), c = canvasOf(el, Math.round(w0 * k), Math.round(h0 * k)); return { type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] }; };
const rasterFrom = (el) => { const d = canvasOf(el, RW, RH).getContext('2d').getImageData(0, 0, RW, RH); return { width: RW, height: RH, data: d.data }; };

async function fromImage(file) {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!R.sniffImage(head)) throw new Error(tr('ws.wc.rec_bad_img'));
  const url = URL.createObjectURL(file);
  try { const i = await loadImg(url); return { images: [encode(i, i.naturalWidth, i.naturalHeight)], raster: rasterFrom(i), thumb: canvasOf(i, 240, Math.round(240 * i.naturalHeight / i.naturalWidth)).toDataURL() }; } finally { URL.revokeObjectURL(url); }
}
async function fromVideo(file) {
  const url = URL.createObjectURL(file), v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.src = url;
  try {
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error(tr('ws.wc.rec_bad_video'))); });
    const N = 24, greys = [], shots = [];
    for (let k = 0; k < N; k++) {
      v.currentTime = (v.duration || 1) * (k + 0.5) / N;
      await new Promise(ok => { v.onseeked = ok; });
      const d = canvasOf(v, 32, 18).getContext('2d').getImageData(0, 0, 32, 18).data, g = [];
      for (let i = 0; i < d.length; i += 4) g.push((d[i] + d[i + 1] + d[i + 2]) / 3);
      greys.push(g); shots.push({ img: encode(v, v.videoWidth, v.videoHeight), raster: rasterFrom(v) });
    }
    const pick = R.pickKeyFrames(greys).map(i => shots[i]);
    return { images: pick.map(s => s.img), raster: pick[0].raster, frames: pick.length };
  } finally { URL.revokeObjectURL(url); }
}

// our board as the look score sees it: the page drawn by the real Grid off screen, turned into one SVG by Board's PNG export (pageSvg),
// then to an RW x RH raster without its 30 px header band. -> Promise<raster | null> (null: the schematic of recreate.js stays)
const HEAD = 30;
const boardRaster = (grid, pageSvg) => new Promise((ok) => {
  const p = pageSvg(grid, ''), img = new Image();
  img.onload = () => { const c = document.createElement('canvas'); c.width = RW; c.height = RH; const g = c.getContext('2d'); g.drawImage(img, 0, HEAD, p.w, p.h - HEAD, 0, 0, RW, RH); try { ok({ width: RW, height: RH, data: g.getImageData(0, 0, RW, RH).data }); } catch { ok(null); } };
  img.onerror = () => ok(null);
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.text);
});

export default function Recreate({ b, ro, onPage, Grid, pageSvg }) {
  const shotRef = React.useRef(null), [ours, setOurs] = React.useState(null);
  const [st, setSt] = React.useState({ busy: false, err: '', src: null, res: null, answers: {} });
  const [link, setLink] = React.useState(''), [pending, setPending] = React.useState(null);
  const mdl = b.modelChat ? b.modelChat() : null, vision = !!(mdl && mdl.vision);
  const env = { project: b.project, schedule: b.schedule, ctx: b.ctx };
  const take = async (file) => {
    const c = R.checkInput({ name: file.name, type: file.type, size: file.size });
    if (!c.ok) return setSt({ ...st, err: c.reason });
    try { setPending({ ...(c.kind === 'image' ? await fromImage(file) : await fromVideo(file)), label: file.name }); setSt({ busy: false, err: '', src: null, res: null, answers: {} }); } catch (e) { setSt({ ...st, err: e.message }); }
  };
  const readLink = async () => {
    const c = R.checkInput({ url: link });
    if (!c.ok) return setSt({ ...st, err: c.reason });
    setSt({ ...st, busy: true, err: '' });
    try {
      const r = await fetch('/api/recreate/link', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: c.url }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || tr('ws.wc.rec_link_fail'));
      if (j.login) { setSt({ busy: false, err: '', src: null, res: null, answers: {}, login: true }); return; }
      setPending(j.kind === 'image' ? { images: [{ type: j.type, data: j.data }], label: c.url } : { text: j.text, label: c.url });
      setSt({ busy: false, err: '', src: null, res: null, answers: {} });
    } catch { setSt({ busy: false, err: tr('ws.wc.rec_link_fail'), src: null, res: null, answers: {} }); }
  };
  const send = async () => {
    const src = pending; setPending(null); setSt({ busy: true, err: '', src, res: null, answers: {} });
    const res = await R.recreate(env, src, vision ? (msgs) => mdl.chat('You read dashboards as JSON structure.', msgs).then(r => r.text) : null);
    setSt({ busy: false, err: '', src, res, answers: {} });
  };
  const answer = (i, id) => { const answers = { ...st.answers, [i]: id }; setSt({ ...st, answers, res: { ...st.res, ...R.buildPage(env, st.res.spec, answers) } }); };
  const res = st.res, raster = st.src && st.src.raster;
  React.useEffect(() => { // re-rendered for every answered binding; charts lay out in the next frames
    setOurs(null);
    if (!res || !res.page || !raster || !Grid || !pageSvg) return undefined;
    let live = true;
    const t = setTimeout(() => { const g = shotRef.current && shotRef.current.querySelector('[data-testid=dash-rec-shot]'); if (g) boardRaster(g, pageSvg).then(r => { if (live) setOurs(r && { page: res.page, r }); }); }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [res && res.page, raster]);
  const m = res && res.page ? R.matchScore(res.spec, res.page, raster, ours && ours.page === res.page ? ours.r : null) : null;
  const pct = (v) => (v == null ? '—' : v.toFixed(2));
  return (
    <section className="dshb-gen dshb-rec" aria-label={tr('ws.wc.rec_title')} data-testid="dash-rec">
      <h4>{tr('ws.wc.rec_title')}</h4>
      {!vision ? <p className="dshb-warn" role="alert" data-testid="dash-rec-novision"><b>{tr('ws.wc.rec_novision_t')}</b> {tr('ws.wc.rec_novision')}</p> : null}
      <label className="drop" data-testid="dash-rec-drop" tabIndex={0} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) take(f); }}
        onPaste={e => { const f = [...e.clipboardData.files][0]; if (f) take(f); }}>
        {tr('ws.wc.rec_drop')}
        <input type="file" accept={[...R.IMAGE_TYPES, ...R.VIDEO_TYPES].join(',')} data-testid="dash-rec-file" className="sr-only" onChange={e => { const f = e.target.files[0]; if (f) take(f); e.target.value = ''; }} />
      </label>
      <div className="dshb-row">
        <input type="url" value={link} placeholder={tr('ws.wc.rec_link_ph')} aria-label={tr('ws.wc.rec_link')} data-testid="dash-rec-link" onChange={e => setLink(e.target.value)} />
        <button type="button" className="btn sm" disabled={!link || st.busy} onClick={readLink} data-testid="dash-rec-link-go">{tr('ws.wc.rec_link')}</button>
      </div>
      {st.login ? <p className="dshb-warn" data-testid="dash-rec-login"><b>{tr('ws.wc.rec_login_t')}</b> {tr('ws.wc.rec_login')}</p> : null}
      {pending ? <div className="dshb-row" data-testid="dash-rec-consent">
        {pending.thumb ? <img src={pending.thumb} alt={tr('ws.wc.rec_thumb')} className="thumb" /> : null}
        <span className="dim">{tr('ws.wc.rec_consent', { p: mdl ? mdl.name : '—', s: pending.frames ? tr('ws.wc.rec_frames', { n: pending.frames }) : pending.label })}</span>
        <button type="button" className="btn sm primary" disabled={!vision} onClick={send} data-testid="dash-rec-send">{tr('ws.wc.rec_send')}</button>
        <button type="button" className="btn sm" onClick={() => setPending(null)}>{tr('ws.wc.rec_cancel')}</button>
      </div> : <span className="dim">{tr('ws.wc.rec_never')}</span>}
      {st.busy ? <p className="m" role="status">{tr('ws.wc.rec_busy')}</p> : null}
      {st.err ? <p className="dshb-warn" role="alert" data-testid="dash-rec-err">{st.err}</p> : null}
      {res && !res.page ? <p className="dshb-warn" role="alert" data-testid="dash-rec-fail">{res.empty ? <><b>{tr('ws.wc.rec_empty_t')}</b> {tr('ws.wc.rec_empty')}</> : res.reasons.join('; ')}</p> : null}
      {res && res.page ? <>
        {raster && Grid ? <div ref={shotRef} aria-hidden="true" inert="" style={{ position: 'fixed', left: -10000, top: 0, width: 1200, pointerEvents: 'none' }}><Grid page={res.page} b={b} edit={false} onPage={() => {}} testid="dash-rec-shot" /></div> : null}
        <table className="tbl" data-testid="dash-rec-spec"><thead><tr><th>{tr('ws.wc.rec_slot')}</th><th>{tr('ws.wc.rec_form')}</th><th>{tr('ws.wc.rec_binding')}</th><th>{tr('ws.wc.rec_conf')}</th></tr></thead>
          <tbody>{res.spec.tiles.map((t, i) => { const c = res.conf[i], v = Math.min(c.form, c.source, c.period), ask = res.asks.find(a => a.i === i), w = res.page.widgets[i]; return (
            <tr key={i} data-testid={'dash-rec-row-' + i}><td>{(i + 1) + ' · ' + t.title}</td><td>{t.seen === (w && w.form) ? t.seen : t.seen + ' → ' + (w ? w.form : '?')}</td>
              <td>{ask ? <select aria-label={tr('ws.wc.rec_ask', { n: i + 1 })} data-testid={'dash-rec-ask-' + i} value="" onChange={e => answer(i, e.target.value)}>
                <option value="" disabled>{tr('ws.wc.rec_ask', { n: i + 1 })}</option>{ask.options.map(o => <option key={o.id} value={o.id}>{o.id + ' ' + o.title}</option>)}</select> : (w ? w.title : '')}</td>
              <td><span className="conf" aria-hidden="true"><i style={{ width: v * 100 + '%', background: v < R.ASK ? 'var(--amber, #B45309)' : 'var(--accent)' }} /></span> {v.toFixed(2)}{v < R.ASK && ask ? ' · ' + tr('ws.wc.rec_asks') : ''}</td></tr>); })}</tbody></table>
        <div className="dshb-row" data-testid="dash-rec-score" data-look={m.look ? (ours && ours.page === res.page ? 'board' : 'schematic') : 'none'}>
          <b className="rec-score">{pct(m.score)}</b>
          <span className="dim">{m.look ? tr('ws.wc.rec_parts', { s: pct(m.structure.score), l: pct(m.look.score) }) : tr('ws.wc.rec_parts_nolook', { s: pct(m.structure.score) })}</span>
          <span className="sp" />
          <button type="button" className="btn sm" onClick={() => { setSt({ busy: false, err: '', src: null, res: null, answers: {} }); }}>{tr('ws.wc.rec_cancel')}</button>
          <button type="button" className="btn sm primary" disabled={ro || !res.ok || res.asks.length > 0} title={ro ? tr('ws.wc.rec_locked') : res.asks.length ? tr('ws.wc.rec_answer_first') : !res.ok ? res.reasons.join('; ') : undefined}
            data-testid="dash-rec-accept" onClick={() => { onPage(res.page, tr('ws.wc.rec_undo')); setSt({ busy: false, err: '', src: null, res: null, answers: {} }); }}>{tr('ws.wc.rec_accept')}</button>
        </div>
        <span className="dim">{tr('ws.wc.rec_counts', { s: m.structure.counts.slots.join(' / '), f: m.structure.counts.forms.join(' / '), t: pct(m.structure.parts.titles), g: pct(m.structure.parts.grid) })}</span>
        {[...res.notes, ...m.diffs, ...res.reasons].length ? <ul className="dshb-prev" data-testid="dash-rec-diffs">{[...res.notes, ...m.diffs, ...res.reasons].slice(0, 12).map((d, i) => <li key={i}>{d}</li>)}</ul> : null}
      </> : null}
    </section>);
}
