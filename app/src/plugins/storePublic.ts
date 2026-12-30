// PLG-060 screens: the app side of the public extension store (server/publicStore.mjs) and of connectors and server runs
// (server/connectors.mjs, PLG-063). Never throws: a failed request is { status: 0 | 4xx, body: { error } } (orgRequest).
//
//   publicStore({ request })            -> me, saveAuthor, listings, listing, version, submit, mine, queue, review, verify, install, updates, rate
//   connectors({ request, org })        -> list, save, remove, runs, runNow (org null = not connected: status 0)
//   toCatalogue(listing)                -> one entry in the catalogue shape storeModel.listings reads (source 'public')
//   solxToSubmission(manifest, files, extra) -> the POST /api/store/submissions body (files as base64)
import { orgRequest } from '../workspace/logic/collab.ts';
import { auditOrg } from '../projects/auditLog.ts';
import { tierOf } from './storeModel.ts';

export interface PublicStoreCatalogueEntry {
  key: string;
  name: string;
  version: string;
  author: string;
  verified: boolean;
  description: string;
  kind: string;
  tier: string;
  scopes: string[];
  categories: string[];
  worksWith: string[];
  installs: number | null;
  rating: number | null;
  ratingCount: number;
  updatedAt: string | null;
  publicKey: string;
}

// the server keeps the PRD 6.12 category names; the Store window has two of its own for the same shelves
const CAT: Record<string, string> = { 'import-export': 'io', levelling: 'resources' };
export const toClientCategory = (c: string): string => CAT[c] || c;
export const toServerCategory = (c: string): string => Object.keys(CAT).find((k) => CAT[k] === c) || c;

const enc = encodeURIComponent;
const LISTING = (key: string) => '/api/store/listings/' + enc(key);

export function publicStore({ request = orgRequest() }: { request?: (method: string, path: string, body?: any) => Promise<any> } = {}) {
  return {
    me: () => request('GET', '/api/store/me'),
    saveAuthor: (body: Record<string, any>) => request('PUT', '/api/store/me', body),
    listings: ({ q = '', category = '' }: { q?: string; category?: string } = {}) => request('GET', '/api/store/listings?' + new URLSearchParams({ ...(q ? { q } : {}), ...(category ? { category: toServerCategory(category) } : {}) })),
    listing: (key: string) => request('GET', LISTING(key)),
    version: (key: string, version: string) => request('GET', LISTING(key) + '/versions/' + enc(version)),
    rate: (key: string, org: string, stars: number, text?: string) => request('POST', LISTING(key) + '/ratings', { org, stars, text }),
    submit: (body: Record<string, any>) => request('POST', '/api/store/submissions', body),
    mine: () => request('GET', '/api/store/submissions'),
    queue: (status = 'pending') => request('GET', '/api/store/review?status=' + enc(status)),
    review: (id: number | string, decision: string, reason?: string) => request('POST', '/api/store/submissions/' + Number(id) + '/review', { decision, reason }),
    verify: (handle: string, verified = true) => request('PUT', '/api/store/authors/' + enc(handle) + '/verified', { verified }),
    install: (org: string, key: string, version?: string) => request('POST', '/api/orgs/' + enc(org) + '/store/install', { key, ...(version ? { version } : {}) }),
    updates: (org: string) => request('GET', '/api/orgs/' + enc(org) + '/store/updates'),
  };
}

export function connectors({ request = orgRequest(), org = auditOrg() }: { request?: (method: string, path: string, body?: any) => Promise<any>; org?: string | null } = {}) {
  const O = (tail: string) => '/api/orgs/' + enc(org || '') + tail;
  const go = (method: string, path: string, body?: any) => (org == null ? Promise.resolve({ status: 0, body: { error: 'not connected' } }) : request(method, O(path), body));
  return {
    connected: org != null,
    list: () => go('GET', '/connectors'),
    save: (name: string, { baseUrl, header, secret }: { baseUrl?: string; header?: string; secret?: string }) => go('PUT', '/connectors/' + enc(name), { baseUrl, header, secret }),
    remove: (name: string) => go('DELETE', '/connectors/' + enc(name)),
    runs: (key: string) => go('GET', '/extensions/' + enc(key) + '/runs'),
    runNow: (key: string, command: string) => go('POST', '/extensions/' + enc(key) + '/runs/' + enc(command)),
  };
}

/** a server listing as a Store card source: the scopes give the tier, the rating and installs come from the server */
export function toCatalogue(l: any): PublicStoreCatalogueEntry {
  const scopes: string[] = (l.scopes || []).map((s: any) => s.scope);
  return {
    key: l.key, name: l.name, version: l.latest, author: (l.author && l.author.name) || l.key.split('.')[0],
    verified: !!(l.author && l.author.verified), description: l.summary || '', kind: l.kind || 'pack',
    tier: tierOf({ scopes }), scopes, categories: l.category ? [toClientCategory(l.category)] : [], worksWith: [],
    installs: l.installs ?? null, rating: l.rating ? l.rating.average : null, ratingCount: l.rating ? l.rating.count : 0,
    updatedAt: l.updatedAt || null, publicKey: l.key,
  };
}

const b64 = (bytes: Uint8Array): string => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000))); return btoa(s); };
/** the submission body from an unpacked .solx (plugins/solx.js readSolx: manifest + files of Uint8Array); the manifest is not one of the files */
export function solxToSubmission(manifest: Record<string, any>, files: Record<string, any> | null | undefined, { notes, category, summary }: { notes?: string; category?: string; summary?: string } = {}) {
  const out: Record<string, string> = {};
  for (const [p, b] of Object.entries(files || {})) out[p] = b64(b instanceof Uint8Array ? b : new TextEncoder().encode(String(b)));
  return { manifest, files: out, ...(notes ? { notes } : {}), ...(category ? { category: toServerCategory(category) } : {}), ...(summary ? { summary } : {}) };
}
