import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new DatabaseSync(process.argv[2] || ':memory:');
db.exec('CREATE TABLE episodes(industry TEXT, split TEXT, state TEXT, action INTEGER, reward REAL, best REAL); BEGIN');
const insert = db.prepare('INSERT INTO episodes VALUES (?,?,?,?,?,?)');
const actions = ['Check logic','Reconcile progress','Resolve overloads','Review recovery','Review cost exposure','Prepare status brief'];
const weights = actions.map(() => Array(7).fill(0));
let seed = 7123;
const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
const industries = ['civil','software','healthcare','refinery','buildings','marine','fpso','road'];
const argmax = a => a.indexOf(Math.max(...a));
const evaluate = x => weights.map(w => w.reduce((s,v,j) => s + x[j]*v,0));
const metrics = {};
for (let i=0;i<32000;i++) {
  const train = i<30000, industry = industries[train ? i%6 : 6+i%2];
  const x = Array.from({length:5},(_,j) => random() < (j===industries.indexOf(industry)%5 ? .85 : .42) ? random() : 0);
  const [logic,progress,crew,delay,cost] = x;
  const utility = [1.5*logic,1.25*progress,crew-.5*logic,delay-.6*logic-.35*progress,cost-.5*progress,.25-Math.max(...x)];
  x.push(1, Math.max(...x));
  const scores = evaluate(x), probs = scores.map(s=>Math.exp(s-Math.max(...scores)));
  let t = random()*probs.reduce((s,p)=>s+p,0);
  const pick = train ? Math.max(0,probs.findIndex(p=>(t-=p)<=0)) : argmax(scores);
  const reward = utility[pick], best = Math.max(...utility);
  insert.run(industry, train?'train':'test', JSON.stringify(x), pick, reward, best);
  if (train) {
    const sum = probs.reduce((s,p)=>s+p,0);
    weights.forEach((w,k)=>x.forEach((v,j)=>{ w[j]+=.14*(reward-.25)*(Number(k===pick)-probs[k]/sum)*v; }));
  } else {
    const m = metrics[industry] ||= {n:0,policy:0,largestSignal:0,briefOnly:0,oracle:0};
    m.n++; m.policy+=reward; m.largestSignal+=utility[x[6] ? argmax(x.slice(0,5)) : 5]; m.briefOnly+=utility[5]; m.oracle+=best;
  }
}
db.exec('COMMIT'); db.close();
for (const m of Object.values(metrics)) {
  for (const k of Object.keys(m).slice(1)) m[k]=+(m[k]/m.n).toFixed(4);
  assert.ok(m.policy>m.briefOnly);
}
console.log(metrics);
if (process.argv.includes('--write')) writeFileSync(new URL('../src/agent/plannerWeights.json',import.meta.url),JSON.stringify({seed:7123,actions,weights,metrics},null,2)+'\n');
