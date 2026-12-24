export const STRIP_TABS = ['recent', 'ms', 'props', 'demos']; // Contract: docs/architecture/home-opendesign-cores.md#homestripjs

export const stripTab = (stored) => (STRIP_TABS.includes(stored) ? stored : 'recent');

export function milestoneRows(project, cpm, isoOfDay, limit = 5) {
  const acts = (project && Array.isArray(project.activities)) ? project.activities : [];
  if (!cpm || !cpm.ES) return [];
  return acts
    .filter(a => a && a.dur === 0 && cpm.ES[a.id] != null)
    .map(a => {
      const tf = cpm.TF ? cpm.TF[a.id] : null;
      return { id: a.id, name: a.name || a.id, day: cpm.ES[a.id], date: isoOfDay ? isoOfDay(cpm.ES[a.id]) : '', tf: tf == null ? null : tf, crit: tf != null && tf <= 0 };
    })
    .sort((x, y) => x.day - y.day || String(x.id).localeCompare(String(y.id)))
    .slice(0, Math.max(0, limit));
}

export function healthRow(findings) {
  if (!Array.isArray(findings) || !findings.length) return null;
  const c = { pass: 0, warn: 0, fail: 0 };
  let scored = 0;
  for (const f of findings) if (f && (f.status === 'pass' || f.status === 'warn' || f.status === 'fail')) { c[f.status]++; scored++; }
  return { ...c, scored, tone: c.fail ? 'bad' : c.warn ? 'warn' : 'ok' };
}

export function pendingProposals(msgs) {
  return (Array.isArray(msgs) ? msgs : [])
    .filter(m => m && m.role === 'agent' && m.proposal && m.proposal.status === 'pending')
    .map(m => ({ t: m.t, summary: String(m.proposal.summary || ''), edits: m.proposal.editCount ?? (Array.isArray(m.proposal.edits) ? m.proposal.edits.length : 0), dash: !!m.proposal.dash }))
    .reverse();
}

export function demoRows(catalog, limit = Infinity) {
  const list = Array.isArray(catalog) ? catalog : [];
  const demos = list.filter(c => c && c.shelf === 'demos'), templates = list.filter(c => c && c.shelf === 'templates');
  return [...demos.slice(0, limit), ...templates.slice(0, limit)].map(c => ({ key: c.key, code: c.code || '', name: c.name || c.key, shelf: c.shelf, desc: c.desc || '' }));
}

export function stripCounts({ recent, project, cpm, findings, msgs, catalog } = {}) {
  return {
    recent: Array.isArray(recent) ? recent.length : null,
    ms: milestoneRows(project, cpm, null, Infinity).length + (healthRow(findings) ? 1 : 0),
    props: pendingProposals(msgs).length,
    demos: (Array.isArray(catalog) ? catalog : []).filter(c => c && c.shelf === 'demos').length,
  };
}
