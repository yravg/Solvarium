// Fakes for the transport suites (test-transport-client.mjs, test-xfer-ui.mjs): a scripted FTP server (passive PASV and active PORT) and a scripted ssh2 Client.
// 127.0.0.1 only, no real server anywhere. Synthetic data.
import { createServer as tcpServer, connect } from 'node:net';
import { EventEmitter } from 'node:events';

export const PW = 'S3cret-Pw-77';
// ---- a fake FTP server: records commands and data; passive (PASV) and active (PORT, the server connects back to us)
export const fakeFtp = async ({ pass = PW, folders = ['/in', '/'] } = {}) => {
  const got = { cmds: [], data: Buffer.alloc(0), done: () => {}, stor: 0 };
  const dataSrv = tcpServer((s) => { const parts = []; s.on('data', d => parts.push(d)); s.on('end', () => { got.data = Buffer.concat(parts); got.done(); }); });
  await new Promise(r => dataSrv.listen(0, '127.0.0.1', r));
  const dport = dataSrv.address().port;
  const ctl = tcpServer((s) => {
    s.write('220 hi\r\n');
    let buf = '', active = null;
    s.on('data', (c) => {
      buf += c; const lines = buf.split('\r\n'); buf = lines.pop();
      for (const l of lines) {
        got.cmds.push(l.startsWith('PASS') ? 'PASS ***' : l);
        const v = l.split(' ')[0], arg = l.slice(v.length + 1);
        if (v === 'USER') s.write('331 pass\r\n');
        else if (v === 'PASS') s.write(arg === pass ? '230 in\r\n' : '530 login incorrect\r\n');
        else if (v === 'TYPE') s.write('200 ok\r\n');
        else if (v === 'CWD') s.write(folders.includes(arg) ? '250 ok\r\n' : '550 no such folder\r\n');
        else if (v === 'PASV') s.write(`227 Entering Passive Mode (127,0,0,1,${dport >> 8},${dport & 255})\r\n`);
        else if (v === 'PORT') { const n = arg.split(',').map(Number); active = { host: n.slice(0, 4).join('.'), port: n[4] * 256 + n[5] }; s.write('200 PORT ok\r\n'); }
        else if (v === 'STOR') {
          got.stor++; s.write('150 go\r\n');
          if (active) { const d = connect(active.port, active.host), parts = []; d.on('data', x => parts.push(x)); d.on('end', () => { got.data = Buffer.concat(parts); s.write('226 done\r\n'); }); }
          else got.done = () => s.write('226 done\r\n');
        } else if (v === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
      }
    });
  });
  await new Promise(r => ctl.listen(0, '127.0.0.1', r));
  return { got, port: ctl.address().port, close: () => { ctl.close(); dataSrv.close(); } };
};

// ---- a fake ssh2 Client: the host key, the sign-in and one folder are scripted
export const FP = 'ab'.repeat(32), FP2 = 'cd'.repeat(32);
export const fakeSsh2 = (key = FP, seen = []) => ({ Client: class extends EventEmitter {
  connect(c) {
    seen.push({ cfg: { ...c, password: c.password ? '***' : undefined, privateKey: c.privateKey ? '***' : undefined }, hadPassword: !!c.password });
    setImmediate(() => {
      const accepted = c.hostVerifier ? c.hostVerifier(key) : true;
      if (accepted === false) return this.emit('error', new Error('Handshake failed'));
      if (c.password !== PW && !c.privateKey) return this.emit('error', new Error('All configured authentication methods failed'));
      this.emit('ready');
    });
  }
  sftp(cb) {
    cb(null, {
      stat: (p, f) => f(['/in', '/'].includes(p) ? null : new Error('no such file'), {}),
      createWriteStream: (p) => { const e = new EventEmitter(); e.end = (d) => { seen.push({ wrote: p, bytes: Buffer.from(d).toString() }); setImmediate(() => e.emit('close')); }; return e; },
    });
  }
  end() {}
} });
