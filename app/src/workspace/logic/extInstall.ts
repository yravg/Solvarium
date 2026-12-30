// PLG-012: install and uninstall an extension package for the Installed list (F171, local part; PRD 6.12). The consent model the dialog
// shows (board Install.dc.html: scopes by tier, "It will be able to" / "It will not be able to", the Adds list, an update asks only for
// the new scopes), then the install: the registry record (plugins/localRegistry.js), the browser assets and the open project's assets
// (plugins/assets.js; the project part is ONE api.commit, so one undo step). Uninstall removes exactly what the package added.
//
//   inspectPackage(bytes)                       -> { ok, manifest?, files?, errors }   a .solx read and checked, nothing written
//   consentModel(manifest, { files, previous, lang }) -> { name, version, author, verified, update, tiers, willNot, adds, newScopes, points, tier, adminOnly }
//                                                    points / tier: a SolvaMod's contribution points and highest tier (MOD-004); adminOnly: Q3, T2 / T3 mods
//   installPackage refuses a T2 / T3 mod for anyone but an admin (Q3, plugins/modsCore.js installRefusal); ctx.role or ctx.api.role()
//   installPackage(ctx, pkg)                    -> Promise<{ ok, errors?, key, skipped, committed }>   pkg = { manifest, files, origin? }; all or nothing
//   uninstallPackage(ctx, key)                  -> Promise<{ ok, errors?, kept, committed }>   refused project commit = nothing removed
//   ctx = { registry, storage, api (makeApi: project / commit / role), E, startDate, user, project (the open project's key) }
//   appCtx(api, registry)                       -> that ctx for the open app (F171, F175)
//   installFromPost(ctx, pkg, { policy, killList, role }) -> installPackage after the same policy checks as the store (COM-006: a post's .solx)
import { readSolx } from '../../plugins/solx.ts';
import { bestEffort } from '../../util/safe.ts';
import { scopeText } from '../../plugins/schema.ts';
import { refusal, allows } from '../../plugins/policy.ts';
import { installRefusal, pointsOf, modTier } from '../../plugins/modsCore.ts';
import { readAssets, assetCounts, installLocal, uninstallLocal, installProject, uninstallProject, hasProjectAssets, projectReceipt } from '../../plugins/assets.ts';

export const TIERS = ['T0', 'T1', 'T2', 'T3'];

export function inspectPackage(bytes?: any) {
  try { return readSolx(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)); } catch (e: any) { return { ok: false, errors: [String((e && e.message) || e)] }; }
}

/** what the dialog says. `previous` = the installed manifest on an update: then only the scopes it did not have are asked for. */
export function consentModel(manifest?: any, { files = {}, previous = null, lang = 'en' }: any = {}) {
  const scopes = manifest.scopes || [], had = new Set((previous && previous.scopes) || []);
  const ask = previous ? scopes.filter((s?: any) => !had.has(s)) : scopes;
  const rows = scopeText(ask, lang);
  const tiers = TIERS.map((t?: any) => ({ tier: t, rows: rows.filter((r?: any) => r.tier === t) })).filter((t?: any) => t.rows.length);
  const has = (s?: any) => scopes.includes(s);
  // the plain "will not" lines (i18n keys of ws.plg): what no scope of this package reaches. The frame CSP blocks the network for every package.
  const willNot = ['wn_network', 'wn_other', ...(has('schedule:write') ? [] : ['wn_write']), ...(has('files:export') || has('files:import') ? [] : ['wn_files']), ...(has('community:compose') ? [] : ['wn_post'])];
  const counts = assetCounts({ manifest, files });
  const adds = [
    ...((manifest.windows || []).length ? [{ kind: 'windows', n: manifest.windows.length }] : []),
    ...((manifest.commands || []).length ? [{ kind: 'commands', n: manifest.commands.length }] : []),
    ...Object.entries(counts).filter(([, n]: any) => n > 0).map(([kind, n]: any) => ({ kind, n })),
  ];
  return {
    key: manifest.key, name: manifest.name, version: manifest.version, author: (manifest.author && manifest.author.name) || '', verified: !!(manifest.author && manifest.author.verified),
    description: manifest.description || '', update: previous ? { from: previous.version } : null, tiers, newScopes: previous ? ask : null, willNot, adds,
    points: pointsOf(manifest), tier: modTier(manifest), adminOnly: !!installRefusal(manifest, 'planner'),
  };
}

export function appCtx(api?: any, registry?: any) {
  const app = api.app || {};
  return {
    registry, storage: localStorage, api, E: api.engine(), startDate: (app.state && app.state.startDate) || undefined,
    user: app.gtScope ? app.gtScope().user : 'local',
    project: app._custom && app._custom.proj ? app._custom.proj.id : '', // shortcut: the saved version's project id is the attach key of a check set; an imported file attaches nothing
  };
}

/** a community post is not a company or verified source: the store's refusal rules and the approval switch apply as for any public package */
export async function installFromPost(ctx?: any, pkg?: any, { policy = null, killList = [], role = 'planner' }: any = {}) {
  const no = refusal(pkg.manifest, policy, { killList });
  if (no) return { ok: false, errors: [no.message] };
  if (!allows(policy, 'install', { role }).ok) return { ok: false, errors: ['Your administrator approves every install. Ask them to install it for you.'] };
  return installPackage(ctx, { manifest: pkg.manifest, files: pkg.files || {} });
}

const label = (verb?: any, m?: any) => verb + ' ' + (m.name || m.key) + ' ' + m.version;

export async function installPackage(ctx?: any, pkg?: any) {
  const { registry, storage, api } = ctx;
  const q3 = installRefusal(pkg.manifest, ctx.role || (api && api.role ? api.role() : 'planner'));
  if (q3) return { ok: false, errors: [q3.message], key: pkg.manifest.key, skipped: [], committed: false };
  const bad = readAssets(pkg).errors; // a data file that does not validate (a template widget of an unknown form, ...) refuses the package, named
  if (bad.length) return { ok: false, errors: bad, key: pkg.manifest.key, skipped: [], committed: false };
  const old = await registry.get(pkg.manifest.key);
  const r = await registry.install({ manifest: pkg.manifest, files: pkg.files || {} }, { origin: pkg.origin || null }); // F171: origin { org, company, verified } of an org store install (policy trustOf)
  if (!r.ok) return { ok: false, errors: r.errors };
  const rec = r.record, key = rec.key, skipped: any[] = [], lctx = { user: ctx.user, project: ctx.project, now: ctx.now };
  // all or nothing: a refused project commit (viewer, archived) or a failing browser store puts the registry and the stores back as they were
  const rollback = async (error?: any) => {
    try { uninstallLocal(storage, key); if (old) installLocal(storage, old, lctx); } catch (e: any) { bestEffort('the store is already failing; the registry still goes back')(e); }
    if (old) await registry.install({ manifest: old.manifest, files: old.files || {} }, { allowDowngrade: true, now: old.installedAt, origin: old.origin || null }); else await registry.uninstall(key);
    return { ok: false, errors: [error], key, skipped, committed: false };
  };
  try {
    if (old) uninstallLocal(storage, key); // an update: the old version's assets go, the new ones come
    skipped.push(...installLocal(storage, rec, lctx).skipped);
  } catch (e: any) { return rollback('the browser stores could not be written: ' + String((e && e.message) || e)); }
  let committed = false;
  const P = api && api.project();
  if (P && hasProjectAssets(rec)) {
    const base = old && projectReceipt(P, key) ? (uninstallProject as any)(P, key).project : P;
    const res = installProject(base, rec, { E: ctx.E, startDate: ctx.startDate, now: ctx.now });
    if (res) {
      skipped.push(...res.skipped);
      const c = api.commit(res.project, label(old ? 'Update' : 'Install', rec.manifest));
      if (!c || !c.ok) return rollback('the project part was not added: ' + ((c && c.error) || 'refused'));
      committed = true;
    }
  }
  return { ok: true, key, skipped, committed, previous: r.previous };
}

/** the project part goes first: when its commit is refused nothing is removed, so the pack stays in the Installed list and the uninstall can be retried. */
export async function uninstallPackage(ctx?: any, key?: any) {
  const { registry, storage, api } = ctx;
  const rec = await registry.get(key);
  if (!rec) return { ok: false, kept: [], committed: false };
  const P = api && api.project(), kept: any[] = [];
  let committed = false;
  const back = P ? uninstallProject(P, key) : null; // shortcut: only the open project loses its assets; another project keeps its copy until it is opened and the pack removed there
  if (back) {
    kept.push(...back.kept);
    const c = api.commit(back.project, label('Uninstall', rec.manifest));
    if (!c || !c.ok) return { ok: false, errors: ['the project part could not be removed: ' + ((c && c.error) || 'refused')], kept, committed: false };
    committed = true;
  }
  uninstallLocal(storage, key);
  await registry.uninstall(key);
  return { ok: true, kept, committed };
}
