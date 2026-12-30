// Every wired P6 Mode menu action, one file per P6 menu so waves M2-M5 do not overlap.
import File from './actionsFile.ts';
import Edit from './actionsEdit.ts';
import View from './actionsView.ts';
import Project from './actionsProject.ts';
import Enterprise from './actionsEnterprise.ts';
import Tools from './actionsTools.ts';
import Admin from './actionsAdmin.ts';
import Help from './actionsHelp.ts';
import { ACTIONS_AI_AGENTS } from './actionsAiAgents.ts';

export type P6MenuAction = (app: any) => unknown;

export const ACTIONS: Record<string, P6MenuAction> = {
  ...File,
  ...Edit,
  ...View,
  ...Project,
  ...Enterprise,
  ...Tools,
  ...ACTIONS_AI_AGENTS,
  ...Admin,
  ...Help,
};
