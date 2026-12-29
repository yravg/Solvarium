// PLG-052 / PRD 7 "Agent help": the chat agent searches the community, read only, so a planner sees an existing answer before posting.
import { searchPosts } from './model.ts';

export interface CommunityPostSummary {
  title: string;
  status?: string;
  answerId?: string | number | null;
  replies?: number;
}

export interface CommunitySearchClient {
  mode: () => string;
  connect: () => Promise<unknown>;
  all: () => Promise<CommunityPostSummary[]>;
}

export interface AgentCommunityReply {
  role: 'agent';
  chips: unknown[];
  mode: 'community';
  text: string;
}

const COMMUNITY_ASK = /\b(community|forum|komunitas)\b/i;
const FILLER = /\b(search|find|look|up|in|on|at|the|a|an|community|forum|komunitas|for|about|has|have|anyone|anybody|asked|ask|already|is|there|please|cari|di|tentang|apakah|ada|yang|sudah|bertanya|tolong)\b/gi;

export function communityQuery(message: unknown): string | null {
  const m = String(message || '');
  if (!COMMUNITY_ASK.test(m)) return null;
  return m.replace(/[^\p{L}\p{N}\s+-]/gu, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim() || null;
}

export async function agentCommunityTurn(
  message: unknown,
  { client = null }: { client?: CommunitySearchClient | null } = {},
): Promise<AgentCommunityReply | null> {
  const q = communityQuery(message);
  if (!q) return null;
  const c: CommunitySearchClient = client || (await import('./client.ts')).getClient();
  if (c.mode() === 'unknown') await c.connect();
  const hits: CommunityPostSummary[] = searchPosts(await c.all(), q, 3);
  const from = c.mode() === 'server' ? 'the community' : 'the offline copy of the community';
  const base = { role: 'agent' as const, chips: [] as unknown[], mode: 'community' as const };
  if (!hits.length) return { ...base, text: `Nothing in ${from} matches "${q}" yet. You can ask it there (Community).` };
  const line = (p: CommunityPostSummary, i: number) => `${i + 1}. **${p.title}**${p.status ? ' · ' + p.status.replace(/_/g, ' ') : ''}${p.answerId ? ' · answered' : ''} · ${p.replies || 0} replies`;
  return { ...base, text: `From ${from} (read only, nothing was posted):\n${hits.map(line).join('\n')}\nOpen Community to read a thread before you post.` };
}
