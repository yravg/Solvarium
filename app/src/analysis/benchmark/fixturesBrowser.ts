import cpm100 from '../../../bench/fixtures/cpm-100.json';
import cpm500 from '../../../bench/fixtures/cpm-500.json';
import cpm2000 from '../../../bench/fixtures/cpm-2000.json';
import level60 from '../../../bench/fixtures/level-60.json';
import level200 from '../../../bench/fixtures/level-200.json';
import xer100 from '../../../bench/fixtures/sample-100.xer?raw';
import xer500 from '../../../bench/fixtures/sample-500.xer?raw';
import baselineJson from '../../../bench/baseline.json';
import type { BenchBaseline } from './engineBench.ts';

export const BENCH_FIXTURES: Readonly<Record<string, unknown>> = Object.freeze({
  'cpm-100.json': cpm100,
  'cpm-500.json': cpm500,
  'cpm-2000.json': cpm2000,
  'level-60.json': level60,
  'level-200.json': level200,
  'sample-100.xer': xer100,
  'sample-500.xer': xer500,
});

export const BENCH_BASELINE: BenchBaseline = baselineJson as BenchBaseline;
