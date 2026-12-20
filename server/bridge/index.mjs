// The Solvarium bridge: every solv.* tool in one registry (core.mjs). The CLI, the stdio MCP server and the HTTP server all start here.
import { createBridge } from './core.mjs';
import { projectTools, scheduleTools, changeTools, miscTools } from './tools.mjs';
import { scenarioTools } from './scenarios.mjs';
import { extensionTools } from './extensions.mjs';
import { cpaTools } from './cpa.mjs';
import { dashTools } from './dash.mjs';
import { schedgenTools } from './schedgen.mjs';
import { planTools } from './plan.mjs';
import { catalogTools } from './catalog.mjs';
import { p6CrudTools } from './p6CrudTools.mjs';
import { changesApplyTools } from './changesApply.mjs';
import { playbookTools } from './playbooks.mjs';
import { valueTools } from './value.mjs';

export const TOOLS = [...projectTools, ...scheduleTools, ...changeTools, ...p6CrudTools, ...changesApplyTools, ...playbookTools, ...valueTools, ...scenarioTools, ...extensionTools, ...cpaTools, ...dashTools, ...schedgenTools, ...planTools, ...catalogTools, ...miscTools];
export const solvBridge = (opts = {}) => createBridge(TOOLS, opts);
/** The caller context from the environment: writes only with SOLV_BRIDGE_WRITE=1 (no solv.* tool writes outside the workspace yet). */
export const localCtx = (env = process.env) => ({ write: env.SOLV_BRIDGE_WRITE === '1', remote: false });
