// RS-DESK.4: the release key of the desktop updater (Ed25519, Node's crypto, no extra tool).
//   node release-sign.mjs keygen <private-key-file>
//       writes a new private key (PKCS#8 PEM, owner-only) and prints the public key (base64) to bake in as SOLVARIUM_UPDATE_PUBKEY.
//       Keep the private file out of the repo; CI reads it from the secret SOLVARIUM_RELEASE_KEY.
//   node release-sign.mjs entry --version <x.y.z> --platform <os-arch> --url <https url> <installer>
//       prints the feed's platform entry { url, sha256, size, sig } for releases.json (DEPLOY.md section 10). The key comes from the
//       environment variable SOLVARIUM_RELEASE_KEY (the PEM text) or --key <file>.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signedMessage, publicKeyFrom } from './update.mjs';

/** The base64 raw public key of a private key (the last 32 bytes of its SPKI DER). */
export const publicKeyB64 = (priv) => createPublicKey(priv).export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');

export function platformEntry({ key, version, platform, url, bytes }) {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const sig = sign(null, signedMessage(version, platform, sha256), key).toString('base64');
  if (!verify(null, signedMessage(version, platform, sha256), publicKeyFrom(publicKeyB64(key)), Buffer.from(sig, 'base64'))) throw new Error('signature does not verify');
  return { url, sha256, size: bytes.length, sig };
}

function main(argv) {
  const [cmd, ...rest] = argv, opt = {}, files = [];
  for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) opt[rest[i].slice(2)] = rest[++i]; else files.push(rest[i]);
  if (cmd === 'keygen') {
    if (!files[0]) throw new Error('usage: keygen <private-key-file>');
    if (existsSync(files[0])) throw new Error(files[0] + ' exists; a new key would orphan every app built with the old public key');
    const { privateKey } = generateKeyPairSync('ed25519');
    writeFileSync(files[0], privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
    console.log(publicKeyB64(privateKey));
    return;
  }
  if (cmd === 'entry') {
    const pem = opt.key ? readFileSync(opt.key, 'utf8') : process.env.SOLVARIUM_RELEASE_KEY;
    if (!pem || !opt.version || !opt.platform || !opt.url || !files[0]) throw new Error('usage: entry --version x.y.z --platform windows-x86_64 --url https://... [--key file] <installer>');
    const e = platformEntry({ key: createPrivateKey(pem), version: opt.version, platform: opt.platform, url: opt.url, bytes: readFileSync(files[0]) });
    console.log(JSON.stringify(e));
    return;
  }
  throw new Error('commands: keygen, entry');
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
}
