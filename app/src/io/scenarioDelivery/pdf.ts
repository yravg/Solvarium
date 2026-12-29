import { strToU8, zlibSync, strFromU8 } from 'fflate';
import { need } from './model.ts';

export type ReviewFont = 'normal' | 'bold' | 'mono' | 'serif';

export type ReviewPageItem =
  | { k: 'box'; x: number; y: number; w: number; h: number; col: string; group?: number }
  | { k: 'line'; x: number; y: number; X: number; Y: number; w: number; col: string; group?: number }
  | { k: 'text'; x: number; y: number; v: string; size: number; col: string; font: ReviewFont; max: number; group?: number };

export interface ReviewPage {
  section: string;
  title: string;
  caption: string;
  note: string;
  lines: string[];
  night: boolean;
  items: ReviewPageItem[];
  tag?: string;
  template?: string;
}

export interface ReviewPdfResult {
  bytes: Uint8Array;
  glyphs: Record<string, string>;
}

const n = (x: number): string => String(Math.round(x * 1000) / 1000);
const rgb = (hex: string): string => [1, 3, 5].map(i => n(parseInt(hex.substring(i, i + 2), 16) / 255)).join(' ');
const win = new Map<string, number>(Array.from('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ').map((c, i) => [c, [128, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 158, 159][i]]));
const hex = (bytes: ArrayLike<number>): string => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

function raster(t: Extract<ReviewPageItem, { k: 'text' }>): string {
  need(typeof document !== 'undefined', 'Create the first copy in the browser to capture these characters.');
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const w = Math.ceil(t.max * 2), h = Math.ceil(t.size * 3); canvas.width = w; canvas.height = h;
  ctx.font = `${t.font === 'bold' || t.font === 'serif' ? 'bold ' : ''}${2 * t.size}px ${t.font === 'mono' ? 'monospace' : t.font === 'serif' ? 'Times New Roman,serif' : 'Arial, sans-serif'}`;
  ctx.fillText(t.v, 0, Math.round(2.15 * t.size), w);
  const pixels = ctx.getImageData(0, 0, w, h).data, stride = Math.ceil(w / 8), bits = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (pixels[4 * (y * w + x) + 3] > 91) bits[y * stride + (x >> 3)] |= 128 >> (x % 8);
  return btoa(strFromU8(bits, true));
}

export function reviewPdf(pages: ReviewPage[], saved?: Record<string, string>): ReviewPdfResult {
  const objs: string[] = [], glyphs: Record<string, string> = {}, fonts: Record<ReviewFont, string> = { normal: 'F1', bold: 'F2', mono: 'F3', serif: 'F4' };
  const classic = pages[0]?.template === 'classic';
  const add = (body: string): number => objs.push(body);
  const stream = (head: string, body: string): string => `<< ${head} /Length ${body.length} >>\nstream\n${body}\nendstream`;
  add('<< /Type /Catalog /Pages 2 0 R >>'); add('');
  for (const font of ['Helvetica', 'Helvetica-Bold', 'Courier', ...(classic ? ['Times-Bold'] : [])]) add(`<< /Type /Font /Subtype /Type1 /Encoding /WinAnsiEncoding /BaseFont /${font} >>`);
  const kids: number[] = [];
  for (const page of pages) {
    const cmd = ['q 0.75 0 0 0.75 0 0 cm'], images: string[] = [];
    for (const t of page.items) {
      const x = n(t.x), y = n(810 - t.y), color = rgb(t.col);
      if (t.k === 'box') cmd.push(`${color} rg ${x} ${n(810 - t.y - t.h)} ${n(t.w)} ${n(t.h)} re f`);
      else if (t.k === 'line') cmd.push(`${color} RG ${n(t.w)} w 1 J ${x} ${y} m ${n(t.X)} ${n(810 - t.Y)} l S`);
      else {
        const bytes = Array.from(t.v, c => win.get(c) || c.codePointAt(0) || 0);
        if (bytes.every(b => b <= 255)) cmd.push(`BT /${fonts[t.font]} ${n(t.size)} Tf ${color} rg ${x} ${y} Td <${hex(bytes)}> Tj ET`);
        else {
          const key = JSON.stringify([t.v, t.size, t.font, t.max]);
          const b64 = glyphs[key] || (saved ? saved[key] : raster(t));
          const w = Math.ceil(t.max * 2), h = Math.ceil(t.size * 3);
          need(typeof b64 === 'string' && b64.length < 200000, 'The saved PDF lettering cannot be replayed.');
          const bitmap = strToU8(atob(b64), true);
          need(bitmap.length === Math.ceil(w / 8) * h, 'Invalid PDF lettering.'); glyphs[key] = b64;
          const id = add(stream(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ImageMask true /Decode [1 0] /BitsPerComponent 1 /Filter [/ASCIIHexDecode /FlateDecode]`, hex(zlibSync(bitmap)) + '>'));
          const keyName = 'Im' + id; images.push(`/${keyName} ${id} 0 R`);
          cmd.push(`q ${color} rg ${n(w / 2)} 0 0 ${n(h / 2)} ${x} ${n(810 - t.y + (Math.round(2.15 * t.size) - h) / 2)} cm /${keyName} Do Q`);
        }
      }
    }
    cmd.push('Q'); const content = add(stream('', cmd.join('\n')));
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1080 607.5] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R${classic ? ' /F4 6 0 R' : ''} >> /XObject << ${images.join(' ')} >> >> /Contents ${content} 0 R >>`));
  }
  objs[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => k + ' 0 R').join(' ')}] >>`;
  let data = '%PDF-1.4\n', offsets = '0000000000 65535 f \n';
  for (const [i, v] of objs.entries()) { offsets += String(data.length).padStart(10, '0') + ' 00000 n \n'; data += `${i + 1} 0 obj\n${v}\nendobj\n`; }
  const at = data.length;
  data += `xref\n0 ${objs.length + 1}\n${offsets}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`;
  return { bytes: strToU8(data), glyphs };
}
