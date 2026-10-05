// Pure helpers for the mention composer (MentionInput.jsx). Kept JSX-free so
// scripts/test-agent.mjs can import them under plain node.
//
// Composer value keeps agent.js's token format:
//   #A7                   single token
//   #"Bulk excavation"    multi-word label (quoted)

export function pillText(label) {
  return /\s/.test(label) ? '#"' + label + '"' : '#' + label;
}

/** Picker entities with a title (a P6 WBS by name) -> Map(mention value, lower case -> title): what the pill shows; the value keeps the token. */
export function pillLabels(entities) {
  const m = new Map();
  for (const en of entities || []) if (en.title) { const v = en.insert.replace(/^#"?|"$/g, ''); m.set(v.toLowerCase(), v === en.title ? v : en.title + ' · ' + v); } // a repeated name keeps its path beside it
  return m;
}
export function pillLabel(value, labels) { return (labels && labels.get(String(value).toLowerCase())) || value; }

/** Split a composer value into text / mention segments. */
export function parseSegments(text) {
  const s = String(text || '');
  const out = [];
  let i = 0;
  const push = (type, value) => {
    const prev = out[out.length - 1];
    if (type === 'text' && prev && prev.type === 'text') prev.value += value;
    else out.push({ type, value });
  };
  while (i < s.length) {
    if (s[i] === '#') {
      const rest = s.slice(i);
      const quoted = rest.match(/^#"([^"\n]+)"/);
      if (quoted) { push('mention', quoted[1]); i += quoted[0].length; continue; }
      // still typing: `#frag` at the very end (no terminator) stays text
      if (/^#[\w&./-]*$/.test(rest)) { push('text', rest); break; }
      const single = rest.match(/^#([A-Za-z0-9](?:[\w&/-]|\.(?=[\w&/-]))*)(?=[\s.,;:!?)\]}])/);
      if (single) { push('mention', single[1]); i += single[0].length; continue; }
      push('text', '#'); i += 1; continue;
    }
    const next = s.indexOf('#', i);
    const end = next === -1 ? s.length : next;
    push('text', s.slice(i, end));
    i = end;
  }
  return out;
}

/** Trailing uncommitted `#frag` → picker query, or null when the picker is closed. */
export function trailingQuery(value) {
  const s = String(value || '');
  const m = s.match(/(?:^|[\s([{])#([\w&./-]{0,40})$/);
  if (!m) return null;
  return m[1];
}

/** Replace the trailing `#frag` with the picked entity's insert token. */
export function applyPick(value, insert) {
  return String(value || '').replace(/#([\w&./-]{0,40})$/, insert + ' ');
}
