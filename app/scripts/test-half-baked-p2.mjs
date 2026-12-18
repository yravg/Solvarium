import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MODEL, MODEL_TOOLS } from '../src/workspace/logic/ribbon.js';
import w2 from '../src/i18n/ws/w2.json' with { type: 'json' };
import plgstore from '../src/i18n/ws/plgstore.json' with { type: 'json' };

const allModel = [...MODEL.flatMap(([, v]) => v), ...MODEL_TOOLS];
const unbuilt = allModel.filter(([, , stage]) => stage !== 'built');
assert.equal(unbuilt.length, 0, `expected 0 unbuilt Model ribbon items, got: ${unbuilt.map(x => x[0]).join(', ')}`);

const byKey = new Map(allModel.map(e => [e[0], e]));
assert.equal(byKey.get('skedy')[1], 'F217', 'Model tool skedy must open F217');
assert.equal(byKey.get('ingantt')[1], 'F194:generate', 'Model ingantt must open F194:generate');
assert.equal(byKey.get('bimzones')[1], 'F187:viewer', 'Model bimzones must open F187:viewer');

assert.equal(w2.en['ws.tc.coming_soon'], 'Preview', 'Teams pill should say Preview in EN');
assert.equal(w2.id['ws.tc.coming_soon'], 'Pratinjau', 'Teams pill should say Pratinjau in ID');
assert.ok(w2.en['ws.tc.open_skedy'] && w2.id['ws.tc.open_skedy'], 'Teams open_skedy labels must exist in EN and ID');
assert.ok(w2.en['ws.tc.open_community'] && w2.id['ws.tc.open_community'], 'Teams open_community labels must exist in EN and ID');

assert.equal(plgstore.en['ws.plgstore.coming_soon'], 'Preview', 'Add-ins preview pill should say Preview in EN');
assert.equal(plgstore.id['ws.plgstore.coming_soon'], 'Pratinjau', 'Add-ins preview pill should say Pratinjau in ID');

const tcSrc = fs.readFileSync(new URL('../src/workspace/windows/TeamChatWindow.jsx', import.meta.url), 'utf8');
assert.ok(tcSrc.includes('teamchat-open-skedy') && tcSrc.includes('teamchat-open-community'), 'TeamChatWindow must render working Skedy and Community action buttons');

console.log(`PASS test-half-baked-p2: ${allModel.length}/${allModel.length} Model ribbon items built, Teams & Add-ins Preview labels + action buttons verified`);
