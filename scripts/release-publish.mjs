#!/usr/bin/env node
// AI 交流群 1132128572 ｜ https://github.com/xiaobing-purge/dsh-purge
/**
 * release-publish.mjs - 把一个 releases/<包>-<版本>/ 里的 zip 发成 GitHub Release
 *
 *   node scripts/release-publish.mjs --id dsh-purge
 *   node scripts/release-publish.mjs --all
 *
 * 做的事：读 releases/index.json -> 建 tag -> 建 release -> 上传 zip 资产。
 * 幂等：tag 已存在跳过建 tag，release 已存在则只补资产（同名资产已存在则跳过）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = path.join(ROOT, 'releases', 'index.json');
const OWNER = 'xiaobing-purge';
const REPO = 'dsh-purge';

const token = fs.existsSync(path.join(ROOT, '.secrets', 'token.txt'))
  ? fs.readFileSync(path.join(ROOT, '.secrets', 'token.txt'), 'utf8').trim()
  : process.env.GITHUB_TOKEN || '';
if (!token) { console.error('no token'); process.exit(3); }

const H = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'dsh-purge-release',
  'X-GitHub-Api-Version': '2022-11-28',
};

async function json(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const txt = await res.text();
  let body; try { body = txt ? JSON.parse(txt) : null; } catch { body = txt; }
  return { ok: res.ok, status: res.status, body };
}

const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
const pickAll = process.argv.includes('--all');
const idArg = (() => { const i = process.argv.indexOf('--id'); return i >= 0 ? process.argv[i + 1] : null; })();
const targets = pickAll ? index.packages : index.packages.filter((p) => p.id === idArg);
if (!targets.length) { console.error('no target; use --all or --id <pkg>'); process.exit(2); }

const head = await json(`https://api.github.com/repos/${OWNER}/${REPO}/git/ref/heads/main`);
if (!head.ok) { console.error('cannot read head', head.status); process.exit(1); }
const sha = head.body.object.sha;

for (const pkg of targets) {
  const tag = `${pkg.install.tag || `${pkg.id}-${pkg.version}`}`;
  const zipAbs = path.join(ROOT, pkg.zip);
  if (!fs.existsSync(zipAbs)) { console.error(`missing ${pkg.zip}`); continue; }

  // tag
  const t = await json(`https://api.github.com/repos/${OWNER}/${REPO}/git/refs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: `refs/tags/${tag}`, sha }),
  });
  console.log(`tag ${tag}: ${t.ok ? 'created' : t.status === 422 ? 'exists' : 'ERR ' + t.status}`);

  // release
  let rel = await json(`https://api.github.com/repos/${OWNER}/${REPO}/releases/tags/${tag}`);
  if (!rel.ok) {
    const made = await json(`https://api.github.com/repos/${OWNER}/${REPO}/releases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: tag,
        name: pkg.displayName || `${pkg.name} ${pkg.version}`,
        body: [
          pkg.summary,
          '',
          `SHA256: ${pkg.zipSha256}`,
          `条目: ${pkg.entries} / 解压 ${pkg.uncompressedBytes} B`,
          `包根: ${pkg.rootDir}`,
        ].join('\n'),
        draft: false,
        prerelease: false,
      }),
    });
    if (!made.ok) { console.error('release create failed', made.status, JSON.stringify(made.body).slice(0, 200)); continue; }
    rel = { ok: true, body: made.body };
    console.log(`release ${tag}: created ${made.body.html_url}`);
  } else {
    console.log(`release ${tag}: exists ${rel.body.html_url}`);
  }

  const releaseId = rel.body.id;
  const existing = rel.body.assets || [];
  const name = path.basename(zipAbs);
  if (existing.some((a) => a.name === name)) { console.log(`asset ${name}: already present`); continue; }

  const buf = fs.readFileSync(zipAbs);
  const up = await fetch(`https://uploads.github.com/repos/${OWNER}/${REPO}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { ...H, 'Content-Type': 'application/zip', 'Content-Length': String(buf.length) },
    body: buf,
  });
  const upBody = await up.text();
  console.log(`asset ${name}: ${up.ok ? 'uploaded ' + JSON.parse(upBody).size + ' B' : 'ERR ' + up.status}`);
}
