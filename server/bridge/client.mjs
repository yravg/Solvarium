// Solvarium MCP client for yravg apps (BRG-17): zero dependencies, any runtime with fetch (Node 18+, Deno, Workers, browsers behind a proxy).
//   const solv = createSolvClient({ url: 'https://solv.example/mcp', token: process.env.SOLV_TOKEN });
//   const { cpm, levelled, tasks } = await solv.plan({ start: '2027-01-04', tasks: [...], resources: [...] });
//   await solv.call('solv.schedule.health', { project });           // any tool by name; solv.tools() lists what this token may use
// A tool error throws SolvError { code (the bridge error code: invalid_input, forbidden, not_found, quota_exceeded ...), status, requestId }.
// Retries: 429 (after retry-after) and 502 / 503 / 504 or a network error, with exponential backoff; a tools/call that reached the server and
// failed is never repeated. Each request carries an x-request-id the server echoes and logs, for support across apps.
export class SolvError extends Error {
  constructor(code, message, { status = null, requestId = null } = {}) { super(message); this.name = 'SolvError'; this.code = code; this.status = status; this.requestId = requestId; }
}
const PROTOCOL = '2025-06-18';
const rid = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');

export function createSolvClient({ url, token, fetch: f = globalThis.fetch, retries = 3, backoffMs = 250, timeoutMs = 120000, clientName = 'yravg-app' } = {}) {
  if (!url) throw new SolvError('invalid_input', 'createSolvClient needs { url }');
  let seq = 0, info = null;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function rpc(method, params) {
    const id = ++seq, requestId = rid();
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await f(url, { method: 'POST', signal: AbortSignal.timeout(timeoutMs), headers: { 'content-type': 'application/json', accept: 'application/json', 'x-request-id': requestId, 'mcp-protocol-version': PROTOCOL, ...(token ? { authorization: 'Bearer ' + token } : {}) },
          body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) });
      } catch (e) {
        if (attempt < retries) { await wait(backoffMs * 2 ** attempt); continue; }
        throw new SolvError('unavailable', 'Solvarium is not reachable: ' + ((e && e.message) || e), { requestId });
      }
      if ((res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) && attempt < retries) {
        const after = Number(res.headers.get('retry-after')); await wait(Number.isFinite(after) && after >= 0 ? after * 1000 : backoffMs * 2 ** attempt); continue;
      }
      const rq = res.headers.get('x-request-id') || requestId;
      let body = null; try { body = await res.json(); } catch { /* an empty or non-JSON body */ }
      if (res.status === 401) throw new SolvError('unauthorized', (body && body.error && body.error.message) || 'the token was refused', { status: 401, requestId: rq });
      if (res.status === 429) throw new SolvError('rate_limited', 'rate limited', { status: 429, requestId: rq });
      if (!res.ok || !body) throw new SolvError('unavailable', 'HTTP ' + res.status + ((body && body.error && ': ' + (body.error.message || body.error)) || ''), { status: res.status, requestId: rq });
      if (body.error) throw new SolvError('rpc_error', body.error.message, { status: res.status, requestId: rq });
      return { result: body.result, requestId: rq };
    }
  }
  const api = {
    /** initialize handshake; returns { protocolVersion, serverInfo, capabilities, instructions }. */
    async connect() {
      if (!info) info = (await rpc('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: clientName, version: '1.0.0' } })).result;
      return info;
    },
    async tools() { await api.connect(); return (await rpc('tools/list', {})).result.tools; },
    /** Run one solv.* tool; returns its structured answer or throws SolvError. */
    async call(name, args = {}) {
      await api.connect();
      const { result, requestId } = await rpc('tools/call', { name, arguments: args });
      const text = (result.content && result.content[0] && result.content[0].text) || '';
      if (result.isError) { const m = /^([a-z_]+): ([\s\S]*)$/.exec(text); throw new SolvError(m ? m[1] : 'unavailable', m ? m[2] : text, { status: 200, requestId }); }
      if (result.structuredContent !== undefined) return result.structuredContent;
      try { return JSON.parse(text); } catch { return text; }
    },
    plan: (plan, options) => api.call('solv.plan.solve', options ? { plan, options } : { plan }),
    stage: plan => api.call('solv.plan.stage', { plan }),
  };
  return api;
}
