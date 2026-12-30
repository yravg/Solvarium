import { normalizeSettings } from './settings.js';
import type { DiagramOptions } from './diagramActions.ts';

export type DiagramReportTemplate = {
  id: string;
  name: string;
  source: string;
  options: DiagramOptions;
};

const fields = ['title', 'period', 'from', 'to', 'decimals', 'cumulative', 'histMode', 'resource', 'version'] as const;

function optionsOf(options: DiagramOptions) {
  const selected = Object.fromEntries(fields.map(key => [key, options[key]]));
  return normalizeSettings({ panelOpts: { diagram: selected } }).panelOpts.diagram || {};
}

export function diagramReportTemplates(raw: unknown): DiagramReportTemplate[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(row => row && typeof row.id === 'string' && typeof row.name === 'string' &&
    typeof row.source === 'string' && row.options && typeof row.options === 'object');
}

export function diagramReportOptions(template: DiagramReportTemplate): DiagramOptions {
  const options = optionsOf(template.options);
  return Object.fromEntries(fields.map(key => [key, options[key]]));
}

export function saveDiagramReportTemplate(
  raw: unknown, source: string, options: DiagramOptions, selection: { name: string } | { id: string },
): { templates: DiagramReportTemplate[]; saved: DiagramReportTemplate } | null {
  const templates = diagramReportTemplates(raw);
  if ('id' in selection) {
    const target = templates.find(template => template.id === selection.id && template.source === source);
    if (!target) return null;
    const saved = { ...target, options: optionsOf(options) };
    return { templates: templates.map(template => template === target ? saved : template), saved };
  }
  const name = selection.name.trim();
  if (!name || name.length > 120 || templates.some(template => template.name.toLowerCase() === name.toLowerCase())) return null;
  const saved = { id: crypto.randomUUID(), name, source, options: optionsOf(options) };
  return { templates: [...templates, saved], saved };
}
