// Keeps the PSPLIB standard in step across Drive (online), the owner's folder (AIRL_PSPLIB_DIR) and the repo copy (offline).
// The standard is docs/references/psplib-manifest.json: per instance 'set/file.sm' its sha256 (CRLF read as LF) and its Drive file id.
// capture-airl-baseline.mjs and test-engine-options-clash.mjs accept a source only when its text has the manifest hash.
//   npm run psplib:sync                      check every offline source against the manifest (no network)
//   npm run psplib:sync -- --online          also download each Drive file and check it
//   npm run psplib:sync -- --pull            download from Drive into app/.psplib-cache (gitignored), hash-checked; captures then run offline
//   npm run psplib:sync -- --adopt <local|drive|repo>
//                                            the standard moves: take the hashes from that side (the owner corrected a file there).
//                                            Then copy the same files to the other sides, recapture the baseline and commit both.
// Exit 1 when any source differs from the manifest (or a Drive download fails). Drive is read-only here: uploads are done by hand.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { MANIFEST, MANIFEST_PATH, CACHE, smHash, smSources } from './engine-options-corpus.mjs';

const args = process.argv.slice(2), has = (f) => args.includes(f);
const adopt = has('--adopt') ? args[args.indexOf('--adopt') + 1] : null;
if (has('--adopt') && !['local', 'drive', 'repo'].includes(adopt)) { console.error('--adopt takes local, drive or repo'); process.exit(2); }
const online = has('--online') || has('--pull') || adopt === 'drive';

const drive = async (id) => {
  const res = await fetch('https://drive.google.com/uc?export=download&id=' + encodeURIComponent(id));
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const text = await res.text();
  if (/^\s*</.test(text)) throw new Error('Drive returned a page, not the file (is the folder shared "anyone with the link"?)');
  return text;
};

const keys = Object.keys(MANIFEST.items);
let bad = 0, changed = 0;
for (const key of keys) {
  const item = MANIFEST.items[key], [set, f] = key.split('/'), line = [];
  for (const { source, path } of smSources(set, f)) {
    const h = smHash(readFileSync(path, 'utf8'));
    if (adopt === source && h !== item.sha256) { line.push(source + ' adopted'); item.sha256 = h; changed++; }
    else if (h === item.sha256) line.push(source + ' ok');
    else { line.push(source + ' DIFFERS'); bad++; }
  }
  if (online) {
    if (!item.drive) { line.push('drive: no id'); bad++; }
    else try {
      const text = await drive(item.drive), h = smHash(text);
      if (adopt === 'drive' && h !== item.sha256) { line.push('drive adopted'); item.sha256 = h; changed++; }
      else if (h === item.sha256) line.push('drive ok');
      else { line.push('drive DIFFERS'); bad++; }
      if (has('--pull') && h === item.sha256) { mkdirSync(CACHE + set, { recursive: true }); writeFileSync(CACHE + set + '/' + f, text); }
    } catch (e) { line.push('drive failed: ' + e.message); bad++; }
  }
  if (!line.some(x => / (ok|adopted)$/.test(x))) { line.push('no source has it'); bad++; }
  if (line.some(x => !/ ok$/.test(x))) console.log(key.padEnd(18), line.join(', '));
}
if (changed) { writeFileSync(MANIFEST_PATH, JSON.stringify(MANIFEST, null, 1) + '\n'); console.log('manifest: ' + changed + ' hash(es) taken from ' + adopt + '; copy those files to the other sides, recapture the baseline, commit both'); }
console.log(keys.length + ' instances' + (online ? ', Drive checked' : '') + (has('--pull') ? ', cache filled' : '') + ': ' + (bad ? bad + ' problem(s)' : 'all sources match the standard'));
process.exit(bad ? 1 : 0);
