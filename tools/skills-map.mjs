#!/usr/bin/env node
// Build an interactive skills / MCP explorer (heatmap + detail).
//   node tools/skills-map.mjs           writes docs/snapshots/skills-map.{json,html}
//   node tools/skills-map.mjs --check   fails when the committed files are stale
import { existsSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_JSON = join(REPO, 'docs', 'snapshots', 'skills-map.json');
const OUT_HTML = join(REPO, 'docs', 'snapshots', 'skills-map.html');

const SOURCES = [
  { id: 'claude', label: 'Claude skills', dir: '.claude/skills' },
  { id: 'cursor', label: 'Cursor skills', dir: '.cursor/skills' },
  { id: 'plugin', label: 'solvarium plugin', dir: 'plugins/solvarium/skills' },
  { id: 'skedy', label: 'skedy plugin', dir: 'plugins/skedy/skills' },
];

const DIMS = [
  { id: 'playbooks', label: 'Playbooks', test: s => s.playbooks > 0 },
  { id: 'principles', label: 'Principles', test: s => s.principles > 0 },
  { id: 'references', label: 'References', test: s => s.references > 0 },
  { id: 'scripts', label: 'Scripts', test: s => s.scripts > 0 },
  { id: 'commands', label: 'Slash cmd', test: s => s.command },
  { id: 'mcp', label: 'MCP / bridge', test: s => s.mcpHints.length > 0 },
  { id: 'long', label: 'Long (≥200 lines)', test: s => s.lines >= 200 },
];

function listDirs(abs) {
  if (!existsSync(abs)) return [];
  return readdirSync(abs).filter(n => {
    try { return statSync(join(abs, n)).isDirectory(); } catch { return false; }
  });
}

function countFiles(abs, pred) {
  if (!existsSync(abs)) return 0;
  let n = 0;
  for (const name of readdirSync(abs)) {
    const p = join(abs, name);
    const st = statSync(p);
    if (st.isDirectory()) n += countFiles(p, pred);
    else if (!pred || pred(name, p)) n++;
  }
  return n;
}

function parseSkill(skillPath) {
  const text = readFileSync(skillPath, 'utf8');
  const lines = text.split(/\r?\n/);
  let description = '', name = '';
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (fm) {
    const block = fm[1];
    const nm = /^name:\s*(.+)$/m.exec(block);
    if (nm) name = nm[1].trim().replace(/^['"]|['"]$/g, '');
    const dm = /^description:\s*(?:>-?\s*)?([\s\S]*?)(?=\n[a-zA-Z0-9_-]+:|\s*$)/m.exec(block);
    if (dm) description = dm[1].replace(/\n\s+/g, ' ').trim().replace(/^['"]|['"]$/g, '');
  }
  const body = fm ? text.slice(fm[0].length) : text;
  const headings = [];
  for (const line of body.split(/\r?\n/)) {
    const m = /^(#{1,3})\s+(.+)$/.exec(line);
    if (m) headings.push({ level: m[1].length, text: m[2].trim() });
  }
  const mcpHints = [...new Set((body.match(/\bsolv\.[a-z0-9]+(?:\.[a-z0-9]+)*/gi) || []).map(s => s.toLowerCase()))];
  const slash = [...new Set((body.match(/\/[a-z][a-z0-9-]{2,}/gi) || []).map(s => s.toLowerCase()))].slice(0, 12);
  return { name, description, lines: lines.length, bytes: Buffer.byteLength(text), headings, mcpHints, slash, excerpt: body.replace(/\s+/g, ' ').trim().slice(0, 420) };
}

function scanSkills() {
  const skills = [];
  for (const src of SOURCES) {
    const base = join(REPO, src.dir);
    for (const name of listDirs(base)) {
      const skillMd = join(base, name, 'SKILL.md');
      if (!existsSync(skillMd)) continue;
      const parsed = parseSkill(skillMd);
      const root = join(base, name);
      skills.push({
        id: src.id + ':' + name,
        name: parsed.name || name,
        folder: name,
        source: src.id,
        sourceLabel: src.label,
        path: relative(REPO, skillMd).replace(/\\/g, '/'),
        description: parsed.description,
        lines: parsed.lines,
        bytes: parsed.bytes,
        headings: parsed.headings,
        mcpHints: parsed.mcpHints,
        slash: parsed.slash,
        excerpt: parsed.excerpt,
        playbooks: countFiles(join(root, 'playbooks'), (n) => n.endsWith('.md')),
        principles: countFiles(join(root, 'principles'), (n) => n.endsWith('.md')),
        references: countFiles(join(root, 'references'), (n) => n.endsWith('.md')),
        scripts: countFiles(join(root, 'scripts'), () => true),
        command: false,
        richness: 0,
      });
    }
  }
  return skills;
}

function scanCommands() {
  const dirs = ['.claude/commands', 'plugins/solvarium/commands', 'plugins/skedy/commands'];
  const cmds = [];
  for (const dir of dirs) {
    const abs = join(REPO, dir);
    if (!existsSync(abs)) continue;
    for (const name of readdirSync(abs).filter(n => n.endsWith('.md'))) {
      const p = join(abs, name);
      const text = readFileSync(p, 'utf8');
      const desc = (/^description:\s*(.+)$/m.exec(text) || [])[1] || '';
      cmds.push({
        id: name.replace(/\.md$/, ''),
        slash: '/' + name.replace(/\.md$/, ''),
        path: relative(REPO, p).replace(/\\/g, '/'),
        description: desc.trim(),
        source: dir.startsWith('plugins/skedy') ? 'skedy' : dir.startsWith('plugins/solvarium') ? 'plugin' : 'claude',
      });
    }
  }
  return cmds;
}

function scanMcpTools() {
  const mf = join(REPO, 'bridge.manifest.json');
  if (!existsSync(mf)) return [];
  const doc = JSON.parse(readFileSync(mf, 'utf8'));
  return (doc.tools || []).map(t => {
    const parts = String(t.name || '').split('.');
    return { name: t.name, since: t.since || null, noun: parts[1] || 'other', verb: parts.slice(2).join('.') || parts[1] || '' };
  });
}

function richness(s) {
  let n = 0;
  if (s.playbooks) n += 2 + Math.min(3, s.playbooks);
  if (s.principles) n += 2 + Math.min(3, s.principles);
  if (s.references) n += 1 + Math.min(2, s.references);
  if (s.scripts) n += 1;
  if (s.mcpHints.length) n += 2;
  if (s.command) n += 1;
  if (s.lines >= 200) n += 1;
  if (s.lines >= 400) n += 1;
  return n;
}

function build() {
  const skills = scanSkills();
  const commands = scanCommands();
  const mcpTools = scanMcpTools();
  const bySlash = new Map(commands.map(c => [c.id, c]));
  for (const s of skills) {
    s.command = bySlash.has(s.folder) || bySlash.has(s.name) || commands.some(c => c.id === s.folder || c.slash === '/' + s.folder);
    s.richness = richness(s);
  }
  skills.sort((a, b) => a.source.localeCompare(b.source) || a.name.localeCompare(b.name));

  const bySource = {};
  for (const s of skills) bySource[s.source] = (bySource[s.source] || 0) + 1;
  const byNoun = {};
  for (const t of mcpTools) byNoun[t.noun] = (byNoun[t.noun] || 0) + 1;

  const heatmap = {
    dims: DIMS.map(d => ({ id: d.id, label: d.label })),
    rows: skills.map(s => ({
      id: s.id,
      name: s.name,
      source: s.source,
      richness: s.richness,
      cells: DIMS.map(d => ({ id: d.id, on: !!d.test(s), value: d.id === 'playbooks' ? s.playbooks : d.id === 'principles' ? s.principles : d.id === 'references' ? s.references : d.id === 'scripts' ? s.scripts : d.id === 'mcp' ? s.mcpHints.length : d.id === 'long' ? s.lines : (s.command ? 1 : 0) })),
    })),
  };

  return {
    generated: new Date().toISOString().slice(0, 10),
    bridgeVersion: existsSync(join(REPO, 'bridge.manifest.json')) ? JSON.parse(readFileSync(join(REPO, 'bridge.manifest.json'), 'utf8')).bridgeVersion : null,
    counts: { skills: skills.length, commands: commands.length, mcpTools: mcpTools.length, bySource, byNoun },
    skills, commands, mcpTools, heatmap,
  };
}

function htmlPage(data) {
  const payload = JSON.stringify(data).replace(/</g, '\\u003c');
  const tpl = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'skills-map-template.html'), 'utf8');
  if (!tpl.includes('/*__SKILLS_MAP_DATA__*/')) throw new Error('skills-map-template.html missing data marker');
  return tpl.replace('null /*__SKILLS_MAP_DATA__*/', payload);
}

const data = build();
const json = JSON.stringify(data, null, 2) + '\n';
const html = htmlPage(data);

if (process.argv.includes('--check')) {
  const haveJ = existsSync(OUT_JSON) ? readFileSync(OUT_JSON, 'utf8') : '';
  const haveH = existsSync(OUT_HTML) ? readFileSync(OUT_HTML, 'utf8') : '';
  // Ignore generated date drift: compare skill ids + tool names.
  const cur = JSON.parse(json);
  const old = haveJ ? JSON.parse(haveJ) : null;
  const sameShape = old
    && old.skills?.length === cur.skills.length
    && old.commands?.length === cur.commands.length
    && old.mcpTools?.length === cur.mcpTools.length
    && old.skills.every((s, i) => s.id === cur.skills[i].id && s.richness === cur.skills[i].richness)
    && haveH.includes('Capability heatmap')
    && haveH.includes('DATA = ');
  if (!sameShape) {
    console.error('skills-map is stale. Run: node tools/skills-map.mjs');
    process.exit(1);
  }
  console.log('skills map matches (' + cur.skills.length + ' skills, ' + cur.mcpTools.length + ' tools)');
  process.exit(0);
}

writeFileSync(OUT_JSON, json);
writeFileSync(OUT_HTML, html);
console.log('wrote ' + relative(REPO, OUT_JSON) + ' and ' + relative(REPO, OUT_HTML)
  + ' (' + data.skills.length + ' skills, ' + data.commands.length + ' commands, ' + data.mcpTools.length + ' tools)');
