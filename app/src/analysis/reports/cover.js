// Report cover page and report templates (US-RP01 "client logo and project details on cover page", "template selectable per
// project / recipient (generic EPCI default)"; Integration §4 "client branding: logo, colour scheme, project title").
//
// A template is stored with the project, not in the browser: record kind 'report-template' on the Projects-store
// version, carried into every saved version (in a signed-in organisation those records live on the server).
//   template { id: 'project' | 'recipient:<slug>', scope: 'project' | 'recipient', recipient, client, accent '#rrggbb',
//              logo (image data URL, at most LOGO_MAX_BYTES) | null, coverNote, updatedAt, updatedBy }
// Resolution: the recipient's template, else the project's, else GENERIC_TEMPLATE (the EPCI default).
export const TEMPLATE_KIND = 'report-template';
export const LOGO_MAX_BYTES = 300 * 1024;
export const GENERIC_TEMPLATE = Object.freeze({ id: 'generic', scope: 'generic', name: 'Generic EPCI', recipient: '', client: '', accent: '#14332C', logo: null, coverNote: '' });

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const slug = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
export const templateId = (scope, recipient) => (scope === 'recipient' ? 'recipient:' + slug(recipient) : 'project');

// → error text or null
export function checkTemplate(t) {
  if (!t || typeof t !== 'object') return 'a template is required';
  if (t.scope !== 'project' && t.scope !== 'recipient') return 'the template scope is project or recipient';
  if (t.scope === 'recipient' && !slug(t.recipient)) return 'a recipient template needs the recipient name';
  if (t.accent != null && !/^#[0-9a-f]{6}$/i.test(t.accent)) return 'the accent colour must be #rrggbb';
  if (t.logo) {
    if (!/^data:image\/(png|jpeg|gif|svg\+xml|webp);base64,[A-Za-z0-9+/=]+$/.test(t.logo)) return 'the logo must be a PNG, JPEG, GIF, SVG or WebP image';
    if (t.logo.length * 0.75 > LOGO_MAX_BYTES) return 'the logo is larger than ' + Math.round(LOGO_MAX_BYTES / 1024) + ' KB';
  }
  return null;
}

// Template record from form fields; unknown keys dropped.
export function templateOf(f, { by = '', at = new Date().toISOString() } = {}) {
  const scope = f.scope === 'recipient' ? 'recipient' : 'project';
  return { id: templateId(scope, f.recipient), scope, recipient: scope === 'recipient' ? String(f.recipient || '').trim() : '', client: String(f.client || '').trim(), accent: f.accent || GENERIC_TEMPLATE.accent,
    logo: f.logo || null, coverNote: String(f.coverNote || '').trim(), updatedAt: at, updatedBy: by };
}

// list: stored templates. → the template that applies to `recipient` (a copy), with `source` naming where it came from.
export function resolveTemplate(list, recipient) {
  const all = list || [], r = slug(recipient);
  const hit = (r && all.find(t => t.scope === 'recipient' && slug(t.recipient) === r)) || all.find(t => t.scope === 'project');
  return hit ? { ...GENERIC_TEMPLATE, ...hit, source: hit.scope } : { ...GENERIC_TEMPLATE, source: 'generic' };
}

// Store access for one version (store = Projects store record calls). Writes need a writable version (the store throws otherwise).
export function templateStore(store, cid) {
  const rows = () => { try { return store.loadRecords(cid, TEMPLATE_KIND); } catch { return []; } };
  return {
    list: rows,
    get: (scope, recipient) => rows().find(t => t.id === templateId(scope, recipient)) || null,
    // → { row } or { error }
    save(t) { const e = checkTemplate(t); if (e) return { error: e }; try { return { row: store.saveRecord(cid, TEMPLATE_KIND, t, { carry: true }) }; } catch (err) { return { error: err.message }; } },
    remove(id) { try { return store.deleteRecord(cid, TEMPLATE_KIND, id); } catch { return false; } },
  };
}

// Cover page. c = { title, project, revision, dataDate, recipient, generated, author, version, client, accent, logo, coverNote, demo }
// → { css, html }; the page break after the cover keeps page one of the report as it was.
export function coverHtml(c) {
  const accent = /^#[0-9a-f]{6}$/i.test(c.accent || '') ? c.accent : GENERIC_TEMPLATE.accent;
  const rows = [['Project', c.project], ['Revision', c.revision], ['Data date', c.dataDate], ['Recipient', c.recipient || c.client], ['Prepared by', c.author], ['Generated', c.generated], ['Version', c.version]].filter(([, v]) => v);
  const css = `.cover{page-break-after:always;break-after:page;min-height:240mm;display:flex;flex-direction:column;justify-content:space-between;border-top:10px solid ${accent};padding:18mm 0 0}`
    + `.cover img.logo{max-height:64px;max-width:240px;object-fit:contain;margin-bottom:28mm}.cover h1.cover-title{font-size:30px;line-height:1.2;color:${accent};margin:0 0 6px}.cover .cover-sub{font-size:16px;color:#5C6B60;margin:0 0 16mm}`
    + `.cover table.cover-meta{width:auto;font:12px/1.7 system-ui,sans-serif;border-collapse:collapse}.cover table.cover-meta th{color:#5C6B60;font-weight:500;padding:0 18px 0 0;border:0;text-align:left}.cover table.cover-meta td{border:0;padding:0}.cover .cover-note{font-size:12px;color:#3E4B41;max-width:140mm;margin-top:10mm}.cover .cover-foot{font:9px monospace;color:#5C6B60;border-top:2px solid ${accent};padding-top:6px}`;
  const html = `<section class="cover" data-cover data-accent="${esc(accent)}">`
    + `<div>${c.logo ? `<img class="logo" src="${esc(c.logo)}" alt="">` : ''}<h1 class="cover-title">${esc(c.title)}</h1><p class="cover-sub">${esc(c.project || '')}${c.revision ? ' · ' + esc(c.revision) : ''}</p>`
    + `<table class="cover-meta">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>${c.coverNote ? `<p class="cover-note">${esc(c.coverNote)}</p>` : ''}</div>`
    + `<div class="cover-foot">${esc(c.version || '')}${c.generated ? ' · generated ' + esc(c.generated) : ''}${c.author ? ' · ' + esc(c.author) : ''}${c.demo ? ' · demo value' : ''}</div></section>`;
  return { css, html };
}

// Inserts the cover into a finished report page (HTML text). A page without a <body> comes back unchanged.
export function withCover(page, c) {
  if (!c || typeof page !== 'string' || !page.includes('<body>')) return page;
  const { css, html } = coverHtml(c);
  return page.replace('</head>', `<style>${css}</style></head>`).replace('<body>', '<body>' + html);
}
