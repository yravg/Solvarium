// F29 About, platform, offline and privacy: pure logic. Every figure the window shows is either read from the repo (version, commit, CHANGELOG, workflow)
// or checked by scripts/test-ws-c10.mjs against it (budget, CI, evidence files, analytics scan). No maths of the schedule lives here.
import { parseChangelog } from '../../help/releases.ts';

export interface SizeMeterResult {
  state: 'unknown' | 'ok' | 'over-budget' | 'over-ceiling';
  pct: number | null;
  kb: string | null;
  headroom: number | null;
  over: number;
}

export interface ReleaseNoteRow {
  version: string;
  date: string;
  text: string;
}

export interface CrashReport {
  app: string;
  commit: string;
  platform: string;
  error: string;
  stack: string[];
  projectContent: 'none';
}

export const BUDGET_BYTES = 4_000_000; // a reference mark for the meter; no test gates it since 2026-11-01 (docs/RELEASE.md)
export const CEILING_BYTES = 4_194_304; // 4 MiB, docs/RELEASE.md

const fmt1 = (n: number): string => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Size of the single-file build against its budget. state: ok (within budget), over-budget (above the budget, below 4 MiB), over-ceiling, unknown.
export function sizeMeter(bytes: number, budget = BUDGET_BYTES, ceiling = CEILING_BYTES): SizeMeterResult {
  if (!Number.isFinite(bytes) || bytes <= 0) return { state: 'unknown', pct: null, kb: null, headroom: null, over: 0 };
  const state = bytes > ceiling ? 'over-ceiling' : bytes > budget ? 'over-budget' : 'ok';
  return { state, pct: Math.round(bytes / budget * 1000) / 10, kb: fmt1(bytes / 1024), headroom: Math.max(0, budget - bytes), over: Math.max(0, bytes - budget) };
}

// The newest "1,803,372 bytes" figure written in the changelog (the release notes record each regenerated single file).
export function sizeFromChangelog(md: unknown): number | null {
  const m = /(\d{1,3}(?:,\d{3})+) bytes/.exec(String(md || ''));
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

// Data format = the version suffix of the store key ("airl.projects.v1" -> 1).
export function dataFormatOf(key: unknown): number | null {
  const m = /\.v(\d+)$/.exec(String(key || ''));
  return m ? Number(m[1]) : null;
}

// File name rule shown in the window: <code> · <version> · <data date>. Characters a file name cannot hold become a dash.
const clean = (s: unknown): string => String(s == null ? '' : s).replace(/[\\/:*?"<>|]/g, '-').trim();
export const fileStem = (code: unknown, version: unknown, dataDate: unknown): string => {
  const parts = [code, version, dataDate].map(clean).filter(Boolean);
  return parts.length ? parts.join(' · ') : 'project';
};
export const zipName = (c: unknown, v: unknown, d: unknown): string => fileStem(c, v, d) + '.zip';
export const xmlName = (c: unknown, v: unknown, d: unknown): string => fileStem(c, v, d) + '.xml';

// Release notes for the About tab: newest first, one short line each (first item of the release, else its intro).
export function releaseNotes(md: string, n = 3): ReleaseNoteRow[] {
  const text = (r: any): string => {
    let t = '';
    for (const s of r.sections) if (s.items.length) { t = s.items[0]; break; }
    t = (t || r.intro || '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
    return t.length > 160 ? t.slice(0, 160) + '…' : t;
  };
  return parseChangelog(md).slice(0, n).map((r: any) => ({ version: r.version, date: r.date, text: text(r) }));
}

// What works without a network. evidence = a file under app/ and a string it contains; the node test reads each one.
export const OFFLINE = [
  { id: 'planning', optional: false, state: 'works', evidence: [{ file: 'src/projects/store.ts', has: 'localStorage' }] },
  { id: 'signin', optional: true, state: 'falls-back', evidence: [{ file: 'src/projects/account.ts', has: '/api/auth/me' }] },
  { id: 'sync', optional: true, state: 'open', evidence: [{ file: 'src/projects/remoteStorage.ts', has: '/records/' }] },
  { id: 'ai', optional: true, state: 'falls-back', evidence: [{ file: 'src/agent/models.js', has: 'providerReady' }] },
  { id: 'pdf', optional: true, state: 'falls-back', evidence: [{ file: 'src/views/analysis/reports/Reports.tsx', has: 'pdf_fallback' }] },
];

// Platform support. ci = the workflow runs on it: the determinism job (ubuntu, windows, macos; test:determinism-x) and, on Linux, every suite.
// Windows ARM64 has no hosted runner on a private repository, so it stays false. The test reads .github/workflows/test.yml.
export const NODE_MIN = 22; // the optional API uses node:sqlite
export const NODE_CI = 24;
export const PLATFORMS = [
  { id: 'win-x64', os: 'Windows 10+', arch: 'x64', ci: true },
  { id: 'win-arm64', os: 'Windows 10+', arch: 'ARM64', ci: false },
  { id: 'mac', os: 'macOS 13+', arch: '64-bit', ci: true },
  { id: 'linux', os: 'Linux', arch: 'x64', ci: true },
];
export const bitnessNote = (is64: boolean): string => (is64 ? 'ws.f29.bits_64' : 'ws.f29.bits_32');

// Privacy: which analytics or error-reporting libraries or hosts are present. [] = none.
const PKG_RX = /sentry|mixpanel|amplitude|posthog|segment|google-analytics|react-ga|gtag|hotjar|logrocket|fullstory|bugsnag|rollbar|newrelic|plausible|matomo|datadog/i;
const HOSTS = ['googletagmanager', 'google-analytics', 'plausible.io', 'posthog', 'segment.com', 'segment.io', 'mixpanel', 'hotjar', 'fullstory', 'sentry.io', 'amplitude', 'clarity.ms'];
export function analyticsHits(pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> } | null | undefined, indexHtml: unknown): string[] {
  const names = Object.keys({ ...(pkg && pkg.dependencies), ...(pkg && pkg.devDependencies) }).filter(n => PKG_RX.test(n));
  const html = String(indexHtml || '').toLowerCase();
  return [...names, ...HOSTS.filter(h => html.includes(h))];
}

// Crash report: app, commit, platform, error kind and message and function names. Never project content.
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function secrets(project: any): { names: string[]; ids: string[] } {
  const p = project || {};
  const names = [p.name, p.code, ...(p.activities || []).map((a: any) => a.name), ...(p.resources || []).map((r: any) => r.name)];
  const ids = [...(p.activities || []).map((a: any) => a.id), ...(p.resources || []).map((r: any) => r.id)];
  return { names: names.filter((s: any) => typeof s === 'string' && s.length > 1), ids: ids.filter((s: any) => (typeof s === 'string' || typeof s === 'number') && String(s).length > 0).map(String) };
}
export function crashReport(err: any, env: { app?: string; commit?: string; platform?: string } | null | undefined, project: any): CrashReport {
  const e = err || {};
  const { names, ids } = secrets(project);
  let msg = `${e.name || 'Error'}: ${e.message || ''}`;
  for (const s of [...names].sort((a, b) => b.length - a.length)) msg = msg.replace(new RegExp(esc(s), 'gi'), '[redacted]');
  for (const s of ids) msg = msg.replace(new RegExp('(?<![\\w])' + esc(s) + '(?![\\w])', 'g'), '[redacted]');
  const stack: string[] = [];
  for (const line of String(e.stack || '').split('\n')) {
    let m = /^\s*at\s+(?:async\s+)?(?:new\s+)?([^\s(]+)\s+\(/.exec(line);
    if (!m) m = /^\s*([^\s@]+)@/.exec(line);
    if (m && !/^(https?:|file:)/.test(m[1])) stack.push(m[1]);
  }
  return { app: (env && env.app) || '', commit: (env && env.commit) || '', platform: (env && env.platform) || '', error: msg, stack, projectContent: 'none' };
}
// True when any project name or id appears in the report text.
export function containsProject(report: unknown, project: any): boolean {
  const t = JSON.stringify(report || {}), low = t.toLowerCase();
  const { names, ids } = secrets(project);
  return names.some(s => low.includes(s.toLowerCase())) || ids.some(s => new RegExp('(?<![\\w])' + esc(s) + '(?![\\w])').test(t));
}

// The three delivery forms: local store, organisation server, desktop shell (decided: none planned).
export const DELIVERY = [
  { id: 'local', state: 'built' },
  { id: 'org', state: 'built' },
  { id: 'desktop', state: 'decided' },
];
