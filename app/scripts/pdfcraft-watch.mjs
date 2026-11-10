// PDF-02: keep the PdfCraft pin current. The weekly job (.github/workflows/pdfcraft-pin.yml) asks GitHub for the latest release; when it is
// newer than the pin it writes the new pin (tag, commit, the release's web build and its sha256), and the job then downloads it, checks the
// sha256, runs the pure suite and the browser walk of the F199 window, and opens one pull request. Nothing changes unless that walk passes.
//   node scripts/pdfcraft-watch.mjs --apply   exit 0 the pin moved, 3 nothing newer, 1 the release cannot be used (reason printed)
// Pure part (nextPin) is tested by scripts/test-pdfcraft.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP, REPO, validatePin } from './build-pdfcraft.mjs';
import { newer } from './ocr-watch.mjs';

/** nextPin(pin, release, commit) -> { pin, reason }: the pin for a newer release, or null with the reason. release is the GitHub
 *  "latest release" object { tag_name, draft, prerelease, assets: [{ name, digest }] }; commit is the sha the tag points at. */
export function nextPin(pin, release, commit) {
  const tag = String(release && release.tag_name || '');
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) return { pin: null, reason: 'the latest release has no vX.Y.Z tag' };
  if (release.draft || release.prerelease) return { pin: null, reason: tag + ' is a draft or a pre-release' };
  if (!newer(tag.slice(1), pin.tag.slice(1))) return { pin: null, reason: 'nothing newer than ' + pin.tag };
  const name = 'pdfcraft-web-' + tag.slice(1) + '.zip', a = (release.assets || []).find(x => x && x.name === name);
  const sha = a && /^sha256:([0-9a-f]{64})$/.exec(String(a.digest || ''));
  if (!sha) return { pin: null, reason: tag + ' has no ' + name + ' with a sha256 digest' };
  if (!/^[0-9a-f]{40}$/.test(String(commit))) return { pin: null, reason: 'the commit of ' + tag + ' is unknown' };
  return { pin: validatePin({ ...pin, tag, commit, asset: name, sha256: sha[1] }), reason: pin.tag + ' -> ' + tag };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = join(APP, 'scripts', 'pdfcraft.pin.json'), pin = validatePin(JSON.parse(readFileSync(file, 'utf8')));
  const api = 'https://api.github.com/repos/' + REPO.replace('https://github.com/', '');
  const get = async (u) => { const r = await fetch(u, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'pdfcraft-watch', ...(process.env.GITHUB_TOKEN ? { authorization: 'Bearer ' + process.env.GITHUB_TOKEN } : {}) } }); return r.ok ? r.json() : null; };
  const rel = await get(api + '/releases/latest'), c = rel && rel.tag_name ? await get(api + '/commits/' + encodeURIComponent(rel.tag_name)) : null;
  const n = nextPin(pin, rel || {}, c && c.sha);
  console.log('PdfCraft pin: ' + n.reason);
  if (!n.pin) process.exit(/nothing newer/.test(n.reason) ? 3 : 1);
  if (process.argv.includes('--apply')) writeFileSync(file, JSON.stringify(n.pin, null, 2) + '\n');
}
