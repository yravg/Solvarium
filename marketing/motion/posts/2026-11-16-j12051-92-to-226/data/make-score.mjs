// Writes the om-score (ABC) for the film so every stretch has exactly the picture's length in eighths (120 BPM).
// usage: node make-score.mjs > score.abc ; the block is pasted into both index.html files by apply-score.mjs
const CH = {
  Am: { arp: ['A,', 'C', 'E', 'A'], bass: 'A,,', pn: '[A,,E,A,]', st: '[Ace]' },
  F: { arp: ['F,', 'A,', 'C', 'F'], bass: 'F,,', pn: '[F,,C,F,]', st: '[Acf]' },
  G: { arp: ['G,', 'B,', 'D', 'G'], bass: 'G,,', pn: '[G,,D,G,]', st: '[Bdg]' },
  C: { arp: ['C', 'E', 'G', 'c'], bass: 'C,', pn: '[C,G,C]', st: '[ceg]' },
};
// name, dynamics, chords [[chord, eighths]], which voices play, special
const SEG = [
  ['hook', '!mp!', [['Am', 8]], { MA: 1, PN: 'late6' }],
  ['hit', '!mf!', [['Am', 4], ['F', 8]], { MA: 1, MB: 1, PN: 1, ST: 1, PZ: 1 }],
  ['onepass', '!f!', [['Am', 6], ['F', 6]], { MA: 1, MB: 1, PN: 1, ST: 1, PZ: 1 }],
  ['search', '!ff!', [['C', 8], ['F', 6]], { MA: 1, MB: 1, PN: 1, ST: 1, PZ: 1 }],
  ['stop', '', [['C', 2]], {}],
  ['best', '!mp!', [['C', 12]], { MA: 1, MB: 1, PN: 1, ST: 1 }],   // the pulse carries on softly under the 220 beat (no near-silent stretch)
  ['gap', '!mf!', [['G', 10]], { MA: 1, MB: 1, PN: 1, ST: 1, PZ: 1 }],
  ['poster', '!mp!', [['F', 6], ['G', 6]], { MA: 1, PN: 1, ST: 1 }],
  ['end', '!mf!', [['C', 10]], { MA: 'logo', PN: 1, ST: 1, PZ: 'one' }],
];
const V = { MA: [], MB: [], PN: [], ST: [], PZ: [] };
for (const [name, dyn, chords, on] of SEG) {
  const n = chords.reduce((s, c) => s + c[1], 0);
  const m = `[M:${n}/8]`;
  for (const v of Object.keys(V)) {
    let s = m + ' ';
    if (v === 'MA') s += `!mark:${name}! ` + (dyn ? dyn + ' ' : '');
    const play = on[v];
    if (!play) { s += `z${n}`; V[v].push(s); continue; }
    if (v === 'MA') {
      if (play === 'motif') { const a = CH[chords[0][0]].arp; s += `${a[0]}${a[1]}${a[2]}${a[3]} z${n - 4}`; }
      else if (play === 'logo') { s += `CEGc gecG [CEGc]2`; }
      else for (const [c, k] of chords) { const a = CH[c].arp, pat = [0, 1, 2, 3, 2, 1, 0, 1]; for (let i = 0; i < k; i++) s += a[pat[i % 8]]; s += ' '; }
    } else if (v === 'MB') {
      for (const [c, k] of chords) { const a = CH[c].arp; for (let i = 0; i < k; i++) s += i % 2 ? (i % 4 === 1 ? a[2] : a[3]) : 'z'; s += ' '; }
    } else if (v === 'PN') {
      if (play === 'late6') s += `z6 ${CH[chords[0][0]].pn}${n - 6}`;
      else for (const [c, k] of chords) s += `${CH[c].pn}${k} `;
    } else if (v === 'ST') {
      for (const [c, k] of chords) s += `${CH[c].st}${k} `;
    } else if (v === 'PZ') {
      if (play === 'one') s += `${CH[chords[0][0]].bass}2 z${n - 2}`;
      else for (const [c, k] of chords) { for (let i = 0; i + 2 <= k; i += 2) s += `${CH[c].bass}2 `; if (k % 2) s += 'z '; }
    }
    V[v].push(s.trim());
  }
}
const head = { MA: 'inst=marimba gain=0.7', MB: 'inst=marimba gain=0.5', PN: 'inst=piano gain=0.5', ST: 'inst=strings gain=0.35', PZ: 'inst=pizz gain=0.6' };
let out = 'X:1\nT:Solvarium · j12051_2 92 to 226\nM:4/4\nL:1/8\nQ:1/4=120\nK:Am\n';
for (const v of Object.keys(V)) out += `V:${v} ${head[v]}\n${V[v].join(' | ')} |\n`;
process.stdout.write(out);
