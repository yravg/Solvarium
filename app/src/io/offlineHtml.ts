// Offline index.html for the ZIP export (T-07-02). The built page references its script and stylesheet by URL
// (/assets/index-<hash>.js, .css), so the ZIP needs them inlined to open from disk:
// - served build: fetch the page and inline every same-origin module script and stylesheet it links;
// - single-file build (file://, nothing to fetch): rebuild the page from its own inline <style> and <script> tags;
// - dev server: the page loads /src/main.jsx through Vite, which cannot be inlined, so say so.
// Pure over fetchText and a document-like object, so the Node suite runs it without a browser.
// ponytail: dynamic-import chunks and modulepreload links are dropped; the build is one JS chunk (vite.config.js).

export interface OfflineHtmlOptions {
  fetchText?: (url: string) => Promise<string>;
  doc?: { title?: string; querySelectorAll: (sel: string) => Iterable<Element> } | null;
  url?: string;
}

export interface OfflineHtmlResult {
  html: string;
  inlined: boolean;
  reason: string;
}

const noCloseTag = (js: string): string => js.replace(/<\/script/gi, '<\\/script');
const attr = (tag: string, name: string): string | null => { const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? (m[2] ?? m[3] ?? m[4]) : null; };
const local = (url: string | null): url is string => !!url && !/^(https?:)?\/\//i.test(url) && !/^data:/i.test(url);

/** Returns { html, inlined, reason }. `inlined` is false only when no self-contained page can be built. */
export async function offlineIndexHtml({ fetchText, doc = null, url = './' }: OfflineHtmlOptions = {}): Promise<OfflineHtmlResult> {
  let page: string | null = null;
  try { page = fetchText ? await fetchText(url) : null; } catch { page = null; }

  if (page && /\/@vite\/client|src=["']\/src\//.test(page)) return { html: stub(), inlined: false, reason: 'dev-server' };

  if (page && /<script[^>]*\ssrc=/i.test(page) && fetchText) {
    let html = page;
    for (const tag of page.match(/<script\b[^>]*\ssrc=[^>]*>\s*<\/script>/gi) || []) {
      const src = attr(tag, 'src');
      if (!local(src)) continue;
      const js = await fetchText(src);
      html = html.replace(tag, () => `<script type="module">\n${noCloseTag(js)}\n</script>`);
    }
    for (const tag of page.match(/<link\b[^>]*>/gi) || []) {
      const rel = (attr(tag, 'rel') || '').toLowerCase(), href = attr(tag, 'href');
      if (rel === 'modulepreload') html = html.replace(tag, '');
      else if (rel === 'stylesheet' && local(href)) { const css = await fetchText(href); html = html.replace(tag, () => `<style>\n${css}\n</style>`); }
    }
    return { html, inlined: true, reason: 'served-build' };
  }

  // Single-file build: its scripts and styles are already inline in this document.
  const scripts = doc ? Array.from(doc.querySelectorAll('script')) : [];
  if (scripts.length && scripts.every(s => !s.getAttribute('src'))) {
    const styles = Array.from(doc!.querySelectorAll('style')).map(s => `<style>\n${s.textContent || ''}\n</style>`).join('\n');
    const js = scripts.map(s => `<script${s.getAttribute('type') ? ` type="${s.getAttribute('type')}"` : ''}>\n${noCloseTag(s.textContent || '')}\n</script>`).join('\n');
    return { html: `<!DOCTYPE html>\n<meta charset="utf-8">\n<title>${(doc!.title || 'Solvarium').replace(/</g, '&lt;')}</title>\n${styles}\n<div id="root"></div>\n${js}\n`, inlined: true, reason: 'single-file' };
  }
  return { html: stub(), inlined: false, reason: page ? 'no-scripts' : 'unreachable' };
}

const stub = (): string => '<!DOCTYPE html>\n<meta charset="utf-8">\n<title>Solvarium offline package</title>\n<p>This ZIP was exported from the development server, so it has no built app inside. Run <code>npm run build</code>, serve <code>dist/</code> and export again, or open <code>airl-engine-singlefile.html</code>. The project data is in <code>data/project.json</code>.</p>\n';
