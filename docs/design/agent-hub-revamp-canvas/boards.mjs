// Four buildable real-chrome design boards for Solvarium AI & Agents Hub, OpenXER Parity & App Redundancy Revamp.
// Covers 100% of AHR01..AHR36 (36 requirements) across S01..S04.
import {
  SAMPLE_PROJECT,
  CLEAN_SPECIALISTS,
  HUB_PROVIDERS,
  EXTERNAL_AGENTS,
  DOCTOR_CHECKS,
  BUILTIN_SKILLS,
} from './sample-agent-hub.js';
import { esc } from './kit.mjs';

const DEFAULT_STATUS = `<div class="st-bar"><span>Data Date: ${esc(SAMPLE_PROJECT.dataDateDisplay)}</span><span class="sep"></span><span>Project: ${esc(SAMPLE_PROJECT.code)}</span><span class="sep"></span><span class="mono">Custom playbooks: ${esc(SAMPLE_PROJECT.playbooksFolder)}</span></div>`;

function hubNav(active) {
  const items = [
    ['models', 'Models'],
    ['capabilities', 'Capabilities & Skills'],
    ['memory', 'Memory & External Agents'],
    ['permissions', 'Permissions'],
    ['developers', 'Developers / CLI & MCP'],
  ];
  return `<aside class="hub-nav">
    <div class="hub-srch"><span>Search settings...</span><span class="mono">Ctrl+F</span></div>
    <div class="hub-grp">AI &amp; Agents (F215)</div>
    ${items.map(([id, label]) => `<div class="hub-ni${active === id ? ' on' : ''}">${esc(label)}</div>`).join('')}
    <div class="hub-grp">Quality &amp; Workspace</div>
    <div class="hub-ni">Accuracy &amp; Solvers</div>
    <div class="hub-ni">General &amp; Backups</div>
    <div class="hub-ni">Team &amp; Billing</div>
    <div class="hub-ni">Updates &amp; Licence</div>
  </aside>`;
}

// =========================================================================
// BOARD 1 (S01): Unified AI & Agents Hub (F215) + Cleaned Skedy's Team
// =========================================================================
const b1ModelsBody = `<div class="hub">
  ${hubNav('models')}
  <div class="hub-main">
    <div class="hub-h">
      <div><h2>Models &amp; Skedy's Team</h2><p>Connect local or cloud models in 1 click. API keys stay server-side only (masked hint).</p></div>
      <div class="hrow-r">
        <button type="button" class="btn" data-feature="AHR05" data-does="Probe local Ollama and llama-server / oMLX / LM Studio ports for live models">Discover Local Models</button>
        <button type="button" class="btn pri" data-feature="AHR04" data-does="Open + Connect provider drawer to add a local, cloud, CLI or Hermes model">+ Connect</button>
      </div>
    </div>

    <div class="hcard part" data-feature="AHR03">
      <div class="hcard-hd"><span>Defaults</span><span class="parttag">PARTIAL · AHR03</span></div>
      <div class="hrow">
        <div class="hrow-t"><b>Default model</b><span>Used by Skedy and all 10 scheduling specialists in Chat</span></div>
        <div class="hrow-r"><select class="sel" aria-label="Default model" data-feature="AHR03" data-does="Persist default model on server via PUT /api/ai/setup"><option>Ollama · Qwen4-35B-A3B-4bit</option><option>Claude · claude-sonnet-4-6</option></select></div>
      </div>
      <div class="hrow">
        <div class="hrow-t"><b>Fast / Light model</b><span>Used for quick checks, look-aheads and title summaries</span></div>
        <div class="hrow-r"><select class="sel" aria-label="Fast model" data-feature="AHR03" data-does="Persist fast/light model on server via PUT /api/ai/setup"><option>Ollama · Qwen4-35B-A3B-4bit</option><option>Built-in Rule Engine</option></select></div>
      </div>
      <div class="hrow">
        <div class="hrow-t"><b>Offline rule-engine fallback</b><span>Fall back cleanly to deterministic rule engine when offline</span></div>
        <div class="hrow-r"><span class="pill ok">Enabled</span></div>
      </div>
    </div>

    <div class="hcard part" data-feature="AHR04">
      <div class="hcard-hd"><span>Providers (Local-First · Cloud · CLI · Hermes Gateway)</span><span class="newtag">NEW · AHR05 / AHR06</span></div>
      ${HUB_PROVIDERS.slice(0, 5).map((p) => `<div class="hrow">
        <div class="hrow-t"><b>${esc(p.name)}</b><span>${esc(p.subtitle)}</span></div>
        <div class="hrow-r">
          <span class="pill ${p.tone}">${esc(p.status)}</span>
          <button type="button" class="btn gh" data-feature="${p.id === 'ollama' || p.id === 'local-openai' ? 'AHR05' : p.id === 'hermes' ? 'AHR06' : 'AHR04'}" data-does="Run live probe and refresh model catalog for ${esc(p.name)}">Test</button>
          <button type="button" class="btn" data-feature="AHR04" data-does="Open inline provider settings for ${esc(p.name)}">Configure</button>
        </div>
      </div>`).join('')}
    </div>

    <div class="hcard new" data-feature="AHR01">
      <div class="hcard-hd"><span>Skedy's Team — 10 In-App Scheduling Specialists (0 Personal Bots)</span><span class="newtag">NEW · AHR01 / AHR02</span></div>
      <table class="tbl">
        <thead><tr><th>Specialist</th><th>Mention</th><th>Runs</th><th>Scope</th><th>Active Route</th></tr></thead>
        <tbody>
          ${CLEAN_SPECIALISTS.slice(0, 5).map((s) => `<tr>
            <td><b>${esc(s.name)}</b></td>
            <td class="mono">@${esc(s.id)}</td>
            <td><span class="pill ok">${esc(s.status)}</span></td>
            <td>${esc(s.domain)}</td>
            <td class="mono">${esc(s.model)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>
</div>`;

const b1CapMemBody = `<div class="hub">
  ${hubNav('capabilities')}
  <div class="hub-main">
    <div class="hub-h">
      <div><h2>Capabilities, Memory &amp; External Agents</h2><p>Unified playbooks, MCP tools, chat memory and 1-click external agent setup.</p></div>
      <div class="hrow-r">
        <button type="button" class="btn pri" data-feature="AHR07" data-does="Open F206 Skills Playbooks Manager to manage all 29 built-in and custom skills">Manage 29 Skills</button>
      </div>
    </div>
    <div class="hcard new" data-feature="AHR07">
      <div class="hcard-hd"><span>Capabilities &amp; Skills</span><span class="newtag">NEW · AHR07</span></div>
      <div class="hrow"><div class="hrow-t"><b>Schedule Playbooks (F206)</b><span>19 Check skills · 10 Workflow skills · Custom .md folder active</span></div><div class="hrow-r"><span class="pill ok">29 active</span></div></div>
      <div class="hrow"><div class="hrow-t"><b>Solvarium MCP Server (156 tools)</b><span>Schedule CRUD, CPM, levelling, baselines, forensic TIA &amp; health</span></div><div class="hrow-r"><span class="pill ok">Running</span></div></div>
      <div class="hrow"><div class="hrow-t"><b>Page Agent ("Do it" UI assist)</b><span>Optional guided UI clicker inside workspace</span></div><div class="hrow-r"><span class="pill">Optional</span></div></div>
    </div>
    <div class="hcard new" data-feature="AHR08">
      <div class="hcard-hd"><span>Memory &amp; Use in Other Agents</span><span class="newtag">NEW · AHR08</span></div>
      <div class="hrow"><div class="hrow-t"><b>Schedule Chat Memory</b><span>Running normally · 1,240 indexed lessons &amp; schedule notes · Retention: 90 days</span></div><div class="hrow-r"><button type="button" class="btn" data-feature="AHR08" data-does="Rebuild schedule chat memory index from accepted proposals">Rebuild</button></div></div>
      ${EXTERNAL_AGENTS.slice(0, 4).map((a) => `<div class="hrow">
        <div class="hrow-t"><b>${esc(a.name)}</b><span class="mono">${esc(a.path)}</span></div>
        <div class="hrow-r"><span class="pill ${a.tone}">${esc(a.status)}</span><button type="button" class="btn" data-feature="AHR08" data-does="Connect or disconnect ${esc(a.name)} MCP config">${a.tone === 'ok' ? 'Disconnect' : 'Connect'}</button></div>
      </div>`).join('')}
    </div>
  </div>
</div>`;

const b1PermDevBody = `<div class="hub">
  ${hubNav('permissions')}
  <div class="hub-main">
    <div class="hub-h">
      <div><h2>Permissions &amp; Developers / CLI &amp; MCP</h2><p>Fail-safe schedule mutation rules, CLI diagnostics, and custom playbooks folder.</p></div>
      <div class="hrow-r"><button type="button" class="btn pri" data-feature="AHR10" data-does="Launch F216 Check Setup connection status doctor">Run Check Setup</button></div>
    </div>
    <div class="hcard new" data-feature="AHR09">
      <div class="hcard-hd"><span>Schedule Agent Permissions</span><span class="newtag">NEW · AHR09</span></div>
      <div class="hrow"><div class="hrow-t"><b>Default Chat Execution Mode</b><span>Applies to every new chat session unless switched in composer</span></div><div class="hrow-r"><select class="sel" aria-label="Default permission mode" data-feature="AHR09" data-does="Set default chat execution mode (Ask only, Propose edits, Edit)"><option>Ask only (Read-only)</option><option>Propose edits (Dry-run diff)</option></select></div></div>
      <div class="hrow"><div class="hrow-t"><b>Read schedule &amp; apply Chat Filter</b><span>Select rows, highlight chains, run read-only health checks</span></div><div class="hrow-r"><span class="pill ok">Allow</span></div></div>
      <div class="hrow"><div class="hrow-t"><b>Run CPM / Resource Levelling</b><span>Recalculate schedule on dry-run clone or active project</span></div><div class="hrow-r"><span class="pill warn">Ask</span></div></div>
      <div class="hrow"><div class="hrow-t"><b>Mutate activities, links &amp; baselines</b><span>Always preview Rust dry-run diff before Apply</span></div><div class="hrow-r"><span class="pill warn">Ask (Dry-run)</span></div></div>
    </div>
    <div class="hcard new" data-feature="AHR10">
      <div class="hcard-hd"><span>Developers — CLI, MCP &amp; Playbooks Folder</span><span class="newtag">NEW · AHR10</span></div>
      <div class="hrow"><div class="hrow-t"><b>solvarium-cli &amp; MCP stdio/HTTP</b><span class="mono">solvarium-cli 1.3.0 · http://127.0.0.1:33036/mcp</span></div><div class="hrow-r"><button type="button" class="btn" data-feature="AHR10" data-does="Copy MCP JSON configuration to clipboard with plain-HTTP fallback">Copy MCP Config</button></div></div>
      <div class="hrow"><div class="hrow-t"><b>Custom Playbooks Folder</b><span class="mono">${esc(SAMPLE_PROJECT.playbooksFolder)} · Drop .md files here to add /commands</span></div><div class="hrow-r"><button type="button" class="btn" data-feature="AHR10" data-does="Open custom playbooks folder in OS file manager">Open Folder</button></div></div>
    </div>
  </div>
</div>`;

const b1CleanRosterBody = `<div class="hub">
  ${hubNav('models')}
  <div class="hub-main">
    <div class="hub-h">
      <div><h2>Skedy's Team — Full 10 Runnable Specialists</h2><p>Personal Hermes bots purged; every specialist runs in-app on any connected model.</p></div>
      <div class="hrow-r"><span class="pill ok">10 in-app · 0 Hermes-only · 0 personal bots</span></div>
    </div>
    <div class="hcard new" data-feature="AHR02">
      <div class="hcard-hd"><span>Verified Scheduling Roster (models-agents)</span><span class="newtag">NEW · AHR02</span></div>
      <table class="tbl">
        <thead><tr><th>Specialist</th><th>Mention</th><th>Runs</th><th>Domain</th><th>Action</th></tr></thead>
        <tbody>
          ${CLEAN_SPECIALISTS.map((s) => `<tr>
            <td><b>${esc(s.name)}</b></td>
            <td class="mono">@${esc(s.id)}</td>
            <td><span class="pill ok">${esc(s.status)}</span></td>
            <td>${esc(s.domain)}</td>
            <td><button type="button" class="btn gh" data-feature="AHR02" data-does="Insert @${esc(s.id)} mention into Chat composer">Mention</button></td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>
</div>`;

// =========================================================================
// BOARD 2 (S02): Revamped Chat Side Panel (F217 / F8)
// =========================================================================
function ganttLeft(filterLabel, selectedId) {
  return `<div class="p6-gantt">
    <div class="p6-filt"><span>Layout: Standard P6 Layout</span><span class="pill acc" data-feature="AHR13">${esc(filterLabel)}</span></div>
    <table class="p6-gtbl">
      <thead><tr><th>Activity ID</th><th>Activity Name</th><th>Orig Dur</th><th>TF</th><th>Gantt (Q4 2026)</th></tr></thead>
      <tbody>
        <tr class="wbs"><td colspan="5">HLP-204 · Helios Offshore Platform — Phase 2 (1,420 activities)</td></tr>
        <tr><td class="mono">HLP-ENG-110</td><td>Topside Structural Design IFC</td><td>20d</td><td>0d</td><td class="bar-cell"><span class="gbar crit" style="width:68px"></span></td></tr>
        <tr><td class="mono">HLP-FAB-204</td><td>Deck Box Welding &amp; NDT</td><td>35d</td><td>0d</td><td class="bar-cell"><span class="gbar crit" style="width:86px"></span></td></tr>
        <tr class="${selectedId === 'HLP-MS-210' ? 'sel' : ''}"><td class="mono">HLP-MS-210</td><td>Topside Lift Readiness Milestone</td><td>0d</td><td>0d</td><td class="bar-cell"><span class="gbar crit" style="width:10px"></span></td></tr>
        <tr><td class="mono">HLP-INS-310</td><td>Heavy Lift Vessel Mobilisation</td><td>12d</td><td>4d</td><td class="bar-cell"><span class="gbar" style="width:52px"></span></td></tr>
        <tr><td class="mono">HLP-INS-320</td><td>Offshore Topside Lift &amp; Hook-up</td><td>18d</td><td>0d</td><td class="bar-cell"><span class="gbar crit" style="width:74px"></span></td></tr>
        <tr><td class="mono">HLP-COM-405</td><td>Pre-Commissioning &amp; Loop Check</td><td>15d</td><td>6d</td><td class="bar-cell"><span class="gbar" style="width:60px"></span></td></tr>
      </tbody>
    </table>
  </div>`;
}

function chatHeader(mode = 'docked') {
  return `<div class="chat-hd part" data-feature="AHR11">
    <div class="chat-hd-r">
      <span class="mono">Agent</span>
      <select class="sel" style="flex:1" aria-label="Chat provider" data-feature="AHR11" data-does="Switch active chat provider (Ollama, Claude, ChatGPT, Hermes)"><option>Ollama (on this PC) 127.0.0.1</option><option>Claude API</option></select>
      <button type="button" class="btn gh" data-feature="AHR11" data-does="Open F215 AI &amp; Agents Hub options">Options...</button>
      <button type="button" class="btn" data-feature="AHR11" data-does="Start a new chat thread">New Chat</button>
    </div>
    <div class="chat-hd-r">
      <span class="mono">Model</span>
      <select class="sel" style="flex:1" aria-label="Chat model" data-feature="AHR11" data-does="Pick live model from active provider catalog"><option>Qwen4-35B-A3B-4bit</option><option>Qwen4-35B-A3B-UD-Q4_K_XL</option></select>
      <button type="button" class="btn gh" data-feature="AHR11" data-does="Open saved chat session history drawer">History</button>
      <button type="button" class="btn gh" data-feature="AHR11" data-does="Toggle docked side panel vs floating F217 workspace window">${mode === 'docked' ? 'Float' : 'Dock'}</button>
    </div>
  </div>`;
}

function chatComposer(modeVal = 'Ask only', tokens = '18k tokens', showAuto = false) {
  return `<div class="chat-comp part" data-feature="AHR19">
    <div class="chat-ctx">
      <span class="pill ok">Context</span>
      <span class="chat-pill">${esc(SAMPLE_PROJECT.code)} · ${esc(SAMPLE_PROJECT.selectedActivity.id)} selected · Data Date ${esc(SAMPLE_PROJECT.dataDateDisplay)}</span>
      <button type="button" class="btn gh" data-feature="AHR19" data-does="Open quick playbook prompt picker">Prompts</button>
    </div>
    ${showAuto ? `<div class="tool-box new" data-feature="AHR20">
      <div class="tool-row"><span class="mono">/logic-health</span><span class="tool-t">Check open ends, lags, constraints &amp; float</span><span class="pill">Check</span></div>
      <div class="tool-row"><span class="mono">/what-if</span><span class="tool-t">Dry-run one lever at a time on a copy</span><span class="pill">Workflow</span></div>
      <div class="tool-row"><span class="mono">@HLP-MS-210</span><span class="tool-t">Topside Lift Readiness Milestone (0d TF)</span><span class="pill acc">Activity</span></div>
    </div>` : ''}
    <div class="chat-in" data-feature="AHR20" data-does="Type schedule question; / triggers playbooks and @ triggers activities or specialists">Ask about this schedule... (/ for playbooks, @ for activity)</div>
    <div class="chat-ft">
      <select class="sel" aria-label="Chat safety mode" data-feature="AHR17" data-does="Switch between Ask only read-only mode and Edit dry-run mode"><option>${esc(modeVal)}</option><option>${modeVal === 'Ask only' ? 'Edit' : 'Ask only'}</option></select>
      <span class="mono">${esc(tokens)}</span>
      <button type="button" class="btn pri" data-feature="AHR19" data-does="Send prompt and stream tool calls via SSE">Send</button>
    </div>
  </div>`;
}

const b2TimelineBody = `<div class="p6-split">
  ${ganttLeft('Filter: Chat Filter (1 rule)', 'HLP-MS-210')}
  <div class="chat-pane">
    ${chatHeader('docked')}
    <div class="chat-msgs">
      <div class="chat-usr">Check HLP-MS-210 driving chain and prepare a what-if scenario.</div>
      <div class="tool-box new" data-feature="AHR12">
        <div class="tool-row"><span class="tool-k">playbook</span><span class="tool-t">what-if options</span><span class="pill ok">Done · 0.1s</span></div>
        <div class="tool-row"><span class="tool-k">read schedule</span><span class="tool-t">driving predecessors (HLP-MS-210)</span><span class="pill ok">Done · 0.2s</span></div>
        <div class="tool-row"><span class="tool-k">app action</span><span class="tool-t">Applied custom filter "Chat Filter" (1 rule)</span><span class="pill ok">Done · 0.0s</span></div>
      </div>
      <div class="q-card new" data-feature="AHR14">
        <b>What-if scenario setup (ask user)</b>
        <span>Which lever should we test on <button type="button" class="act-link" data-feature="AHR16" data-does="Select and scroll to HLP-FAB-204 in Gantt">HLP-FAB-204</button>?</span>
        <div class="hrow-r">
          <button type="button" class="btn pri" data-feature="AHR14" data-does="Answer structured question with duration crash option">Crash duration -5d</button>
          <button type="button" class="btn" data-feature="AHR14" data-does="Skip structured question card">Skip</button>
        </div>
      </div>
    </div>
    ${chatComposer('Ask only', '18k tokens', true)}
  </div>
</div>`;

const b2TableExcelBody = `<div class="p6-split">
  ${ganttLeft('Filter: Chat Filter (6 rows)', 'HLP-MS-210')}
  <div class="chat-pane">
    ${chatHeader('docked')}
    <div class="chat-msgs">
      <div class="hcard new" data-feature="AHR15">
        <table class="tbl">
          <thead><tr><th>Predecessor</th><th>Type</th><th>Lag</th><th>Total Float</th></tr></thead>
          <tbody>
            <tr><td><button type="button" class="act-link" data-feature="AHR16" data-does="Select HLP-ENG-110 in active schedule">HLP-ENG-110</button></td><td>FS</td><td>0d</td><td>0d</td></tr>
            <tr><td><button type="button" class="act-link" data-feature="AHR16" data-does="Select HLP-FAB-204 in active schedule">HLP-FAB-204</button></td><td>FS</td><td>0d</td><td>0d</td></tr>
            <tr><td><button type="button" class="act-link" data-feature="AHR16" data-does="Select HLP-INS-310 in active schedule">HLP-INS-310</button></td><td>SS</td><td>+2d</td><td>4d</td></tr>
          </tbody>
        </table>
        <div class="hrow"><button type="button" class="btn gh" data-feature="AHR15" data-does="Copy Markdown table as TSV for Excel with plain-HTTP fallback">Copy table for Excel</button><span class="newtag">NEW · AHR15</span></div>
      </div>
      <div class="hrow-r new pad-sm" data-feature="AHR16">
        <button type="button" class="btn gh" data-feature="AHR16" data-does="Copy assistant response text">Copy</button>
        <button type="button" class="btn" data-feature="AHR16" data-does="Select all 3 referenced activities in Gantt and Data table">Select all (3)</button>
        <button type="button" class="btn pri" data-feature="AHR16" data-does="Switch composer to Edit mode and retry requested mutation">Switch to Edit &amp; Retry</button>
      </div>
    </div>
    ${chatComposer('Ask only', '24k tokens', false)}
  </div>
</div>`;

const b2DryRunBody = `<div class="p6-split">
  ${ganttLeft('Filter: None (All 1,420 rows)', 'HLP-FAB-204')}
  <div class="chat-pane">
    ${chatHeader('floating')}
    <div class="chat-msgs">
      <div class="chat-usr">Crash HLP-FAB-204 by 5 days and show the impact on HLP-MS-210.</div>
      <div class="tool-box">
        <div class="tool-row"><span class="tool-k">dry-run edit</span><span class="tool-t">Rust CPM engine clone (solvarium-p6-cpm)</span><span class="pill ok">Done · 0.04s</span></div>
      </div>
      <div class="diff-card part" data-feature="AHR18">
        <div style="display:flex;justify-content:space-between;align-items:center"><b>Dry-Run Schedule Impact Preview</b><span class="parttag">PARTIAL · AHR18</span></div>
        <div><b>Project Finish:</b> 14-Feb-27 → 09-Feb-27 (<b>-5 days gained</b>)</div>
        <div><b>Milestones Moved:</b> <button type="button" class="act-link" data-feature="AHR16" data-does="Select HLP-MS-210">HLP-MS-210</button> (-5d) · <b>Negative Float:</b> 0</div>
        <div class="hrow-r">
          <button type="button" class="btn pri" data-feature="AHR18" data-does="Commit dry-run diff atomically with undo snapshot">Apply</button>
          <button type="button" class="btn bad" data-feature="AHR18" data-does="Discard dry-run changes leaving schedule untouched">Discard</button>
        </div>
      </div>
    </div>
    ${chatComposer('Edit', '26k tokens', false)}
  </div>
</div>`;

// =========================================================================
// BOARD 3 (S03): AI Agents Menu, Connect AI Agents (F173), Check Setup (F216), Skills (F206)
// =========================================================================
const p6MenuStrip = `<div class="p6m-bar">
  <span class="p6m-i">File</span><span class="p6m-i">Edit</span><span class="p6m-i">View</span><span class="p6m-i">Project</span><span class="p6m-i">Enterprise</span><span class="p6m-i">Tools</span>
  <button type="button" class="p6m-i open" data-feature="AHR21" data-does="Open AI Agents top menu in Classic P6 and Modern modes">AI Agents</button>
  <span class="p6m-i">Admin</span><span class="p6m-i">Help</span>
</div>`;

const b3MenuConnectBody = `${p6MenuStrip}
<div class="dlg-stage">
  <div class="p6-dd new" data-feature="AHR21">
    <div class="p6-ddr hov" data-feature="AHR21" data-does="Open F173 Connect AI Agents dialog"><span>Connect AI Agents...</span></div>
    <div class="p6-ddr" data-feature="AHR21" data-does="Open F216 Check Setup connection doctor"><span>Connection Status...</span></div>
    <div class="p6-ddr" data-feature="AHR21" data-does="Toggle Schedule Chat side panel"><span>Chat</span><span class="mono">F8</span></div>
    <div class="p6-ddr" data-feature="AHR22" data-does="Inject selected activity context into Chat composer"><span>Ask Chat about Selection</span></div>
    <div class="p6-ddr" data-feature="AHR21" data-does="Copy MCP JSON setup to clipboard with toast"><span>Copy Setup for Other Agents</span></div>
    <div class="p6-ddsep"></div>
    <div class="p6-ddr" data-feature="AHR21" data-does="Open F206 Skills Playbooks Manager"><span>Skills...</span></div>
    <div class="p6-ddr" data-feature="AHR22" data-does="Open What Can Agents Do capability overview sheet"><span>What Can Agents Do?</span></div>
  </div>
  <div class="dlg part" data-feature="AHR23">
    <div class="dlg-hd"><span>F173 · Connect AI Agents</span><span class="parttag">PARTIAL · AHR23</span></div>
    <div class="dlg-bd">
      <div class="hcard">
        ${EXTERNAL_AGENTS.map((a) => `<div class="hrow">
          <div class="hrow-t"><b>${esc(a.name)}</b><span class="mono">${esc(a.path)}</span></div>
          <div class="hrow-r">
            <span class="pill ${a.tone}">${esc(a.status)}</span>
            ${a.tone ? `<button type="button" class="btn" data-feature="AHR23" data-does="Write or remove Solvarium MCP config for ${esc(a.name)}">${a.tone === 'ok' ? 'Disconnect' : 'Connect'}</button>` : ''}
          </div>
        </div>`).join('')}
      </div>
      <div class="dlg-rail">
        <button type="button" class="btn pri" data-feature="AHR23" data-does="Run live MCP handshake test against selected client">Test Connection</button>
        <button type="button" class="btn" data-feature="AHR23" data-does="Copy MCP JSON config with plain-HTTP fallback">Copy Setup</button>
        <button type="button" class="btn" data-feature="AHR23" data-does="Copy setup instructions prompt for external agent">Copy Setup Prompt</button>
        <button type="button" class="btn gh" data-feature="AHR22" data-does="Show What Can Agents Do overview sheet">About Agents...</button>
      </div>
    </div>
  </div>
</div>`;

const b3DoctorBody = `${p6MenuStrip}
<div class="dlg-stage">
  <div class="dlg new" style="width:940px" data-feature="AHR24">
    <div class="dlg-hd"><span>F216 · Check Setup (Connection Status Doctor)</span><span class="newtag">NEW · AHR24 / AHR25</span></div>
    <div class="doc-bar">
      <b>Done: 9 passed, 1 failed.</b><span class="mono">Probed local models, CLIs, network &amp; proxy in 0.8s</span>
    </div>
    <div class="dlg-bd">
      <div class="hcard">
        <table class="tbl">
          <thead><tr><th>Result</th><th>Area</th><th>Check</th></tr></thead>
          <tbody>
            ${DOCTOR_CHECKS.map((c) => `<tr>
              <td><span class="pill ${c.res === 'Pass' ? 'ok' : 'bad'}">${esc(c.res)}</span></td>
              <td><b>${esc(c.area)}</b></td>
              <td>${esc(c.check)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div class="dlg-rail new" data-feature="AHR25">
        <button type="button" class="btn pri" data-feature="AHR25" data-does="Jump directly to failing provider config in F215 Models">Fix</button>
        <button type="button" class="btn" data-feature="AHR25" data-does="Re-run all Rust diagnostic probes">Check Again</button>
        <button type="button" class="btn" data-feature="AHR25" data-does="Copy diagnostic report table to clipboard">Copy Results</button>
        <button type="button" class="btn gh" data-feature="AHR25" data-does="Abort running diagnostic checks">Stop</button>
      </div>
    </div>
  </div>
</div>`;

const b3SkillsBody = `${p6MenuStrip}
<div class="dlg-stage">
  <div class="dlg part" style="width:960px" data-feature="AHR26">
    <div class="dlg-hd"><span>F206 · Skills (29 Built-in + Custom .md Schedule Playbooks)</span><span class="parttag">PARTIAL · AHR26 / AHR27</span></div>
    <div class="dlg-bd">
      <div style="display:flex;flex-direction:column;gap:8px;min-width:0">
        <div class="hcard">
          <table class="tbl">
            <thead><tr><th>Name</th><th>Description</th><th>Kind</th><th>Source</th></tr></thead>
            <tbody>
              ${BUILTIN_SKILLS.slice(0, 10).map((sk, idx) => `<tr${idx === 0 ? ' class="sel-row"' : ''}>
                <td><b>${esc(sk.name)}</b></td>
                <td>${esc(sk.desc)}</td>
                <td><span class="pill">${esc(sk.kind)}</span></td>
                <td><span class="pill ${sk.source === 'User' ? 'acc' : sk.source === 'Customized' ? 'warn' : ''}">${esc(sk.source)}</span></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div class="hcard sk-prev">
          <div><b>Use when:</b> The user asks whether the schedule is healthy, to check logic, open ends, leads/lags, hard constraints, or negative float.</div>
          <div><b>Request:</b> <span class="mono">Run the logic health check on this schedule.</span></div>
        </div>
      </div>
      <div class="dlg-rail new" data-feature="AHR27">
        <button type="button" class="btn pri" data-feature="AHR27" data-does="Run selected skill directly in Chat panel">Run in Chat</button>
        <button type="button" class="btn" data-feature="AHR27" data-does="Create a new custom .md playbook">New...</button>
        <button type="button" class="btn" data-feature="AHR27" data-does="Edit selected playbook instructions">Edit...</button>
        <button type="button" class="btn" data-feature="AHR27" data-does="Duplicate built-in skill as Customized copy">Duplicate...</button>
        <button type="button" class="btn" data-feature="AHR27" data-does="Copy Request prompt to clipboard">Copy Request</button>
        <button type="button" class="btn gh" data-feature="AHR28" data-does="Open custom .md playbooks folder for /commands hot-registration">Open Folder</button>
      </div>
    </div>
  </div>
</div>`;

const b3StatusBar = `<div class="st-bar new" data-feature="AHR29"><span>Data Date: ${esc(SAMPLE_PROJECT.dataDateDisplay)}</span><span class="sep"></span><span class="mono">Custom playbooks folder: ${esc(SAMPLE_PROJECT.playbooksFolder)} · Drop .md files to add /commands</span><span class="sep"></span><span class="pill ok">MCP setup copied</span></div>`;

// =========================================================================
// BOARD 4 (S04): App Redundancy Revamp & Navigation Cleanup
// =========================================================================
const b4MatrixBody = `<div class="hub">
  ${hubNav('models')}
  <div class="hub-main">
    <div class="hub-h">
      <div><h2>App-Wide Redundancy Revamp &amp; Navigation Cleanup</h2><p>Settings reduced from 14 fragmented pages to 9 clean pages; 0 core scheduling regressions.</p></div>
      <div class="hrow-r"><span class="pill ok" data-feature="AHR36">Core Keep Gate: 100% Protected</span></div>
    </div>
    <div class="hcard new" data-feature="AHR33">
      <div class="hcard-hd"><span>Remove / Merge / Keep Decision Summary</span><span class="newtag">NEW · AHR30–AHR35</span></div>
      <table class="tbl">
        <thead><tr><th>Area</th><th>Action</th><th>Before</th><th>After</th></tr></thead>
        <tbody>
          <tr data-feature="AHR30"><td><b>Orca Coding-Agent Orchestration</b></td><td><span class="pill bad">REMOVE</span></td><td>5 coding-IDE handoff examples, worker depth, npx orca skill</td><td>Removed; Provider Fallback Order moved into F215 Models</td></tr>
          <tr data-feature="AHR31"><td><b>Legacy Quality Bottom Cards</b></td><td><span class="pill bad">REMOVE</span></td><td>Duplicate models-bench / models-solvers / models-readiness cards</td><td>Single clean Quality views + F216 Check Setup Doctor</td></tr>
          <tr data-feature="AHR32"><td><b>Coding-Only SignInAccounts</b></td><td><span class="pill bad">REMOVE</span></td><td>11 niche rows + 4 duplicate CLI rows (Devin, Grok, GLM, 9router)</td><td>7 clean scheduling providers + Custom OpenAI HTTP</td></tr>
          <tr data-feature="AHR33"><td><b>Settings Navigation</b></td><td><span class="pill warn">MERGE</span></td><td>14 fragmented sub-pages across 4 groups</td><td>9 clean pages (5 AI &amp; Agents tabs + 4 Workspace/Account)</td></tr>
          <tr data-feature="AHR34"><td><b>Chat Model Pickers</b></td><td><span class="pill warn">MERGE</span></td><td>5 disconnected default provider/model pickers</td><td>1 shared ProviderModelStore synced to Rust /api/ai/setup</td></tr>
          <tr data-feature="AHR35"><td><b>AgentDrawer FAB vs Chat</b></td><td><span class="pill warn">MERGE</span></td><td>Floating drawer overlapping right-side P6 tools</td><td>Single F8 / F217 Docked or Floating Chat panel</td></tr>
          <tr data-feature="AHR36"><td><b>Core Scheduling &amp; .slv / P6</b></td><td><span class="pill ok">KEEP</span></td><td>CPM, Levelling, MC, EVM, F209–F214, /demo, /docs</td><td>100% untouched &amp; verified by Trust Ladder</td></tr>
        </tbody>
      </table>
    </div>
    <div class="hrow-r">
      <button type="button" class="btn pri" data-feature="AHR30" data-does="Verify Orca coding-agent orchestration removal in Settings">Verify Orch Removal</button>
      <button type="button" class="btn" data-feature="AHR31" data-does="Verify duplicate legacy quality cards removed">Verify Quality Cleanup</button>
      <button type="button" class="btn" data-feature="AHR32" data-does="Verify duplicate provider sign-in rows pruned">Verify Provider Prune</button>
      <button type="button" class="btn" data-feature="AHR34" data-does="Verify unified ProviderModelStore sync">Verify Model Store</button>
      <button type="button" class="btn" data-feature="AHR35" data-does="Verify single F8/F217 Chat panel without double-chat overlap">Verify Chat Unification</button>
      <button type="button" class="btn gh" data-feature="AHR36" data-does="Run Trust Ladder keep-list regression check">Verify Keep Gate</button>
    </div>
  </div>
</div>`;

const b4NavCompareBody = `<div class="hub">
  ${hubNav('models')}
  <div class="hub-main">
    <div class="hub-h">
      <div><h2>Navigation &amp; Deep-Link Preservation</h2><p>Every legacy route (#tab=models, airl.aic.sec) redirects cleanly to its new AI &amp; Agents Hub tab.</p></div>
    </div>
    <div class="grid2">
      <div class="hcard">
        <div class="hcard-hd"><span>Before (14 Settings Pages)</span><span class="pill bad">Fragmented</span></div>
        <div class="hrow"><span>Chat (default + 14 presets + history)</span><span class="mono">→ Merged</span></div>
        <div class="hrow"><span>Agents (Skedy + Coding CLIs + 26-row team)</span><span class="mono">→ Cleaned</span></div>
        <div class="hrow"><span>Skill Lab (separate from F206)</span><span class="mono">→ Inside F206</span></div>
        <div class="hrow"><span>AI Provider Accounts (18+ duplicate rows)</span><span class="mono">→ F215 Models</span></div>
        <div class="hrow"><span>Orchestration (Orca coding workers)</span><span class="mono">→ Removed</span></div>
      </div>
      <div class="hcard new" data-feature="AHR33">
        <div class="hcard-hd"><span>After (5 AI &amp; Agents Tabs + 4 Core)</span><span class="pill ok">Unified</span></div>
        <div class="hrow"><b>1. Models</b><span>Defaults + Local/Cloud/Hermes + 10-specialist Team</span></div>
        <div class="hrow"><b>2. Capabilities &amp; Skills</b><span>29 Playbooks (F206) + MCP + Integrations</span></div>
        <div class="hrow"><b>3. Memory &amp; External Agents</b><span>Chat memory + 1-click external MCP</span></div>
        <div class="hrow"><b>4. Permissions</b><span>Ask / Propose / Edit + Allow/Ask/Deny rules</span></div>
        <div class="hrow"><b>5. Developers / CLI &amp; MCP</b><span>CLI + Check Setup (F216) + Playbooks folder</span></div>
      </div>
    </div>
  </div>
</div>`;

export const BOARDS = [
  {
    code: 'AHR-01',
    file: 'AHR-01-agent-hub.dc.html',
    screen: 'S01',
    eyebrow: 'F215 · UNIFIED AI & AGENTS HUB + SKEDY TEAM CLEANUP',
    title: 'Unified AI & Agents Hub (Models, Capabilities, Memory, Permissions, Developers) & Cleaned Skedy Team',
    waveClass: 'w1',
    waveLabel: 'WAVE A + B',
    extendsText: 'SettingsTab (app/src/views/settings/) & F215 permanent workspace window',
    livesIn: 'app/src/workspace/windows/F215Window.jsx · app/src/agent/roster.js · engine-rs/.../routes/ai.rs',
    beforeImg: 'b-skedy-team.png',
    beforeCaption: 'Settings › Agents before cleanup: 26 rows with 9 leaked personal Hermes bots (Zedd Hermes, Worker 1..5, Grabber Bot, 2nd Brain, Suhu PMT) and false Hermes-only badges on runnable team specialists.',
    defaultStatusHtml: DEFAULT_STATUS,
    notesHtml: `<div class="note"><b>1-Click Local Discovery:</b> Clicking Discover Local Models probes Ollama (:11434) and local OpenAI servers (:8080, :8000, :1234) in Rust without exposing keys.</div>
<div class="note"><b>Strict Roster Isolation:</b> Connecting the local Hermes Gateway NEVER imports ~/.hermes host profiles into Skedy's team.</div>
<div class="note pn"><b>PARTIAL · AHR03 Defaults:</b> Exists: single provider select split across 3 pages. Missing: unified Defaults card with Fast/Light model and offline fallback.</div>`,
    mustShow: [
      '0 personal Hermes bots in Skedy team (zedd, worker-1..5, grabber-bot, 2nd-brain, suhu-pmt purged)',
      '10 focused scheduling specialists all marked In app and runnable through any connected model',
      'Aside/Clausarium-grade Defaults card (Default model, Fast/Light model, Offline fallback) + compact Providers list',
      '5 clean AI & Agents sub-tabs: Models, Capabilities & Skills, Memory & External Agents, Permissions, Developers',
    ],
    motion: [
      ['Tab switch', '140ms ease-out opacity transition'],
      ['Local probe', 'Inline status pulse until Rust /discover-local returns'],
      ['Provider expand', '160ms height reveal with focus retention'],
    ],
    where: [
      ['Rust Backend', 'engine-rs/crates/solvarium-server/src/routes/ai.rs'],
      ['Roster Purge', 'app/src/agent/roster.js + app/scripts/test-agent-roster.mjs'],
      ['Hub Screen', 'app/src/workspace/windows/F215Window.jsx + settings/SettingsTab.jsx'],
    ],
    stories: [
      { id: 'AHR01', prdId: 'AHR-01', status: 'new', summary: 'Purge all 9 personal Hermes bots from roster.js and ban ~/.hermes host scraping.', location: 'app/src/agent/roster.js', does: 'Deletes hardcoded personal bots and enforces clean-room roster.', accept: 'test-agent-roster.mjs asserts 0 personal bot IDs.' },
      { id: 'AHR02', prdId: 'AHR-02', status: 'partial', summary: 'Fix inApp badge bug and curate Skedy team to 10 runnable scheduling specialists.', exists: '13 team + 4 app entries exist in roster.js.', missing: 'aiPages.jsx mislabels team as Hermes only; 3 ownScreen stubs clutter list.', location: 'app/src/agent/roster.js + aiPages.jsx', does: 'Marks all 10 specialists In app and routes through active model.', accept: 'models-agents shows 10 rows, 10 In app pills, 0 Hermes-only pills.' },
      { id: 'AHR03', prdId: 'AHR-03', status: 'partial', summary: 'Unified Defaults card (Default model, Fast/Light model, Offline fallback).', exists: 'Single default provider select split across 3 settings pages.', missing: 'Fast/Light model slot and single source-of-truth Defaults card.', location: 'F215Window.jsx', does: 'Persists defaultModel, fastModel, offlineFallback via PUT /api/ai/setup.', accept: 'Reload preserves both model choices.' },
      { id: 'AHR04', prdId: 'AHR-04', status: 'partial', summary: 'Compact Providers list + + Connect flow with Test, Configure, Disconnect.', exists: 'providers.jsx renders grouped rows.', missing: 'Unified + Connect flow and scannable status/subtitle rows.', location: 'F215Window.jsx + providers.jsx', does: 'Lists connected & available providers with live Test and Disconnect.', accept: 'Keys stay write-only (masked keyHint only).' },
      { id: 'AHR05', prdId: 'AHR-05', status: 'new', summary: '1-click Local Model Discovery in Rust (Ollama + llama-server / oMLX / LM Studio).', location: 'routes/ai.rs', does: 'POST /api/ai/providers/discover-local probes loopback ports and lists live models.', accept: 'Discovers running Ollama or llama-server models in under 1.5s.' },
      { id: 'AHR06', prdId: 'AHR-06', status: 'partial', summary: 'Clean Hermes Gateway + Cloud/CLI providers with scrubbed CLI env.', exists: 'Claude/OpenAI/Gemini/OpenRouter/DeepSeek providers exist.', missing: 'Hermes gateway bridge isolated from roster + strict CLI env scrubbing.', location: 'routes/ai.rs', does: 'Scrubs CLAUDE*, ANTHROPIC_*, KIMI_* before CLI spawns; isolates Hermes.', accept: 'Hermes connects without adding personal bots to Skedy team.' },
      { id: 'AHR07', prdId: 'AHR-07', status: 'new', summary: 'Capabilities & Skills sub-tab unifying Playbooks (F206), MCP tools, and Page Agent.', location: 'F215Window.jsx', does: 'Single summary and quick toggles for all agent capabilities.', accept: 'Links directly to F206 29-skill library and F173 MCP.' },
      { id: 'AHR08', prdId: 'AHR-08', status: 'new', summary: 'Memory & External Agents sub-tab with chunk status, Rebuild, retention, and 1-click MCP.', location: 'F215Window.jsx', does: 'Shows chat memory health and external agent Connect/Disconnect rows.', accept: 'Rebuild updates chunk timestamp; Connect writes MCP entry.' },
      { id: 'AHR09', prdId: 'AHR-09', status: 'new', summary: 'Permissions sub-tab with Ask/Propose/Edit default and Allow/Ask/Deny action rules.', location: 'F215Window.jsx + routes/ai.rs', does: 'Persists execution safety policy via /api/ai/permissions.', accept: 'Default mode is Ask only (read-only).' },
      { id: 'AHR10', prdId: 'AHR-10', status: 'new', summary: 'Developers / CLI & MCP sub-tab with Check Setup launch, MCP config copy, and playbooks folder.', location: 'F215Window.jsx', does: 'Displays CLI version, copyable MCP JSON, and custom playbooks path.', accept: 'Copy MCP Config succeeds on plain HTTP origins.' },
    ],
    states: [
      { id: 'before', label: 'Before', entry: 'Start page → Settings → Agents', data: 'live-capture: b-skedy-team.png' },
      { id: 'after', label: 'After · Models', entry: 'Start page → Settings → AI & Agents → Models (F215)', data: 'sample-agent-hub.js → HUB_PROVIDERS + CLEAN_SPECIALISTS', bodyHtml: b1ModelsBody },
      { id: 'roster', label: 'Clean Team (10)', entry: 'F215 Models → Scroll to Skedy team roster', data: 'sample-agent-hub.js → CLEAN_SPECIALISTS (10)', bodyHtml: b1CleanRosterBody },
      { id: 'capmem', label: 'Capabilities & Memory', entry: 'F215 → Click Capabilities & Skills / Memory tab', data: 'sample-agent-hub.js → EXTERNAL_AGENTS', bodyHtml: b1CapMemBody },
      { id: 'permdev', label: 'Permissions & Dev', entry: 'F215 → Click Permissions / Developers tab', data: 'sample-agent-hub.js → SAMPLE_PROJECT', bodyHtml: b1PermDevBody },
    ],
  },
  {
    code: 'AHR-02',
    file: 'AHR-02-chat-panel.dc.html',
    screen: 'S02',
    eyebrow: 'F217 · REVAMPED SCHEDULE CHAT SIDE PANEL (OPENXER PARITY)',
    title: 'Docked & Floating Schedule Chat Panel — Tool Timeline, Excel Copy, Activity Links & Dry-Run Diff',
    waveClass: 'w3',
    waveLabel: 'WAVE C',
    extendsText: 'AgentTab.jsx & AgentDrawer.jsx → unified F8 docked panel / F217 floating window',
    livesIn: 'app/src/views/AgentTab.jsx · app/src/workspace/windows/F217Window.jsx · engine-rs/.../routes/chat.rs',
    beforeImg: 'b-chat-panel.png',
    beforeCaption: 'Current P6 Gantt workspace before OpenXER-parity Chat revamp: lacks docked two-row Agent/Model header, live tool-call timeline, Copy table for Excel, clickable Activity IDs, and Rust dry-run diff card.',
    defaultStatusHtml: DEFAULT_STATUS,
    notesHtml: `<div class="note"><b>Keyboard &amp; Float:</b> Pressing F8 toggles the docked right Chat panel; clicking Float detaches it into permanent workspace window F217 (r=F217).</div>
<div class="note"><b>Safe by Default:</b> Composer defaults to Ask only; requesting a mutation in Ask mode renders Switch to Edit &amp; Retry, and Edit mode always previews a Rust CPM dry-run diff first.</div>
<div class="note pn"><b>PARTIAL · AHR18 Dry-Run Diff:</b> Exists: JS proposal preview for basic edits. Missing: Rust CPM dry-run finish/milestone delta card with Apply and Discard.</div>`,
    mustShow: [
      'Two-row compact header: Agent, Options..., New Chat | Model, History, Float/Dock',
      'Live tool-call timeline (playbook, read schedule, app action, ask user, dry-run edit) with timings',
      'Markdown tables with Copy table for Excel + clickable Activity ID links + Select all (N) + Switch to Edit & Retry',
      'Context bar, /playbooks and @activity autocomplete, live token counter, and Ask only vs Edit dry-run diff',
    ],
    motion: [
      ['Tool row arrival', '120ms fade-in as SSE tool_start / tool_done arrives'],
      ['Float / Dock', '180ms workspace window detach/re-dock'],
      ['Activity jump', 'Instant row highlight + smooth scroll into view'],
    ],
    where: [
      ['Chat UI', 'app/src/views/AgentTab.jsx + app/src/views/chat/*'],
      ['Floating Window', 'app/src/workspace/features/F217.js + F217Window.jsx'],
      ['Rust SSE & Dry-Run', 'engine-rs/crates/solvarium-server/src/routes/chat.rs'],
    ],
    stories: [
      { id: 'AHR11', prdId: 'AHR-11', status: 'partial', summary: 'Docked & Floatable Chat Side Panel (F8, F217) with Agent/Model/Options/History/Float header.', exists: 'AgentTab and AgentDrawer exist.', missing: 'Two-row OpenXER header, F8 shortcut, and Float/Dock F217 workspace window.', location: 'AgentTab.jsx + F217Window.jsx', does: 'Renders unified docked or floating Chat panel.', accept: 'F8 toggles panel; Float opens F217 window with r=F217.' },
      { id: 'AHR12', prdId: 'AHR-12', status: 'new', summary: 'Live Tool-Call Execution Timeline with kind, target, status, and elapsed seconds.', location: 'app/src/views/chat/ToolTimeline.jsx', does: 'Streams tool_start and tool_done SSE events into collapsible timeline.', accept: 'Shows Done/Failed badge and elapsed s per tool.' },
      { id: 'AHR13', prdId: 'AHR-13', status: 'new', summary: 'Direct Schedule App Actions (apply Chat Filter or highlight rows live in Gantt/Table).', location: 'AgentTab.jsx + GanttTab.jsx', does: 'Applies filter/selection directly on active schedule with clear banner.', accept: 'Filter pill appears on Gantt and filters visible rows.' },
      { id: 'AHR14', prdId: 'AHR-14', status: 'new', summary: 'Interactive Structured Question Card (ask user) inline in Chat with answer & Skip.', location: 'app/src/views/chat/QuestionCard.jsx', does: 'Renders inline multi-option or text prompt for staged playbooks.', accept: 'Clicking an answer or Skip continues the playbook turn.' },
      { id: 'AHR15', prdId: 'AHR-15', status: 'new', summary: 'Markdown tables with Copy table for Excel (TSV + plain-HTTP textarea fallback).', location: 'app/src/views/chat/MarkdownTable.jsx', does: 'Copies tab-separated table rows ready to paste into Excel.', accept: 'Clipboard contains exact TSV on both HTTPS and plain HTTP.' },
      { id: 'AHR16', prdId: 'AHR-16', status: 'new', summary: 'Clickable Activity ID links, Select all (N), and Switch to Edit & Retry footer actions.', location: 'app/src/views/chat/MessageFooter.jsx', does: 'Selects and scrolls to clicked Activity ID or all referenced IDs.', accept: 'Clicking HLP-MS-210 selects row in Gantt; Select all selects all N.' },
      { id: 'AHR17', prdId: 'AHR-17', status: 'new', summary: 'Safe Ask only vs Edit mode selector at bottom-left of composer.', location: 'AgentTab.jsx', does: 'Gates mutation tools in Ask only mode; unlocks dry-run edits in Edit mode.', accept: 'Defaults to Ask only on fresh session.' },
      { id: 'AHR18', prdId: 'AHR-18', status: 'partial', summary: 'Rust-engine Dry-Run Diff card (finish delta, milestones, critical path, Apply/Discard).', exists: 'JS proposal preview exists for basic edits.', missing: 'Rust CPM dry-run diff summary with milestone delta and Apply/Discard.', location: 'routes/chat.rs + DryRunDiffCard.jsx', does: 'Computes exact finish/float impact on cloned schedule before commit.', accept: 'Discard leaves schedule untouched; Apply commits with undo.' },
      { id: 'AHR19', prdId: 'AHR-19', status: 'partial', summary: 'Context-aware composer with Context pill, Prompts picker, live ~Nk tokens, Send/Stop.', exists: 'Basic textarea and send button exist.', missing: 'Context checkbox/pill, live token estimate, and Stop stream button.', location: 'AgentTab.jsx', does: 'Shows active project, selected activity, Data Date, and token count.', accept: 'Selecting a Gantt row updates Context pill immediately.' },
      { id: 'AHR20', prdId: 'AHR-20', status: 'partial', summary: 'Live / Playbooks and @ Activity / Specialist autocomplete in composer.', exists: 'MentionInput supports @agent mentions.', missing: '/ playbook slash-menu and @ activity ID lookup.', location: 'MentionInput.jsx', does: 'Filters 29+ playbooks on / and open activities/specialists on @.', accept: 'Typing /what inserts What-if options playbook.' },
    ],
    states: [
      { id: 'before', label: 'Before', entry: 'Start page → Gantt (P6 Mode)', data: 'live-capture: b-chat-panel.png' },
      { id: 'after', label: 'After · Timeline & Ask', entry: 'P6 Gantt → Press F8 → Ask about HLP-MS-210', data: 'sample-agent-hub.js → SAMPLE_PROJECT', bodyHtml: b2TimelineBody },
      { id: 'tables', label: 'Tables & Activity Links', entry: 'Chat → Run Driving Predecessors check', data: 'sample-agent-hub.js → SAMPLE_PROJECT', bodyHtml: b2TableExcelBody },
      { id: 'dryrun', label: 'Edit Dry-Run Diff', entry: 'Chat → Switch mode to Edit → Request -5d crash', data: 'sample-agent-hub.js → SAMPLE_PROJECT', bodyHtml: b2DryRunBody },
    ],
  },
  {
    code: 'AHR-03',
    file: 'AHR-03-agents-tools.dc.html',
    screen: 'S03',
    eyebrow: 'AI AGENTS MENU · CONNECT AI AGENTS (F173) · CHECK SETUP (F216) · SKILLS (F206)',
    title: 'AI Agents Top Menu, Connect AI Agents Configurator, Check Setup Doctor & 29-Skill Playbooks Manager',
    waveClass: 'w3',
    waveLabel: 'WAVE A + C',
    extendsText: 'P6 menubar (p6mode/menu.js), F173Window.jsx, F206Window.jsx, and new F216Window.jsx',
    livesIn: 'app/src/workspace/p6mode/menu.js · F173Window.jsx · F206Window.jsx · F216Window.jsx',
    beforeImg: 'b-agents-tools.png',
    beforeCaption: 'Current F173 window before revamp: no AI Agents top menu in Classic P6 bar, no live local-client auto-detection, no Check Setup diagnostic doctor, and only 14 basic presets instead of 29 Check/Workflow skills.',
    defaultStatusHtml: b3StatusBar,
    notesHtml: `<div class="note"><b>Classic &amp; Modern Parity:</b> The AI Agents menu sits between Tools and Admin in Classic P6 mode and as a dedicated AI Agents menu button in Modern mode.</div>
<div class="note"><b>Custom .md Hot-Load:</b> Dropping any .md file into Custom Playbooks Folder registers it automatically in F206 (Source: User) and Chat / autocomplete.</div>
<div class="note pn"><b>PARTIAL · AHR23 Connect AI Agents:</b> Exists: static F173 client list. Missing: live Rust detection of installed clients, config paths, and 1-click Connect/Disconnect.</div>
<div class="note pn"><b>PARTIAL · AHR26/27 Skills Manager:</b> Exists: F206 14-preset list. Missing: full 29 Check/Workflow catalog, preview pane, Duplicate, Copy Request, and Run in Chat.</div>`,
    mustShow: [
      'AI Agents top menu with all 7 items: Connect AI Agents, Connection Status, Chat (F8), Ask Chat about Selection, Copy Setup, Skills, What Can Agents Do',
      'F173 Connect AI Agents auto-detecting local tools (Claude Desktop, Codex, Claude Code, Hermes, Cursor, OpenCode) with real paths',
      'F216 Check Setup Doctor with Pass/Fail table, Done: X passed Y failed summary, Fix, Check Again, Copy Results, Stop',
      'F206 Skills Manager with 29 built-in Check & Workflow skills, preview pane, New/Edit/Duplicate/Delete/Run in Chat/Open Folder',
    ],
    motion: [
      ['Menu open', 'Instant desktop-class dropdown (0ms delay)'],
      ['Doctor run', 'Rows populate progressively as each Rust check finishes'],
      ['Skill select', 'Instant detail preview update at bottom of dialog'],
    ],
    where: [
      ['Classic/Modern Menu', 'app/src/workspace/p6mode/menu.js + actions.js + Ribbon.jsx'],
      ['Connect & Skills', 'F173Window.jsx (Connect) + F206Window.jsx (Skills)'],
      ['Doctor Screen', 'app/src/workspace/features/F216.js + F216Window.jsx + routes/ai.rs'],
    ],
    stories: [
      { id: 'AHR21', prdId: 'AHR-21', status: 'new', summary: 'AI Agents top menu in Classic/P6 menubar (between Tools and Admin) and Modern header.', location: 'p6mode/menu.js + Ribbon.jsx', does: 'Exposes all 7 AI Agent commands including F8 Chat shortcut.', accept: 'All 7 menu items open their real target screen or action.' },
      { id: 'AHR22', prdId: 'AHR-22', status: 'new', summary: 'Ask Chat about Selection and What Can Agents Do overview sheet.', location: 'p6mode/actions.js + AgentTab.jsx', does: 'Injects selected activity into Chat and shows 4-category capability sheet.', accept: 'Clicking Ask Chat about Selection focuses composer with activity ID.' },
      { id: 'AHR23', prdId: 'AHR-23', status: 'partial', summary: 'Connect AI Agents (F173) auto-detecting installed local agent tools with 1-click setup.', exists: 'F173 has static client list and manual token creation.', missing: 'Real Rust detection of installed clients, config paths, and 1-click Connect/Disconnect/Test.', location: 'F173Window.jsx + routes/mcp.rs', does: 'Detects Claude Desktop, Codex, Claude Code, Hermes, Cursor, OpenCode.', accept: 'Shows real Connected/Installed/Not installed status without hardcoded paths.' },
      { id: 'AHR24', prdId: 'AHR-24', status: 'new', summary: 'Check Setup / Connection Status Doctor (F216) probing providers, local servers, CLIs, network & proxy.', location: 'F216Window.jsx + routes/ai.rs', does: 'Runs live Rust diagnostic probes and returns Pass/Fail rows.', accept: 'Detects reachable Ollama/llama-server models and CLI presence.' },
      { id: 'AHR25', prdId: 'AHR-25', status: 'new', summary: 'Doctor summary header (X passed, Y failed) and Fix, Check Again, Copy Results, Stop actions.', location: 'F216Window.jsx', does: 'Lets user jump straight to failing provider via Fix or copy results.', accept: 'Fix button opens F215 focused on the failing provider.' },
      { id: 'AHR26', prdId: 'AHR-26', status: 'partial', summary: 'Skills Playbooks Manager (F206) expanded to all 29 built-in skills (19 Check + 10 Workflow).', exists: 'F206 lists 14 presets and basic health report.', missing: 'Full 29-skill catalog with Kind (Check/Workflow) and Source (Built-in/Customized/User) columns.', location: 'F206Window.jsx + routes/skills.rs', does: 'Displays searchable, filterable table of all 29+ scheduling playbooks.', accept: 'All 19 Check and 10 Workflow skills are present and runnable.' },
      { id: 'AHR27', prdId: 'AHR-27', status: 'partial', summary: 'Skill preview pane (Use when / Request) and New, Edit, Duplicate, Delete, Copy Request, Run in Chat.', exists: 'Basic toggle and delete for own skills.', missing: 'Detail preview pane, Duplicate built-in, Copy Request, and Run in Chat.', location: 'F206Window.jsx', does: 'Full CRUD and 1-click execution in Chat.', accept: 'Run in Chat launches playbook directly in Chat panel.' },
      { id: 'AHR28', prdId: 'AHR-28', status: 'new', summary: 'Custom .md Playbooks folder hot-registration as /commands (Source: User).', location: 'routes/skills.rs + F206Window.jsx', does: 'Reads .md files from playbooksDir safely (no path traversal) and registers /commands.', accept: 'New .md file appears in F206 and Chat / menu without rebuild.' },
      { id: 'AHR29', prdId: 'AHR-29', status: 'new', summary: 'Workspace status bar integration showing custom playbooks folder and MCP copy confirmation.', location: 'ShellChrome.jsx / ws-status', does: 'Displays non-intrusive status confirmation when copying MCP setup.', accept: 'Copy Setup shows MCP setup copied in status bar.' },
    ],
    states: [
      { id: 'before', label: 'Before', entry: 'Start page → Open F173 Agents and MCP', data: 'live-capture: b-agents-tools.png' },
      { id: 'after', label: 'Menu + Connect (F173)', entry: 'P6 Menubar → Click AI Agents → Connect AI Agents...', data: 'sample-agent-hub.js → EXTERNAL_AGENTS', bodyHtml: b3MenuConnectBody },
      { id: 'doctor', label: 'Check Setup (F216)', entry: 'AI Agents → Connection Status...', data: 'sample-agent-hub.js → DOCTOR_CHECKS', bodyHtml: b3DoctorBody },
      { id: 'skills', label: 'Skills Manager (F206)', entry: 'AI Agents → Skills...', data: 'sample-agent-hub.js → BUILTIN_SKILLS', bodyHtml: b3SkillsBody },
    ],
  },
  {
    code: 'AHR-04',
    file: 'AHR-04-redundancy-revamp.dc.html',
    screen: 'S04',
    eyebrow: 'APP-WIDE REDUNDANCY REVAMP & NAVIGATION CLEANUP',
    title: 'App-Wide Redundancy Audit — Removing Bloat & Unifying Settings, Pickers & Chat (0 Core Regressions)',
    waveClass: 'w2',
    waveLabel: 'WAVE B + C',
    extendsText: 'SettingsTab.jsx, model.js, aiPages.jsx, accountsPage.jsx, AgentDrawer.jsx',
    livesIn: 'app/src/views/settings/* · app/src/views/AgentDrawer.jsx · docs/specs/agent-hub-revamp.md',
    beforeImg: 'b-settings-hub.png',
    beforeCaption: 'Current Settings page before revamp: 14 fragmented nav items, Orca coding-agent orchestration page, duplicate legacy Quality bottom cards, and 18+ duplicated/coding-only provider sign-in rows.',
    defaultStatusHtml: DEFAULT_STATUS,
    notesHtml: `<div class="note"><b>Disciplined Cleanup:</b> Only genuine duplicates, coding-IDE bloat, and leaked personal bots are removed. Zero core scheduling, .slv, P6, or benchmark features are touched.</div>
<div class="note"><b>Deep-Link Safe:</b> Existing #tab=models and LEGACY_SECTION links redirect cleanly to F215 Models without breaking bookmarks or tests.</div>`,
    mustShow: [
      'Explicit REMOVE / MERGE / KEEP matrix showing every pruned surface and its exact replacement',
      'Settings navigation reduced cleanly from 14 fragmented pages to 9 coherent pages',
      'Orca coding-agent orchestration, duplicate legacy Quality cards, and coding-only SignInAccounts pruned',
      'Keep-list protection gate guaranteeing 0 regressions on CPM, .slv, P6 chrome, F212–F214, /demo, and /docs',
    ],
    motion: [
      ['Redirect', 'Instant synchronous state resolution on #tab=models'],
      ['Search highlight', '140ms highlight pulse on matched settings row'],
    ],
    where: [
      ['Settings Cleanup', 'app/src/views/settings/model.js + aiPages.jsx + accountsPage.jsx'],
      ['Chat Unification', 'app/src/views/AgentDrawer.jsx + ModelChooser.jsx + ModelPicker.jsx'],
      ['Spec Matrix', 'docs/specs/agent-hub-revamp.md (Section 2)'],
    ],
    stories: [
      { id: 'AHR30', prdId: 'AHR-30', status: 'new', summary: 'Remove Orca coding-agent orchestration bloat; move Provider Fallback Order into F215 Models.', location: 'app/src/views/settings/aiPages.jsx', does: 'Deletes coding-IDE handoff cards, worker depth, and npx orca skill banner.', accept: 'Zero coding-IDE orchestration copy remains; fallback order works in Models.' },
      { id: 'AHR31', prdId: 'AHR-31', status: 'new', summary: 'Remove duplicate legacy bottom cards on Benchmark, Solvers, and Readiness pages.', location: 'app/src/views/settings/aiPages.jsx', does: 'Removes stacked models-bench, models-solvers, and models-readiness duplicates.', accept: 'Each Quality page renders one clean panel; Readiness routes to F216.' },
      { id: 'AHR32', prdId: 'AHR-32', status: 'new', summary: 'Prune duplicate & coding-only SignInAccounts rows (Devin, Grok, GLM, Minimax, 9router, etc.).', location: 'accountsPage.jsx + model.js', does: 'Keeps clean scheduling providers + Custom OpenAI HTTP endpoint.', accept: 'No provider appears twice; zero coding-only clutter.' },
      { id: 'AHR33', prdId: 'AHR-33', status: 'new', summary: 'Consolidate Settings left nav from 14 to 9 clean pages with LEGACY_SECTION redirects.', location: 'SettingsTab.jsx + model.js', does: 'Groups AI & Agents into 5 Aside-style tabs plus 4 core workspace/account pages.', accept: '#tab=models opens F215 Models; Ctrl+F search indexes all 9 pages.' },
      { id: 'AHR34', prdId: 'AHR-34', status: 'new', summary: 'Unify fragmented chat model pickers onto single ProviderModelStore.', location: 'app/src/views/chat/ModelChooser.jsx + ModelPicker.jsx', does: 'Syncs Settings Defaults and Chat header pickers through one store.', accept: 'Changing model in Chat updates Settings Defaults and vice versa.' },
      { id: 'AHR35', prdId: 'AHR-35', status: 'new', summary: 'Unify AgentDrawer FAB with right-side Chat panel (F8) for zero double-chat overlap.', location: 'app/src/views/AgentDrawer.jsx', does: 'Routes FAB toggle to unified docked/floating F217 Chat panel.', accept: 'Never renders two simultaneous chat drawers in Classic or Modern mode.' },
      { id: 'AHR36', prdId: 'AHR-36', status: 'built', summary: 'Keep-list protection gate: 0 regressions on CPM, .slv, P6 chrome, F212–F214, F204–F205, /demo.', location: 'app/scripts/ + engine-rs/', does: 'Runs full Trust Ladder and fid-lock checks before merge.', accept: 'test:rules, typecheck, test:cpm-props, test:engine, test:fid-lock all pass.' },
    ],
    states: [
      { id: 'before', label: 'Before', entry: 'Start page → Settings (14 fragmented pages)', data: 'live-capture: b-settings-hub.png' },
      { id: 'after', label: 'After · Cleanup Matrix', entry: 'Settings → Revamped 9-page AI & Agents Hub', data: 'docs/specs/agent-hub-revamp.md → Section 2', bodyHtml: b4MatrixBody },
      { id: 'navmap', label: '14 → 9 Nav Map', entry: 'Settings → Compare Before vs After left nav', data: 'app/src/views/settings/model.js', bodyHtml: b4NavCompareBody },
    ],
  },
];
