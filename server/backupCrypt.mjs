// Backup files encrypted at rest (SEC-001, SEC-006): AES-256-GCM in 1 MiB frames, key from SCHEDMATE_BACKUP_KEY through scrypt with a per-file salt.
//   file = 'SMB1' | salt(16) | frames; frame = iv(12) | tag(16) | len(4, ciphertext bytes) | ciphertext
// Each frame's additional data is its index and whether it is the last one, so a reordered, dropped or truncated frame fails to decrypt.
// This protects the copy that is shipped off the host; the live database volume is protected by the disk (docs/references/security-ops-handoff.md).
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readFileSync, writeFileSync, openSync, readSync, writeSync, closeSync, statSync, renameSync, rmSync } from 'node:fs';

const MAGIC = Buffer.from('SMB1'), FRAME = 1 << 20;
const keyOf = (secret, salt) => scryptSync(String(secret), salt, 32);
const aad = (i, last) => { const b = Buffer.alloc(5); b.writeUInt32BE(i); b[4] = last ? 1 : 0; return b; };

export function encryptFile(src, dest, secret) {
  if (!secret) throw new Error('SCHEDMATE_BACKUP_KEY is not set');
  const salt = randomBytes(16), key = keyOf(secret, salt), size = statSync(src).size, part = dest + '.partial';
  const fi = openSync(src, 'r'), fo = openSync(part, 'w');
  try {
    writeSync(fo, Buffer.concat([MAGIC, salt]));
    const buf = Buffer.alloc(FRAME), frames = Math.max(1, Math.ceil(size / FRAME));
    for (let i = 0; i < frames; i++) {
      const n = readSync(fi, buf, 0, FRAME, i * FRAME), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
      c.setAAD(aad(i, i === frames - 1));
      const ct = Buffer.concat([c.update(buf.subarray(0, n)), c.final()]), len = Buffer.alloc(4); len.writeUInt32BE(ct.length);
      writeSync(fo, Buffer.concat([iv, c.getAuthTag(), len, ct]));
    }
  } catch (e) { closeSync(fi); closeSync(fo); rmSync(part, { force: true }); throw e; }
  closeSync(fi); closeSync(fo); renameSync(part, dest);
  return dest;
}

export function decryptFile(src, dest, secret) {
  if (!secret) throw new Error('SCHEDMATE_BACKUP_KEY is not set');
  const all = readFileSync(src);
  if (all.length < 20 || !all.subarray(0, 4).equals(MAGIC)) throw new Error('not an encrypted Solvarium backup');
  const key = keyOf(secret, all.subarray(4, 20)), out = [];
  let pos = 20, i = 0;
  while (pos < all.length) {
    if (pos + 32 > all.length) throw new Error('backup is truncated');
    const iv = all.subarray(pos, pos + 12), tag = all.subarray(pos + 12, pos + 28), len = all.readUInt32BE(pos + 28), ct = all.subarray(pos + 32, pos + 32 + len);
    if (ct.length !== len) throw new Error('backup is truncated');
    pos += 32 + len;
    const d = createDecipheriv('aes-256-gcm', key, iv); d.setAAD(aad(i++, pos >= all.length)); d.setAuthTag(tag);
    try { out.push(Buffer.concat([d.update(ct), d.final()])); } catch { throw new Error('wrong key, or the backup was changed or cut short'); }
  }
  writeFileSync(dest, Buffer.concat(out));
  return dest;
}
