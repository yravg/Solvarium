// Contract tests for F215 AI & Agents Hub + Settings Redundancy Cleanup (AHR01..AHR10, AHR30..AHR34).
//   node scripts/test-f215-hub.mjs
import fs from 'node:fs';
import F215 from '../src/workspace/features/F215.js';
import { CATALOG } from '../src/workspace/catalog.js';
import f215Strings from '../src/i18n/ws/f215.json' with { type: 'json' };
import * as H from '../src/workspace/windows/f215Model.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  ✗ ' + m); } else console.log('  ✓ ' + m); };

console.log('F215 permanent workspace registration');
ok(F215.id === 'F215' && F215.name === 'AI & Agents Hub', 'F215 descriptor exports id F215 and name AI & Agents Hub');
ok(CATALOG.some(c => c.id === 'F215' && c.short === 'AI & Agents Hub'), 'F215 registered in workspace catalog.js');
const lock = JSON.parse(fs.readFileSync(new URL('./fid-lock.json', import.meta.url), 'utf8')).fids;
ok(lock.F215 === 'AI & Agents Hub', 'F215 locked in fid-lock.json');

console.log('Skedy team filtering & inApp bug fix (AHR01, AHR02)');
const specialists = H.filterRunnableSpecialists();
ok(specialists.length >= 10, 'at least 10 runnable scheduling specialists (' + specialists.length + ')');
ok(specialists.every(a => a.inApp === true), 'every specialist is marked inApp: true (0 Hermes-only)');
ok(specialists.every(a => a.kind !== 'hermes' && !H.PERSONAL_BOT_IDS.has(a.id)), '0 personal Hermes bots leak into UI');
ok(specialists.every(a => !a.ownScreen), '0 ownScreen non-chat stubs in chat specialist table');

console.log('Providers, fallback order, permissions, external agents & MCP config (AHR03..AHR10, AHR30)');
const provs = H.normalizeProviders();
ok(provs.some(p => p.id === 'ollama') && provs.some(p => p.id === 'local-openai') && provs.some(p => p.id === 'hermes'), 'local-first Ollama, Local OpenAI Server, and Hermes Gateway present');
ok(H.buildModelChoices(provs).length >= 8, 'model choices built across providers');
ok(JSON.stringify(H.reorderFallback(['ollama', 'claude', 'openai'], 1, -1)) === JSON.stringify(['claude', 'ollama', 'openai']), 'reorderFallback moves provider up');
ok(JSON.stringify(H.toggleFallbackProvider(['ollama'], 'claude', true)) === JSON.stringify(['ollama', 'claude']), 'toggleFallbackProvider adds provider');
ok(JSON.stringify(H.toggleFallbackProvider(['ollama', 'claude'], 'ollama', false)) === JSON.stringify(['claude']), 'toggleFallbackProvider removes provider');
ok(H.DEFAULT_EXTERNAL_AGENTS.length === 7, '7 external agent MCP rows (Claude Desktop, Codex, Claude Code, Hermes, Cursor, OpenCode, Aside)');
ok(H.DEFAULT_PERMISSIONS.defaultMode === 'ask', 'default chat execution mode is safe Ask only');
const mcpCfg = JSON.parse(H.buildMcpConfigJson('http://127.0.0.1:33036'));
ok(mcpCfg.mcpServers.solvarium.url === 'http://127.0.0.1:33036/mcp', 'MCP config JSON carries /mcp URL');

console.log('Redundancy cleanup & token-only CSS checks (AHR30..AHR32)');
const aiPages = fs.readFileSync(new URL('../src/views/settings/aiPages.jsx', import.meta.url), 'utf8');
ok(!aiPages.includes('OrchPage') && !aiPages.includes('ORCH_EXAMPLES'), 'Orca coding-agent orchestration bloat removed from aiPages.jsx');
ok(!aiPages.includes('models-bench') && !aiPages.includes('models-solvers') && !aiPages.includes('models-readiness'), 'duplicate legacy Quality bottom cards removed');
ok(!aiPages.includes('roster.hermes_only'), 'dead Hermes-only badge removed from aiPages.jsx');
const acctPage = fs.readFileSync(new URL('../src/views/settings/accountsPage.jsx', import.meta.url), 'utf8');
ok(/const ACCOUNT_IDS = \['claude', 'codex', 'gemini-cli'\];/.test(acctPage), 'coding-only/duplicate SignInAccounts rows pruned');

const f215Css = fs.readFileSync(new URL('../src/workspace/windows/f215.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
ok(!(f215Css.match(/#[0-9a-f]{3,8}\b/gi) || []).length, 'f215.css has 0 raw hex colours');
ok(!(f215Css.match(/font-size\s*:\s*\d+(?:\.\d+)?px/gi) || []).length, 'f215.css has 0 raw font-size: Npx');

const enKeys = Object.keys(f215Strings.en).sort();
const idKeys = Object.keys(f215Strings.id).sort();
ok(JSON.stringify(enKeys) === JSON.stringify(idKeys), 'f215.json has 100% EN/ID key parity (' + enKeys.length + ' keys)');

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
