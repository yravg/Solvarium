// Counts the rule runner freezes. Same definitions on every run.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function walk(dir, pred, acc = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === 'coverage' || name === 'pkg') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, pred, acc);
    else if (pred(name)) acc.push(p);
  }
  return acc;
}

function strip(text) {
  let out = '';
  let i = 0;
  let inStr = null;
  let inBlock = false;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (inBlock) {
      if (c === '*' && n === '/') { inBlock = false; out += '  '; i += 2; continue; }
      out += c === '\n' ? '\n' : ' ';
      i++;
      continue;
    }
    if (inStr) {
      if (c === '\\') { out += '  '; i += 2; continue; }
      if (c === inStr) { inStr = null; out += ' '; i++; continue; }
      out += c === '\n' ? '\n' : ' ';
      i++;
      continue;
    }
    if (c === '/' && n === '/') { while (i < text.length && text[i] !== '\n') { out += ' '; i++; } continue; }
    if (c === '/' && n === '*') { inBlock = true; out += '  '; i += 2; continue; }
    if (c === "'" || c === '"' || c === '`') { inStr = c; out += ' '; i++; continue; }
    out += c;
    i++;
  }
  return out;
}

export function commentLines(text) {
  let src = text;
  if (src.endsWith('\n')) src = src.slice(0, -1);
  const lines = src.split('\n');
  let pure = 0;
  let inBlock = false;
  for (const line of lines) {
    let i = 0;
    let code = false;
    let comment = false;
    let inStr = null;
    if (inBlock) comment = true;
    while (i < line.length) {
      const c = line[i];
      const n = line[i + 1];
      if (inStr) {
        if (c === '\\') { i += 2; continue; }
        if (c === inStr) { inStr = null; i++; continue; }
        i++;
        continue;
      }
      if (inBlock) {
        if (c === '*' && n === '/') { inBlock = false; i += 2; continue; }
        i++;
        continue;
      }
      if (c === '/' && n === '/') { comment = true; break; }
      if (c === '/' && n === '*') { comment = true; inBlock = true; i += 2; continue; }
      if (c === "'" || c === '"' || c === '`') { inStr = c; code = true; i++; continue; }
      if (!/\s/.test(c)) code = true;
      i++;
    }
    if (comment && !code) pure++;
  }
  return pure;
}

export function clockCalls(text) {
  const code = strip(text);
  return (code.match(/Math\.random\s*\(|Date\.now\s*\(/g) || []).length;
}

export function measure(srcDir) {
  const files = walk(srcDir, (n) => /\.(js|jsx|ts|tsx)$/.test(n));
  let comments = 0;
  let analysisClocks = 0;
  let engineClocks = 0;
  let reactImports = 0;
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    comments += commentLines(text);
    const clocks = clockCalls(text);
    const rel = file.split(/[/\\]/).join('/');
    const inEngine = rel.includes('src/engine/');
    const inAnalysis = rel.includes('src/analysis/');
    if (inEngine) engineClocks += clocks;
    if (inAnalysis) analysisClocks += clocks;
    if ((inEngine || inAnalysis) && /from\s+['"]react(-dom)?['"]/.test(strip(text))) reactImports++;
  }
  return { files: files.length, commentLines: comments, analysisClocks, engineClocks, reactImports };
}
