#!/usr/bin/env node
// Frame-by-frame check of a rendered film, for what `om qa` misses (week 1: one-frame position jumps, end cards that
// blink, layouts that overlap for 1-3 frames). Reads the MP4 itself, grey and small, and measures how much each frame
// differs from the one before.
//   node tools/framecheck.mjs <film.mp4> [--cuts 3.0,6.0]   (--cuts: times of intended hard cuts, accepted as spikes)
// Reports:
//   SPIKE  a frame that changes far more than its neighbours (a jump, a blink, a pop, or a hard cut). Every spike that is
//          not a listed --cuts time is a failure: look at the frames either side.
//   BLINK  a spike followed within 3 frames by a change of similar size back (something appears and vanishes, or dips)
//   FREEZE a stretch of 1.0 s or more where nothing changes (dead air unless it is a reading hold with a reason)
// Exit 1 when there is an unlisted SPIKE or any BLINK.
import { spawn, execFileSync } from 'node:child_process';
const file = process.argv[2];
if (!file) { console.error('usage: node tools/framecheck.mjs <film.mp4> [--cuts t1,t2]'); process.exit(2); }
const ci = process.argv.indexOf('--cuts');
const cuts = ci > 0 ? process.argv[ci + 1].split(',').map(Number) : [];
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'json', file], { encoding: 'utf8' })).streams[0];
const fps = probe.r_frame_rate.split('/').reduce((a, b) => a / b);
const W = 180, H = Math.round(probe.height * W / probe.width / 2) * 2, N = W * H;
const ff = spawn('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-']);
const chunks = []; ff.stdout.on('data', (c) => chunks.push(c));
await new Promise((r) => ff.on('close', r));
const buf = Buffer.concat(chunks), frames = Math.floor(buf.length / N);
const diff = [0];
for (let f = 1; f < frames; f++) {
  let s = 0; const a = (f - 1) * N, b = f * N;
  for (let i = 0; i < N; i++) s += Math.abs(buf[b + i] - buf[a + i]);
  diff.push(s / N);
}
const t = (f) => (f / fps).toFixed(2);
const near = (f) => cuts.some((c) => Math.abs(c - f / fps) <= 1.5 / fps);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] || 0; };
const out = []; let bad = 0;
for (let f = 1; f < frames; f++) {
  const around = [...diff.slice(Math.max(1, f - 4), f), ...diff.slice(f + 1, f + 5)];
  const base = Math.max(med(around), 0.15);
  if (diff[f] > 3 && diff[f] > 6 * base) {
    const back = diff.slice(f + 1, f + 4).findIndex((d) => d > 0.5 * diff[f]);
    if (back >= 0 && !near(f)) { out.push(`BLINK  ${t(f)} s: ${diff[f].toFixed(1)} then ${diff[f + 1 + back].toFixed(1)} at ${t(f + 1 + back)} s`); bad++; }
    else if (near(f)) out.push(`cut    ${t(f)} s (listed)`);
    else { out.push(`SPIKE  ${t(f)} s: ${diff[f].toFixed(1)} vs ~${base.toFixed(2)} around`); bad++; }
  }
}
let run = 0;
for (let f = 1; f <= frames; f++) {
  if (f < frames && diff[f] < 0.05) { run++; continue; }
  if (run >= fps) out.push(`FREEZE ${t(f - run)}-${t(f)} s (${(run / fps).toFixed(1)} s)`);
  run = 0;
}
console.log(`${file}: ${frames} frames at ${fps} fps`);
console.log(out.length ? out.join('\n') : 'no spikes, blinks or freezes');
console.log(bad ? `FAIL framecheck: ${bad} unlisted spike(s) or blink(s)` : 'PASS framecheck');
process.exit(bad ? 1 : 0);
