// Inlines viz.js and every parts/*.js into page.html -> ../docs-svg-features.html (single offline file).
import fs from 'node:fs';
const d = new URL('./', import.meta.url);
const viz = fs.readFileSync(new URL('viz.js', d), 'utf8');
const files = fs.readdirSync(new URL('parts/', d)).filter(f => f.endsWith('.js')).sort();
const parts = files.map(f => {
  const src = fs.readFileSync(new URL('parts/' + f, d), 'utf8');
  if (/^\s*import\s/m.test(src)) throw new Error(f + ': imports are not allowed');
  return `(()=>{\n${src.replace(/^export\s+/gm, '').replace(/<\/script/gi, '<\\/script')}\nPARTS.push({AREA,FEATURES});\n})();`;
});
let h = fs.readFileSync(new URL('page.html', d), 'utf8');
h = h.replace(/\/\*VIZ-START\*\/[\s\S]*?\/\*VIZ-END\*\//, () => viz.replace(/<\/script/gi, '<\\/script'));
h = h.replace(/\/\*PARTS-START\*\/[\s\S]*?\/\*PARTS-END\*\//, () => parts.join('\n'));
fs.writeFileSync(new URL('../docs-svg-features.html', d), h);
fs.mkdirSync(new URL('../../../app/public/docs/', d), { recursive: true });
fs.writeFileSync(new URL('../../../app/public/docs/features.html', d), h); // served by the app at /docs/features.html
console.log('built', files.length, 'parts,', h.length, 'chars');
