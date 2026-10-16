// Transport of distribution and consolidation files (Spider help: Project Group work, Subproject distribution / consolidation; Inbox / Outbox of a user).
// One small interface, so the Distribution tab does not care where the files go:  { kind, put(name, text), list(), get(name) }  (all async).
//   memoryBox()            a practice mailbox in memory (tests, training, the "Practice mailbox" transport); lost on reload
//   folderBox(out, inn)    two folders opened with the browser's folder access (File System Access directory handles): files are written to `out`, read from `inn`
//   remoteBox(kind, send)  FTP / SFTP through the server: it can only SEND (server/transport.mjs has no listing or download route), so list() and get() answer NotConnected
//   handBox(download)      files by hand: put downloads the file, nothing can be read back
// NotConnected is a clear, user-visible state ("not connected in this build"), never a silent empty list. Real FTP / SFTP receiving is an owner decision.
export const PACKAGE_FILE = /\.schedmate\.json$/i;
export class NotConnected extends Error {
  constructor(kind, op) { super(kind.toUpperCase() + ' cannot ' + op + ' in this build: it is not connected for receiving.'); this.name = 'NotConnected'; this.code = 'notConnected'; this.kind = kind; }
}
const noFolder = (which) => Object.assign(new Error('No ' + which + ' folder is chosen.'), { code: 'noFolder' });
const need = (name) => { if (typeof name !== 'string' || !name || /[\\/]|^\.\.?$/.test(name)) throw Object.assign(new Error('Not a file name: ' + name), { code: 'badName' }); return name; };

export function memoryBox(files = new Map()) {
  return {
    kind: 'mock', files,
    put: async (name, text) => { files.set(need(name), String(text)); },
    list: async () => [...files.keys()],
    get: async (name) => { if (!files.has(name)) throw Object.assign(new Error('No file ' + name), { code: 'missing' }); return files.get(name); },
  };
}
export function folderBox(out, inn) {
  return {
    kind: 'folder',
    put: async (name, text) => { if (!out) throw noFolder('Outbox'); const w = await (await out.getFileHandle(need(name), { create: true })).createWritable(); await w.write(text); await w.close(); },
    list: async () => { if (!inn) throw noFolder('Inbox'); const names = []; for await (const h of inn.values()) if (h.kind === 'file') names.push(h.name); return names; },
    get: async (name) => { if (!inn) throw noFolder('Inbox'); return (await (await inn.getFileHandle(need(name))).getFile()).text(); },
  };
}
export const remoteBox = (kind, send) => ({ kind, put: async (name, text) => { await send(need(name), text); }, list: async () => { throw new NotConnected(kind, 'list the Inbox'); }, get: async () => { throw new NotConnected(kind, 'download'); } });
export const handBox = (download) => ({ kind: 'hand', put: async (name, text) => { download(need(name), text); }, list: async () => [], get: async () => { throw Object.assign(new Error('Files by hand: add the returned files yourself.'), { code: 'hand' }); } });
/** the package files waiting in a box -> [{ name, size, text() }] in the shape the Receive step already reads */
export async function inboxFiles(box) {
  const names = (await box.list()).filter(n => PACKAGE_FILE.test(n)).sort();
  return Promise.all(names.map(async (name) => { const text = await box.get(name); return { name, size: new TextEncoder().encode(text).length, text: async () => text }; }));
}
