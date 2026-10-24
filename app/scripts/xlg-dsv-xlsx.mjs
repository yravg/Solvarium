// Test helper of the XLG-20..59 suites: the synthetic DSV book model (xlg-dsv-synth.mjs dsvBook) written as a real .xlsx package, with
// hidden sheets, formulas (the Logbook End column as one shared formula), date styles, defined names, conditional formats, list validations,
// drawing shapes, charts, pivot tables with their caches and external links, so src/io/xlsxDsvBook.js reads every part it must.
// A number above 20,000,000 is a moment in minutes (after 2008) and is written as a date serial; nothing else in the book is that large.
import { zipSync, strToU8 } from 'fflate';

const x = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const col = (n) => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const rels = (list) => `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target, ext]) => `<Relationship Id="${id}" Type="${REL}${type}" Target="${x(target)}"${ext ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;

export function writeBookXlsx(book, { date1904 = false, sharedEnd = true, personal = null, activeTab = 0, modified = '2026-02-16T07:30:00Z' } = {}) {
  const epoch = date1904 ? 24107 : 25569, files = {}, ct = [];
  const sheets = personal ? [...book.sheets, { name: personal, rows: [['ID', 'Passport'], ['C-01', 'X1234567']] }] : book.sheets;
  let drawN = 0, chartN = 0, pivN = 0;
  sheets.forEach((sh, i) => {
    const sr = [];
    let shared = null;
    const rows = sh.rows.map((row, r) => `<row r="${r + 1}">${(row || []).map((cell, c) => {
      if (cell == null) return '';
      const isF = typeof cell === 'object', v = isF ? cell.v : cell, ref = col(c) + (r + 1);
      let f = '';
      if (isF && cell.f) {
        const body = cell.f.replace(/^=/, ''), m = /^B(\d+)$/.exec(body);
        if (sharedEnd && sh.name === 'Logbook' && c === 2 && m && +m[1] === r + 2) {
          if (!shared) { const last = sh.rows.findLastIndex((rr) => rr && rr[2] && rr[2].f); shared = true; f = `<f t="shared" ref="C${r + 1}:C${last + 1}" si="0">${x(body)}</f>`; } else f = '<f t="shared" si="0"/>';
        } else f = `<f>${x(body)}</f>`;
      }
      if (v == null) return f ? `<c r="${ref}">${f}</c>` : '';
      if (typeof v === 'number') return v > 2e7 ? `<c r="${ref}" s="1">${f}<v>${v / 1440 + epoch}</v></c>` : `<c r="${ref}">${f}<v>${v}</v></c>`;
      if (/^#(N\/A|REF!)$/.test(v)) return `<c r="${ref}" t="e">${f}<v>${v}</v></c>`;
      return f ? `<c r="${ref}" t="str">${f}<v>${x(v)}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${x(v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    const cf = (sh.cf || []).map((rule, k) => `<conditionalFormatting sqref="${rule.range}"><cfRule type="expression" priority="${k + 1}"><formula>${x(rule.formula.replace(/^=/, ''))}</formula></cfRule></conditionalFormatting>`).join('');
    const dv = (sh.validations || []).length ? `<dataValidations count="${sh.validations.length}">${sh.validations.map((d) => `<dataValidation type="list" sqref="${d.range}"><formula1>${x(d.list)}</formula1></dataValidation>`).join('')}</dataValidations>` : '';
    const charts = (book.charts || []).filter((c) => c.sheet === sh.name), pivots = (book.pivots || []).filter((p) => p.sheet === sh.name);
    let drawing = '';
    if ((sh.shapes || []).length || charts.length) {
      const d = ++drawN, drel = [];
      const sp = (sh.shapes || []).map((t, k) => `<xdr:twoCellAnchor><xdr:sp><xdr:nvSpPr><xdr:cNvPr id="${k + 2}" name="Shape ${k + 1}"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:txBody><a:p><a:r><a:t>${x(t)}</a:t></a:r></a:p></xdr:txBody></xdr:sp></xdr:twoCellAnchor>`).join('');
      const ch = charts.map((c, k) => { const n = ++chartN; drel.push([`rId${k + 1}`, 'chart', `../charts/chart${n}.xml`]); ct.push([`/xl/charts/chart${n}.xml`, 'drawingml.chart+xml']);
        files[`xl/charts/chart${n}.xml`] = `<?xml version="1.0"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart><c:title><c:tx><c:rich><a:p><a:r><a:t>${x(c.title)}</a:t></a:r></a:p></c:rich></c:tx></c:title></c:chart></c:chartSpace>`;
        return `<xdr:twoCellAnchor><xdr:graphicFrame><a:graphic><a:graphicData><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${k + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame></xdr:twoCellAnchor>`; }).join('');
      files[`xl/drawings/drawing${d}.xml`] = `<?xml version="1.0"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL.slice(0, -1)}">${sp}${ch}</xdr:wsDr>`;
      if (drel.length) files[`xl/drawings/_rels/drawing${d}.xml.rels`] = rels(drel);
      ct.push([`/xl/drawings/drawing${d}.xml`, 'drawing+xml']);
      sr.push(['rIdD', 'drawing', `../drawings/drawing${d}.xml`]);
      drawing = '<drawing r:id="rIdD"/>';
    }
    pivots.forEach((p, k) => {
      const n = ++pivN;
      files[`xl/pivotTables/pivotTable${n}.xml`] = `<?xml version="1.0"?><pivotTableDefinition ${NS} name="${x(p.name)}" cacheId="${n}"/>`;
      files[`xl/pivotTables/_rels/pivotTable${n}.xml.rels`] = rels([['rId1', 'pivotCacheDefinition', `../pivotCache/pivotCacheDefinition${n}.xml`]]);
      files[`xl/pivotCache/pivotCacheDefinition${n}.xml`] = `<?xml version="1.0"?><pivotCacheDefinition ${NS} recordCount="${p.cacheRows}"/>`;
      ct.push([`/xl/pivotTables/pivotTable${n}.xml`, 'spreadsheetml.pivotTable+xml'], [`/xl/pivotCache/pivotCacheDefinition${n}.xml`, 'spreadsheetml.pivotCacheDefinition+xml']);
      sr.push([`rIdP${k}`, 'pivotTable', `../pivotTables/pivotTable${n}.xml`]);
    });
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8"?><worksheet ${NS}><sheetData>${rows}</sheetData>${cf}${dv}${drawing}</worksheet>`;
    if (sr.length) files[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = rels(sr);
    ct.push([`/xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet+xml']);
  });
  const wrels = sheets.map((_, i) => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`]);
  (book.links || []).forEach((l, k) => {
    files[`xl/externalLinks/externalLink${k + 1}.xml`] = `<?xml version="1.0"?><externalLink ${NS}><externalBook r:id="rId1"/></externalLink>`;
    files[`xl/externalLinks/_rels/externalLink${k + 1}.xml.rels`] = rels([['rId1', 'externalLinkPath', l.target, true]]);
    wrels.push([`rIdX${k + 1}`, 'externalLink', `externalLinks/externalLink${k + 1}.xml`]);
    ct.push([`/xl/externalLinks/externalLink${k + 1}.xml`, 'spreadsheetml.externalLink+xml']);
  });
  wrels.push(['rIdS', 'styles', 'styles.xml']);
  files['xl/_rels/workbook.xml.rels'] = rels(wrels);
  files['xl/styles.xml'] = `<?xml version="1.0"?><styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mmm\\ hh:mm"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>`;
  const names = (book.names || []).map((n) => `<definedName name="${x(n.name)}">${x(n.ref)}</definedName>`).join('');
  files['xl/workbook.xml'] = `<?xml version="1.0" encoding="UTF-8"?><workbook ${NS}>${date1904 ? '<workbookPr date1904="1"/>' : ''}<bookViews><workbookView activeTab="${activeTab}"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${names ? `<definedNames>${names}</definedNames>` : ''}</workbook>`;
  files['docProps/core.xml'] = `<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dcterms="http://purl.org/dc/terms/"><dcterms:modified>${modified}</dcterms:modified></cp:coreProperties>`;
  files['_rels/.rels'] = rels([['rId1', 'officeDocument', 'xl/workbook.xml']]);
  files['[Content_Types].xml'] = `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${ct.map(([p, t]) => `<Override PartName="${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}"/>`).join('')}</Types>`;
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6, mtime: new Date(2000, 0, 1) });
}

// XLG-24: the sample folder (dsvFolder files, each sheet with its rows) as real books: an activity table (No, Task, Location, Start, Finish,
// Progress) per sheet, the active tab and the saved time of each file -> [{ name, bytes }]
export function writeFolderXlsx(files) {
  const table = (rows) => {
    const hd = [];
    [[1, 'No'], [2, 'Task'], [3, 'Location'], [13, 'Start'], [14, 'Finish'], [15, 'Progress']].forEach(([c, t]) => { hd[c] = t; });
    return [[], hd, ...rows.map((r, j) => { const row = []; row[1] = j + 1; row[2] = r.text; row[3] = r.loc; row[13] = r.start; row[14] = r.end; row[15] = r.progress; return row; })];
  };
  return files.map((f) => ({ name: f.name, bytes: writeBookXlsx({ sheets: f.sheets.map((x) => ({ name: x.name, hidden: x.hidden, rows: table(x.rows) })) },
    { activeTab: f.sheets.findIndex((x) => x.name === f.active), modified: new Date(f.saved * 60000).toISOString() }) }));
}
