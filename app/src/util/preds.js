// Predecessor cell text ("A4SS+3, A2") ⇄ links. Shared by the Data grid (live check on blur)
// and Apply, so both read the cell the same way.
const TYPE_NAME = { FS: 'Finish-to-Start', SS: 'Start-to-Start', FF: 'Finish-to-Finish', SF: 'Start-to-Finish' };

export function parsePredText(text, selfId, ids, prefix) {
  const links = [], errors = [];
  for (const raw of String(text ?? '').split(',')) {
    const tok = raw.trim(); if (!tok) continue;
    const m = tok.match(/^([A-Za-z]*\d+)\s*(FS|SS|FF|SF)?\s*([+-]\s*\d+)?$/i);
    if (!m) { errors.push(`cannot parse "${tok}"`); continue; }
    let id = m[1].toUpperCase(); if (/^\d+$/.test(id)) id = prefix + id;
    if (!ids.has(id)) { errors.push(`unknown predecessor ${id}`); continue; }
    if (id === selfId) { errors.push('links to itself'); continue; }
    links.push({ id, type: (m[2] || 'FS').toUpperCase(), lag: m[3] ? parseInt(m[3].replace(/\s/g, ''), 10) : 0 });
  }
  return { links, errors };
}

export function describeLinks(links) {
  return links.map(l => l.id + ' · ' + TYPE_NAME[l.type] + (l.lag ? ' · ' + (l.lag > 0 ? '+' : '') + l.lag + ' d' : '')).join('; ');
}
