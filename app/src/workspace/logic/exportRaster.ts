// F12 bitmap and PDF export of the Gantt: PNG / JPEG by drawing the SVG export on a canvas, PDF by putting one JPEG sheet on each page. No dependency.
// The sheets follow the F47 print setup (paper, orientation, margins, fit to N pages wide, header and footer), so a PDF page is the preview page.
// The text is a picture in all three files (not selectable); the SVG and HTML exports keep selectable text.
//   rasterJob(model, fmt, o, tok)   -> { type, scale, quality, pages: [{ svg, ptW, ptH }] } the SVG of every picture (pure, sync)
//   pdfInfo(model, o)               -> { setup, count } what the PDF will hold, for the report
//   finishRaster(built, rasterize)  async: draws every page, returns the build with `bytes` (PNG / JPEG / zip / PDF)
//   rasterizeSvg(svg, { type, quality, scale })  browser only: canvas -> Uint8Array. Self-contained (the tests ship its source into a page).
//   jpegInfo, pngSize, pdfFromJpegs pure byte readers / the PDF writer
import { zipSync } from 'fflate';
import { ganttSvgPages } from '../../analysis/gantt/svgExport.ts';
import { DEFAULT_SETUP, normalizeSetup, pageSizePx, printable, expandTokens } from './printSetup.ts';
import { plan, renderPage } from './printModel.ts';
import { escapeHtml as esc } from '../../util/html.ts';

export interface RasterPage {
  svg: string;
  ptW?: number;
  ptH?: number;
}

export interface RasterJob {
  type: string;
  scale: number;
  quality: number;
  pages: RasterPage[];
  title?: string;
  names?: string[];
}

export interface RasterizeOptions {
  type?: 'png' | 'jpeg';
  quality?: number;
  scale?: number;
}

export interface JpegInfo {
  w: number;
  h: number;
  comps: number;
}

export const RASTER_MAX_SIDE = 16384, RASTER_MAX_PX = 1.2e8; // canvas limits of the browsers (Chrome 16384 a side, about 268 MP); 120 MP keeps memory sane
const MMPX = 96 / 25.4, PT = 0.75; // 96 dpi px -> PDF points

// ---------------------------------------------------------------- the pictures (SVG per file / sheet)
export const setupOf = (o: any): any => normalizeSetup({ ...DEFAULT_SETUP, paper: o.paper, orientation: o.orientation, fit: { mode: +o.fitPages > 0 ? 'pages' : 'actual', n: +o.fitPages || 1 } });
export function pdfInfo(model: any, o: any): { setup: any; count: number } { const setup = setupOf(o); return { setup, count: plan(model, setup).count }; }

const bandText = (t: Record<string, string>, tok: Record<string, any>, x0: number, w: number, y: number): string => ([['left', x0, 'start'], ['center', x0 + w / 2, 'middle'], ['right', x0 + w, 'end']] as Array<[string, number, string]>)
  .map(([k, x, a]) => (t[k].trim() ? `<text x="${+x.toFixed(1)}" y="${+y.toFixed(1)}" text-anchor="${a}">${esc(expandTokens(t[k], tok))}</text>` : '')).join('');

/** one printed sheet as an SVG: white paper, header and footer band, the page SVG scaled by the plan inside the margins. Sheet size = pageSizePx. */
export function sheetSvg(pageSvg: string, pl: any, setup: any, tok: Record<string, any>): string {
  const s = normalizeSetup(setup), sheet = pageSizePx(s.paper, s.orientation), pr = printable(s), mg = s.margins, band = 8 * MMPX;
  const hdr = !!(s.header.left.trim() || s.header.center.trim() || s.header.right.trim()), ftr = !!(s.footer.left.trim() || s.footer.center.trim() || s.footer.right.trim());
  const x0 = mg.left * MMPX, y0 = mg.top * MMPX + (hdr ? band : 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sheet.w}" height="${sheet.h}" viewBox="0 0 ${sheet.w} ${sheet.h}" font-family="sans-serif" font-size="11" fill="#333">`
    + `<rect width="${sheet.w}" height="${sheet.h}" fill="#fff"/>` + (hdr ? bandText(s.header, tok, x0, pr.w, mg.top * MMPX + band * 0.65) : '')
    + `<svg x="${+x0.toFixed(2)}" y="${+y0.toFixed(2)}" width="${pr.w}" height="${pr.h}" viewBox="0 0 ${+(pr.w / pl.scale).toFixed(2)} ${+(pr.h / pl.scale).toFixed(2)}">${pageSvg}</svg>`
    + (ftr ? bandText(s.footer, tok, x0, pr.w, y0 + pr.h + band * 0.65) : '') + '</svg>';
}

export function rasterJob(model: any, fmt: string, o: any, tok: Record<string, any> = {}): RasterJob {
  const base = { type: fmt, scale: +o.scale, quality: +o.quality };
  if (fmt !== 'pdf') return { ...base, pages: ganttSvgPages(model, o.page).map((svg: string) => ({ svg })) };
  const setup = setupOf(o), pl = plan(model, setup), sheet = pageSizePx(setup.paper, setup.orientation);
  return { ...base, pages: pl.pages.map((pg: any) => ({ svg: sheetSvg(renderPage(model, pl, pg), pl, setup, { ...tok, page: pg.n, pages: pl.count }), ptW: sheet.w * PT, ptH: sheet.h * PT })) };
}

// ---------------------------------------------------------------- browser: SVG -> PNG / JPEG
/** Draw the SVG (it carries its own width and height) on a canvas of size x scale, on white. type 'png' | 'jpeg'; quality 0..1 for jpeg. */
export function rasterizeSvg(svg: string, { type = 'png', quality = 0.92, scale = 2 }: RasterizeOptions = {}): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const m = /<svg[^>]*?\swidth="([\d.]+)"[^>]*?\sheight="([\d.]+)"/.exec(svg);
    if (!m) { reject(new Error('The picture has no size.')); return; }
    const w = Math.ceil(+m[1] * scale), h = Math.ceil(+m[2] * scale);
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })), img = new Image();
    img.onload = () => {
      try {
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        cv.toBlob(b => (b ? b.arrayBuffer().then(buf => resolve(new Uint8Array(buf)), reject) : reject(new Error('The browser could not encode the picture.'))), type === 'jpeg' ? 'image/jpeg' : 'image/png', quality);
      } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('The browser could not draw the SVG.')); };
    img.src = url;
  });
}

// ---------------------------------------------------------------- byte readers
/** width, height and component count from the first SOF marker of a JPEG */
export function jpegInfo(b: Uint8Array | null | undefined): JpegInfo {
  if (!b || b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) throw new Error('Not a JPEG picture.');
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xFF) { i++; continue; }
    const mk = b[i + 1];
    if (mk === 0xFF || (mk >= 0xD0 && mk <= 0xD9) || mk === 1) { i += mk === 0xFF ? 1 : 2; continue; }
    if (mk >= 0xC0 && mk <= 0xCF && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) return { w: (b[i + 7] << 8) | b[i + 8], h: (b[i + 5] << 8) | b[i + 6], comps: b[i + 9] };
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  throw new Error('Not a JPEG picture: no frame header.');
}
export function pngSize(b: Uint8Array | null | undefined): { w: number; h: number } {
  const sig = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
  if (!b || b.length < 24 || sig.some((v, i) => b[i] !== v)) throw new Error('Not a PNG picture.');
  const u = (i: number): number => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  return { w: u(16), h: u(20) };
}

// ---------------------------------------------------------------- PDF writer
const num = (x: number): string => String(+x.toFixed(2));
/** pages: [{ jpeg: Uint8Array, w, h }] (w, h = page size in points; the picture fills the page) -> Uint8Array of a PDF 1.4 file. Objects: 1 catalog, 2 pages, then page / content / image per page, then info. */
export function pdfFromJpegs(pages: Array<{ jpeg: Uint8Array; w: number; h: number }>, { title = '' }: { title?: string } = {}): Uint8Array {
  if (!pages || !pages.length) throw new Error('A PDF needs at least one page (no page given).');
  const enc = new TextEncoder(), chunks: Uint8Array[] = [], off: number[] = [];
  let len = 0;
  const push = (x: string | Uint8Array): void => { const u = typeof x === 'string' ? enc.encode(x) : x; chunks.push(u); len += u.length; };
  const obj = (n: number, dict: string, stream?: string | Uint8Array): void => { off[n] = len; push(n + ' 0 obj\n' + dict + (stream ? '\nstream\n' : '\n')); if (stream) { push(stream); push('\nendstream\n'); } push('endobj\n'); };
  push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, 0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A])); // %PDF-1.4 and a binary comment line
  const n = pages.length, info = 3 + 3 * n;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [' + pages.map((_, i) => (3 + 3 * i) + ' 0 R').join(' ') + '] /Count ' + n + ' >>');
  pages.forEach((p, i) => {
    const { w, h, comps } = jpegInfo(p.jpeg), cs = comps === 1 ? '/DeviceGray' : comps === 3 ? '/DeviceRGB' : null;
    if (!cs) throw new Error('This JPEG has ' + comps + ' colour components; only grey and RGB are supported.');
    const draw = 'q ' + num(p.w) + ' 0 0 ' + num(p.h) + ' 0 0 cm /Im0 Do Q', b = 3 + 3 * i;
    obj(b, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + num(p.w) + ' ' + num(p.h) + '] /Resources << /XObject << /Im0 ' + (b + 2) + ' 0 R >> >> /Contents ' + (b + 1) + ' 0 R >>');
    obj(b + 1, '<< /Length ' + draw.length + ' >>', draw);
    obj(b + 2, '<< /Type /XObject /Subtype /Image /Width ' + w + ' /Height ' + h + ' /ColorSpace ' + cs + ' /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length + ' >>', p.jpeg);
  });
  obj(info, '<< /Producer (Solvarium) /Title (' + String(title).replace(/[^\x20-\x7e]/g, '?').replace(/[()\\]/g, '\\$&') + ') >>');
  const x = len, size = info + 1;
  push('xref\n0 ' + size + '\n0000000000 65535 f \n' + off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')
    + 'trailer\n<< /Size ' + size + ' /Root 1 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + x + '\n%%EOF\n');
  const out = new Uint8Array(len); let at = 0; for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

// ---------------------------------------------------------------- finish a build (async: the canvas)
/** built = buildExport(...) of png / jpeg / pdf (built.raster set). rasterize(svg, { type, quality, scale }) -> Uint8Array; the browser's canvas by default. */
export async function finishRaster(built: any, rasterize: (svg: string, opts: RasterizeOptions) => Promise<Uint8Array> = rasterizeSvg): Promise<any> {
  const r = built.raster; if (!r) return built;
  const type: 'png' | 'jpeg' = r.type === 'png' ? 'png' : 'jpeg', imgs: Uint8Array[] = [];
  for (const p of r.pages) {
    const m = /<svg[^>]*?\swidth="([\d.]+)"[^>]*?\sheight="([\d.]+)"/.exec(p.svg)!, w = Math.ceil(+m[1] * r.scale), h = Math.ceil(+m[2] * r.scale);
    if (w > RASTER_MAX_SIDE || h > RASTER_MAX_SIDE || w * h > RASTER_MAX_PX) throw new Error('The picture is too large to draw (' + w + ' x ' + h + ' px; the limit is ' + RASTER_MAX_SIDE + ' px a side and ' + RASTER_MAX_PX / 1e6 + ' megapixels). Use a smaller scale or a page size.');
    imgs.push(await rasterize(p.svg, { type, quality: r.quality, scale: r.scale }));
  }
  let bytes: Uint8Array;
  if (r.type === 'pdf') bytes = pdfFromJpegs(imgs.map((jpeg, i) => ({ jpeg, w: r.pages[i].ptW, h: r.pages[i].ptH })), { title: r.title });
  else if (imgs.length > 1) bytes = zipSync(Object.fromEntries(r.names.map((n: string, i: number) => [n, imgs[i]])));
  else bytes = imgs[0];
  return { ...built, bytes, raster: null };
}
