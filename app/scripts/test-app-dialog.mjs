// Item 179 regression suite: verifies zero native window/globalThis confirm/prompt/alert calls in app/src,
// app-owned dialog queue & cancellation/confirmation behavior, userPrefs.askFirst routing, team role guard
// ordering, and intact typed DeleteConfirm / version confirmation flows.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  confirmDialog,
  promptDialog,
  promptFieldsDialog,
  alertDialog,
  subscribeDialog,
  resolveCurrentDialog,
  getCurrentDialog,
  setDialogHandler,
  resetDialogsForTest,
} from '../src/util/appDialog.ts';
import * as UP from '../src/util/userPrefs.ts';
import { canRemove } from '../src/workspace/logic/team.ts';
import { teamActions } from '../src/state/team.ts';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(APP, 'src');

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('  ok   ' + msg); }
  else { fail++; console.log('  FAIL ' + msg); }
};

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'vendor' || entry.name === 'node_modules') continue;
      out.push(...walk(full));
    } else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

console.log('1. Static check: zero native browser dialogs in app/src');
const nativeHits = [];
const NATIVE_RE = /\b(?:window|globalThis)\.(confirm|prompt|alert)\b/g;
for (const file of walk(SRC)) {
  const text = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  let m;
  while ((m = NATIVE_RE.exec(text)) !== null) {
    nativeHits.push(path.relative(SRC, file) + ': ' + m[0]);
  }
}
ok(nativeHits.length === 0, 'zero window/globalThis confirm/prompt/alert calls remain in app/src' + (nativeHits.length ? ' (' + nativeHits.join(', ') + ')' : ''));

const projectsTab = fs.readFileSync(path.join(SRC, 'projects', 'ProjectsTab.tsx'), 'utf8');
ok(/function DeleteConfirm\(\{ pv \}(?:: [^)]+)?\)/.test(projectsTab) && /code\.trim\(\)\.toUpperCase\(\) === p\.code/.test(projectsTab), 'typed project DeleteConfirm flow remains intact');
const unsavedPrompt = fs.readFileSync(path.join(SRC, 'workspace', 'shell', 'UnsavedPrompt.jsx'), 'utf8');
ok(/role="alertdialog"/.test(unsavedPrompt) && /ws-unsaved-cancel/.test(unsavedPrompt), 'UnsavedPrompt version confirmation flow remains intact');

const dialogHostSrc = fs.readFileSync(path.join(SRC, 'views', 'AppDialogHost.tsx'), 'utf8');
ok(/role=\{isDanger \? 'alertdialog' : 'dialog'\}/.test(dialogHostSrc) && /aria-modal="true"/.test(dialogHostSrc), 'AppDialogHost sets alertdialog/dialog role and aria-modal');
ok(/e\.key === 'Escape'/.test(dialogHostSrc) && /e\.target === e\.currentTarget/.test(dialogHostSrc), 'AppDialogHost supports Escape key and backdrop dismissal');

const dialogCss = fs.readFileSync(path.join(SRC, 'views', 'appDialog.css'), 'utf8');
ok(!/#[0-9a-f]{3,8}\b/i.test(dialogCss), 'appDialog.css contains zero raw hex colors');
ok(!/font-size\s*:\s*\d+(?:\.\d+)?px\b/i.test(dialogCss), 'appDialog.css contains zero raw px font sizes');

console.log('2. Dialog controller: confirm, prompt, promptFields, alert & queueing');
const seen = [];
const unsub = subscribeDialog((req) => seen.push(req ? `${req.kind}:${req.testid}` : null));

const pCancel = confirmDialog({ title: 'Delete item', message: 'Remove X?', confirmLabel: 'Delete', tone: 'danger', testid: 'unit-del' });
ok(getCurrentDialog()?.testid === 'unit-del' && getCurrentDialog()?.tone === 'danger', 'confirmDialog opens with danger tone');
resolveCurrentDialog(false);
ok((await pCancel) === false, 'Cancel resolves confirmDialog to false');

const pConfirm = confirmDialog({ message: 'Remove Y?', tone: 'danger', testid: 'unit-del-2' });
const pPrompt = promptDialog({ message: 'Enter name', defaultValue: 'My layout', testid: 'unit-prompt' });
ok(getCurrentDialog()?.testid === 'unit-del-2', 'second dialog waits in queue behind active dialog');
resolveCurrentDialog(true);
ok((await pConfirm) === true, 'Confirm resolves confirmDialog to true');
ok(getCurrentDialog()?.testid === 'unit-prompt', 'queued promptDialog becomes active automatically');
resolveCurrentDialog('Renamed layout');
ok((await pPrompt) === 'Renamed layout', 'promptDialog returns entered string');

const pPromptCancel = promptDialog({ message: 'Cancel prompt', defaultValue: 'Init', testid: 'unit-prompt-cancel' });
resolveCurrentDialog(null);
ok((await pPromptCancel) === null, 'promptDialog Cancel returns null');

const pFields = promptFieldsDialog({ title: 'Options', fields: [{ key: 'n', label: 'Weeks', type: 'number', value: 3 }], testid: 'unit-fields' });
resolveCurrentDialog({ n: 5 });
ok((await pFields)?.n === 5, 'promptFieldsDialog returns structured field values');

const pAlert = alertDialog({ message: 'Saved', testid: 'unit-alert' });
resolveCurrentDialog(undefined);
ok((await pAlert) === undefined, 'alertDialog resolves cleanly');

unsub();
resetDialogsForTest();

console.log('3. userPrefs.askFirst routing through appDialog');
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
store.set('airl.ws.F40.spider', JSON.stringify({ confirmDelete: true }));
let asks = 0;
setDialogHandler((req) => { asks++; return req.testid === 'allow-me'; });
ok((await UP.askFirst('confirmDelete', false, 'Delete 2 rows?', { testid: 'deny-me' })) === false, 'askFirst aborts when Cancel is chosen');
ok((await UP.askFirst('confirmDelete', false, 'Delete 2 rows?', { testid: 'allow-me' })) === true, 'askFirst proceeds when Delete is confirmed');
ok(asks === 2, 'askFirst invoked appDialog exactly twice');
store.set('airl.ws.F40.spider', JSON.stringify({ confirmDelete: false }));
ok((await UP.askFirst('confirmDelete', false, 'Delete 2 rows?', { testid: 'deny-me' })) === true && asks === 2, 'askFirst skips dialog when preference is off');
setDialogHandler(null);

console.log('4. Permission/role guard runs before confirmation dialog in teamRemove');
let teamAsks = 0;
setDialogHandler(() => { teamAsks++; return true; });
const owner = { id: 'u1', email: 'owner@example.com', role: 'owner' };
const editor = { id: 'u2', email: 'editor@example.com', role: 'editor' };
const fakeApp = {
  ...teamActions,
  state: { team: { source: 'local', role: 'editor', me: editor, members: [owner, editor], invites: [], plan: 'free', org: { id: 'o1', name: 'Org' }, msg: null } },
  setState(fn) { this.state = { ...this.state, ...(typeof fn === 'function' ? fn(this.state) : fn) }; },
};
ok(!canRemove({ role: 'editor', me: editor, target: owner, members: [owner, editor] }).ok, 'non-owner cannot remove member');
const denied = await fakeApp.teamRemove(owner);
ok(denied === false && teamAsks === 0, 'teamRemove rejects unauthorized role without opening confirm dialog');
fakeApp.state.team.role = 'owner';
fakeApp.state.team.me = owner;
setDialogHandler(() => { teamAsks++; return false; });
const cancelled = await fakeApp.teamRemove(editor);
ok(cancelled === false && teamAsks === 1 && fakeApp.state.team.members.length === 2, 'teamRemove Cancel aborts removal and preserves members');
setDialogHandler(() => { teamAsks++; return true; });
const removed = await fakeApp.teamRemove(editor);
ok(removed === true && teamAsks === 2 && fakeApp.state.team.members.length === 1, 'teamRemove Confirm removes member');
setDialogHandler(null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
