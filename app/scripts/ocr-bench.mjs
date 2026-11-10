// OCR-02: score the installed OCR engine on fixed synthetic scans, the way the app runs it (Chromium, io/fieldPdf.js ocrText, files from
// app/public/ocr). Seven pages of planner paperwork text (dates, activity IDs, percentages, amounts), each drawn with one known defect:
// clean, small print, skew, low contrast, speckle, blur, and one clean page in Indonesian. No client text. The score is the character error rate over all pages.
//   node scripts/ocr-assets.mjs && node scripts/ocr-bench.mjs [--out result.json]
// Two runs on the same machine are compared by scripts/ocr-watch.mjs --judge; the number is not compared across machines (fonts differ).
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { cer } from './ocr-watch.mjs';
import { readPin } from './ocr-assets.mjs';

export const PAGES = [
  { kind: 'clean', lines: ['Notice of delay dated 3 February 2025', 'The Contractor shall reply within 14 days of this notice.'] },
  { kind: 'small', lines: ['Activity A1040 Piling zone 2 is 65% complete as of 12/03/2025', 'Remaining duration 8 working days, total float -3'] },
  { kind: 'skew', lines: ['Extension of time claimed: 21 calendar days under clause 8.5', 'Revised completion date 30 September 2025'] },
  { kind: 'faint', lines: ['Daily report 17 April 2025: crane C2 idle 4 hours, rain', 'Concrete pour slab L3 deferred to 18/04/2025'] },
  { kind: 'speckle', lines: ['Interim payment certificate no. 7 amount 1,284,500.00', 'Retention 5% released on taking over'] },
  { kind: 'blur', lines: ['Minutes of meeting 22: baseline revision B3 approved', 'Next progress update due Friday 9 May 2025'] },
  { kind: 'indonesian', lines: ['Berita acara serah terima pekerjaan tanggal 14 Maret 2025', 'Keterlambatan pengecoran lantai 3 selama 6 hari kerja akibat hujan'] },
];

const PORT = 33979, URL0 = 'http://127.0.0.1:' + PORT + '/';
const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
try {
  for (let i = 0; ; i++) { try { if ((await fetch(URL0)).ok) break; } catch { /* not up yet */ } if (i > 120) throw new Error('vite did not start'); await new Promise(r => setTimeout(r, 500)); }
  const browser = await chromium.launch(), page = await browser.newPage();
  await page.goto(URL0 + 'ocr/ocr.build.json');
  const LANGS = process.argv.includes('--langs') ? process.argv[process.argv.indexOf('--langs') + 1] : ''; // an experiment: another model set, its files already in public/ocr
  const got = await page.evaluate(async ([PAGES, LANGS]) => {
    const m = await import('/src/io/fieldPdf.js');
    let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648; // fixed speckle
    const render = async () => PAGES.map((p) => {
      const c = document.createElement('canvas'); c.width = 1400; c.height = 400;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      if (p.kind === 'skew') { x.translate(0, 30); x.rotate(1.5 * Math.PI / 180); }
      if (p.kind === 'blur') x.filter = 'blur(1.2px)';
      x.fillStyle = p.kind === 'faint' ? '#8a8a8a' : '#000'; x.font = (p.kind === 'small' ? 20 : 36) + 'px serif';
      p.lines.forEach((l, i) => x.fillText(l, 40, 140 + i * 70));
      x.setTransform(1, 0, 0, 1, 0, 0); x.filter = 'none';
      if (p.kind === 'speckle') { x.fillStyle = '#000'; for (let i = 0; i < 900; i++) x.fillRect(Math.floor(rnd() * c.width), Math.floor(rnd() * c.height), 2, 2); }
      return { width: c.width, height: c.height, rgba: x.getImageData(0, 0, c.width, c.height).data, image: c };
    });
    return m.ocrText(new TextEncoder().encode('%PDF-1.4 synthetic'), { render, maxChars: 100000, ...(LANGS ? { reader: () => m.tesseractReader(LANGS) } : {}) });
  }, [PAGES, LANGS]);
  await browser.close();
  const read = Object.fromEntries(got.text.split(/\n(?=\[page \d+\] )/).map(b => { const m = /^\[page (\d+)\] ([\s\S]*)$/.exec(b); return [m[1], m[2]]; }));
  const perPage = PAGES.map((p, i) => ({ kind: p.kind, cer: Math.round(cer(p.lines.join(' '), read[i + 1] || '') * 10000) / 10000 }));
  const truth = PAGES.map(p => p.lines.join(' ')).join(' '), all = PAGES.map((_, i) => read[i + 1] || '').join(' ');
  const pin = readPin(), out = { cer: Math.round(cer(truth, all) * 10000) / 10000, confidence: got.ocr.confidence, pages: PAGES.length, perPage, engine: pin.engine.version, core: pin.core.version, lang: pin.lang.package + '@' + pin.lang.version };
  console.log(JSON.stringify(out, null, 2));
  const o = process.argv.indexOf('--out'); if (o > 0) writeFileSync(process.argv[o + 1], JSON.stringify(out, null, 2) + '\n');
} finally { try { process.kill(-vite.pid); } catch { /* already gone */ } }
