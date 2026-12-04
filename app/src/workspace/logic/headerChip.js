import { resolveCurrentEngine } from './homeCli.js'; // Header chip and status bar share one reading of the active AI engine. Pure: no React, no DOM, no storage.
import { isDarkTheme } from './themes.js';

const NONE = 'Provider · model';

const asList = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);

function cleanLabel(s) {
  return String(s || '').replace(/\s+—\s+[\s\S]*$/, '').trim();
}

export function formatModelChipLabel(providerLabel, maxLen = 9) { // -> compact text: '' for blank or "Provider · model"; the part before " · ", the name after a vendor "/", no -20YYYYMMDD, ellipsis past maxLen (>= 4)
  if (!providerLabel || providerLabel === NONE) return '';
  const raw = String(providerLabel).split(' · ')[0].trim();
  if (!raw) return '';
  const noVendor = raw.includes('/') ? raw.split('/').pop().trim() : raw;
  const clean = noVendor.replace(/-20\d{6}$/, '');
  const limit = Math.max(4, Number(maxLen) || 9);
  return clean.length > limit ? clean.slice(0, limit - 1) + '…' : clean;
}

export function formatEngineProviderLabel(resolved, extra) { // (resolveCurrentEngine result, { model, providerLabel }) -> { label, ready }: none "Provider · model"; cli "<model> · <short>"; api "<model> · <provider>"; rules short
  const ctx = extra || {};
  if (!resolved || resolved.kind === 'none') return { label: NONE, ready: false };
  if (resolved.kind === 'rules') return { label: resolved.short || 'Skedy · Rules', ready: resolved.ready !== false };
  if (resolved.kind === 'cli') {
    const model = String(ctx.model || '').trim();
    const name = resolved.short || 'Local CLI';
    return { label: model ? model + ' · ' + name : name, ready: !!resolved.ready };
  }
  const modelPart = String(ctx.model || resolved.short || resolved.id || '').trim();
  const provider = String(ctx.providerLabel || '').trim();
  const label = !modelPart ? NONE : (provider && provider !== modelPart ? modelPart + ' · ' + provider : modelPart);
  return { label, ready: !!resolved.ready };
}

function providerName(providers, chat, id) {
  const p = asList(providers).find((x) => x && x.id === id);
  if (p && (p.label || p.name)) return cleanLabel(p.label || p.name);
  const o = chat && Array.isArray(chat.options) ? chat.options.find((x) => x && x.id === id) : null;
  return o ? cleanLabel(o.label || o.id) : '';
}

function optionsAsProviders(chat, value, model) {
  const opts = chat && Array.isArray(chat.options) ? chat.options : [];
  return opts.filter((o) => o && o.id && o.id !== 'rules').map((o) => ({
    id: o.id,
    label: cleanLabel(o.label || o.id) || o.id,
    available: o.ok !== false,
    model_short: o.id === value && model ? model : (o.model || o.id),
  }));
}

function finish(painted, resolved) {
  const label = painted.label;
  return {
    label,
    short: formatModelChipLabel(label),
    title: label,
    ready: !!painted.ready,
    kind: resolved.kind || 'none',
    id: resolved.id || '',
  };
}

export function engineView(chat, providers, clis) { // (v.agChat, providers, clis) -> { label, short, title, ready, kind, id }; "rules" / empty = rules; a pick the resolver cannot match stays that pick, ready false
  const value = chat && chat.value ? String(chat.value).trim() : '';
  const model = chat && chat.model ? String(chat.model).trim() : '';
  if (!value || value === 'rules') {
    const resolved = resolveCurrentEngine('', [], []);
    return finish(formatEngineProviderLabel(resolved), resolved);
  }
  const provs = asList(providers).map((p) => ({ ...p, available: p.available !== false }));
  for (const p of optionsAsProviders(chat, value, model)) {
    if (!provs.some((x) => x.id === p.id)) provs.push(p);
  }
  const hit = provs.find((p) => p.id === value);
  if (hit && model) hit.model_short = model;
  if (!hit && !value.startsWith('cli:')) provs.push({ id: value, label: value, available: true, model_short: model || value });
  const resolved = resolveCurrentEngine(value, provs, asList(clis));
  const wantedCli = value.startsWith('cli:') ? value.slice(4) : '';
  const matched = wantedCli ? resolved.kind === 'cli' && resolved.cliId === wantedCli : resolved.kind === 'api' && resolved.id === value;
  if (!matched) {
    if (wantedCli) {
      return finish(formatEngineProviderLabel({ kind: 'cli', short: wantedCli + ' CLI', ready: false }, { model }), { kind: 'cli', id: value, ready: false });
    }
    const modelPart = model || value;
    return finish(
      formatEngineProviderLabel({ kind: 'api', id: value, short: modelPart, ready: false }, { model: modelPart, providerLabel: providerName(provs, chat, value) }),
      { kind: 'api', id: value, ready: false },
    );
  }
  if (resolved.kind === 'cli') {
    const fromCli = String((asList(clis).find((c) => c && c.id === resolved.cliId) || {}).model || '').trim();
    return finish(formatEngineProviderLabel(resolved, { model: model || fromCli }), resolved);
  }
  const modelPart = model || resolved.short || resolved.id;
  return finish(formatEngineProviderLabel(resolved, { model: modelPart, providerLabel: providerName(provs, chat, resolved.id) }), resolved);
}

export function engineCopy(view) { // rules -> i18n keys; any other kind -> view.label / view.short as data (model names)
  if (!view || view.kind === 'rules') return { labelKey: 'ws.home.cmp_status_rules', shortKey: 'ws.hdrx.rules_short', literal: false };
  return { labelKey: '', shortKey: '', literal: true, label: view.label || '', short: view.short || '' };
}

export function themeToggle(theme, sysDark) { // -> { pressed: page paints dark (aria-pressed), dataTheme, next: F56 value after one click }; no colorScheme, so no double invert
  const pressed = isDarkTheme(theme, !!sysDark);
  return { pressed, dataTheme: pressed ? 'dark' : 'light', next: pressed ? 'light' : 'dark' };
}

export function themeDataAttr(theme, sysDark) {
  return themeToggle(theme, sysDark).dataTheme;
}

const NEW_ROWS = [
  { id: 'project', labelKey: 'ws.bar.new_project', flag: 'newProject' },
  { id: 'chat', labelKey: 'ws.home.side_new_chat', flag: 'newChat' },
  { id: 'file', labelKey: 'ws.pj.import', flag: 'openFile' },
];

export function quickNewItems(caps) { // caps { newProject, newChat, openFile } -> rows in that order; a false flag is left out
  const c = caps || {};
  return NEW_ROWS.filter((r) => !!c[r.flag]).map(({ id, labelKey }) => ({ id, labelKey }));
}

export function headerActions(app, v) { // the same rows, only for actions the app exposes (projUiSet, onAgSessionNew / agentSessionNew, onImportClick / smFileRef)
  const a = app || {}, view = v || {};
  return quickNewItems({
    newProject: typeof a.projUiSet === 'function',
    newChat: typeof view.onAgSessionNew === 'function' || typeof a.agentSessionNew === 'function',
    openFile: typeof view.onImportClick === 'function' || !!a.smFileRef,
  });
}
