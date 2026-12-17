let cachedCaps = null;
let inflightCaps = null;

export async function getServerCaps(fetchImpl = globalThis.fetch) {
  if (typeof window === 'undefined' || typeof fetchImpl !== 'function') {
    return { standalone: false, authEnabled: true, localCli: true };
  }
  if (fetchImpl !== globalThis.fetch) {
    return { standalone: false, authEnabled: true, localCli: true };
  }
  if (cachedCaps) return cachedCaps;
  if (!inflightCaps) {
    inflightCaps = fetchImpl('/healthz', { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) return { standalone: false, authEnabled: true, localCli: true };
        const data = await r.json().catch(() => null);
        const standalone = !!(data && (data.authEnabled === false || data.mode === 'standalone'));
        const localCli = data && typeof data.localCli === 'boolean' ? data.localCli : !standalone;
        return { standalone, authEnabled: !standalone, localCli };
      })
      .catch(() => ({ standalone: false, authEnabled: true, localCli: true }))
      .then((caps) => { cachedCaps = caps; return caps; })
      .finally(() => { inflightCaps = null; });
  }
  return inflightCaps;
}

export async function isStandaloneServer(fetchImpl = globalThis.fetch) {
  const caps = await getServerCaps(fetchImpl);
  return caps.standalone;
}
