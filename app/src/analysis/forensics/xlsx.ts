// Minimal .xlsx writer (inline strings, one sheet per entry) on fflate, already a dependency.
import { zipSync, strToU8 } from 'fflate';
import { downloadFile } from '../../util/download.js';

const esc = (s: any = undefined) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (i: any = undefined) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const cell = (v: any = undefined, ref: any = undefined) => (typeof v === 'number' && isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);

// T-38-07 · one native Excel chart (line or clustered column) over a category range and one value range.
// c = { title, kind: 'line' | 'bar', name, cat, val } where name / cat / val are sheet references (Dashboard!$C$1).
const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
function chartXml(c: any = undefined) {
  const ser = `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>${esc(c.name)}</c:f></c:strRef></c:tx>${c.kind === 'line' ? '<c:marker><c:symbol val="circle"/></c:marker>' : ''}<c:cat><c:strRef><c:f>${esc(c.cat)}</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>${esc(c.val)}</c:f></c:numRef></c:val></c:ser>`;
  const plot = c.kind === 'line'
    ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/><c:axId val="1"/><c:axId val="2"/></c:lineChart>`
    : `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${ser}<c:axId val="1"/><c:axId val="2"/></c:barChart>`;
  const ax = (tag: any = undefined, id: any = undefined, cross: any = undefined, pos: any = undefined) => `<c:${tag}><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${pos}"/><c:crossAx val="${cross}"/></c:${tag}>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${RNS}"><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${esc(c.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}${ax('catAx', 1, 2, 'b')}${ax('valAx', 2, 1, 'l')}</c:plotArea><c:plotVisOnly val="1"/></c:chart></c:chartSpace>`;
}
const anchor = (c: any = undefined, n: any = undefined) => `<xdr:twoCellAnchor><xdr:from><xdr:col>${c.at[0]}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${c.at[1]}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${c.at[2]}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${c.at[3]}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${n + 1}" name="Chart ${n}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${n}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
const RELS = (items: any = undefined) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.join('')}</Relationships>`;

// sheets: [{ name, rows: [[...]], charts?: [chart spec, with at: [fromCol, fromRow, toCol, toRow]] }] → Uint8Array
export function writeXlsx(sheets: any = undefined): any {
  let nChart = 0;
  const extra: any[] = [];
  const f: Record<string, any> = {
    '[Content_Types].xml': null,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s: any = undefined, i: any = undefined) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_: any = undefined, i: any = undefined) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  };
  sheets.forEach((s: any = undefined, i: any = undefined) => {
    const charts = s.charts || [];
    if (charts.length) {
      const d = i + 1, first = nChart + 1;
      f[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = RELS([`<Relationship Id="rId1" Type="${RNS}/drawing" Target="../drawings/drawing${d}.xml"/>`]);
      f[`xl/drawings/drawing${d}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${RNS}">${charts.map((c: any = undefined, k: any = undefined) => anchor(c, k + 1)).join('')}</xdr:wsDr>`;
      f[`xl/drawings/_rels/drawing${d}.xml.rels`] = RELS(charts.map((_: any = undefined, k: any = undefined) => `<Relationship Id="rId${k + 1}" Type="${RNS}/chart" Target="../charts/chart${first + k}.xml"/>`));
      extra.push(`<Override PartName="/xl/drawings/drawing${d}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      charts.forEach((c: any = undefined) => { nChart++; f[`xl/charts/chart${nChart}.xml`] = chartXml(c); extra.push(`<Override PartName="/xl/charts/chart${nChart}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`); });
    }
    f[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${RNS}"><sheetData>${s.rows.map((row: any = undefined, r: any = undefined) => `<row r="${r + 1}">${row.map((v: any = undefined, c: any = undefined) => cell(v, col(c) + (r + 1))).join('')}</row>`).join('')}</sheetData>${charts.length ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
  });
  f['[Content_Types].xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_: any = undefined, i: any = undefined) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}${extra.join('')}</Types>`;
  return zipSync(Object.fromEntries((Object.entries(f) as [string, any][]).map(([k, v]: any = undefined) => [k, strToU8(v)])), { level: 6 });
}

// the browser save is shared (util/download.js, CODE-17): stamped, a no-op outside the DOM
export const download = (name: any = undefined, data: any = undefined, type: any = undefined) => downloadFile(name, data, type);

// same rows as text: RFC 4180 CSV and a Markdown table (first row is the header)
export const rowsCsv = (rows: any = undefined) => rows.map((r: any = undefined) => r.map((v: any = undefined) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n') + '\r\n';
export const rowsMd = (rows: any = undefined) => {
  const c = (v: any = undefined) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const [h, ...b] = rows;
  return ['| ' + h.map(c).join(' | ') + ' |', '|' + h.map(() => ' --- |').join(''), ...b.map((r: any = undefined) => '| ' + h.map((_: any = undefined, i: any = undefined) => c(r[i])).join(' | ') + ' |')].join('\n') + '\n';
};
