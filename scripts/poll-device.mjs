// AI 交流群 1132128572 ｜ https://github.com/xiaobing-purge/dsh-purge
﻿// poll-device.mjs - 轮询 GitHub 设备授权，拿到 token 就落盘并立刻推送
// 用法: node scripts/poll-device.mjs <device_code>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const deviceCode = process.argv[2];
if (!deviceCode) { console.error('device_code required'); process.exit(2); }

const CLIENT_ID = '178c6fc778ccc68e1d6a';
const PIN = 'github.com:443:20.6.7.17';
const deadline = Date.now() + 14 * 60 * 1000;

function curlPost(url, fields) {
  const args = ['-sS', '--resolve', PIN, '-X', 'POST', url,
    '-H', 'Accept: application/json'];
  for (const [k, v] of Object.entries(fields)) args.push('-d', `${k}=${v}`);
  args.push('--max-time', '25');
  return execFileSync('curl.exe', args, { encoding: 'utf8' });
}

let attempt = 0;
while (Date.now() < deadline) {
  attempt += 1;
  let out;
  try {
    out = curlPost('https://github.com/login/oauth/access_token', {
      client_id: CLIENT_ID,
      device_code: deviceCode,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    });
  } catch (e) {
    console.log(`#${attempt} curl error: ${String(e.message).slice(0, 120)}`);
    await sleep(5000);
    continue;
  }
  let j;
  try { j = JSON.parse(out); } catch { console.log(`#${attempt} bad json: ${out.slice(0, 120)}`); await sleep(5000); continue; }

  if (j.access_token) {
    const file = path.join(ROOT, '.secrets', 'token.txt');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, j.access_token.trim(), 'ascii');
    console.log(JSON.stringify({ ok: true, attempt, tokenPrefix: j.access_token.slice(0, 4), tokenLen: j.access_token.length, scope: j.scope, tokenType: j.token_type }, null, 2));
    process.exit(0);
  }
  if (j.error === 'authorization_pending') { console.log(`#${attempt} pending`); await sleep(5000); continue; }
  if (j.error === 'slow_down') { console.log(`#${attempt} slow_down`); await sleep(9000); continue; }
  console.log(`#${attempt} error=${j.error} desc=${j.error_description}`);
  if (j.error === 'expired_token' || j.error === 'access_denied') process.exit(3);
  await sleep(5000);
}
console.log('timeout');
process.exit(4);

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
