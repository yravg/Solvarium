// node deploy/netlify/hash-password.mjs [password]   -> prints the values to set as SECRET environment variables on the Netlify site.
// Without an argument it makes a strong random password and prints it once. Nothing is written to disk.
import { randomBytes } from 'node:crypto';
import { hashPassword } from './lib/authCore.js';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const password = process.argv[2] || Array.from(randomBytes(20), (b) => alphabet[b % alphabet.length]).join('');
console.log(JSON.stringify({ password: process.argv[2] ? '(the one you gave)' : password, AUTH_PASS_HASH: await hashPassword(password), AUTH_SECRET: randomBytes(32).toString('base64url') }, null, 2));
