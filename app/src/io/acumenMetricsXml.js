const fields = new Set(['OriginalDuration', 'RemainingDuration', 'ActualDuration', 'TotalFloat', 'FreeFloat',
  'NumberOfPredecessors', 'NumberOfSuccessors', 'NumberOfExternalPredecessors', 'NumberOfExternalSuccessors',
  'NumberOfFSPredecessors', 'NumberOfSFPredecessors', 'NumberOfLags', 'NumberOfLeads']);
const flags = ['complete', 'inProgress', 'planned', 'normal', 'hammock', 'milestone', 'summary'];
const entities = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['apos', "'"], ['quot', '"']]);

function invalid(reason) {
  throw new Error(`Metric XML: ${reason}`);
}

function decode(value) {
  if (value.length > 4096) invalid('attribute too long');
  return value.replace(/[\t\n]/g, ' ').replace(/&(?:([a-z]+);|#(x[0-9a-fA-F]+|[0-9]+);)?/g, (_, key, ref) => {
    if (entities.has(key)) return entities.get(key);
    if (!ref) invalid('unsupported XML entity');
    const n = Number(ref.startsWith('x') ? '0' + ref : ref);
    if (![9, 10, 13].includes(n) && !(n >= 32 && n <= 0xd7ff || n >= 0xe000 && n <= 0xfffd || n >= 0x10000 && n <= 0x10ffff)) invalid('invalid character reference');
    return String.fromCodePoint(n);
  });
}

function documentRoot(text) {
  if (typeof text !== 'string') invalid('text expected');
  if (text.length > 2097152) invalid('library too large');
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(text)) invalid('invalid XML character');
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const stack = [];
  let pos = 0, count = 0, root;
  const take = pattern => {
    pattern.lastIndex = pos;
    const match = pattern.exec(src);
    if (match) pos = pattern.lastIndex;
    return match;
  };
  take(/<\?xml[ \t\n]+version=(?:"1\.0"|'1\.0')(?:[ \t\n]+encoding=(?:"UTF-8"|'UTF-8'))?[ \t\n]*\?>/y);
  while (pos < src.length) {
    if (take(/[ \t\n]+/y)) continue;
    const end = take(/<\/([A-Za-z]+)[ \t\n]*>/y);
    if (end) {
      if (stack.pop()?.tag !== end[1]) invalid(`mismatched closing tag at ${pos}`);
      continue;
    }
    const start = take(/<([A-Za-z]+)/y);
    if (!start) invalid(`unsupported or malformed markup at ${pos}`);
    if (++count > 16384 || stack.length >= 5) invalid('too many elements or excessive nesting');
    const attrs = Object.create(null);
    const node = { tag: start[1], attrs, children: [] };
    if (stack.length) stack.at(-1).children.push(node);
    else if (root) invalid('multiple roots');
    else root = node;
    let size = 0;
    for (;;) {
      const space = take(/[ \t\n]+/y);
      if (take(/\/>/y)) break;
      if (take(/>/y)) { stack.push(node); break; }
      const attr = space && take(/([A-Za-z]+)[ \t\n]*=[ \t\n]*(?:"([^"<]*)"|'([^'<]*)')/y);
      if (!attr) invalid(`invalid attribute at ${pos}`);
      if (++size > 12 || attr[1] in attrs) invalid(`duplicate or excessive attributes on ${node.tag}`);
      attrs[attr[1]] = decode(attr[2] ?? attr[3]);
    }
  }
  if (!root || stack.length) invalid('empty or incomplete document');
  return root;
}

function validate(node, tag, required, optional = [], children = []) {
  if (node.tag !== tag) invalid(`expected ${tag}`);
  const a = node.attrs;
  for (const key of required) if (!a[key]?.trim()) invalid(`${tag} requires ${key}`);
  for (const key of Object.keys(a)) if (!required.includes(key) && !optional.includes(key)) invalid(`unsupported ${tag} attribute ${key}`);
  for (const child of node.children) if (!children.includes(child.tag)) invalid(`unsupported ${child.tag} in ${tag}`);
  return a;
}

function bool(value) {
  if (value !== 'true' && value !== 'false') invalid('expected true or false');
  return value === 'true';
}

function decimal(value) {
  if (!/^-?\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value)) || (Number(value) === 0 && /[1-9]/.test(value))) invalid('invalid decimal');
  return Number(value);
}

function expression(node) {
  const { left, op, right } = validate(node, 'Expression', ['left', 'op', 'right']);
  if (!['=', '<>', '<', '<=', '>', '>='].includes(op)) invalid('unsupported operator');
  if (left === 'Critical') {
    if (!['=', '<>'].includes(op)) invalid('unsupported boolean comparison');
    bool(right);
  } else {
    if (!fields.has(left)) invalid('unsupported numeric field');
    decimal(right);
  }
  return { left, op, right };
}

function filter(node) {
  const a = validate(node, node.tag, [], flags, ['Expression']);
  if (node.children.length > 32) invalid('too many expressions');
  const include = Object.fromEntries(flags.map(key => [key, bool(a[key] ?? 'true')]));
  return { include, expressions: node.children.map(expression), basis: 0, timePhase: 0, prorate: true };
}

function threshold(node) {
  const a = validate(node, 'Threshold', ['min', 'name', 'color', 'fail'], ['description']);
  if (!/^#FF[0-9A-F]{6}$/i.test(a.color)) invalid('expected opaque #FFRRGGBB color');
  return { name: a.name.trim(), description: a.description ?? '', min: decimal(a.min), color: a.color, fail: bool(a.fail) };
}

function metric(node) {
  const a = validate(node, 'Metric', ['name', 'weight', 'formula', 'highlight'], ['description', 'remarks'], ['PrimaryFilter', 'SecondaryFilter', 'Threshold']);
  if (!/^\d+$/.test(a.weight) || Number(a.weight) > 2147483647) invalid('invalid weight');
  const filters = {}, thresholds = [];
  for (const child of node.children) {
    if (child.tag === 'Threshold') {
      if (thresholds.length >= 32) invalid('too many thresholds');
      const band = threshold(child);
      if (thresholds.some(t => t.min === band.min)) invalid('duplicate threshold minimum');
      thresholds.push(band);
    } else {
      const key = child.tag === 'PrimaryFilter' ? 'primary' : 'secondary';
      if (filters[key]) invalid(`duplicate ${child.tag}`);
      filters[key] = filter(child);
    }
  }
  if (!filters.primary) invalid('missing PrimaryFilter');
  const ratio = !!filters.secondary;
  const aggregate = /^(SUM|AVERAGE|MIN|MAX)\(([A-Za-z]+)\)$/.exec(a.formula);
  if (a.formula !== 'COUNT' && (!aggregate || !fields.has(aggregate[2]) || ratio)) invalid('unsupported formula or ratio');
  return {
    name: a.name.trim(), description: a.description ?? '', remarks: a.remarks ?? '', weight: Number(a.weight), filters, thresholds,
    advancedPrimary: !!aggregate, formula: aggregate ? a.formula : '', formulaFormat: aggregate ? '{0:0.00}' : '{0:0}',
    advancedSecondary: false, percentFormula: '', percentFormulaFormat: ratio ? '{0:0%}' : '', usePercentFormula: ratio, basedOnPercent: ratio,
    advancedTripwire: false, highlightFormula: '', useHighlightFormula: bool(a.highlight), relationshipBased: false,
    appliesToPhases: true, appliesToRibbons: true, type: 0,
  };
}

function named(nodes, read, limit, label) {
  if (!nodes.length || nodes.length > limit) invalid(`expected 1 to ${limit} ${label}`);
  const names = new Set();
  return nodes.map(node => {
    const item = read(node);
    if (names.has(item.name)) invalid(`duplicate name in ${label}`);
    names.add(item.name);
    return item;
  });
}

export function readMetricXml(text) {
  const root = documentRoot(text);
  const { version } = validate(root, 'MetricLibrary', ['version'], [], ['Group']);
  if (version !== '1') invalid('unsupported library version');
  const groups = named(root.children, node => {
    const a = validate(node, 'Group', ['name'], ['remarks'], ['Metric']);
    return { name: a.name.trim(), remarks: a.remarks ?? '', metrics: named(node.children, metric, 256, 'metrics') };
  }, 64, 'groups');
  return { groups };
}
