// GDS-008: Google Drive, Docs and Sheets links in a Community post. Only https links on drive.google.com / docs.google.com count; each comes
// back rebuilt from its id (no query, no fragment), once, in the order written. The post body stays plain text; the cards sit under it.
export type DriveLinkKind = 'file' | 'folder' | 'sheet' | 'doc' | 'slides';

export interface DriveLink {
  kind: DriveLinkKind;
  id: string;
  url: string;
}

const RX = /https:\/\/(drive|docs)\.google\.com\/(file\/d|drive\/folders|spreadsheets\/d|document\/d|presentation\/d)\/([\w-]{2,})/g;
const KIND: Record<string, DriveLinkKind> = { 'file/d': 'file', 'drive/folders': 'folder', 'spreadsheets/d': 'sheet', 'document/d': 'doc', 'presentation/d': 'slides' };
const URL_OF: Record<DriveLinkKind, (id: string) => string> = {
  file: (id) => 'https://drive.google.com/file/d/' + id + '/view', folder: (id) => 'https://drive.google.com/drive/folders/' + id,
  sheet: (id) => 'https://docs.google.com/spreadsheets/d/' + id, doc: (id) => 'https://docs.google.com/document/d/' + id, slides: (id) => 'https://docs.google.com/presentation/d/' + id,
};
const HOST: Record<DriveLinkKind, string> = { file: 'drive', folder: 'drive', sheet: 'docs', doc: 'docs', slides: 'docs' };
export function driveLinksIn(text?: string | null): DriveLink[] {
  const src = String(text || '');
  const out: DriveLink[] = [], seen = new Set<string>();
  for (const m of src.matchAll(RX)) {
    const kind = KIND[m[2]];
    const idx = m.index ?? 0;
    if (!kind || HOST[kind] !== m[1] || (idx > 0 && /[\w./]/.test(src[idx - 1]))) continue;
    const key = kind + ':' + m[3];
    if (seen.has(key)) continue;
    seen.add(key); out.push({ kind, id: m[3], url: URL_OF[kind](m[3]) });
  }
  return out;
}
