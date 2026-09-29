// Release notes from CHANGELOG.md (T-16-04). Pure: node tests read the file, the app imports it ?raw,
// so the notes also open in the single-file build with no server.

// "## 1.1.0 — 2026-09-24" → { version, date }; "## Unreleased" → { version: 'Unreleased', date: null }.
export function parseChangelog(md) {
  const out = [];
  let rel = null, sec = null;
  for (const raw of String(md).split(/\r?\n/)) {
    const line = raw.trimEnd();
    let m;
    if ((m = /^## (.+)$/.exec(line))) {
      const [, v, d] = /^(.+?)(?:\s+[—-]\s+(\d{4}-\d{2}-\d{2}))?$/.exec(m[1].trim());
      out.push(rel = { version: v.trim(), date: d || null, intro: '', sections: [] }); sec = null;
    } else if (!rel) continue;
    else if ((m = /^### (.+)$/.exec(line))) rel.sections.push(sec = { title: m[1].trim(), items: [] });
    else if ((m = /^- (.+)$/.exec(line))) { if (!sec) rel.sections.push(sec = { title: '', items: [] }); sec.items.push(m[1]); }
    else if (/^\s+\S/.test(line) && sec && sec.items.length) sec.items[sec.items.length - 1] += ' ' + line.trim();
    else if (line && !sec) rel.intro += (rel.intro ? ' ' : '') + line.trim();
  }
  return out;
}

// Newest numbered release (skips "Unreleased").
export const latestRelease = (releases) => releases.find(r => /^\d+\.\d+/.test(r.version)) || null;

// "What's new" shows once after a version bump: true on the first load of a new version, then false.
// A first-ever load only records the version (a new user has nothing "new" to compare against).
export const SEEN_KEY = 'schedmate.whatsnew.seen';
export function whatsNewDue(version, storage = globalThis.localStorage) {
  try {
    const seen = storage.getItem(SEEN_KEY);
    if (seen !== version) storage.setItem(SEEN_KEY, version);
    return seen != null && seen !== version;
  } catch { return false; } // private mode / blocked storage: never nag
}
