// The om-score (ABC) for the film: minimal techno at 120 BPM, every stretch exactly the picture's length in eighths.
// usage: node data/apply-score.mjs (writes it into both index.html files)
// name, eighths, voices on, and the bar's character
const SEG = [
  ['hook', 10, 'hook'], ['burst', 10, 'full'], ['seed', 14, 'half'], ['pow', 14, 'drop'], ['fold', 14, 'out'],
];
const beats = (n) => n / 2;
const V = { KK: [], HT: [], CL: [], BS: [], ST: [] };
for (const [name, n, mode] of SEG) {
  const m = `[M:${n}/8]`, b = beats(n);
  const rep = (s, k) => Array.from({ length: k }, () => s).join(' ');
  const kick = mode === 'half' ? Array.from({ length: b }, (_, i) => (i % 2 ? 'z2' : 'C,,2')).join(' ')
    : mode === 'out' ? 'C,,2 C,,2 C,,2 C,,2 z6' : rep('C,,2', b);
  const hats = mode === 'out' ? `z ^A,, z ^A,, z ^A,, z ^A,, z6` : mode === 'half' ? rep('z ^F,,', b) : rep('z ^A,,', b);
  const claps = mode === 'full' || mode === 'drop' ? Array.from({ length: b }, (_, i) => (i % 2 ? '^D,,2' : 'z2')).join(' ') : `z${n}`;
  const bass = mode === 'hook' ? `z${n}` : mode === 'out' ? 'A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ z10'
    : mode === 'half' ? rep('A,,2', b) : rep('A,,/A,,/z/A,,/', b);
  const stab = mode === 'hook' ? 'z2 [Ace]/z/z z6' : mode === 'full' ? rep('[Ace]/z/z', b) : mode === 'drop' ? '!accent! [Ace]/z/z [Ace]/z/z [Ace]/z/z ' + rep('[GBd]/z/z', b - 3)
    : mode === 'half' ? `!filter(! [Ace]${n - 2} !filter)! z2` : `[Ace]${n}`;
  const dyn = { hook: '!mf!', full: '!f!', half: '!p!', drop: '!ff!', out: '!mp!' }[mode];
  // the burst stops half a beat before the cut: the held breath before "why"
  const cut = (x) => (mode === 'full' ? x.replace(/\s*\S+$/, ' z') : x);
  V.KK.push(`${m} !mark:${name}! ${dyn} ${mode === 'full' ? 'C,,2 C,,2 C,,2 C,,2 C,, z' : kick}`); V.HT.push(`${m} ${dyn} ${cut(hats)}`); V.CL.push(`${m} ${dyn} ${claps}`); V.BS.push(`${m} ${dyn} ${mode === 'full' ? 'A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ A,,/A,,/z/A,,/ A,,/A,,/ z' : bass}`); V.ST.push(`${m} ${dyn} ${mode === 'full' ? '[Ace]/z/z [Ace]/z/z [Ace]/z/z [Ace]/z/z [Ace]/z/ z' : stab}`);
}
const head = { KK: 'inst=drums kit=808 gain=0.9', HT: 'inst=drums kit=808 gain=0.55', CL: 'inst=drums kit=808 gain=0.6', BS: 'inst=synbass gain=0.75', ST: 'inst=sqlead gain=0.32' };
let out = 'X:1\nT:Solvarium · same seed, same schedule\nM:4/4\nL:1/8\nQ:1/4=120\nK:Am\n';
for (const v of Object.keys(V)) out += `V:${v} ${head[v]}\n${V[v].join(' | ')} |\n`;
process.stdout.write(out);
