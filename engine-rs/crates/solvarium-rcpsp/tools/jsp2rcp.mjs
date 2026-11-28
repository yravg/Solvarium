import fs from 'node:fs';
const [root, out, maxOps] = [process.argv[2], process.argv[3], +process.argv[4]];
fs.mkdirSync(out, { recursive: true });
const meta = JSON.parse(fs.readFileSync(root + '/instances.json', 'utf8')); const bounds = {}; let n = 0;
for (const m of meta) {
  const t = fs.readFileSync(root + '/' + m.path, 'utf8').split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));
  const [J, M] = t[0].trim().split(/\s+/).map(Number); if (J * M > maxOps) continue;
  const ops = []; // activity 1..J*M
  for (let j = 0; j < J; j++) { const v = t[1 + j].trim().split(/\s+/).map(Number); for (let o = 0; o < M; o++) ops.push({ j, o, mach: v[2*o], d: v[2*o+1] }); }
  const N = ops.length + 2, lines = [N + ' ' + M, Array(M).fill(1).join(' ')];
  const firsts = []; for (let j = 0; j < J; j++) firsts.push(2 + j * M);
  lines.push('0 ' + Array(M).fill(0).join(' ') + ' ' + J + ' ' + firsts.join(' '));
  ops.forEach((op, ix) => { const req = Array(M).fill(0); req[op.mach] = 1; const next = op.o < M - 1 ? [ix + 3] : [N]; lines.push(op.d + ' ' + req.join(' ') + ' 1 ' + next.join(' ')); });
  lines.push('0 ' + Array(M).fill(0).join(' ') + ' 0');
  fs.writeFileSync(out + '/' + m.name + '.rcp', lines.join('\n') + '\n');
  const ub = m.optimum ?? m.bounds?.upper, lb = m.optimum ?? m.bounds?.lower; bounds[m.name] = { ub, lb }; n++;
}
fs.writeFileSync(out + '/../JSP-bounds.json', JSON.stringify(bounds)); console.log('converted', n);