export interface ServerCaps {
  standalone: boolean;
  authEnabled: boolean;
  localCli: boolean;
}

let cachedCaps: ServerCaps | null = null;
let inflightCaps: Promise<ServerCaps> | null = null;

export async function getServerCaps(fetchImpl: typeof globalThis.fetch = globalThis.fetch): Promise<ServerCaps> {
  if (typeof window === 'undefined' || typeof fetchImpl !== 'function') {
    return { standalone: false, authEnabled: true, localCli: true };
  }
  if (fetchImpl !== globalThis.fetch) {
    return { standalone: false, authEnabled: true, localCli: true };
  }
  if (cachedCaps) return cachedCaps;
  if (!inflightCaps) {
    inflightCaps = fetchImpl('/healthz', { credentials: 'same-origin' })
      .then(async (r): Promise<ServerCaps> => {
        if (!r.ok) return { standalone: false, authEnabled: true, localCli: true };
        const data = await r.json().catch(() => null);
        const standalone = !!(data && (data.authEnabled === false || data.mode === 'standalone'));
        const localCli = data && typeof data.localCli === 'boolean' ? data.localCli : !standalone;
        return { standalone, authEnabled: !standalone, localCli };
      })
      .catch((): ServerCaps => ({ standalone: false, authEnabled: true, localCli: true }))
      .then((caps) => { cachedCaps = caps; return caps; })
      .finally(() => { inflightCaps = null; });
  }
  return inflightCaps;
}

export async function isStandaloneServer(fetchImpl: typeof globalThis.fetch = globalThis.fetch): Promise<boolean> {
  const caps = await getServerCaps(fetchImpl);
  return caps.standalone;
}
