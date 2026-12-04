// Clickable TUI menus in the Home CLI Terminal (ported from Clausarium dfc1ce01).
// Fixtures: real pty captures of Claude Code 2.1.336 (folder trust) and Codex 0.173.0 (numbered update menu), paths replaced with /tmp/demo-project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAnsi } from '../src/workspace/logic/homeCli.js';
import { detectTermMenu, buildTermMenuKeys } from '../src/workspace/logic/cliMenu.js';

const screen = (raw) => parseAnsi(raw, { rows: 32, cols: 100 });

test('detectTermMenu detects a Claude Code folder trust menu and arrow+Enter keys', () => {
  const raw = [
    'Accessing workspace:',
    '/tmp/demo-project',
    '',
    'Quick safety check: Is this a project you created or one you trust?',
    'Security guide',
    '',
    '   Yes, I trust this folder',
    '\u001b[36m❯ No, exit\u001b[0m',
    '',
    '',
    'Enter to confirm · Esc to cancel',
  ].join('\n');
  const menu = detectTermMenu(screen(raw));
  assert.ok(menu);
  assert.equal(menu.selectedIndex, 1);
  assert.deepEqual(menu.items.map(x => x.label), ['Yes, I trust this folder', 'No, exit']);
  assert.equal(menu.items[0].selected, false);
  assert.equal(menu.items[1].selected, true);
  assert.equal(menu.items[0].lineIdx, 6);
  assert.equal(menu.items[1].lineIdx, 7);
  assert.equal(menu.byLine[6], menu.items[0]);
  assert.equal(menu.byLine[7], menu.items[1]);
  assert.deepEqual(buildTermMenuKeys(1, 0), ['\u001b[A', '\r']);
  assert.deepEqual(buildTermMenuKeys(1, 1), ['\r']);
  assert.deepEqual(buildTermMenuKeys(1, 0, 'Yes, I trust this folder'), ['\u001b[A', '\r']);
});

test('numbered menus send the digit; a lone prompt is not a menu', () => {
  const numbered = screen([
    'Do you want to proceed?',
    '❯ 1. Yes',
    '  2. Yes, and don\'t ask again',
    '  3. No',
    'Esc to cancel',
  ].join('\n'));
  const menu = detectTermMenu(numbered);
  assert.ok(menu);
  assert.equal(menu.selectedIndex, 0);
  assert.deepEqual(menu.items.map(x => x.label), ['1. Yes', "2. Yes, and don't ask again", '3. No']);
  assert.deepEqual(buildTermMenuKeys(0, 2), ['\u001b[B', '\u001b[B', '\r']);
  assert.deepEqual(buildTermMenuKeys(0, 2, menu.items[2].label), ['3']);
  assert.deepEqual(buildTermMenuKeys(0, 1, menu.items[1].label), ['2']);
  assert.deepEqual(buildTermMenuKeys(0, 0, menu.items[0].label), ['1']);
  assert.equal(detectTermMenu(screen('Claude Code v2.1\nReady\n❯ /status\n')), null);
  assert.equal(detectTermMenu([]), null);
  assert.equal(detectTermMenu(null), null);
});

test('real Claude Code 2.1.336 trust screen is a two-option menu', () => {
  const menu = detectTermMenu(screen(CLAUDE_TRUST));
  assert.ok(menu, 'trust menu not detected');
  assert.equal(menu.selectedIndex, 0);
  assert.deepEqual(menu.items.map(x => x.label), ['No, exit', 'Yes, I trust this folder']);
  assert.equal(menu.items[0].selected, true);
  assert.deepEqual(buildTermMenuKeys(menu.selectedIndex, 1, menu.items[1].label), ['\u001b[B', '\r']);
  assert.deepEqual(buildTermMenuKeys(menu.selectedIndex, 0, menu.items[0].label), ['\r']);
});

test('real Codex 0.173.0 update screen is a numbered menu and a click sends the digit', () => {
  const menu = detectTermMenu(screen(CODEX_UPDATE));
  assert.ok(menu, 'update menu not detected');
  assert.equal(menu.selectedIndex, 0);
  assert.deepEqual(menu.items.map(x => x.label), [
    '1. Update now (runs `npm install -g @openai/codex`)',
    '2. Skip',
    '3. Skip until next version',
  ]);
  assert.equal(menu.items[0].selected, true);
  assert.deepEqual(buildTermMenuKeys(menu.selectedIndex, 1, menu.items[1].label), ['2']);
  assert.deepEqual(buildTermMenuKeys(menu.selectedIndex, 2, menu.items[2].label), ['3']);
  assert.deepEqual(buildTermMenuKeys(menu.selectedIndex, 0, menu.items[0].label), ['1']);
});

const CLAUDE_TRUST = "\u001b7\u001b[r\u001b8\u001b[?25h\u001b[?25l\u001b[?2004h\u001b[?2031h\u001b[?1004h\r\r\n────────────────────────────────────────────────────────────────────────────────────────────────────\r\r\n\u001b[2GAccessing\u001b[12Gworkspace:\r\r\n\r\r\n\u001b[2G/tmp/demo-project\r\r\n\r\r\n\u001b[2GQuick\u001b[8Gsafety\u001b[15Gcheck:\u001b[22GIs\u001b[25Gthis\u001b[30Ga\u001b[32Gproject\u001b[40Gyou\u001b[44Gcreated\u001b[52Gor\u001b[55Gone\u001b[59Gyou\u001b[63Gtrust?\u001b[70G(Like\u001b[76Gyour\u001b[81Gown\u001b[85Gcode,\u001b[91Ga\r\r\n\u001b[2Gwell-known\u001b[13Gopen\u001b[18Gsource\u001b[25Gproject,\u001b[34Gor\u001b[37Gwork\u001b[42Gfrom\u001b[47Gyour\u001b[52Gteam).\u001b[59GIf\u001b[62Gnot,\u001b[67Gtake\u001b[72Ga\u001b[74Gmoment\u001b[81Gto\u001b[84Greview\u001b[91Gwhat's\u001b[98Gin\r\r\n\u001b[2Gthis\u001b[7Gfolder\u001b[14Gfirst.\r\r\n\r\r\n\u001b[2GClaude\u001b[9GCode'll\u001b[17Gbe\u001b[20Gable\u001b[25Gto\u001b[28Gread,\u001b[34Gedit,\u001b[40Gand\u001b[44Gexecute\u001b[52Gfiles\u001b[58Ghere.\r\r\n\r\r\n\u001b[2G\u001b]8;id=zaxmda;https://code.claude.com/docs/en/security\u0007Security guide\u001b]8;;\u0007\r\r\n\r\r\n\u001b[2G❯\u001b[4GNo,\u001b[8Gexit\r\r\n\u001b[4GYes,\u001b[9GI\u001b[11Gtrust\u001b[17Gthis\u001b[22Gfolder\r\r\n\r\r\n\u001b[2GEnter\u001b[8Gto\u001b[11Gconfirm\u001b[19G·\u001b[21GEsc\u001b[25Gto\u001b[28Gcancel\r\r\n\u001b[1C\u001b[4A\u001b[>0q\u001b[?u\u001b]7501;?\u0007\u001b[c";
const CODEX_UPDATE = "\u001b[?2004h\u001b[>4;0m\u001b[>5u\u001b[?1004h\u001b[?u\u001b[?1007$p\u001b[c\u001b[6n\u001b]10;?\u001b\\\u001b]11;?\u001b\\\u001b[?2026h\u001b[?25l\u001b[?1049h\u001b[>4;0m\u001b[>5u\u001b[?1007l\u001b[?1000h\u001b[?1002h\u001b[?1003h\u001b[?1006h\u001b[?25l\u001b[1;1H\u001b[J\u001b[?2026h\u001b[?25l\u001b[1;2H\u001b[0m\u001b[K\u001b[2;29H\u001b[0m\u001b[K\u001b[3;13H\u001b[0m\u001b[K\u001b[4;2H\u001b[0m\u001b[K\u001b[5;2H\u001b[0m\u001b[K\u001b[6;2H\u001b[0m\u001b[K\u001b[7;2H\u001b[0m\u001b[K\u001b[8;52H\u001b[0m\u001b[K\u001b[9;61H\u001b[0m\u001b[K\u001b[10;63H\u001b[0m\u001b[K\u001b[11;64H\u001b[0m\u001b[K\u001b[12;65H\u001b[0m\u001b[K\u001b[13;65H\u001b[0m\u001b[K\u001b[14;66H\u001b[0m\u001b[K\u001b[15;67H\u001b[0m\u001b[K\u001b[16;67H\u001b[0m\u001b[K\u001b[17;68H\u001b[0m\u001b[K\u001b[18;67H\u001b[0m\u001b[K\u001b[19;67H\u001b[0m\u001b[K\u001b[20;66H\u001b[0m\u001b[K\u001b[21;64H\u001b[0m\u001b[K\u001b[22;61H\u001b[0m\u001b[K\u001b[23;60H\u001b[0m\u001b[K\u001b[24;58H\u001b[0m\u001b[K\u001b[25;2H\u001b[0m\u001b[K\u001b[26;2H\u001b[0m\u001b[K\u001b[27;2H\u001b[0m\u001b[K\u001b[28;2H\u001b[0m\u001b[K\u001b[29;2H\u001b[0m\u001b[K\u001b[30;27H\u001b[0m\u001b[K\u001b[31;2H\u001b[0m\u001b[K\u001b[32;18H\u001b[0m\u001b[K\u001b[1;1H \u001b[2;1H  >_ \u001b[1mOpenAI Codex\u001b[22m\u001b[2m (v0.173.0)\u001b[3;1H\u001b[22m     \u001b[2mloading\u001b[4;1H\u001b[22m \u001b[5;1H \u001b[6;1H \u001b[7;1H \u001b[8;1H                                             \u001b[2m⣀⣤⣤⣤⣀⣀\u001b[9;1H\u001b[22m                                          \u001b[2m⣠⣶⣿⣿⣿⣿⣿⣿⣿⣿⣦⣤⣤⣤⣤⣤⣤⡀\u001b[10;1H\u001b[22m                                        \u001b[2m⢀⣾⣿⣿⠿⠋⠉⠉⢉⣭⣿⣿⣿⣿⣿⠿⣿⣿⣿⣿⣷⣄\u001b[11;1H\u001b[22m                                       \u001b[2m⣀⣾⣿⣿⠃\u001b[22m \u001b[2m⣀⣴⣾⣿⣿⡿⠟⠋\u001b[22m \u001b[2m⣀⡀\u001b[22m \u001b[2m⠈⠙⢿⣿⣿⣧\u001b[12;1H\u001b[22m                                    \u001b[2m⣀⣶⣿⣿⣿⣿⡇\u001b[22m \u001b[2m⢸⣿⣿⡿⠛⠉⢀⣠⣴⣿⣿⣿⣷⣦⣀⠈⢻⣿⣿⡇\u001b[13;1H\u001b[22m                                   \u001b[2m⣰⣿⣿⡿⢿⣿⣿⡇\u001b[22m \u001b[2m⢸⣿⣿⢀⣤⣶⣿⣿⣿⠟⠛⠻⣿⣿⣿⣿⣮⣿⣿⡷\u001b[14;1H\u001b[22m                                  \u001b[2m⢰⣿⣿⡟⠁⢸⣿⣿⡇\u001b[22m \u001b[2m⢸⣿⣿⣿⣿⠿⠿⣿⣿⣿⣦⣄⡀⠈⠛⠿⣿⣿⣿⣧⡀\u001b[15;1H\u001b[22m                                  \u001b[2m⣾⣿⣿⠃\u001b[22m \u001b[2m⢸⣿⣿⡇\u001b[22m \u001b[2m⢸⣿⣿⠋⠁\u001b[22m  \u001b[2m⠈⠙⢻⣿⣿⣿⣶⣤⡀\u001b[22m \u001b[2m⠹⢿⣿⣷⡄\u001b[16;1H\u001b[22m                                  \u001b[2m⢸⣿⣿⣇\u001b[22m \u001b[2m⠸⣿⣿⣷⣦⣼⣿⣿\u001b[22m      \u001b[2m⢸⣿⣿⠻⢿⣿⣿⡇\u001b[22m \u001b[2m⠘⣿⣿⣿\u001b[17;1H\u001b[22m                                  \u001b[2m⠈⢿⣿⣿⣦⡀⠈⠛⠿⣿⣿⣿⣿⣄⡀\u001b[22m  \u001b[2m⢀⣠⣼⣿⣿\u001b[22m  \u001b[2m⣿⣿⡇\u001b[22m  \u001b[2m⣿⣿⣿⠇\u001b[18;1H\u001b[22m                                    \u001b[2m⢻⣿⣿⣿⣷⣦⣀⠈⠙⠻⣿⣿⣿⣶⣶⣿⣿⣿⣿⣿\u001b[22m  \u001b[2m⣿⣿⡇\u001b[22m \u001b[2m⣠⣿⣿⣿\u001b[19;1H\u001b[22m                                    \u001b[2m⢸⣿⣿⡿⢿⣿⣿⣿⣦⣠⣴⣿⣿⣿⡿⠟⠋⢸⣿⣿\u001b[22m  \u001b[2m⣿⣿⣷⣴⣿⣿⣿⠃\u001b[20;1H\u001b[22m                                    \u001b[2m⠘⣿⣿⣷\u001b[22m \u001b[2m⠈⠛⢿⣿⣿⣿⠿⠋⠉\u001b[22m \u001b[2m⣠⣴⣿⣿⣿\u001b[22m  \u001b[2m⣿⣿⣿⣿⣿⠟⠁\u001b[21;1H\u001b[22m                                     \u001b[2m⠻⣿⣿⣿⣤⣀\u001b[22m \u001b[2m⠈⠉\u001b[22m \u001b[2m⢀⣤⣶⣿⣿⣿⠿⠟⠁\u001b[22m \u001b[2m⣰⣿⣿⡟⠋⠁\u001b[22;1H\u001b[22m                                      \u001b[2m⠈⠿⣿⣿⣿⣿⣶⣾⣿⣿⣿⣿⠟⠋⠁\u001b[22m  \u001b[2m⣠⣼⣿⣿⡟\u001b[23;1H\u001b[22m                                         \u001b[2m⠙⠛⠛⠛⠻⠛⢿⣿⣿⣿⣿⣷⣾⣿⣿⣿⡿⠏\u001b[24;1H\u001b[22m                                                \u001b[2m⠈⠙⠛⠿⠿⠿⠿⠛⠉\u001b[25;1H\u001b[22m \u001b[26;1H \u001b[27;1H \u001b[28;1H \u001b[29;1H \u001b[30;1H\u001b[1m›\u001b[22m \u001b[2mAsk Codex to do anything\u001b[31;1H\u001b[22m \u001b[32;1H  \u001b[1m?\u001b[22m for shortcuts\u001b[0m\u001b[1;1H\u001b[0 q\u001b[1;1H \u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[?25l\u001b[3;6H\u001b[2m/tmp/demo-project\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[0m\u001b[30;3H\u001b[?25h\u001b[?2026l\u001b[?2026h\u001b[?25l\u001b[3;65H\u001b[0m\u001b[K\u001b[8;2H\u001b[0m\u001b[K\u001b[9;28H\u001b[0m\u001b[K\u001b[10;2H\u001b[0m\u001b[K\u001b[11;2H\u001b[0m\u001b[K\u001b[12;2H\u001b[0m\u001b[K\u001b[13;2H\u001b[0m\u001b[K\u001b[14;2H\u001b[0m\u001b[K\u001b[15;2H\u001b[0m\u001b[K\u001b[16;2H\u001b[0m\u001b[K\u001b[17;2H\u001b[0m\u001b[K\u001b[18;2H\u001b[0m\u001b[K\u001b[19;2H\u001b[0m\u001b[K\u001b[20;2H\u001b[0m\u001b[K\u001b[21;2H\u001b[0m\u001b[K\u001b[22;2H\u001b[0m\u001b[K\u001b[23;2H\u001b[0m\u001b[K\u001b[24;2H\u001b[0m\u001b[K\u001b[30;2H\u001b[0m\u001b[K\u001b[32;2H\u001b[0m\u001b[K\u001b[2;3H\u001b[1mUpdat\u001b[2;9H available\u001b[22m\u001b[2m · 0.173.0 → 0.174.0\u001b[3;3HRelease notes: \u001b[4m\u001b]8;;https://github.com/openai/codex/releases/latest\u0007https://github.com/openai/codex/releases/latest\u001b]8;;\u0007\u001b[5;1H\u001b[22m\u001b[24m\u001b[7m\u001b[1m› 1. Update now (runs `npm install -g @openai/codex`)                                               \u001b[6;3H\u001b[27m\u001b[22m2.\u001b[6;6HSkip\u001b[7;3H3.\u001b[7;6HSkip\u001b[7;11Huntil\u001b[7;17Hnext\u001b[7;22Hversion\u001b[9;3H\u001b[1menter\u001b[22m\u001b[2m continue · \u001b[22m\u001b[1mesc\u001b[22m\u001b[2m skip\u001b[30;1H\u001b[22m \u001b[0m\u001b[?2026l";
