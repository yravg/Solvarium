// PLG-052 / PRD 7 "Agent help": the chat agent searches the community, read only, so a planner sees an existing answer before posting.
// It reads the posts the Community client already serves (the server, else the cached or seeded copy) and never posts, reacts or follows.
// Only a message that names the community reaches it (COMMUNITY_ASK, tested in state/agentChat.js before this module loads).
//   communityQuery(message)                      -> the search text, or null when the message does not ask the community
//   agentCommunityTurn(message, { client })      -> agent reply | null
import { searchPosts } from './model.js';

const COMMUNITY_ASK = /\b(community|forum|komunitas)\b/i;
const FILLER = /\b(search|find|look|up|in|on|at|the|a|an|community|forum|komunitas|for|about|has|have|anyone|anybody|asked|ask|already|is|there|please|cari|di|tentang|apakah|ada|yang|sudah|bertanya|tolong)\b/gi;

export function communityQuery(message) {
  const m = String(message || '');
  if (!COMMUNITY_ASK.test(m)) return null;
  return m.replace(/[^\p{L}\p{N}\s+-]/gu, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim() || null;
}

export async function agentCommunityTurn(message, { client = null } = {}) {
  const q = communityQuery(message);
  if (!q) return null;
  const c = client || (await import('./client.js')).getClient();
  if (c.mode() === 'unknown') await c.connect();
  const hits = searchPosts(await c.all(), q, 3), from = c.mode() === 'server' ? 'the community' : 'the offline copy of the community';
  const base = { role: 'agent', chips: [], mode: 'community' };
  if (!hits.length) return { ...base, text: `Nothing in ${from} matches "${q}" yet. You can ask it there (Community).` };
  const line = (p, i) => `${i + 1}. **${p.title}**${p.status ? ' · ' + p.status.replace(/_/g, ' ') : ''}${p.answerId ? ' · answered' : ''} · ${p.replies || 0} replies`;
  return { ...base, text: `From ${from} (read only, nothing was posted):\n${hits.map(line).join('\n')}\nOpen Community to read a thread before you post.` };
}
