// Header chip, status bar and theme toggle share one pure reading of the active engine and of F56.
//   node scripts/test-header-sync.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatModelChipLabel, formatEngineProviderLabel, engineView, engineCopy, themeToggle, quickNewItems, headerActions,
} from '../src/workspace/logic/headerChip.js';
import { applyAppearance } from '../src/workspace/logic/appearance.js';
import hx from '../src/i18n/ws/headerx.json' with { type: 'json' };

const providers = [
  { id: 'openrouter', label: 'OpenRouter', available: true, model_short: 'deepseek/deepseek-v4.1-flash' },
  { id: 'hermes', label: 'Hermes Agent (local)', available: true, model_short: 'claude-sonnet-5-5' },
];
const clis = [
  { id: 'claude', name: 'Claude Code', installed: true, model: 'claude-sonnet-5-5' },
  { id: 'codex', name: 'Codex', installed: true, model: '' },
];

test('formatModelChipLabel compacts vendor prefixes, dates and long model names', () => {
  assert.equal(formatModelChipLabel('Provider · model'), '');
  assert.equal(formatModelChipLabel(''), '');
  assert.equal(formatModelChipLabel('deepseek/deepseek-v4.1-flash · OpenRouter'), 'deepseek…');
  assert.equal(formatModelChipLabel('anthropic/claude-sonnet-4-20250514 · Direct'), 'claude-s…');
  assert.equal(formatModelChipLabel('gpt-4o · OpenAI'), 'gpt-4o');
  assert.equal(formatModelChipLabel('deepseek/deepseek-v4.1-flash · OpenRouter', 12), 'deepseek-v4…');
});

test('formatEngineProviderLabel names the resolved engine, or the empty placeholder', () => {
  assert.deepEqual(formatEngineProviderLabel(null), { label: 'Provider · model', ready: false });
  assert.deepEqual(formatEngineProviderLabel({ kind: 'none' }), { label: 'Provider · model', ready: false });
  assert.deepEqual(
    formatEngineProviderLabel({ kind: 'cli', short: 'Claude Code CLI', ready: true }, { model: 'claude-sonnet-5-5' }),
    { label: 'claude-sonnet-5-5 · Claude Code CLI', ready: true },
  );
  assert.deepEqual(formatEngineProviderLabel({ kind: 'cli', short: 'Codex CLI', ready: true }), { label: 'Codex CLI', ready: true });
  assert.deepEqual(
    formatEngineProviderLabel({ kind: 'api', short: 'deepseek/deepseek-v4.1-flash', ready: true }, { providerLabel: 'OpenRouter' }),
    { label: 'deepseek/deepseek-v4.1-flash · OpenRouter', ready: true },
  );
  assert.deepEqual(formatEngineProviderLabel({ kind: 'rules', short: 'Skedy · Rules', ready: true }), { label: 'Skedy · Rules', ready: true });
});

test('engineView follows the Home picker: rules, an API model switch, and a local CLI', () => {
  const rules = engineView({ value: 'rules', model: 'sonnet', options: [{ id: 'openrouter', label: 'OpenRouter', ok: true }] }, providers, clis);
  assert.equal(rules.kind, 'rules');
  assert.equal(rules.label, 'Skedy · Rules');
  assert.equal(rules.ready, true);
  assert.deepEqual(engineCopy(rules), { labelKey: 'ws.home.cmp_status_rules', shortKey: 'ws.hdrx.rules_short', literal: false });

  const chat = { value: 'openrouter', model: 'deepseek/deepseek-v4.1-flash', options: [{ id: 'openrouter', label: 'OpenRouter', ok: true }] };
  const api = engineView(chat, providers, clis);
  assert.equal(api.label, 'deepseek/deepseek-v4.1-flash · OpenRouter');
  assert.equal(api.short, 'deepseek…');
  assert.equal(api.title, api.label);
  assert.equal(api.ready, true);
  assert.equal(api.id, 'openrouter');

  const switched = engineView({ ...chat, model: 'gpt-4o' }, providers, clis);
  assert.equal(switched.label, 'gpt-4o · OpenRouter');
  assert.equal(switched.short, 'gpt-4o');
  assert.notEqual(switched.label, api.label);

  const cli = engineView({ value: 'cli:claude', model: 'claude-sonnet-5-5' }, providers, clis);
  assert.equal(cli.label, 'claude-sonnet-5-5 · Claude Code CLI');
  assert.equal(cli.ready, true);
  assert.equal(engineView({ value: 'cli:codex', model: '' }, [], clis).label, 'Codex CLI');

  const missing = engineView({ value: 'cli:missing', model: '' }, [], []);
  assert.equal(missing.kind, 'cli');
  assert.equal(missing.ready, false);
  assert.equal(missing.kind === 'rules', false);
});

test('themeToggle flips the painted light/dark and never carries color-scheme', () => {
  const light = themeToggle('light', false);
  assert.equal(light.pressed, false);
  assert.equal(light.dataTheme, 'light');
  assert.equal(light.next, 'dark');
  assert.equal('colorScheme' in light, false);

  const dark = themeToggle('dark', false);
  assert.equal(dark.pressed, true);
  assert.equal(dark.dataTheme, 'dark');
  assert.equal(dark.next, 'light');

  assert.equal(themeToggle('system', true).dataTheme, 'dark');
  assert.equal(themeToggle('system', true).next, 'light');
  assert.equal(themeToggle('system', false).dataTheme, 'light');
  assert.equal(themeToggle('system', false).next, 'dark');
  assert.equal(themeToggle('ide-dark', false).dataTheme, 'dark');
  assert.equal(themeToggle('ide-dark', false).next, 'light');
  assert.equal(themeToggle('quiet-light', false).dataTheme, 'light');
  assert.equal(themeToggle('quiet-light', false).next, 'dark');
  assert.equal(themeToggle('nope', true).dataTheme, 'light');
});

test('applyAppearance sets data-theme on the document and does not set color-scheme', () => {
  const store = {};
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const html = { attrs: {}, style: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  const els = {};
  const doc = {
    documentElement: html,
    defaultView: { matchMedia: (q) => ({ matches: /dark/.test(q) && html.sys === true }) },
    head: { appendChild(el) { els[el.id] = el; } },
    getElementById: (id) => els[id] || null,
    createElement: () => ({ id: '', textContent: '', remove() {} }),
  };
  try {
    store['airl.ws.F56.theme'] = JSON.stringify('dark');
    applyAppearance(doc);
    assert.equal(html.attrs['data-theme'], 'dark');
    assert.equal(html.style.colorScheme, undefined);

    store['airl.ws.F56.theme'] = JSON.stringify('light');
    applyAppearance(doc);
    assert.equal(html.attrs['data-theme'], 'light');
    assert.equal(html.style.colorScheme, undefined);

    store['airl.ws.F56.theme'] = JSON.stringify('system');
    html.sys = true;
    applyAppearance(doc);
    assert.equal(html.attrs['data-theme'], 'dark');
    assert.equal(html.style.colorScheme, undefined);
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
});

test('quick New lists only actions the app can already run', () => {
  assert.deepEqual(quickNewItems({}), []);
  assert.deepEqual(quickNewItems({ newProject: true, newChat: false, openFile: true }).map((x) => x.id), ['project', 'file']);
  assert.deepEqual(quickNewItems({ newProject: true, newChat: true, openFile: true }).map((x) => x.labelKey), [
    'ws.bar.new_project', 'ws.home.side_new_chat', 'ws.pj.import',
  ]);
  assert.deepEqual(headerActions({}, {}), []);
  assert.deepEqual(headerActions({ projUiSet() {}, smFileRef: {} }, {}).map((x) => x.id), ['project', 'file']);
  assert.deepEqual(headerActions({}, { onAgSessionNew() {} }).map((x) => x.id), ['chat']);
});

test('header strings exist in English and Indonesian', () => {
  const ek = Object.keys(hx.en).sort(), ik = Object.keys(hx.id).sort();
  assert.deepEqual(ek, ik);
  assert.ok(ek.length >= 4);
  for (const k of ek) {
    assert.equal(k.split('.').length, 3);
    assert.ok(hx.en[k].trim());
    assert.ok(hx.id[k].trim());
  }
});
