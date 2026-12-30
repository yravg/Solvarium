import data from './intents.json' with { type: 'json' };

export type EditKind = (typeof EDIT_KINDS)[number];
export const EDIT_KINDS = data.EDIT_KINDS as readonly string[];
export const CLARIFY_KIND = data.CLARIFY_KIND as string;
export type GenerativeKind = (typeof GENERATIVE_KINDS)[number];
export const GENERATIVE_KINDS = data.GENERATIVE_KINDS as readonly string[];
export const GENERATIVE_FIELDS = data.GENERATIVE_FIELDS as Record<string, readonly string[]>;
export type DashToolName = (typeof DASH_TOOLS)[number];
export const DASH_TOOLS = data.DASH_TOOLS as readonly string[];
export const DASH_REFUSE = data.DASH_REFUSE as string;
