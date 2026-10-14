// File-transfer connectors on the server — the counterpart of Spider Project's toftp.exe / tosftp.exe.
//
//   POST /api/orgs/:org/transport/ftp    { host, port?, user, password, remotePath, fileName, bytes (base64), mode? ('passive' default | 'active') }
//   POST /api/orgs/:org/transport/sftp  { host, port?, user, password?, privateKey? (base64), hostKeySha256?, remotePath, fileName, bytes (base64) }
//   GET  /api/orgs/:org/transport/status -> { ftp: bool, sftp: bool }
// I-05 additions (a request without them behaves as before): `testOnly: true` signs in and opens remotePath, sends nothing (no fileName / bytes needed, -> { ok, tested });
// SFTP `probe: true` connects and answers { ok, hostKeySha256 } WITHOUT sending any credential (the page shows it and pins it on first use); an SFTP reply carries the
// host key fingerprint it saw as hostKeySha256 (hex).
//
// The connectors are optional: SFTP needs the ssh2 package (an optional import, the server starts without it); FTP is a minimal client on node:net.
// The app's measure.js CHANNELS point at /api/orgs/:org/transport/status.
//
// Safety, because the caller supplies the host and the credentials:
//   - a session is required and the member must be an owner or editor (a viewer or approver gets 403, a stranger 404)
//   - host: a name or an IP literal, resolved here; loopback, private, link-local and unspecified addresses are refused (no way into the server's own
//     network) unless SCHEDMATE_TRANSPORT_ALLOW_PRIVATE=1; the connection goes to the address that was checked, never to a second lookup
//   - user, password, remotePath and fileName carry no CR / LF / NUL (FTP is a line protocol: a newline would be a second command); remotePath has no ".."
//     segment and fileName is a plain file name; port 1-65535; the payload is at most MAX_BYTES
//   - the data connection of FTP goes to the control host, not to the address the server announces in its PASV reply (FTP bounce)
//   - the password is only written to the socket: it is in no log line, no error text and no reply
// ponytail: plain FTP sends the password in clear text on the wire (the protocol); prefer SFTP. SFTP checks the host key only when hostKeySha256 is given.
import { connect, isIP, createServer as netServer } from 'node:net';
import { lookup } from 'node:dns/promises';
import { HttpError } from './auth.mjs';

let _ssh2 = null;
try { _ssh2 = (await import('ssh2')).default; } catch { _ssh2 = null; }

const hasSftp = () => _ssh2 != null;
export const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 30000;

/** The status the app's CHANNELS check: which connectors are available on this server. */
export function transportStatus() {
  return { ftp: true, sftp: hasSftp() };
}

// ---- input checks
const NO_CTRL = /^[^\u0000-\u001f\u007f]*$/;
const text = (v, name, { max = 256, required = false } = {}) => {
  if (v == null || v === '') { if (required) throw new HttpError(400, name + ' is required.'); return ''; }
  if (typeof v !== 'string' || v.length > max || !NO_CTRL.test(v)) throw new HttpError(400, name + ' is not valid.');
  return v;
};
const portOf = (v, dflt) => {
  if (v == null || v === '') return dflt;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new HttpError(400, 'port must be 1-65535.');
  return n;
};
const remoteDir = (v) => {
  const p = text(v || '/', 'remotePath', { max: 512 });
  if (p.includes('\\') || p.split('/').includes('..')) throw new HttpError(400, 'remotePath is not valid.');
  return p;
};
const fileNameOf = (v) => {
  const f = text(v, 'fileName', { max: 128, required: true });
  if (!/^[\w.() +-]+$/.test(f) || f === '.' || f.includes('..')) throw new HttpError(400, 'fileName must be a plain file name.');
  return f;
};
const dataOf = (v) => {
  if (typeof v !== 'string' || !v) throw new HttpError(400, 'bytes (base64) is required.');
  if (v.length > Math.ceil(MAX_BYTES * 4 / 3) + 4) throw new HttpError(413, 'At most ' + MAX_BYTES + ' bytes.');
  if (!/^[A-Za-z0-9+/\s]*={0,2}\s*$/.test(v)) throw new HttpError(400, 'bytes must be base64.');
  const d = Buffer.from(v, 'base64');
  if (!d.length) throw new HttpError(400, 'bytes (base64) is required.');
  if (d.length > MAX_BYTES) throw new HttpError(413, 'At most ' + MAX_BYTES + ' bytes.');
  return d;
};

/** true for an address the server must not be sent to: loopback, private, link-local, unspecified, CGNAT, multicast, unique-local IPv6 */
export function isLocalAddress(ip) {
  const v4 = (s) => {
    const [a, b] = s.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  };
  if (isIP(ip) === 4) return v4(ip);
  const s = String(ip).toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (mapped) return v4(mapped[1]);
  return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || /^ff/.test(s);
}

/** the host string is a name or an IP literal; returns the one address to connect to, after the local-address check */
export async function safeAddress(host, allowPrivate) {
  const h = text(host, 'host', { max: 253, required: true });
  if (!isIP(h) && !/^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(h)) throw new HttpError(400, 'host is not valid.');
  let addrs;
  try { addrs = isIP(h) ? [{ address: h }] : await lookup(h, { all: true }); } catch { throw new HttpError(502, 'host could not be resolved.'); }
  if (!addrs.length) throw new HttpError(502, 'host could not be resolved.');
  if (!allowPrivate && addrs.some(a => isLocalAddress(a.address))) throw new HttpError(400, 'host is not allowed (local or private address).');
  return addrs[0].address;
}

/**
 * Upload bytes to an FTP server (minimal client on node:net). Returns { ok: true, fileName }.
 * opts: { host, port?, user?, password?, remotePath?, fileName, bytes } ; allowPrivate lets a loopback / private host through.
 */
export async function ftpUpload(opts, { allowPrivate = false } = {}) {
  const o = opts || {}, test = o.testOnly === true;
  const user = text(o.user, 'user') || 'anonymous', password = text(o.password, 'password'), remotePath = remoteDir(o.remotePath);
  const mode = o.mode == null || o.mode === '' ? 'passive' : o.mode;
  if (mode !== 'passive' && mode !== 'active') throw new HttpError(400, 'mode must be passive or active.');
  const fileName = test ? '' : fileNameOf(o.fileName), port = portOf(o.port, 21), data = test ? null : dataOf(o.bytes);
  const address = await safeAddress(o.host, allowPrivate);
  return new Promise((resolve, reject) => {
    const cmd = connect(port, address);
    let buf = '', dataConn = null, listener = null, stage = '', settled = false;
    const end = (fn, v) => { if (settled) return; settled = true; cmd.destroy(); if (dataConn) dataConn.destroy(); if (listener) listener.close(); fn(v); };
    const fail = (status, msg) => end(reject, new HttpError(status, msg));
    const send = (s) => { cmd.write(s + '\r\n'); };
    // active mode: we listen on the address we announce, the server connects back to us (PORT); only the control host may connect (FTP bounce)
    const listen = () => {
      const ip = cmd.localAddress;
      if (isIP(ip) !== 4) return fail(502, 'FTP active mode needs an IPv4 connection.');
      listener = netServer((sock) => {
        if (String(sock.remoteAddress).replace(/^::ffff:/, '') !== address) return sock.destroy();
        dataConn = sock; sock.on('error', () => fail(502, 'FTP data connection failed.')); sock.end(data);
      });
      listener.on('error', () => fail(502, 'FTP data connection failed.'));
      listener.listen(0, ip, () => { const p = listener.address().port; stage = 'port'; send('PORT ' + ip.split('.').join(',') + ',' + (p >> 8) + ',' + (p & 255)); });
    };
    const onLine = (line) => {
      if (line[3] === '-') return; // first lines of a multi-line reply: the last line (code + space) decides
      const code = parseInt(line.slice(0, 3), 10);
      if (code === 220) return send('USER ' + user);
      if (code === 331) return send('PASS ' + password);
      if (code === 230) return send('TYPE I');
      if (code === 200) return stage === 'port' ? (stage = 'stor', send('STOR ' + fileName)) : send('CWD ' + remotePath);
      if (code === 250) return test ? send('QUIT') : mode === 'active' ? listen() : send('PASV');
      if (code === 227) {
        const m = /\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+)\)/.exec(line);
        if (!m) return fail(502, 'FTP: bad PASV reply.');
        const dport = parseInt(m[5], 10) * 256 + parseInt(m[6], 10);
        if (dport < 1024 || dport > 65535) return fail(502, 'FTP: bad PASV port.');
        dataConn = connect(dport, address); // the control address, not the one in the reply
        dataConn.on('connect', () => send('STOR ' + fileName));
        dataConn.on('error', () => fail(502, 'FTP data connection failed.'));
        dataConn.end(data);
        return;
      }
      if (code === 150 || code === 125) return;
      if (code === 226) return send('QUIT');
      if (code === 221) return end(resolve, test ? { ok: true, tested: true } : { ok: true, fileName });
      if (code >= 400) return fail(502, 'FTP error ' + code + '.');
    };
    cmd.setEncoding('utf8');
    cmd.on('data', (chunk) => {
      buf += chunk;
      const lines = buf.split('\r\n');
      buf = lines.pop();
      for (const line of lines) if (line.trim()) onLine(line);
    });
    cmd.on('error', () => fail(502, 'FTP connection failed.'));
    cmd.setTimeout(TIMEOUT_MS, () => fail(504, 'FTP timed out.'));
  });
}

/**
 * Upload bytes to an SFTP server with ssh2 (501 when the package is not installed). Returns { ok: true, fileName, hostKeySha256 }.
 * `testOnly` signs in and checks remotePath; `probe` only reads the host key (hex sha256) and sends no credential. deps.ssh2 replaces the package (tests).
 */
export async function sftpUpload(opts, { allowPrivate = false, ssh2 = _ssh2 } = {}) {
  if (!ssh2) throw new HttpError(501, 'SFTP is not available on this server (ssh2 not installed).');
  const o = opts || {}, probe = o.probe === true, test = o.testOnly === true;
  const user = text(o.user, 'user') || 'anonymous', password = probe ? '' : text(o.password, 'password'), remotePath = remoteDir(o.remotePath);
  const fileName = probe || test ? '' : fileNameOf(o.fileName), port = portOf(o.port, 22), data = probe || test ? null : dataOf(o.bytes);
  const key = probe || o.privateKey == null || o.privateKey === '' ? null : text(o.privateKey, 'privateKey', { max: 16384 });
  const pin = o.hostKeySha256 == null || o.hostKeySha256 === '' ? null : String(o.hostKeySha256).toLowerCase().replace(/:/g, '');
  if (pin && !/^[0-9a-f]{64}$/.test(pin)) throw new HttpError(400, 'hostKeySha256 is not valid.');
  const address = await safeAddress(o.host, allowPrivate);
  return new Promise((resolve, reject) => {
    const conn = new ssh2.Client();
    let settled = false, timer = null, seen = '';
    const end = (fn, v) => { if (settled) return; settled = true; clearTimeout(timer); conn.end(); fn(v); };
    conn.on('ready', () => {
      conn.sftp((err, sftp) => {
        if (err) return end(reject, new HttpError(502, 'SFTP session failed.'));
        if (test) return sftp.stat(remotePath, (e) => (e ? end(reject, new HttpError(502, 'SFTP folder cannot be opened.')) : end(resolve, { ok: true, tested: true, hostKeySha256: seen })));
        const dir = remotePath.endsWith('/') ? remotePath : remotePath + '/';
        const stream = sftp.createWriteStream(dir + fileName);
        stream.on('error', () => end(reject, new HttpError(502, 'SFTP write failed.')));
        stream.on('close', () => end(resolve, { ok: true, fileName, hostKeySha256: seen }));
        stream.end(data);
      });
    });
    conn.on('error', () => end(reject, new HttpError(502, 'SFTP connection failed.')));
    const c = { host: address, port, username: user, readyTimeout: TIMEOUT_MS, hostHash: 'sha256' };
    c.hostVerifier = (h) => {
      seen = String(h).toLowerCase();
      if (probe) { end(resolve, { ok: true, hostKeySha256: seen }); return false; } // before any credential is sent
      return pin ? seen === pin : true;
    };
    if (key) c.privateKey = Buffer.from(key, 'base64'); else if (!probe) c.password = password;
    timer = setTimeout(() => end(reject, new HttpError(504, 'SFTP timed out.')), 2 * TIMEOUT_MS);
    timer.unref();
    conn.connect(c);
  });
}

/** Server routes for the transport connectors. env: SCHEDMATE_TRANSPORT_ALLOW_PRIVATE=1 lets a loopback / private host through (a LAN server). */
export function transportRoutes({ auth, env = process.env }) {
  const allowPrivate = String((env || {}).SCHEDMATE_TRANSPORT_ALLOW_PRIVATE || '') === '1';
  const member = async (user, org, write) => {
    const role = await auth.roleIn(user.id, org);
    if (!role) throw new HttpError(404, 'Not found.');
    if (write && role !== 'owner' && role !== 'editor') throw new HttpError(403, 'Only an owner or editor sends files out.');
  };
  return [
    ['GET', /^\/api\/orgs\/([\w-]+)\/transport\/status$/, async ({ user, m }) => { await member(user, m[1], false); return transportStatus(); }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/transport\/ftp$/, async ({ user, m, body }) => { await member(user, m[1], true); return ftpUpload(body, { allowPrivate }); }, true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/transport\/sftp$/, async ({ user, m, body }) => { await member(user, m[1], true); return sftpUpload(body, { allowPrivate }); }, true],
  ];
}
