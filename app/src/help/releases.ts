// Release notes from CHANGELOG.md (T-16-04). Pure: node tests read the file, the app imports it ?raw,
// so the notes also open in the single-file build with no server.

// "## 1.1.0 — 2026-09-24" → { version, date }; "## Unreleased" → { version: 'Unreleased', date: null }.
export interface ReleaseSection {
  title?: string;
  items: string[];
}

export interface ReleaseEntry {
  version: string;
  date?: string | null;
  intro?: string;
  sections: ReleaseSection[];
}

export function parseChangelog(md: string): ReleaseEntry[] {
  const out: ReleaseEntry[] = [];
  let rel: ReleaseEntry | null = null;
  let sec: ReleaseSection | null = null;
  for (const raw of String(md).split(/\r?\n/)) {
    const line = raw.trimEnd();
    let m: RegExpExecArray | null;
    if ((m = /^## (.+)$/.exec(line))) {
      const vm = /^(.+?)(?:\s+[—-]\s+(\d{4}-\d{2}-\d{2}))?$/.exec(m[1].trim());
      const v = vm ? vm[1] : m[1].trim();
      const d = vm ? vm[2] : undefined;
      out.push(rel = { version: v.trim(), date: d || null, intro: '', sections: [] }); sec = null;
    } else if (!rel) continue;
    else if ((m = /^### (.+)$/.exec(line))) rel.sections.push(sec = { title: m[1].trim(), items: [] });
    else if ((m = /^- (.+)$/.exec(line))) { if (!sec) rel.sections.push(sec = { title: '', items: [] }); sec.items.push(m[1]); }
    else if (/^\s+\S/.test(line) && sec && sec.items.length) sec.items[sec.items.length - 1] += ' ' + line.trim();
    else if (line && !sec) rel.intro += (rel.intro ? ' ' : '') + line.trim();
  }
  return out;
}

const parts = (v: string): number[] => String(v).split('.').map(Number);
export const newestFirst = (rs: readonly ReleaseEntry[]): ReleaseEntry[] => [...rs].sort((a, b) => { const x = parts(a.version), y = parts(b.version); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i] - x[i]; return 0; });
export function allReleases(noteFiles: readonly string[], md: string): ReleaseEntry[] {
  const notes = newestFirst(parseChangelog(noteFiles.join('\n'))), seen = new Set(notes.map(r => r.version));
  return [...notes, ...parseChangelog(md).filter(r => /^\d/.test(r.version) && !seen.has(r.version))];
}

export const latestRelease = (releases: readonly ReleaseEntry[]): ReleaseEntry | null => releases.find(r => /^\d+\.\d+/.test(r.version)) || null;

export const SEEN_KEY = 'solv.whatsnew.seen';
export const OLD_SEEN_KEY = 'schedmate.whatsnew.seen';
export function whatsNewDue(version: string, storage: Pick<Storage, 'getItem' | 'setItem'> = globalThis.localStorage): boolean {
  try {
    const cur = storage.getItem(SEEN_KEY);
    const seen = cur != null ? cur : storage.getItem(OLD_SEEN_KEY);
    if (seen !== version) storage.setItem(SEEN_KEY, version);
    return seen != null && seen !== version;
  } catch { return false; } // private mode / blocked storage: never nag
}
