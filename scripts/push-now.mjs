#!/usr/bin/env node
// AI 交流群 1132128572 ｜ https://github.com/xiaobing-purge/dsh-purge
/**
 * push-now.mjs - token 到位后一把推：git 优先，网络抖就切 API，成功即出回执
 *
 *   node scripts/push-now.mjs
 *   node scripts/push-now.mjs --api-only
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const tokenFile = path.join(ROOT, '.secrets', 'token.txt');

if (!fs.existsSync(tokenFile)) {
  console.error('no .secrets/token.txt - run poll-device.mjs or activate.ps1 first');
  process.exit(3);
}
const token = fs.readFileSync(tokenFile, 'utf8').trim();
if (!token) { console.error('token.txt empty'); process.exit(3); }

const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
const env = {
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'never',
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
  GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
};

const run = (args, extraEnv = {}) => spawnSync('git', args, {
  cwd: ROOT, encoding: 'utf8', env: { ...env, ...extraEnv }, maxBuffer: 64 << 20,
});

const apiOnly = process.argv.includes('--api-only');

function tryGit() {
  run(['add', '-A']);
  const staged = run(['diff', '--cached', '--name-only']);
  if (!staged.stdout.trim()) return { ok: false, reason: 'nothing to commit' };
  const msg = `intake: ${new Date().toISOString()} (${staged.stdout.trim().split('\n').length} files)`;
  const c = run(['commit', '-m', msg]);
  if (c.status !== 0 && !/nothing to commit/.test(c.stdout + c.stderr)) {
    return { ok: false, reason: 'commit failed: ' + (c.stderr || '').trim().slice(0, 200) };
  }
  for (let i = 1; i <= 3; i += 1) {
    const p = run(['push', 'origin', 'HEAD:main']);
    if (p.status === 0) {
      const head = run(['rev-parse', 'HEAD']).stdout.trim();
      return { ok: true, mode: 'git', attempt: i, commit: head, message: msg };
    }
    const err = (p.stderr || '').trim();
    if (/Authentication failed|401|403/.test(err)) return { ok: false, reason: err.slice(0, 300) };
  }
  return { ok: false, reason: 'git push failed after 3 attempts' };
}

function tryApi() {
  const py = spawnSync('node', ['scripts/repo.mjs', 'upload', '--api'], {
    cwd: ROOT, encoding: 'utf8', env,
  });
  return { ok: py.status === 0, status: py.status, out: (py.stdout || '').trim(), err: (py.stderr || '').trim() };
}

let result;
if (!apiOnly) {
  result = tryGit();
  console.log(JSON.stringify({ phase: 'git', ...summarize(result) }, null, 2));
}
if (!result || !result.ok) {
  result = tryApi();
  console.log(JSON.stringify({ phase: 'api', ...summarize(result) }, null, 2));
}
if (result.ok) {
  const rc = spawnSync('node', ['scripts/repo.mjs', 'receipt'], { cwd: ROOT, encoding: 'utf8', env });
  console.log(rc.stdout.trim());
} else {
  process.exit(1);
}

function summarize(r) {
  if (!r) return { ok: false };
  if (r.mode === 'git') return { ok: true, commit: r.commit, attempt: r.attempt };
  if (r.out !== undefined) {
    try { return { ok: r.ok, ...JSON.parse(r.out) }; } catch { return { ok: r.ok, raw: r.out.slice(0, 400) }; }
  }
  return r;
}
