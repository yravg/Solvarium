// The deployed version and commit (T-11-02): shown in the app footer (baked in by vite.config.js)
// and returned by the API's /health. CI sets SCHEDMATE_COMMIT or GITHUB_SHA; a local build asks git.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

export function buildInfo(env = process.env) {
  const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
  let commit = env.SCHEDMATE_COMMIT || env.GITHUB_SHA || '';
  if (!commit) {
    try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: new URL('.', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { commit = 'dev'; }
  }
  return { version, commit: commit.slice(0, 7) };
}
