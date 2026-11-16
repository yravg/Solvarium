// The om-score (ABC) for the film: minimal techno at 120 BPM, every stretch exactly the picture's length in eighths.
// usage: node data/apply-score.mjs (writes it into both index.html files)
// Round 3: hook 0-3 s, burst 3-5 (stops half a beat early), engine 5-8.5 (half-time build, clap roll into the drop),
// lock 8.5-9.5 (the drop), audit 9.5-12.5, fold 12.5-14.75 (kick on the end lines 12.5, 13.0, 13.5, then the ring).
const SEG = [
  ['hook', 12, '!mf!', { KK: 'C,,2 C,,2 C,,2 C,,2 C,,2 C,,2', HT: 'z ^A,, z ^A,, z ^A,, z ^A,, z ^A,, z ^A,,', CL: 'z12', BS: 'z12', ST: 'z4 [Ace]/z/z z2 [Ace]/z/z z2' }],
  ['burst', 8, '!f!', { KK: 'C,,2 C,,2 C,,2 C,, z', HT: 'z ^A,, z ^A,, z ^A,, z z', CL: 'z2 ^D,,2 z2 ^D,, z', BS: 'A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ A,,/A,,/ z', ST: '[Ace]/z/z [Ace]/z/z [Ace]/z/z [Ace]/z/ z' }],
  ['engine', 14, '!p!', { KK: 'C,,2 z2 C,,2 z2 C,,2 z2 C,,2', HT: 'z ^F,, z ^F,, z ^F,, z ^F,, z ^F,, z ^F,, z ^F,,', CL: 'z8 ^D,,/^D,,/^D,,/^D,,/ ^D,,/^D,,/^D,,/^D,,/ ^D,,2', BS: 'A,,2 A,,2 A,,2 A,,2 A,,2 A,,2 A,,2', ST: '!filter(! [Ace]12 !filter)! z2' }],
  ['lock', 4, '!ff!', { KK: 'C,,2 C,,2', HT: 'z ^A,, z ^A,,', CL: 'z2 ^D,,2', BS: 'A,,/A,,/z/A,,/ A,,/A,,/z/A,,/', ST: '!accent! [Ace]/z/z [Ace]/z/z' }],
  ['audit', 12, '!f!', { KK: 'C,,2 C,,2 C,,2 C,,2 C,,2 C,,2', HT: 'z ^A,, z ^A,, z ^A,, z ^A,, z ^A,, z ^A,,', CL: 'z2 ^D,,2 z2 ^D,,2 z2 ^D,,2', BS: 'A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ A,,/A,,/z/A,,/', ST: '[Ace]/z/z [Ace]/z/z [Ace]/z/z [GBd]/z/z [GBd]/z/z [GBd]/z/z' }],
  ['fold', 9, '!mp!', { KK: 'C,,2 C,,2 C,,2 z3', HT: 'z ^A,, z ^A,, z ^A,, z3', CL: 'z9', BS: 'A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ z5', ST: '[Ace]9' }],
];
const head = { KK: 'inst=drums kit=808 gain=0.9', HT: 'inst=drums kit=808 gain=0.55', CL: 'inst=drums kit=808 gain=0.6', BS: 'inst=synbass gain=0.75', ST: 'inst=sqlead gain=0.32' };
let out = 'X:1\nT:Solvarium · same stored order, 227 days\nM:4/4\nL:1/8\nQ:1/4=120\nK:Am\n';
for (const v of Object.keys(head)) out += `V:${v} ${head[v]}\n` + SEG.map(([name, n, dyn, b]) => `[M:${n}/8] ${v === 'KK' ? `!mark:${name}! ` : ''}${dyn} ${b[v]}`).join(' | ') + ' |\n';
process.stdout.write(out);
