// GDS (docs/requirements/google-drive-sheets.prd.md): Google Drive and Google Sheets from the browser. Decided overnight by lead, owner to
// confirm: browser-only tokens (Google Identity Services, no server secret, D2), the client id and the Picker key from the build env
// (VITE_GOOGLE_CLIENT_ID, VITE_GOOGLE_API_KEY, D1), scope drive.file + spreadsheets (only files the reader picks or Solvarium makes).
// Nothing loads until Connect. Every call takes `f` (fetch) so the tests run without Google.
import { bestEffort } from '../../util/safe.js';

const GIS = 'https://accounts.google.com/gsi/client', GAPI = 'https://apis.google.com/js/api.js';
export const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/spreadsheets';

export function googleConfig(env = (import.meta && import.meta.env) || {}) {
  const clientId = String(env.VITE_GOOGLE_CLIENT_ID || '').trim(), apiKey = String(env.VITE_GOOGLE_API_KEY || '').trim();
  return { clientId, apiKey, ready: /\.apps\.googleusercontent\.com$/.test(clientId) };
}

const scripts = new Map<any, any>();
function loadScript(src: any) {
  if (!scripts.has(src)) scripts.set(src, new Promise<any>((ok, bad) => {
    const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = () => { scripts.delete(src); bad(new Error('Could not load ' + src)); };
    document.head.appendChild(s);
  }));
  return scripts.get(src);
}

/** -> { token, expiresAt }; the Google consent popup, from a click */
export async function connect(clientId: any): Promise<{ token: string; expiresAt: number }> {
  await loadScript(GIS);
  return new Promise<any>((ok, bad) => {
    const c = (window as any).google.accounts.oauth2.initTokenClient({ client_id: clientId, scope: SCOPES,
      callback: (r: any) => (r && r.access_token ? ok({ token: r.access_token, expiresAt: Date.now() + (Number(r.expires_in) || 3600) * 1000 }) : bad(new Error((r && r.error) || 'Google sign-in was cancelled'))),
      error_callback: (e: any) => bad(new Error((e && e.message) || 'Google sign-in was cancelled')) });
    c.requestAccessToken();
  });
}
export function revoke(token: any) { try { if ((window as any).google && token) (window as any).google.accounts.oauth2.revoke(token, () => {}); } catch (e) { bestEffort('google revoke: token already gone')(e); } }

/** the Google Picker on the reader's Drive, schedule files only -> { id, name } | null */
export async function pick({ token, apiKey }: any): Promise<any> {
  await loadScript(GAPI);
  await new Promise<any>((ok) => (window as any).gapi.load('picker', ok));
  const P = (window as any).google.picker;
  return new Promise<any>((ok) => {
    const view = new P.DocsView(P.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false);
    new P.PickerBuilder().addView(view).setOAuthToken(token).setDeveloperKey(apiKey)
      .setCallback((d: any) => { if (d.action === P.Action.PICKED) ok({ id: d.docs[0].id, name: d.docs[0].name }); else if (d.action === P.Action.CANCEL) ok(null); })
      .build().setVisible(true);
  });
}

async function call(f: any, token: any, url: any, init: any = {}) {
  const r = await f(url, { ...init, headers: { Authorization: 'Bearer ' + token, ...(init.headers || {}) } });
  if (!r.ok) {
    let msg = 'Google answered ' + r.status;
    try { const j = await r.json(); if (j && j.error && j.error.message) msg += ': ' + j.error.message; } catch (e) { bestEffort('google error without a JSON body')(e); }
    throw new Error(msg);
  }
  return r;
}

/** the bytes of a Drive file */
export async function download(f: any, token: any, id: any) {
  if (!/^[\w-]+$/.test(String(id))) throw new Error('Not a Drive file id');
  return new Uint8Array(await (await call(f, token, 'https://www.googleapis.com/drive/v3/files/' + id + '?alt=media')).arrayBuffer());
}

/** a new Drive file, or a new revision of `fileId` -> { id, name } */
export async function upload(f: any, token: any, { name, blob, fileId = null }: any) {
  if (fileId && !/^[\w-]+$/.test(String(fileId))) throw new Error('Not a Drive file id');
  const b = 'sol' + Math.random().toString(36).slice(2), meta = fileId ? {} : { name };
  const body = new Blob(['--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + b + '\r\nContent-Type: ' + (blob.type || 'application/octet-stream') + '\r\n\r\n', blob, '\r\n--' + b + '--']);
  const url = 'https://www.googleapis.com/upload/drive/v3/files' + (fileId ? '/' + fileId : '') + '?uploadType=multipart&fields=id,name';
  return (await call(f, token, url, { method: fileId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body })).json();
}

/** the activity table as rows: ID, Name, Duration (working days), the columns a pull reads back */
export const SHEET_HEAD = ['ID', 'Name', 'Duration (d)'];
export const tableOf = (project: any) => [SHEET_HEAD, ...((project && project.activities) || []).map((a: any) => [String(a.id), String(a.name || ''), Number(a.dur) || 0])];

/** a new Google Sheet with the rows -> { id, url } */
export async function sheetCreate(f: any, token: any, title: any, rows: any) {
  const j = await (await call(f, token, 'https://sheets.googleapis.com/v4/spreadsheets', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ properties: { title }, sheets: [{ properties: { title: 'Activities' } }] }) })).json();
  await call(f, token, 'https://sheets.googleapis.com/v4/spreadsheets/' + j.spreadsheetId + '/values/Activities!A1?valueInputOption=RAW', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: rows }) });
  return { id: j.spreadsheetId, url: j.spreadsheetUrl };
}
export async function sheetRead(f: any, token: any, id: any) {
  if (!/^[\w-]+$/.test(String(id))) throw new Error('Not a Sheet id');
  return ((await (await call(f, token, 'https://sheets.googleapis.com/v4/spreadsheets/' + id + '/values/Activities!A1:C100000')).json()).values) || [];
}

/** the Sheet rows against the project -> { changes: [{ id, field, from, to }], unknown: [id], bad: [row] }; durations are whole working days >= 0 */
export function diffSheet(project: any, rows: any) {
  const acts = new Map<string, any>(((project && project.activities) || []).map((a: any) => [String(a.id), a])), changes: any[] = [], unknown: any[] = [], bad: any[] = [];
  for (const r of (rows || []).slice(1)) {
    const id = String((r && r[0]) || '').trim(); if (!id) continue;
    const a = acts.get(id); if (!a) { unknown.push(id); continue; }
    const name = r[1] == null ? a.name : String(r[1]).slice(0, 200), dur = r[2] == null || r[2] === '' ? a.dur : Number(r[2]);
    if (!Number.isInteger(dur) || dur < 0 || dur > 100000) { bad.push(id); continue; }
    if (name !== a.name) changes.push({ id, field: 'name', from: a.name, to: name });
    if (dur !== a.dur) changes.push({ id, field: 'dur', from: a.dur, to: dur });
  }
  return { changes, unknown, bad };
}
/** the project with the accepted changes (a new object; activities copied only when changed) */
export function applySheet(project: any, changes: any) {
  const by = new Map<any, any>(); for (const c of changes) by.set(c.id, { ...(by.get(c.id) || {}), [c.field]: c.to });
  return { ...project, activities: project.activities.map((a: any) => (by.has(String(a.id)) ? { ...a, ...by.get(String(a.id)) } : a)) };
}

// GDS-004: the Drive files opened or saved here lately, newest first (kept in this browser, no token, no bytes)
export const RECENT_KEY = 'airl.ws.F188.gds.recent', RECENT_MAX = 5;
export function pushRecent(list: any, { id, name }: any, at = Date.now()) {
  const old = Array.isArray(list) ? list.filter(x => x && /^[\w-]+$/.test(String(x.id))) : [];
  if (!/^[\w-]+$/.test(String(id || ''))) return old.slice(0, RECENT_MAX);
  return [{ id: String(id), name: String(name || '').slice(0, 120), at }, ...old.filter(x => x.id !== String(id))].slice(0, RECENT_MAX);
}
