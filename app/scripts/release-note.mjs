#!/usr/bin/env node
// Start a release: writes app/release-notes/v<version>.md from the What's new entries since the last note, sets the version in package.json and lists the commits to check against.
//   node scripts/release-note.mjs 1.3.0
// Edit the note in plain words, then commit it with the version. docs/RELEASE.md has the rest.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RELEASES as WHATS_NEW } from '../src/workspace/logic/whatsNew.js';
import { parseChangelog, newestFirst } from '../src/help/releases.js';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const NOTES = path.join(APP, 'release-notes');
export const readNotes = () => newestFirst(parseChangelog(fs.readdirSync(NOTES).filter(f => f.endsWith('.md')).map(f => fs.readFileSync(path.join(NOTES, f), 'utf8')).join('\n')));

// shortcut: takes What's new entries by date only, so two releases on one day repeat them; the writer edits the draft anyway
export const draft = (version, date, since, whatsNew = WHATS_NEW) => {
  const items = whatsNew.filter(r => r.date >= since).flatMap(r => r.entries).filter(e => e.status !== 'soon');
  return `## ${version} — ${date}\n\n` + (items.length ? items.map(e => `- **${e.title}.** ${e.summary}`).join('\n') : '- **Headline.** What changed, in plain words.') + '\n';
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const version = process.argv[2], file = path.join(NOTES, `v${version}.md`);
  if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('Usage: node scripts/release-note.mjs 1.3.0'); process.exit(2); }
  if (fs.existsSync(file)) { console.error(`${file} exists`); process.exit(1); }
  const last = readNotes()[0], date = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(file, draft(version, date, last ? last.date : '0000'));
  const pkg = path.join(APP, 'package.json'), text = fs.readFileSync(pkg, 'utf8');
  fs.writeFileSync(pkg, text.replace(/("version":\s*")[^"]+"/, `$1${version}"`));
  const pack = path.join(APP, 'src/analysis/reports/pack.js'); // the report footer keeps its own copy, read without Vite
  fs.writeFileSync(pack, fs.readFileSync(pack, 'utf8').replace(/VERSION = 'Solvarium [^']+'/, `VERSION = 'Solvarium ${version}'`));
  const lastFile = last ? `release-notes/v${last.version}.md` : 'package.json';
  const since = spawnSync('git', ['log', '-1', '--format=%h', '--', lastFile], { cwd: APP, encoding: 'utf8' }).stdout.trim();
  const commits = spawnSync('git', ['log', since + '..HEAD', '--format=  %s', '--grep=^feat', '--grep=^fix'], { cwd: APP, encoding: 'utf8' }).stdout;
  console.log(`wrote ${file}, version ${version}\nCommits since ${since}, check the note covers what people will see:\n${commits}`);
}
