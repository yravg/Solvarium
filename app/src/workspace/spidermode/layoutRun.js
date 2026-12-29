// Spider Mode Gantt > Layout commands (SM-010): the browser side of layout.js. Every table write goes through api.setExt (one undo step,
// refused for a viewer); a command that cannot run now says why in a toast, as Spider does (S5).
import { tr } from '../../i18n/index.js';
import { downloadFile } from '../../util/download.ts';
import { decodeScnf, readScnf, writeScnf, ganttOfSettings, MAX_BYTES } from '../../io/scnf.ts';
import { spiderModesOf, copySpiderModes } from '../p6bp/openLayout.js';
import { currentModeCode, unchanged, overwriteMode, addMode } from './layout.js';

const say = (app, k, v) => app.wsToast(tr('ws.spmode.' + k, v));
const settingsOf = (app) => (app.gtSettingsNow ? app.gtSettingsNow() : app.state.gantt || {});
const write = (app, value, label) => {
  const r = app.wsApi().setExt('SPMODES', value, label);
  if (!r.ok) say(app, 'refused', { why: r.error || '' });
  return r.ok;
};

function load(app) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.scnf';
  inp.onchange = () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    if (f.size > MAX_BYTES) { say(app, 'scnf_bad', { why: 'too large' }); return; }
    f.arrayBuffer().then((buf) => {
      const r = readScnf(decodeScnf(buf), f.name);
      if (!r.ok) { say(app, 'scnf_bad', { why: r.error }); return; }
      const c = copySpiderModes(app.project, [r.mode]);
      if (c.copied.length && write(app, c.value, tr('ws.spmode.loaded', { name: r.name }))) { app.gtApplyMode(c.copied[0].code); say(app, 'loaded', { name: r.name }); }
    }).catch((e) => say(app, 'scnf_bad', { why: e.message }));
  };
  inp.click();
}

function saveFile(app) {
  const st = settingsOf(app), code = currentModeCode(app.state.gantt), row = spiderModesOf(app.project).find(m => m.code === code), mode = row && row.mode;
  const name = mode ? String(mode.name || mode.code) : 'Layout';
  const text = mode && typeof mode.source === 'string' && unchanged(mode, st) ? writeScnf({ name, source: mode.source }) : writeScnf({ name, gantt: ganttOfSettings(st) });
  downloadFile(name.replace(/[\\/:*?"<>|]+/g, '_') + '.scnf', text, 'text/plain', { stamp: false }); // stamp off: Spider reads the file
}

function saveCurrent(app) {
  const code = currentModeCode(app.state.gantt);
  if (!code) { say(app, 'no_current'); return; }
  const r = overwriteMode(app.project, code, settingsOf(app));
  if (!r) { say(app, 'no_current'); return; }
  if (write(app, r.value, tr('ws.spmode.saved', { name: code }))) say(app, 'saved', { name: code });
}

async function saveNew(app) {
  const name = await app.gtNamePrompt(tr('ws.spmode.name_prompt'), 'Layout');
  if (!name || !String(name).trim()) return;
  const c = addMode(app.project, name, settingsOf(app));
  if (c.copied.length && write(app, c.value, tr('ws.spmode.saved', { name }))) { app.setState(s => ({ gantt: { ...(s.gantt || {}), layoutId: 'm:' + c.copied[0].code } })); say(app, 'saved', { name }); }
}

async function saveExisting(app) {
  const rows = spiderModesOf(app.project);
  if (!rows.length) { say(app, 'no_layouts'); return; }
  const cur = currentModeCode(app.state.gantt), code = await app.gtNamePrompt(tr('ws.spmode.pick_prompt', { list: rows.map(r => r.code).join(', ') }), cur || rows[0].code);
  if (!code) return;
  const r = overwriteMode(app.project, String(code).trim(), settingsOf(app));
  if (!r) { say(app, 'not_found'); return; }
  if (write(app, r.value, tr('ws.spmode.saved', { name: code }))) say(app, 'saved', { name: code });
}

const RUN = { load, 'save-file': saveFile, 'save-current': saveCurrent, 'save-new': saveNew, 'save-existing': saveExisting };

export function runLayout(app, what) {
  if (!app.project) { say(app, 'no_project'); return; }
  const f = RUN[what];
  if (f) f(app);
}
