// Every wired P6 Mode menu action, one file per P6 menu so waves M2-M5 do not overlap.
import File from './actionsFile.js';
import Edit from './actionsEdit.js';
import View from './actionsView.js';
import Project from './actionsProject.js';
import Enterprise from './actionsEnterprise.js';
import Tools from './actionsTools.js';
import Admin from './actionsAdmin.js';
import Help from './actionsHelp.js';
import { ACTIONS_AI_AGENTS } from './actionsAiAgents.js';

export const ACTIONS = { ...File, ...Edit, ...View, ...Project, ...Enterprise, ...Tools, ...ACTIONS_AI_AGENTS, ...Admin, ...Help };
