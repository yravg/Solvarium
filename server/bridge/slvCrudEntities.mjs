import { obj, out, str, int, num, bool, arr, date, PROJECT, ann, plan } from './tools.mjs';
import { fail } from './core.mjs';

const SINCE = '1.8.0';
const DIFF_ROW = out({ field: str('field name'), before: {}, after: {} }, ['field']);

function fmtDiff(field, before, after) {
  return { field, before: before ?? null, after: after ?? null };
}

function findAct(p, id) {
  const a = (p.activities || []).find(x => x.id === id);
  if (!a) fail('not_found', 'no activity ' + id);
  return a;
}

function ensureExt(p) {
  if (!p.ext || typeof p.ext !== 'object') p.ext = {};
  return p.ext;
}

function ensureList(p, key) {
  const ext = ensureExt(p);
  if (!Array.isArray(ext[key])) ext[key] = [];
  return ext[key];
}

function ensureWbsList(p) {
  const ext = ensureExt(p);
  if (!Array.isArray(ext.wbsNodes)) {
    const seen = new Set();
    ext.wbsNodes = [];
    for (const a of p.activities || []) {
      if (a.wbs && !seen.has(a.wbs)) {
        seen.add(a.wbs);
        ext.wbsNodes.push({ id: a.wbs, code: a.wbs, name: a.wbs, parentId: null, sortOrder: ext.wbsNodes.length });
      }
    }
  }
  return ext.wbsNodes;
}

function opRelationshipAdd(p, rec, a) {
  const pred = findAct(p, a.predecessor);
  const succ = findAct(p, a.successor);
  if (pred.id === succ.id) fail('invalid_input', 'cannot link activity to itself');
  if (!Array.isArray(succ.preds)) succ.preds = [];
  const type = a.type || 'FS';
  if (succ.preds.some(l => l.id === pred.id && (l.type || 'FS') === type)) {
    fail('invalid_input', 'relationship ' + pred.id + ' -> ' + succ.id + ' (' + type + ') already exists');
  }
  const link = {
    id: pred.id,
    type,
    lag: Math.round(a.lag || 0),
    ...(a.comments !== undefined ? { comments: a.comments } : {}),
  };
  succ.preds.push(link);
  return {
    target: pred.id + '->' + succ.id,
    changes: [fmtDiff('relationship', null, link)],
    summary: 'added ' + type + ' link ' + pred.id + ' -> ' + succ.id + ' (lag ' + link.lag + 'd)',
    result: { predecessor: pred.id, successor: succ.id, relationship: link },
  };
}

function opRelationshipSet(p, rec, a) {
  const succ = findAct(p, a.successor);
  const matchType = a.matchType || a.type;
  const link = (succ.preds || []).find(l => l.id === a.predecessor && (!matchType || (l.type || 'FS') === matchType));
  if (!link) fail('not_found', 'no relationship ' + a.predecessor + ' -> ' + a.successor);
  const changes = [];
  if (a.newType !== undefined && (link.type || 'FS') !== a.newType) {
    changes.push(fmtDiff('type', link.type || 'FS', a.newType));
    link.type = a.newType;
  }
  if (a.lag !== undefined) {
    const nextLag = Math.round(a.lag);
    if ((link.lag || 0) !== nextLag) {
      changes.push(fmtDiff('lag', link.lag || 0, nextLag));
      link.lag = nextLag;
    }
  }
  if (a.comments !== undefined && link.comments !== a.comments) {
    changes.push(fmtDiff('comments', link.comments, a.comments));
    link.comments = a.comments;
  }
  return {
    target: a.predecessor + '->' + succ.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { predecessor: a.predecessor, successor: succ.id, relationship: link, changes },
  };
}

function opRelationshipDelete(p, rec, a) {
  const succ = findAct(p, a.successor);
  if (!Array.isArray(succ.preds)) fail('not_found', 'no relationship ' + a.predecessor + ' -> ' + a.successor);
  const idx = succ.preds.findIndex(l => l.id === a.predecessor && (!a.type || (l.type || 'FS') === a.type));
  if (idx < 0) fail('not_found', 'no relationship ' + a.predecessor + ' -> ' + a.successor);
  const [removed] = succ.preds.splice(idx, 1);
  return {
    target: a.predecessor + '->' + succ.id,
    changes: [fmtDiff('relationship', removed, null)],
    summary: 'deleted link ' + a.predecessor + ' -> ' + succ.id,
    result: { predecessor: a.predecessor, successor: succ.id, deleted: removed },
  };
}

function opCodeSet(p, rec, a) {
  const scope = a.scope || 'activity';
  let targetObj = null;
  let targetLabel = scope;
  if (scope === 'activity') {
    if (!a.targetId) fail('invalid_input', 'targetId is required for activity code');
    targetObj = findAct(p, a.targetId);
    targetLabel = 'activity:' + targetObj.id;
  } else if (scope === 'resource') {
    if (!a.targetId) fail('invalid_input', 'targetId is required for resource code');
    targetObj = (p.resources || []).find(r => r.id === a.targetId);
    if (!targetObj) fail('not_found', 'no resource ' + a.targetId);
    targetLabel = 'resource:' + targetObj.id;
  } else if (scope === 'project') {
    targetObj = ensureExt(p);
    targetLabel = 'project';
  } else {
    const ext = ensureExt(p);
    if (!ext.roleCodes || typeof ext.roleCodes !== 'object') ext.roleCodes = {};
    if (!a.targetId) fail('invalid_input', 'targetId is required for role code');
    if (!ext.roleCodes[a.targetId]) ext.roleCodes[a.targetId] = { codes: {} };
    targetObj = ext.roleCodes[a.targetId];
    targetLabel = 'role:' + a.targetId;
  }
  if (!targetObj.codes || typeof targetObj.codes !== 'object') targetObj.codes = {};
  const before = targetObj.codes[a.codeType];
  if (a.value === null) {
    delete targetObj.codes[a.codeType];
  } else {
    targetObj.codes[a.codeType] = a.value;
  }
  return {
    target: targetLabel + '/' + a.codeType,
    changes: [fmtDiff('codes.' + a.codeType, before, a.value)],
    summary: a.codeType + ': ' + JSON.stringify(before ?? null) + ' -> ' + JSON.stringify(a.value),
    result: { scope, targetId: a.targetId || null, codeType: a.codeType, value: a.value, codes: { ...targetObj.codes } },
  };
}

function opNotebookSet(p, rec, a) {
  const act = findAct(p, a.activity);
  if (!act.notebooks || typeof act.notebooks !== 'object') act.notebooks = {};
  const before = act.notebooks[a.topic];
  if (a.text === null) delete act.notebooks[a.topic];
  else act.notebooks[a.topic] = a.text;
  return {
    target: act.id + '/' + a.topic,
    changes: [fmtDiff('notebooks.' + a.topic, before, a.text)],
    summary: 'notebook ' + a.topic + (a.text === null ? ' cleared' : ' updated'),
    result: { activity: act.id, topic: a.topic, text: a.text, topics: Object.keys(act.notebooks) },
  };
}

function opUdfSet(p, rec, a) {
  const scope = a.scope || 'activity';
  let targetObj = null;
  if (scope === 'activity') {
    if (!a.targetId) fail('invalid_input', 'targetId is required for activity UDF');
    targetObj = findAct(p, a.targetId);
  } else if (scope === 'resource') {
    if (!a.targetId) fail('invalid_input', 'targetId is required for resource UDF');
    targetObj = (p.resources || []).find(r => r.id === a.targetId);
    if (!targetObj) fail('not_found', 'no resource ' + a.targetId);
  } else if (scope === 'wbs') {
    if (!a.targetId) fail('invalid_input', 'targetId is required for wbs UDF');
    const nodes = ensureWbsList(p);
    targetObj = nodes.find(w => w.id === a.targetId || w.code === a.targetId);
    if (!targetObj) fail('not_found', 'no WBS ' + a.targetId);
  } else {
    targetObj = ensureExt(p);
  }
  if (!targetObj.udf || typeof targetObj.udf !== 'object') targetObj.udf = {};
  const before = targetObj.udf[a.field];
  if (a.value === null) delete targetObj.udf[a.field];
  else targetObj.udf[a.field] = a.value;
  return {
    target: scope + ':' + (a.targetId || 'project') + '/' + a.field,
    changes: [fmtDiff('udf.' + a.field, before, a.value)],
    summary: 'udf ' + a.field + ' -> ' + JSON.stringify(a.value),
    result: { scope, targetId: a.targetId || null, field: a.field, value: a.value, udf: { ...targetObj.udf } },
  };
}

function opFeedbackSet(p, rec, a) {
  const act = findAct(p, a.activity);
  const before = act.feedback ?? null;
  act.feedback = a.text === null ? null : { text: a.text, author: a.author || 'planner', updatedAt: new Date().toISOString() };
  return {
    target: act.id + '/feedback',
    changes: [fmtDiff('feedback', before, act.feedback)],
    summary: a.text === null ? 'cleared feedback on ' + act.id : 'set feedback on ' + act.id,
    result: { activity: act.id, feedback: act.feedback },
  };
}

function opExpenseAdd(p, rec, a) {
  findAct(p, a.activity);
  const list = ensureList(p, 'expenses');
  const id = a.id || ('EXP-' + String(list.length + 1).padStart(3, '0'));
  if (list.some(x => x.id === id)) fail('invalid_input', 'expense ' + id + ' already exists');
  const exp = {
    id,
    activity: a.activity,
    name: a.name,
    category: a.category || 'General',
    accountId: a.accountId || null,
    accrualType: a.accrualType || 'uniform',
    budgetCost: a.budgetCost ?? 0,
    actualCost: a.actualCost ?? 0,
    remainingCost: a.remainingCost ?? (a.budgetCost ?? 0),
    vendor: a.vendor || null,
  };
  list.push(exp);
  return {
    target: id,
    changes: [fmtDiff('expense', null, exp)],
    summary: 'added expense ' + id + ' on ' + a.activity,
    result: { expense: exp, count: list.length },
  };
}

function opExpenseSet(p, rec, a) {
  const list = ensureList(p, 'expenses');
  const exp = list.find(x => x.id === a.id);
  if (!exp) fail('not_found', 'no expense ' + a.id);
  const changes = [];
  for (const k of ['name', 'category', 'accountId', 'accrualType', 'budgetCost', 'actualCost', 'remainingCost', 'vendor']) {
    if (a[k] !== undefined && exp[k] !== a[k]) {
      changes.push(fmtDiff(k, exp[k], a[k]));
      exp[k] = a[k];
    }
  }
  return {
    target: exp.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { expense: exp, changes },
  };
}

function opExpenseDelete(p, rec, a) {
  const list = ensureList(p, 'expenses');
  const idx = list.findIndex(x => x.id === a.id);
  if (idx < 0) fail('not_found', 'no expense ' + a.id);
  const [removed] = list.splice(idx, 1);
  return {
    target: removed.id,
    changes: [fmtDiff('expense', removed, null)],
    summary: 'deleted expense ' + removed.id,
    result: { deleted: removed.id, count: list.length },
  };
}

function opRiskAdd(p, rec, a) {
  const list = ensureList(p, 'riskRegister');
  const id = a.id || ('RSK-' + String(list.length + 1).padStart(3, '0'));
  if (list.some(x => x.id === id)) fail('invalid_input', 'risk ' + id + ' already exists');
  const item = {
    id,
    name: a.name,
    category: a.category || 'Schedule',
    status: a.status || 'open',
    probability: a.probability ?? 0.3,
    impactDays: a.impactDays ?? 0,
    impactCost: a.impactCost ?? 0,
    owner: a.owner || null,
    mitigation: a.mitigation || null,
    activities: [],
  };
  list.push(item);
  return {
    target: id,
    changes: [fmtDiff('risk', null, item)],
    summary: 'added risk ' + id + ' (' + item.name + ')',
    result: { risk: item, count: list.length },
  };
}

function opRiskSet(p, rec, a) {
  const list = ensureList(p, 'riskRegister');
  const item = list.find(x => x.id === a.id);
  if (!item) fail('not_found', 'no risk ' + a.id);
  const changes = [];
  for (const k of ['name', 'category', 'status', 'probability', 'impactDays', 'impactCost', 'owner', 'mitigation']) {
    if (a[k] !== undefined && item[k] !== a[k]) {
      changes.push(fmtDiff(k, item[k], a[k]));
      item[k] = a[k];
    }
  }
  return {
    target: item.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { risk: item, changes },
  };
}

function opRiskDelete(p, rec, a) {
  const list = ensureList(p, 'riskRegister');
  const idx = list.findIndex(x => x.id === a.id);
  if (idx < 0) fail('not_found', 'no risk ' + a.id);
  const [removed] = list.splice(idx, 1);
  return {
    target: removed.id,
    changes: [fmtDiff('risk', removed, null)],
    summary: 'deleted risk ' + removed.id,
    result: { deleted: removed.id, count: list.length },
  };
}

function opRiskAssign(p, rec, a) {
  findAct(p, a.activity);
  const list = ensureList(p, 'riskRegister');
  const item = list.find(x => x.id === a.id);
  if (!item) fail('not_found', 'no risk ' + a.id);
  if (!Array.isArray(item.activities)) item.activities = [];
  if (!item.activities.includes(a.activity)) item.activities.push(a.activity);
  return {
    target: item.id + '/' + a.activity,
    changes: [fmtDiff('activities', null, a.activity)],
    summary: 'assigned risk ' + item.id + ' to ' + a.activity,
    result: { id: item.id, activity: a.activity, activities: [...item.activities] },
  };
}

function opRiskUnassign(p, rec, a) {
  const list = ensureList(p, 'riskRegister');
  const item = list.find(x => x.id === a.id);
  if (!item) fail('not_found', 'no risk ' + a.id);
  const idx = (item.activities || []).indexOf(a.activity);
  if (idx < 0) fail('not_found', 'risk ' + a.id + ' is not assigned to ' + a.activity);
  item.activities.splice(idx, 1);
  return {
    target: item.id + '/' + a.activity,
    changes: [fmtDiff('activities', a.activity, null)],
    summary: 'unassigned risk ' + item.id + ' from ' + a.activity,
    result: { id: item.id, activity: a.activity, activities: [...item.activities] },
  };
}

function opDocumentAdd(p, rec, a) {
  const list = ensureList(p, 'documents');
  const id = a.id || ('DOC-' + String(list.length + 1).padStart(3, '0'));
  if (list.some(x => x.id === id)) fail('invalid_input', 'document ' + id + ' already exists');
  const doc = {
    id,
    title: a.title,
    refNo: a.refNo || id,
    status: a.status || 'draft',
    version: a.version || 'R0',
    location: a.location || null,
    activities: [],
  };
  list.push(doc);
  return {
    target: id,
    changes: [fmtDiff('document', null, doc)],
    summary: 'added document ' + id + ' (' + doc.title + ')',
    result: { document: doc, count: list.length },
  };
}

function opDocumentSet(p, rec, a) {
  const list = ensureList(p, 'documents');
  const doc = list.find(x => x.id === a.id);
  if (!doc) fail('not_found', 'no document ' + a.id);
  const changes = [];
  for (const k of ['title', 'refNo', 'status', 'version', 'location']) {
    if (a[k] !== undefined && doc[k] !== a[k]) {
      changes.push(fmtDiff(k, doc[k], a[k]));
      doc[k] = a[k];
    }
  }
  return {
    target: doc.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { document: doc, changes },
  };
}

function opDocumentDelete(p, rec, a) {
  const list = ensureList(p, 'documents');
  const idx = list.findIndex(x => x.id === a.id);
  if (idx < 0) fail('not_found', 'no document ' + a.id);
  const [removed] = list.splice(idx, 1);
  return {
    target: removed.id,
    changes: [fmtDiff('document', removed, null)],
    summary: 'deleted document ' + removed.id,
    result: { deleted: removed.id, count: list.length },
  };
}

function opDocumentLink(p, rec, a) {
  findAct(p, a.activity);
  const list = ensureList(p, 'documents');
  const doc = list.find(x => x.id === a.id);
  if (!doc) fail('not_found', 'no document ' + a.id);
  if (!Array.isArray(doc.activities)) doc.activities = [];
  if (!doc.activities.includes(a.activity)) doc.activities.push(a.activity);
  return {
    target: doc.id + '/' + a.activity,
    changes: [fmtDiff('activities', null, a.activity)],
    summary: 'linked document ' + doc.id + ' to ' + a.activity,
    result: { id: doc.id, activity: a.activity, activities: [...doc.activities] },
  };
}

function opDocumentUnlink(p, rec, a) {
  const list = ensureList(p, 'documents');
  const doc = list.find(x => x.id === a.id);
  if (!doc) fail('not_found', 'no document ' + a.id);
  const idx = (doc.activities || []).indexOf(a.activity);
  if (idx < 0) fail('not_found', 'document ' + a.id + ' is not linked to ' + a.activity);
  doc.activities.splice(idx, 1);
  return {
    target: doc.id + '/' + a.activity,
    changes: [fmtDiff('activities', a.activity, null)],
    summary: 'unlinked document ' + doc.id + ' from ' + a.activity,
    result: { id: doc.id, activity: a.activity, activities: [...doc.activities] },
  };
}

function opWbsAdd(p, rec, a) {
  const list = ensureWbsList(p);
  if (list.some(w => w.id === a.id)) fail('invalid_input', 'WBS ' + a.id + ' already exists');
  if (a.parentId && !list.some(w => w.id === a.parentId)) fail('not_found', 'no parent WBS ' + a.parentId);
  const node = {
    id: a.id,
    code: a.code || a.id,
    name: a.name,
    parentId: a.parentId || null,
    manager: a.manager || null,
    sortOrder: a.sortOrder ?? list.length,
  };
  list.push(node);
  return {
    target: node.id,
    changes: [fmtDiff('wbs', null, node)],
    summary: 'added WBS ' + node.id + ' (' + node.name + ')',
    result: { wbs: node, count: list.length },
  };
}

function opWbsSet(p, rec, a) {
  const list = ensureWbsList(p);
  const node = list.find(w => w.id === a.id);
  if (!node) fail('not_found', 'no WBS ' + a.id);
  if (a.parentId && a.parentId !== node.parentId) {
    if (a.parentId === node.id) fail('invalid_input', 'WBS cannot be its own parent');
    if (!list.some(w => w.id === a.parentId)) fail('not_found', 'no parent WBS ' + a.parentId);
  }
  const changes = [];
  for (const k of ['code', 'name', 'parentId', 'manager', 'sortOrder', 'status']) {
    if (a[k] !== undefined && node[k] !== a[k]) {
      changes.push(fmtDiff(k, node[k], a[k]));
      node[k] = a[k];
    }
  }
  return {
    target: node.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { wbs: node, changes },
  };
}

function opWbsShift(p, rec, a) {
  const list = ensureWbsList(p);
  const node = list.find(w => w.id === a.id);
  if (!node) fail('not_found', 'no WBS ' + a.id);
  const before = node.parentId || null;
  if (a.direction === 'outdent') {
    const parent = list.find(w => w.id === node.parentId);
    node.parentId = parent ? (parent.parentId || null) : null;
  } else if (a.direction === 'indent') {
    const siblings = list.filter(w => (w.parentId || null) === before);
    const pos = siblings.findIndex(w => w.id === node.id);
    if (pos <= 0) fail('invalid_input', 'cannot indent first WBS sibling');
    node.parentId = siblings[pos - 1].id;
  } else if (a.targetParentId !== undefined) {
    if (a.targetParentId === node.id) fail('invalid_input', 'WBS cannot be its own parent');
    if (a.targetParentId && !list.some(w => w.id === a.targetParentId)) fail('not_found', 'no parent WBS ' + a.targetParentId);
    node.parentId = a.targetParentId;
  }
  return {
    target: node.id,
    changes: [fmtDiff('parentId', before, node.parentId)],
    summary: 'shifted WBS ' + node.id + ' parent: ' + (before || 'root') + ' -> ' + (node.parentId || 'root'),
    result: { id: node.id, parentId: node.parentId },
  };
}

function opWbsRename(p, rec, a) {
  const list = ensureWbsList(p);
  const node = list.find(w => w.id === a.id);
  if (!node) fail('not_found', 'no WBS ' + a.id);
  const beforeName = node.name;
  const beforeCode = node.code;
  node.name = a.name;
  if (a.code !== undefined) {
    for (const act of p.activities || []) {
      if (act.wbs === beforeCode || act.wbs === node.id) act.wbs = a.code;
    }
    node.code = a.code;
  }
  return {
    target: node.id,
    changes: [fmtDiff('name', beforeName, node.name), ...(a.code !== undefined ? [fmtDiff('code', beforeCode, node.code)] : [])],
    summary: 'renamed WBS ' + node.id + ' -> ' + node.name,
    result: { id: node.id, name: node.name, code: node.code },
  };
}

function opWbsEvSet(p, rec, a) {
  const list = ensureWbsList(p);
  const node = list.find(w => w.id === a.id);
  if (!node) fail('not_found', 'no WBS ' + a.id);
  const before = node.ev ? { ...node.ev } : {};
  node.ev = {
    ...before,
    ...(a.computeMethod !== undefined ? { computeMethod: a.computeMethod } : {}),
    ...(a.etcMethod !== undefined ? { etcMethod: a.etcMethod } : {}),
    ...(a.performanceFactor !== undefined ? { performanceFactor: a.performanceFactor } : {}),
    ...(a.fixedPct !== undefined ? { fixedPct: a.fixedPct } : {}),
  };
  return {
    target: node.id + '/ev',
    changes: [fmtDiff('ev', before, node.ev)],
    summary: 'updated WBS EV settings on ' + node.id,
    result: { id: node.id, ev: node.ev },
  };
}

function opWbsNotebookSet(p, rec, a) {
  const list = ensureWbsList(p);
  const node = list.find(w => w.id === a.id);
  if (!node) fail('not_found', 'no WBS ' + a.id);
  if (!node.notebooks || typeof node.notebooks !== 'object') node.notebooks = {};
  const before = node.notebooks[a.topic];
  if (a.text === null) delete node.notebooks[a.topic];
  else node.notebooks[a.topic] = a.text;
  return {
    target: node.id + '/' + a.topic,
    changes: [fmtDiff('notebooks.' + a.topic, before, a.text)],
    summary: 'WBS notebook ' + a.topic + (a.text === null ? ' cleared' : ' updated'),
    result: { id: node.id, topic: a.topic, text: a.text },
  };
}

function opProjectSet(p, rec, a) {
  const changes = [];
  if (a.name !== undefined && rec.name !== a.name) {
    changes.push(fmtDiff('name', rec.name, a.name));
    rec.name = a.name;
    p.name = a.name;
  }
  if (a.startDate !== undefined && rec.startDate !== a.startDate) {
    changes.push(fmtDiff('startDate', rec.startDate, a.startDate));
    rec.startDate = a.startDate;
    p.startDate = a.startDate;
  }
  if (a.dataDate !== undefined && rec.dataDate !== a.dataDate) {
    changes.push(fmtDiff('dataDate', rec.dataDate, a.dataDate));
    rec.dataDate = a.dataDate;
  }
  const ext = ensureExt(p);
  if (!ext.projectMeta || typeof ext.projectMeta !== 'object') ext.projectMeta = {};
  for (const k of ['mustFinishBy', 'currency', 'defaultCal', 'epsNodeId', 'status', 'description']) {
    if (a[k] !== undefined && ext.projectMeta[k] !== a[k]) {
      changes.push(fmtDiff(k, ext.projectMeta[k], a[k]));
      ext.projectMeta[k] = a[k];
      if (k === 'defaultCal' && p.calendars && p.calendars[a[k]]) p.defaultCal = a[k];
    }
  }
  return {
    target: 'project',
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { name: rec.name, startDate: rec.startDate, dataDate: rec.dataDate || null, meta: ext.projectMeta, changes },
  };
}

function opFundingAdd(p, rec, a) {
  const list = ensureList(p, 'funding');
  const id = a.id || ('FND-' + String(list.length + 1).padStart(3, '0'));
  if (list.some(x => x.id === id)) fail('invalid_input', 'funding source ' + id + ' already exists');
  const item = { id, name: a.name, amount: a.amount ?? 0, sharePct: a.sharePct ?? 100, notes: a.notes || null };
  list.push(item);
  return {
    target: id,
    changes: [fmtDiff('funding', null, item)],
    summary: 'added funding ' + id + ' (' + item.name + ')',
    result: { funding: item, count: list.length },
  };
}

function opFundingSet(p, rec, a) {
  const list = ensureList(p, 'funding');
  const item = list.find(x => x.id === a.id);
  if (!item) fail('not_found', 'no funding source ' + a.id);
  const changes = [];
  for (const k of ['name', 'amount', 'sharePct', 'notes']) {
    if (a[k] !== undefined && item[k] !== a[k]) {
      changes.push(fmtDiff(k, item[k], a[k]));
      item[k] = a[k];
    }
  }
  return {
    target: item.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { funding: item, changes },
  };
}

function opFundingDelete(p, rec, a) {
  const list = ensureList(p, 'funding');
  const idx = list.findIndex(x => x.id === a.id);
  if (idx < 0) fail('not_found', 'no funding source ' + a.id);
  const [removed] = list.splice(idx, 1);
  return {
    target: removed.id,
    changes: [fmtDiff('funding', removed, null)],
    summary: 'deleted funding ' + removed.id,
    result: { deleted: removed.id, count: list.length },
  };
}

function opIssueAdd(p, rec, a) {
  const list = ensureList(p, 'issues');
  const id = a.id || ('ISS-' + String(list.length + 1).padStart(3, '0'));
  if (list.some(x => x.id === id)) fail('invalid_input', 'issue ' + id + ' already exists');
  const item = {
    id,
    title: a.title,
    priority: a.priority || 'normal',
    status: a.status || 'open',
    wbs: a.wbs || null,
    activity: a.activity || null,
    owner: a.owner || null,
    notes: a.notes || null,
    createdAt: new Date().toISOString(),
  };
  list.push(item);
  return {
    target: id,
    changes: [fmtDiff('issue', null, item)],
    summary: 'added issue ' + id + ' (' + item.title + ')',
    result: { issue: item, count: list.length },
  };
}

function opIssueSet(p, rec, a) {
  const list = ensureList(p, 'issues');
  const item = list.find(x => x.id === a.id);
  if (!item) fail('not_found', 'no issue ' + a.id);
  const changes = [];
  for (const k of ['title', 'priority', 'status', 'wbs', 'activity', 'owner', 'notes']) {
    if (a[k] !== undefined && item[k] !== a[k]) {
      changes.push(fmtDiff(k, item[k], a[k]));
      item[k] = a[k];
    }
  }
  return {
    target: item.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { issue: item, changes },
  };
}

function opIssueDelete(p, rec, a) {
  const list = ensureList(p, 'issues');
  const idx = list.findIndex(x => x.id === a.id);
  if (idx < 0) fail('not_found', 'no issue ' + a.id);
  const [removed] = list.splice(idx, 1);
  return {
    target: removed.id,
    changes: [fmtDiff('issue', removed, null)],
    summary: 'deleted issue ' + removed.id,
    result: { deleted: removed.id, count: list.length },
  };
}

function opThresholdAdd(p, rec, a) {
  const list = ensureList(p, 'thresholds');
  const id = a.id || ('THR-' + String(list.length + 1).padStart(3, '0'));
  if (list.some(x => x.id === id)) fail('invalid_input', 'threshold ' + id + ' already exists');
  const item = {
    id,
    name: a.name,
    metric: a.metric,
    wbs: a.wbs || null,
    lowerBound: a.lowerBound ?? null,
    upperBound: a.upperBound ?? null,
    priority: a.priority || 'high',
    enabled: a.enabled !== false,
  };
  list.push(item);
  return {
    target: id,
    changes: [fmtDiff('threshold', null, item)],
    summary: 'added threshold ' + id + ' (' + item.metric + ')',
    result: { threshold: item, count: list.length },
  };
}

function opThresholdSet(p, rec, a) {
  const list = ensureList(p, 'thresholds');
  const item = list.find(x => x.id === a.id);
  if (!item) fail('not_found', 'no threshold ' + a.id);
  const changes = [];
  for (const k of ['name', 'metric', 'wbs', 'lowerBound', 'upperBound', 'priority', 'enabled']) {
    if (a[k] !== undefined && item[k] !== a[k]) {
      changes.push(fmtDiff(k, item[k], a[k]));
      item[k] = a[k];
    }
  }
  return {
    target: item.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { threshold: item, changes },
  };
}

function opThresholdDelete(p, rec, a) {
  const list = ensureList(p, 'thresholds');
  const idx = list.findIndex(x => x.id === a.id);
  if (idx < 0) fail('not_found', 'no threshold ' + a.id);
  const [removed] = list.splice(idx, 1);
  return {
    target: removed.id,
    changes: [fmtDiff('threshold', removed, null)],
    summary: 'deleted threshold ' + removed.id,
    result: { deleted: removed.id, count: list.length },
  };
}

function opThresholdMonitor(p, rec, a) {
  const list = ensureList(p, 'thresholds');
  const issues = ensureList(p, 'issues');
  const cpm = plan(p, 'cpm', rec);
  const breaches = [];
  for (const thr of list) {
    if (thr.enabled === false) continue;
    const acts = (p.activities || []).filter(act => !thr.wbs || act.wbs === thr.wbs);
    let observed = 0;
    if (thr.metric === 'total_float') {
      observed = acts.reduce((m, act) => Math.min(m, cpm.tf ? (cpm.tf[act.id] ?? 0) : 0), Infinity);
      if (!Number.isFinite(observed)) observed = 0;
    } else if (thr.metric === 'duration') {
      observed = acts.reduce((m, act) => Math.max(m, act.dur || 0), 0);
    } else if (thr.metric === 'makespan') {
      observed = cpm.makespan || 0;
    } else if (thr.metric === 'pct_complete') {
      observed = acts.length ? acts.reduce((s, act) => s + (act.pctComplete || 0), 0) / acts.length : 0;
    } else if (thr.metric === 'expense_cost') {
      const exps = ensureList(p, 'expenses');
      observed = exps.reduce((s, e) => s + (e.budgetCost || 0), 0);
    }
    const lowHit = thr.lowerBound !== null && observed < thr.lowerBound;
    const highHit = thr.upperBound !== null && observed > thr.upperBound;
    if (lowHit || highHit) {
      const breach = {
        thresholdId: thr.id,
        name: thr.name,
        metric: thr.metric,
        observed,
        lowerBound: thr.lowerBound,
        upperBound: thr.upperBound,
        side: lowHit ? 'below_lower' : 'above_upper',
      };
      breaches.push(breach);
      if (a.createIssues) {
        issues.push({
          id: 'ISS-THR-' + (issues.length + 1),
          title: 'Threshold breach: ' + thr.name + ' (' + thr.metric + '=' + observed + ')',
          priority: thr.priority || 'high',
          status: 'open',
          wbs: thr.wbs || null,
          activity: null,
          owner: null,
          notes: 'Auto-created by threshold.monitor',
          createdAt: new Date().toISOString(),
        });
      }
    }
  }
  return {
    target: 'thresholds',
    changes: breaches.length ? [fmtDiff('breaches', 0, breaches.length)] : [],
    summary: breaches.length + ' threshold breach(es) across ' + list.length + ' rule(s)',
    result: { checked: list.length, breachCount: breaches.length, breaches },
  };
}

export const ENTITY_CRUD_OPERATIONS = Object.freeze({
  'relationship.add': opRelationshipAdd,
  'relationship.set': opRelationshipSet,
  'relationship.delete': opRelationshipDelete,
  'code.set': opCodeSet,
  'notebook.set': opNotebookSet,
  'udf.set': opUdfSet,
  'feedback.set': opFeedbackSet,
  'expense.add': opExpenseAdd,
  'expense.set': opExpenseSet,
  'expense.delete': opExpenseDelete,
  'risk.add': opRiskAdd,
  'risk.set': opRiskSet,
  'risk.delete': opRiskDelete,
  'risk.assign': opRiskAssign,
  'risk.unassign': opRiskUnassign,
  'document.add': opDocumentAdd,
  'document.set': opDocumentSet,
  'document.delete': opDocumentDelete,
  'document.link': opDocumentLink,
  'document.unlink': opDocumentUnlink,
  'wbs.add': opWbsAdd,
  'wbs.set': opWbsSet,
  'wbs.shift': opWbsShift,
  'wbs.rename': opWbsRename,
  'wbs.ev.set': opWbsEvSet,
  'wbs.notebook.set': opWbsNotebookSet,
  'project.set': opProjectSet,
  'funding.add': opFundingAdd,
  'funding.set': opFundingSet,
  'funding.delete': opFundingDelete,
  'issue.add': opIssueAdd,
  'issue.set': opIssueSet,
  'issue.delete': opIssueDelete,
  'threshold.add': opThresholdAdd,
  'threshold.set': opThresholdSet,
  'threshold.delete': opThresholdDelete,
  'threshold.monitor': opThresholdMonitor,
});

export function buildEntityCrudTools(runMutating) {
  return [
    {
      name: 'solv.relationship.add', since: SINCE, title: 'Add activity relationship', annotations: ann.STAGE,
      description: 'Add a predecessor-successor relationship (FS/SS/FF/SF) with optional lag and comments.',
      input: obj({
        project: PROJECT,
        predecessor: str('Predecessor activity id', { minLength: 1 }),
        successor: str('Successor activity id', { minLength: 1 }),
        type: { type: 'string', enum: ['FS', 'SS', 'FF', 'SF'], default: 'FS' },
        lag: int('Lag in working days', { default: 0 }),
        comments: str('Relationship comment', { maxLength: 500 }),
      }, ['project', 'predecessor', 'successor']),
      output: out({ project: PROJECT, predecessor: str('predecessor id'), successor: str('successor id'), relationship: { type: 'object' } }, ['project', 'predecessor', 'successor', 'relationship']),
      run: (a, { ws }) => runMutating('relationship.add', a, ws),
    },
    {
      name: 'solv.relationship.set', since: SINCE, title: 'Update activity relationship', annotations: ann.STAGE,
      description: 'Update relationship type, lag, or comments between two activities.',
      input: obj({
        project: PROJECT,
        predecessor: str('Predecessor activity id', { minLength: 1 }),
        successor: str('Successor activity id', { minLength: 1 }),
        matchType: { type: 'string', enum: ['FS', 'SS', 'FF', 'SF'] },
        newType: { type: 'string', enum: ['FS', 'SS', 'FF', 'SF'] },
        lag: int('Updated lag in working days'),
        comments: str('Updated relationship comment', { maxLength: 500 }),
      }, ['project', 'predecessor', 'successor']),
      output: out({ project: PROJECT, predecessor: str('predecessor id'), successor: str('successor id'), relationship: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'predecessor', 'successor', 'changes']),
      run: (a, { ws }) => runMutating('relationship.set', a, ws),
    },
    {
      name: 'solv.relationship.delete', since: SINCE, title: 'Delete activity relationship', annotations: ann.STAGE,
      description: 'Remove a predecessor-successor relationship from a staged project.',
      input: obj({
        project: PROJECT,
        predecessor: str('Predecessor activity id', { minLength: 1 }),
        successor: str('Successor activity id', { minLength: 1 }),
        type: { type: 'string', enum: ['FS', 'SS', 'FF', 'SF'] },
      }, ['project', 'predecessor', 'successor']),
      output: out({ project: PROJECT, predecessor: str('predecessor id'), successor: str('successor id'), deleted: { type: 'object' } }, ['project', 'predecessor', 'successor', 'deleted']),
      run: (a, { ws }) => runMutating('relationship.delete', a, ws),
    },
    {
      name: 'solv.code.set', since: SINCE, title: 'Set activity/resource/project/role code', annotations: ann.STAGE,
      description: 'Assign or clear a code value on an activity, resource, project, or role.',
      input: obj({
        project: PROJECT,
        scope: { type: 'string', enum: ['activity', 'resource', 'project', 'role'], default: 'activity' },
        targetId: str('Entity id (required for activity, resource, role)', { maxLength: 64 }),
        codeType: str('Code type name', { minLength: 1, maxLength: 64 }),
        value: { type: ['string', 'null'], description: 'Code value to assign, or null to clear' },
      }, ['project', 'codeType', 'value']),
      output: out({ project: PROJECT, scope: str('scope'), targetId: { type: ['string', 'null'] }, codeType: str('code type'), value: { type: ['string', 'null'] }, codes: { type: 'object' } }, ['project', 'scope', 'codeType', 'codes']),
      run: (a, { ws }) => runMutating('code.set', a, ws),
    },
    {
      name: 'solv.notebook.set', since: SINCE, title: 'Set activity notebook topic', annotations: ann.STAGE,
      description: 'Create, update, or clear a notebook topic (TASKMEMO) on an activity.',
      input: obj({
        project: PROJECT,
        activity: str('Activity id', { minLength: 1 }),
        topic: str('Notebook topic name', { minLength: 1, maxLength: 80 }),
        text: { type: ['string', 'null'], description: 'Notebook text, or null to remove topic' },
      }, ['project', 'activity', 'topic', 'text']),
      output: out({ project: PROJECT, activity: str('activity id'), topic: str('topic'), text: { type: ['string', 'null'] }, topics: arr({ type: 'string' }) }, ['project', 'activity', 'topic', 'topics']),
      run: (a, { ws }) => runMutating('notebook.set', a, ws),
    },
    {
      name: 'solv.udf.set', since: SINCE, title: 'Set user-defined field', annotations: ann.STAGE,
      description: 'Set or clear a typed user-defined field (UDF) on an activity, resource, WBS node, or project.',
      input: obj({
        project: PROJECT,
        scope: { type: 'string', enum: ['activity', 'resource', 'wbs', 'project'], default: 'activity' },
        targetId: str('Entity id (required for activity, resource, wbs)', { maxLength: 64 }),
        field: str('UDF field name', { minLength: 1, maxLength: 80 }),
        value: { type: ['string', 'number', 'boolean', 'null'], description: 'UDF value or null to clear' },
      }, ['project', 'field', 'value']),
      output: out({ project: PROJECT, scope: str('scope'), targetId: { type: ['string', 'null'] }, field: str('field'), value: {}, udf: { type: 'object' } }, ['project', 'scope', 'field', 'udf']),
      run: (a, { ws }) => runMutating('udf.set', a, ws),
    },
    {
      name: 'solv.feedback.set', since: SINCE, title: 'Set activity feedback note', annotations: ann.STAGE,
      description: 'Record or clear field/planner feedback text on an activity.',
      input: obj({
        project: PROJECT,
        activity: str('Activity id', { minLength: 1 }),
        text: { type: ['string', 'null'], description: 'Feedback text, or null to clear' },
        author: str('Author label', { maxLength: 80 }),
      }, ['project', 'activity', 'text']),
      output: out({ project: PROJECT, activity: str('activity id'), feedback: { type: ['object', 'null'] } }, ['project', 'activity', 'feedback']),
      run: (a, { ws }) => runMutating('feedback.set', a, ws),
    },
    {
      name: 'solv.expense.add', since: SINCE, title: 'Add activity expense', annotations: ann.STAGE,
      description: 'Add a project expense item linked to an activity and optional cost account.',
      input: obj({
        project: PROJECT,
        id: str('Optional expense id', { maxLength: 64 }),
        activity: str('Activity id', { minLength: 1 }),
        name: str('Expense item name', { minLength: 1, maxLength: 200 }),
        category: str('Expense category', { maxLength: 80 }),
        accountId: str('Cost account id', { maxLength: 64 }),
        accrualType: { type: 'string', enum: ['start', 'uniform', 'end'], default: 'uniform' },
        budgetCost: num('Budgeted cost', { minimum: 0, default: 0 }),
        actualCost: num('Actual cost', { minimum: 0, default: 0 }),
        remainingCost: num('Remaining cost', { minimum: 0 }),
        vendor: str('Vendor name', { maxLength: 120 }),
      }, ['project', 'activity', 'name']),
      output: out({ project: PROJECT, expense: { type: 'object' }, count: int('expense count') }, ['project', 'expense', 'count']),
      run: (a, { ws }) => runMutating('expense.add', a, ws),
    },
    {
      name: 'solv.expense.set', since: SINCE, title: 'Update activity expense', annotations: ann.STAGE,
      description: 'Update cost, accrual type, account, or metadata on an existing expense item.',
      input: obj({
        project: PROJECT,
        id: str('Expense id', { minLength: 1 }),
        name: str('Expense name', { minLength: 1, maxLength: 200 }),
        category: str('Expense category', { maxLength: 80 }),
        accountId: str('Cost account id', { maxLength: 64 }),
        accrualType: { type: 'string', enum: ['start', 'uniform', 'end'] },
        budgetCost: num('Budgeted cost', { minimum: 0 }),
        actualCost: num('Actual cost', { minimum: 0 }),
        remainingCost: num('Remaining cost', { minimum: 0 }),
        vendor: str('Vendor name', { maxLength: 120 }),
      }, ['project', 'id']),
      output: out({ project: PROJECT, expense: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'expense', 'changes']),
      run: (a, { ws }) => runMutating('expense.set', a, ws),
    },
    {
      name: 'solv.expense.delete', since: SINCE, title: 'Delete activity expense', annotations: ann.STAGE,
      description: 'Delete an expense item from a staged project.',
      input: obj({ project: PROJECT, id: str('Expense id', { minLength: 1 }) }, ['project', 'id']),
      output: out({ project: PROJECT, deleted: str('deleted expense id'), count: int('remaining expenses') }, ['project', 'deleted', 'count']),
      run: (a, { ws }) => runMutating('expense.delete', a, ws),
    },
    {
      name: 'solv.risk.add', since: SINCE, title: 'Add risk register entry', annotations: ann.STAGE,
      description: 'Add a risk entry to the project risk register without modifying Monte Carlo domain risk data.',
      input: obj({
        project: PROJECT,
        id: str('Optional risk id', { maxLength: 64 }),
        name: str('Risk title', { minLength: 1, maxLength: 200 }),
        category: str('Risk category', { maxLength: 80 }),
        status: { type: 'string', enum: ['open', 'mitigated', 'closed', 'accepted'], default: 'open' },
        probability: num('Probability 0..1', { minimum: 0, maximum: 1, default: 0.3 }),
        impactDays: num('Schedule impact in days', { default: 0 }),
        impactCost: num('Cost impact', { default: 0 }),
        owner: str('Risk owner', { maxLength: 120 }),
        mitigation: str('Mitigation plan', { maxLength: 1000 }),
      }, ['project', 'name']),
      output: out({ project: PROJECT, risk: { type: 'object' }, count: int('risk count') }, ['project', 'risk', 'count']),
      run: (a, { ws }) => runMutating('risk.add', a, ws),
    },
    {
      name: 'solv.risk.set', since: SINCE, title: 'Update risk register entry', annotations: ann.STAGE,
      description: 'Update probability, impact, status, owner, or mitigation on a risk register entry.',
      input: obj({
        project: PROJECT,
        id: str('Risk id', { minLength: 1 }),
        name: str('Risk title', { minLength: 1, maxLength: 200 }),
        category: str('Risk category', { maxLength: 80 }),
        status: { type: 'string', enum: ['open', 'mitigated', 'closed', 'accepted'] },
        probability: num('Probability 0..1', { minimum: 0, maximum: 1 }),
        impactDays: num('Schedule impact in days'),
        impactCost: num('Cost impact'),
        owner: str('Risk owner', { maxLength: 120 }),
        mitigation: str('Mitigation plan', { maxLength: 1000 }),
      }, ['project', 'id']),
      output: out({ project: PROJECT, risk: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'risk', 'changes']),
      run: (a, { ws }) => runMutating('risk.set', a, ws),
    },
    {
      name: 'solv.risk.delete', since: SINCE, title: 'Delete risk register entry', annotations: ann.STAGE,
      description: 'Delete a risk entry from the project risk register.',
      input: obj({ project: PROJECT, id: str('Risk id', { minLength: 1 }) }, ['project', 'id']),
      output: out({ project: PROJECT, deleted: str('deleted risk id'), count: int('remaining risks') }, ['project', 'deleted', 'count']),
      run: (a, { ws }) => runMutating('risk.delete', a, ws),
    },
    {
      name: 'solv.risk.assign', since: SINCE, title: 'Assign risk to activity', annotations: ann.STAGE,
      description: 'Link a risk register entry to an activity.',
      input: obj({ project: PROJECT, id: str('Risk id', { minLength: 1 }), activity: str('Activity id', { minLength: 1 }) }, ['project', 'id', 'activity']),
      output: out({ project: PROJECT, id: str('risk id'), activity: str('activity id'), activities: arr({ type: 'string' }) }, ['project', 'id', 'activity', 'activities']),
      run: (a, { ws }) => runMutating('risk.assign', a, ws),
    },
    {
      name: 'solv.risk.unassign', since: SINCE, title: 'Unassign risk from activity', annotations: ann.STAGE,
      description: 'Remove an activity link from a risk register entry.',
      input: obj({ project: PROJECT, id: str('Risk id', { minLength: 1 }), activity: str('Activity id', { minLength: 1 }) }, ['project', 'id', 'activity']),
      output: out({ project: PROJECT, id: str('risk id'), activity: str('activity id'), activities: arr({ type: 'string' }) }, ['project', 'id', 'activity', 'activities']),
      run: (a, { ws }) => runMutating('risk.unassign', a, ws),
    },
    {
      name: 'solv.document.add', since: SINCE, title: 'Add work product / document', annotations: ann.STAGE,
      description: 'Add a work product or document record to the project register.',
      input: obj({
        project: PROJECT,
        id: str('Optional document id', { maxLength: 64 }),
        title: str('Document title', { minLength: 1, maxLength: 200 }),
        refNo: str('Reference number', { maxLength: 80 }),
        status: { type: 'string', enum: ['draft', 'in_review', 'approved', 'superseded'], default: 'draft' },
        version: str('Revision / version', { maxLength: 32 }),
        location: str('Document URL or repository reference', { maxLength: 500 }),
      }, ['project', 'title']),
      output: out({ project: PROJECT, document: { type: 'object' }, count: int('document count') }, ['project', 'document', 'count']),
      run: (a, { ws }) => runMutating('document.add', a, ws),
    },
    {
      name: 'solv.document.set', since: SINCE, title: 'Update work product / document', annotations: ann.STAGE,
      description: 'Update metadata, revision, status, or location on a project document.',
      input: obj({
        project: PROJECT,
        id: str('Document id', { minLength: 1 }),
        title: str('Document title', { minLength: 1, maxLength: 200 }),
        refNo: str('Reference number', { maxLength: 80 }),
        status: { type: 'string', enum: ['draft', 'in_review', 'approved', 'superseded'] },
        version: str('Revision / version', { maxLength: 32 }),
        location: str('Document URL or repository reference', { maxLength: 500 }),
      }, ['project', 'id']),
      output: out({ project: PROJECT, document: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'document', 'changes']),
      run: (a, { ws }) => runMutating('document.set', a, ws),
    },
    {
      name: 'solv.document.delete', since: SINCE, title: 'Delete work product / document', annotations: ann.STAGE,
      description: 'Delete a document record from the project register.',
      input: obj({ project: PROJECT, id: str('Document id', { minLength: 1 }) }, ['project', 'id']),
      output: out({ project: PROJECT, deleted: str('deleted document id'), count: int('remaining documents') }, ['project', 'deleted', 'count']),
      run: (a, { ws }) => runMutating('document.delete', a, ws),
    },
    {
      name: 'solv.document.link', since: SINCE, title: 'Link document to activity', annotations: ann.STAGE,
      description: 'Attach a project work product / document to an activity.',
      input: obj({ project: PROJECT, id: str('Document id', { minLength: 1 }), activity: str('Activity id', { minLength: 1 }) }, ['project', 'id', 'activity']),
      output: out({ project: PROJECT, id: str('document id'), activity: str('activity id'), activities: arr({ type: 'string' }) }, ['project', 'id', 'activity', 'activities']),
      run: (a, { ws }) => runMutating('document.link', a, ws),
    },
    {
      name: 'solv.document.unlink', since: SINCE, title: 'Unlink document from activity', annotations: ann.STAGE,
      description: 'Detach a project work product / document from an activity.',
      input: obj({ project: PROJECT, id: str('Document id', { minLength: 1 }), activity: str('Activity id', { minLength: 1 }) }, ['project', 'id', 'activity']),
      output: out({ project: PROJECT, id: str('document id'), activity: str('activity id'), activities: arr({ type: 'string' }) }, ['project', 'id', 'activity', 'activities']),
      run: (a, { ws }) => runMutating('document.unlink', a, ws),
    },
    {
      name: 'solv.wbs.add', since: SINCE, title: 'Add WBS node', annotations: ann.STAGE,
      description: 'Add a WBS hierarchy node to the project.',
      input: obj({
        project: PROJECT,
        id: str('Unique WBS id', { minLength: 1, maxLength: 64 }),
        code: str('WBS short code', { maxLength: 64 }),
        name: str('WBS node name', { minLength: 1, maxLength: 200 }),
        parentId: str('Parent WBS id', { maxLength: 64 }),
        manager: str('Responsible manager', { maxLength: 120 }),
        sortOrder: int('Display sort order', { minimum: 0 }),
      }, ['project', 'id', 'name']),
      output: out({ project: PROJECT, wbs: { type: 'object' }, count: int('WBS node count') }, ['project', 'wbs', 'count']),
      run: (a, { ws }) => runMutating('wbs.add', a, ws),
    },
    {
      name: 'solv.wbs.set', since: SINCE, title: 'Update WBS node', annotations: ann.STAGE,
      description: 'Update code, name, parent, manager, sort order, or status on a WBS node.',
      input: obj({
        project: PROJECT,
        id: str('WBS id', { minLength: 1 }),
        code: str('WBS short code', { maxLength: 64 }),
        name: str('WBS name', { minLength: 1, maxLength: 200 }),
        parentId: { type: ['string', 'null'] },
        manager: str('Responsible manager', { maxLength: 120 }),
        sortOrder: int('Display sort order', { minimum: 0 }),
        status: { type: 'string', enum: ['active', 'inactive', 'planned'] },
      }, ['project', 'id']),
      output: out({ project: PROJECT, wbs: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'wbs', 'changes']),
      run: (a, { ws }) => runMutating('wbs.set', a, ws),
    },
    {
      name: 'solv.wbs.shift', since: SINCE, title: 'Indent/outdent/reparent WBS node', annotations: ann.STAGE,
      description: 'Shift a WBS node up (outdent), down under prior sibling (indent), or to a specific parent.',
      input: obj({
        project: PROJECT,
        id: str('WBS id', { minLength: 1 }),
        direction: { type: 'string', enum: ['indent', 'outdent'] },
        targetParentId: { type: ['string', 'null'] },
      }, ['project', 'id']),
      output: out({ project: PROJECT, id: str('WBS id'), parentId: { type: ['string', 'null'] } }, ['project', 'id', 'parentId']),
      run: (a, { ws }) => runMutating('wbs.shift', a, ws),
    },
    {
      name: 'solv.wbs.rename', since: SINCE, title: 'Rename WBS node', annotations: ann.STAGE,
      description: 'Rename a WBS node and optionally update its WBS code across member activities.',
      input: obj({
        project: PROJECT,
        id: str('WBS id', { minLength: 1 }),
        name: str('New WBS name', { minLength: 1, maxLength: 200 }),
        code: str('Optional new WBS code', { minLength: 1, maxLength: 64 }),
      }, ['project', 'id', 'name']),
      output: out({ project: PROJECT, id: str('WBS id'), name: str('name'), code: str('code') }, ['project', 'id', 'name', 'code']),
      run: (a, { ws }) => runMutating('wbs.rename', a, ws),
    },
    {
      name: 'solv.wbs.ev.set', since: SINCE, title: 'Set WBS earned value rules', annotations: ann.STAGE,
      description: 'Configure Earned Value compute technique, ETC method, and performance factor for a WBS node.',
      input: obj({
        project: PROJECT,
        id: str('WBS id', { minLength: 1 }),
        computeMethod: { type: 'string', enum: ['pct_complete', '0_100', '50_50', 'custom_pct', 'wbs_milestones'] },
        etcMethod: { type: 'string', enum: ['pf_1', 'pf_cpi', 'pf_cpi_spi', 'pf_custom'] },
        performanceFactor: num('Custom performance factor', { minimum: 0.01 }),
        fixedPct: num('Custom start percent 0..100', { minimum: 0, maximum: 100 }),
      }, ['project', 'id']),
      output: out({ project: PROJECT, id: str('WBS id'), ev: { type: 'object' } }, ['project', 'id', 'ev']),
      run: (a, { ws }) => runMutating('wbs.ev.set', a, ws),
    },
    {
      name: 'solv.wbs.notebook.set', since: SINCE, title: 'Set WBS notebook topic', annotations: ann.STAGE,
      description: 'Create, update, or clear a notebook topic on a WBS node.',
      input: obj({
        project: PROJECT,
        id: str('WBS id', { minLength: 1 }),
        topic: str('Notebook topic name', { minLength: 1, maxLength: 80 }),
        text: { type: ['string', 'null'] },
      }, ['project', 'id', 'topic', 'text']),
      output: out({ project: PROJECT, id: str('WBS id'), topic: str('topic'), text: { type: ['string', 'null'] } }, ['project', 'id', 'topic']),
      run: (a, { ws }) => runMutating('wbs.notebook.set', a, ws),
    },
    {
      name: 'solv.project.set', since: SINCE, title: 'Set project header fields', annotations: ann.STAGE,
      description: 'Update project-level metadata: name, startDate, dataDate, mustFinishBy, currency, defaultCal, epsNodeId, or status.',
      input: obj({
        project: PROJECT,
        name: str('Project name', { minLength: 1, maxLength: 200 }),
        startDate: date('Project start date YYYY-MM-DD'),
        dataDate: date('Project Data Date YYYY-MM-DD'),
        mustFinishBy: date('Must Finish By date YYYY-MM-DD'),
        currency: str('Currency code (e.g. USD, EUR, IDR)', { maxLength: 12 }),
        defaultCal: str('Default calendar id', { maxLength: 64 }),
        epsNodeId: str('Owning EPS node id', { maxLength: 64 }),
        status: { type: 'string', enum: ['planned', 'active', 'inactive', 'what_if'] },
        description: str('Project description', { maxLength: 1000 }),
      }, ['project']),
      output: out({ project: PROJECT, name: str('name'), startDate: date('startDate'), dataDate: { type: ['string', 'null'] }, meta: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'name', 'changes']),
      run: (a, { ws }) => runMutating('project.set', a, ws),
    },
    {
      name: 'solv.funding.add', since: SINCE, title: 'Add project funding source', annotations: ann.STAGE,
      description: 'Add a funding source allocation to the project.',
      input: obj({
        project: PROJECT,
        id: str('Optional funding id', { maxLength: 64 }),
        name: str('Funding source name', { minLength: 1, maxLength: 200 }),
        amount: num('Allocated funding amount', { minimum: 0, default: 0 }),
        sharePct: num('Funding share percent 0..100', { minimum: 0, maximum: 100, default: 100 }),
        notes: str('Funding notes', { maxLength: 500 }),
      }, ['project', 'name']),
      output: out({ project: PROJECT, funding: { type: 'object' }, count: int('funding count') }, ['project', 'funding', 'count']),
      run: (a, { ws }) => runMutating('funding.add', a, ws),
    },
    {
      name: 'solv.funding.set', since: SINCE, title: 'Update project funding source', annotations: ann.STAGE,
      description: 'Update amount, share percent, or notes on a project funding source.',
      input: obj({
        project: PROJECT,
        id: str('Funding id', { minLength: 1 }),
        name: str('Funding source name', { minLength: 1, maxLength: 200 }),
        amount: num('Allocated amount', { minimum: 0 }),
        sharePct: num('Funding share percent 0..100', { minimum: 0, maximum: 100 }),
        notes: str('Funding notes', { maxLength: 500 }),
      }, ['project', 'id']),
      output: out({ project: PROJECT, funding: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'funding', 'changes']),
      run: (a, { ws }) => runMutating('funding.set', a, ws),
    },
    {
      name: 'solv.funding.delete', since: SINCE, title: 'Delete project funding source', annotations: ann.STAGE,
      description: 'Remove a funding source from the project.',
      input: obj({ project: PROJECT, id: str('Funding id', { minLength: 1 }) }, ['project', 'id']),
      output: out({ project: PROJECT, deleted: str('deleted funding id'), count: int('remaining count') }, ['project', 'deleted', 'count']),
      run: (a, { ws }) => runMutating('funding.delete', a, ws),
    },
    {
      name: 'solv.issue.add', since: SINCE, title: 'Add project issue', annotations: ann.STAGE,
      description: 'Log a project issue linked to an optional WBS node or activity.',
      input: obj({
        project: PROJECT,
        id: str('Optional issue id', { maxLength: 64 }),
        title: str('Issue title', { minLength: 1, maxLength: 240 }),
        priority: { type: 'string', enum: ['low', 'normal', 'high', 'top'], default: 'normal' },
        status: { type: 'string', enum: ['open', 'on_hold', 'closed'], default: 'open' },
        wbs: str('WBS code', { maxLength: 64 }),
        activity: str('Activity id', { maxLength: 64 }),
        owner: str('Issue owner', { maxLength: 120 }),
        notes: str('Issue details', { maxLength: 1000 }),
      }, ['project', 'title']),
      output: out({ project: PROJECT, issue: { type: 'object' }, count: int('issue count') }, ['project', 'issue', 'count']),
      run: (a, { ws }) => runMutating('issue.add', a, ws),
    },
    {
      name: 'solv.issue.set', since: SINCE, title: 'Update project issue', annotations: ann.STAGE,
      description: 'Update status, priority, owner, or notes on a project issue.',
      input: obj({
        project: PROJECT,
        id: str('Issue id', { minLength: 1 }),
        title: str('Issue title', { minLength: 1, maxLength: 240 }),
        priority: { type: 'string', enum: ['low', 'normal', 'high', 'top'] },
        status: { type: 'string', enum: ['open', 'on_hold', 'closed'] },
        wbs: str('WBS code', { maxLength: 64 }),
        activity: str('Activity id', { maxLength: 64 }),
        owner: str('Issue owner', { maxLength: 120 }),
        notes: str('Issue details', { maxLength: 1000 }),
      }, ['project', 'id']),
      output: out({ project: PROJECT, issue: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'issue', 'changes']),
      run: (a, { ws }) => runMutating('issue.set', a, ws),
    },
    {
      name: 'solv.issue.delete', since: SINCE, title: 'Delete project issue', annotations: ann.STAGE,
      description: 'Delete a project issue from the issue register.',
      input: obj({ project: PROJECT, id: str('Issue id', { minLength: 1 }) }, ['project', 'id']),
      output: out({ project: PROJECT, deleted: str('deleted issue id'), count: int('remaining count') }, ['project', 'deleted', 'count']),
      run: (a, { ws }) => runMutating('issue.delete', a, ws),
    },
    {
      name: 'solv.threshold.add', since: SINCE, title: 'Add monitoring threshold', annotations: ann.STAGE,
      description: 'Define a schedule/cost threshold rule (total_float, duration, makespan, pct_complete, expense_cost) for automated monitoring.',
      input: obj({
        project: PROJECT,
        id: str('Optional threshold id', { maxLength: 64 }),
        name: str('Threshold name', { minLength: 1, maxLength: 200 }),
        metric: { type: 'string', enum: ['total_float', 'duration', 'makespan', 'pct_complete', 'expense_cost'] },
        wbs: str('Optional WBS scope', { maxLength: 64 }),
        lowerBound: num('Lower bound value'),
        upperBound: num('Upper bound value'),
        priority: { type: 'string', enum: ['low', 'normal', 'high', 'top'], default: 'high' },
        enabled: bool('Whether threshold is active', true),
      }, ['project', 'name', 'metric']),
      output: out({ project: PROJECT, threshold: { type: 'object' }, count: int('threshold count') }, ['project', 'threshold', 'count']),
      run: (a, { ws }) => runMutating('threshold.add', a, ws),
    },
    {
      name: 'solv.threshold.set', since: SINCE, title: 'Update monitoring threshold', annotations: ann.STAGE,
      description: 'Update bounds, metric, scope, or enabled flag on an existing threshold rule.',
      input: obj({
        project: PROJECT,
        id: str('Threshold id', { minLength: 1 }),
        name: str('Threshold name', { minLength: 1, maxLength: 200 }),
        metric: { type: 'string', enum: ['total_float', 'duration', 'makespan', 'pct_complete', 'expense_cost'] },
        wbs: str('Optional WBS scope', { maxLength: 64 }),
        lowerBound: num('Lower bound value'),
        upperBound: num('Upper bound value'),
        priority: { type: 'string', enum: ['low', 'normal', 'high', 'top'] },
        enabled: bool('Whether threshold is active'),
      }, ['project', 'id']),
      output: out({ project: PROJECT, threshold: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'threshold', 'changes']),
      run: (a, { ws }) => runMutating('threshold.set', a, ws),
    },
    {
      name: 'solv.threshold.delete', since: SINCE, title: 'Delete monitoring threshold', annotations: ann.STAGE,
      description: 'Remove a monitoring threshold rule.',
      input: obj({ project: PROJECT, id: str('Threshold id', { minLength: 1 }) }, ['project', 'id']),
      output: out({ project: PROJECT, deleted: str('deleted threshold id'), count: int('remaining count') }, ['project', 'deleted', 'count']),
      run: (a, { ws }) => runMutating('threshold.delete', a, ws),
    },
    {
      name: 'solv.threshold.monitor', since: SINCE, title: 'Monitor thresholds and flag breaches', annotations: ann.STAGE,
      description: 'Evaluate all enabled threshold rules against live CPM/cost metrics and optionally log breaches as project issues.',
      input: obj({
        project: PROJECT,
        createIssues: bool('Create issue register entries for each detected breach', false),
      }, ['project']),
      output: out({ project: PROJECT, checked: int('rules evaluated'), breachCount: int('breaches found'), breaches: arr({ type: 'object' }) }, ['project', 'checked', 'breachCount', 'breaches']),
      run: (a, { ws }) => runMutating('threshold.monitor', a, ws, !a.createIssues),
    },
  ];
}
