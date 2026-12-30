// G36 site canvas: PDF background pages (C-01). Browser only: the reader (unpdf, pdf.js inside, already a dependency for GEN-001) is loaded
// when a PDF is opened, never with the shell. The file stays in the project; nothing is sent anywhere.
//   countPages(bytes) -> number of pages
//   readMarkups(bytes, page) -> board rectangles of the page's markups (markup.js); [] when it has none
//   renderPage(bytes, page, maxSide = 1600) -> PNG data URL of that page (1-based), longest side maxSide px
import { markupRects } from './markup.ts';
async function open(bytes: ArrayBufferLike | ArrayLike<number>): Promise<any> {
  const { getDocumentProxy } = await import('unpdf');
  return getDocumentProxy(new Uint8Array(bytes as ArrayBuffer));
}
export async function countPages(bytes: ArrayBufferLike | ArrayLike<number>): Promise<number> {
  const doc = await open(bytes);
  const n = doc.numPages;
  if (doc.destroy) await doc.destroy();
  return n;
}
export async function renderPage(bytes: ArrayBufferLike | ArrayLike<number>, page: number, maxSide = 1600): Promise<string> {
  const doc = await open(bytes);
  try {
    const p = await doc.getPage(Math.min(Math.max(1, page | 0), doc.numPages));
    const base = p.getViewport({ scale: 1 }), viewport = p.getViewport({ scale: maxSide / Math.max(base.width, base.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await p.render({ canvas, canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL('image/png');
  } finally { if (doc.destroy) await doc.destroy(); }
}
export async function readMarkups(bytes: ArrayBufferLike | ArrayLike<number>, page: number) {
  const doc = await open(bytes);
  try {
    const p = await doc.getPage(Math.min(Math.max(1, page | 0), doc.numPages));
    return markupRects(await p.getAnnotations(), { view: p.view, rotate: p.rotate });
  } finally { if (doc.destroy) await doc.destroy(); }
}
