import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function checkDocs(source, out, chapters, search) {
  const files = new Set(chapters.map(c => c.md));
  const pages = new Set(chapters.map(c => c.slug));
  if (files.size !== chapters.length || pages.size !== chapters.length) throw Error('Duplicate user guide file or URL');
  for (const file of readdirSync(source, { recursive: true })) {
    if (file.endsWith('.md') && !files.has(file.replaceAll('\\', '/'))) throw Error(`Unpublished guide: ${file}`);
  }
  const html = new Map([...pages].map(p => [p, readFileSync(join(out, p), 'utf8')]));
  const indexed = new Set(search.map(entry => entry.url));
  function check(from, link) {
    if (link.startsWith('#')) link = `/docs/${from}${link}`;
    if (!link.startsWith('/docs/')) return;
    const [file, id] = link.slice(6).split('#');
    const target = file || 'index.html';
    if (!(target.endsWith('.html') ? pages.has(target) : existsSync(join(out, target)))) throw Error(`${from}: missing ${link}`);
    if (id && !html.get(target)?.includes(`id="${id}"`)) throw Error(`${from}: missing anchor ${link}`);
  }
  for (const [page, body] of html) {
    if (!indexed.has(page === 'index.html' ? '/docs/' : `/docs/${page}`)) throw Error(`Not searchable: ${page}`);
    for (const [, link] of body.matchAll(/(?:href|src)="([^"]+)"/g)) check(page, link);
  }
  for (const entry of search) check('search-index.json', entry.url);
}
