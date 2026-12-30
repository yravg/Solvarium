import { requireIoWasm, wasmAcumenMetricsXmlRead } from '../engine/ioWasmBridge.ts';

export interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
}

export interface MetricExpression {
  left: string;
  op: string;
  right: string;
}

export interface MetricFilter {
  include: Record<string, boolean>;
  expressions: MetricExpression[];
  basis: number;
  timePhase: number;
  prorate: boolean;
}

export interface MetricThreshold {
  name: string;
  description: string;
  min: number;
  color: string;
  fail: boolean;
}

export interface MetricDefinition {
  name: string;
  description: string;
  remarks: string;
  weight: number;
  filters: { primary?: MetricFilter; secondary?: MetricFilter };
  thresholds: MetricThreshold[];
  advancedPrimary: boolean;
  formula: string;
  formulaFormat: string;
  advancedSecondary: boolean;
  percentFormula: string;
  percentFormulaFormat: string;
  usePercentFormula: boolean;
  basedOnPercent: boolean;
  advancedTripwire: boolean;
  highlightFormula: string;
  useHighlightFormula: boolean;
  relationshipBased: boolean;
  appliesToPhases: boolean;
  appliesToRibbons: boolean;
  type: number;
}

export interface MetricGroup {
  name: string;
  remarks: string;
  metrics: MetricDefinition[];
}

export function readMetricXml(text: string): { groups: MetricGroup[] } {
  if (typeof text !== 'string') throw new Error('Metric XML: text expected');
  const w = requireIoWasm('readMetricXml', wasmAcumenMetricsXmlRead<{ groups: MetricGroup[] }>(text));
  if (w.ok && w.library) return w.library;
  throw new Error(`Metric XML: ${w.error || 'invalid Acumen metric XML'}`);
}
