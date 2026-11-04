// GDS-008: Google Drive, Docs and Sheets links in a Community post. Only https links on drive.google.com / docs.google.com count; each comes
// back rebuilt from its id (no query, no fragment), once, in the order written. The post body stays plain text; the cards sit under it.
const RX = /https:\/\/(drive|docs)\.google\.com\/(file\/d|drive\/folders|spreadsheets\/d|document\/d|presentation\/d)\/([\w-]{2,})/g;
const KIND = { 'file/d': 'file', 'drive/folders': 'folder', 'spreadsheets/d': 'sheet', 'document/d': 'doc', 'presentation/d': 'slides' };
const URL_OF = {
  file: (id) => 'https://drive.google.com/file/d/' + id + '/view', folder: (id) => 'https://drive.google.com/drive/folders/' + id,
  sheet: (id) => 'https://docs.google.com/spreadsheets/d/' + id, doc: (id) => 'https://docs.google.com/document/d/' + id, slides: (id) => 'https://docs.google.com/presentation/d/' + id,
};
const HOST = { file: 'drive', folder: 'drive', sheet: 'docs', doc: 'docs', slides: 'docs' };
export function driveLinksIn(text) {
  const out = [], seen = new Set();
  for (const m of String(text || '').matchAll(RX)) {
    const kind = KIND[m[2]];
    if (!kind || HOST[kind] !== m[1] || (m.index > 0 && /[\w./]/.test(text[m.index - 1]))) continue; // evil.example/drive.google.com/... is not a Drive link
    const key = kind + ':' + m[3];
    if (seen.has(key)) continue;
    seen.add(key); out.push({ kind, id: m[3], url: URL_OF[kind](m[3]) });
  }
  return out;
}
