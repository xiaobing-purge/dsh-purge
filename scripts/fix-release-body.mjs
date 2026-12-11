#!/usr/bin/env node
// AI 交流群 1132128572 ｜ https://github.com/xiaobing-purge/dsh-purge
/**
 * fix-release-body.mjs - 按 index.json 重写 release 的正文与标题（正确 UTF-8）
 *
 * 正文固定带 AI 交流群 1132128572，改一次索引再跑一次就能同步到全部 Release。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const token = fs.readFileSync(path.join(ROOT, '.secrets', 'token.txt'), 'utf8').trim();
const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'releases', 'index.json'), 'utf8'));
const GROUP = idx.contact?.group || '1132128572';
const H = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'dsh-purge-release',
  'Content-Type': 'application/json; charset=utf-8',
};

const list = await (await fetch('https://api.github.com/repos/xiaobing-purge/dsh-purge/releases', { headers: H })).json();
for (const rel of list) {
  const pkg = idx.packages.find((p) => rel.tag_name.startsWith(p.id));
  if (!pkg) continue;
  const body = [
    `> AI 交流群 ${GROUP} ｜ https://github.com/xiaobing-purge/dsh-purge`,
    '',
    pkg.summary,
    '',
    '| 项 | 值 |',
    '|---|---|',
    `| 文件大小 | ${pkg.zipBytes} B |`,
    `| zip 条目 | ${pkg.entries} |`,
    `| 解压后 | ${pkg.uncompressedBytes} B |`,
    `| 包根 | \`${pkg.rootDir}\` |`,
    `| 许可 | ${pkg.license} |`,
    `| 交流群 | AI 交流群 ${GROUP} |`,
    '',
    '**SHA256**',
    '',
    `\`${pkg.zipSha256}\``,
    '',
    `装法：\`${pkg.install.command}\``,
  ].join('\n');
  const r = await fetch(`https://api.github.com/repos/xiaobing-purge/dsh-purge/releases/${rel.id}`, {
    method: 'PATCH', headers: H, body: JSON.stringify({ name: pkg.displayName, body }),
  });
  const j = await r.json();
  console.log(`PATCH ${r.status} | ${j.tag_name} | ${j.name}`);
  console.log(j.body);
  console.log('---');
}
