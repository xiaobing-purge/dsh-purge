#!/usr/bin/env node
// AI 交流群 1132128572 ｜ https://github.com/xiaobing-purge/dsh-purge
/**
 * index-releases.mjs - 回填/校验 releases/index.json
 *
 *   node scripts/index-releases.mjs           # 只校验，不一致 exit 1
 *   node scripts/index-releases.mjs --write   # 按实际文件回填 sha256 / 字节 / 条目数
 *
 * 只依赖 node 内置模块：zip 条目数与解压体积从中央目录直接读，
 * 不解压文件内容，4.8 MB 的包也只花几十毫秒。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RELEASES = path.join(ROOT, 'releases');
const INDEX = path.join(RELEASES, 'index.json');
const WRITE = process.argv.includes('--write');

const sha256 = (file) =>
  crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();

/** 读 zip 中央目录：条目数 + 解压后总字节 */
function zipStats(file) {
  const buf = fs.readFileSync(file);
  // 找 End of Central Directory：签名 0x06054b50，从尾部往前扫
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i > buf.length - 65558; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error(`not a zip: ${file}`);
  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);

  let p = cdOffset;
  let uncompressed = 0;
  let counted = 0;
  const end = cdOffset + cdSize;
  while (p < end && buf.readUInt32LE(p) === 0x02014b50) {
    uncompressed += buf.readUInt32LE(p + 24);
    counted += 1;
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return { entries: total, scanned: counted, uncompressedBytes: uncompressed };
}

const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
const problems = [];
let changed = false;

for (const pkg of index.packages) {
  const abs = path.join(ROOT, pkg.zip);
  if (!fs.existsSync(abs)) {
    problems.push(`missing file: ${pkg.zip}`);
    continue;
  }
  const bytes = fs.statSync(abs).size;
  const hash = sha256(abs);
  const z = zipStats(abs);

  const mismatches = [];
  if (bytes !== pkg.zipBytes) mismatches.push(`zipBytes ${pkg.zipBytes} -> ${bytes}`);
  if (hash !== pkg.zipSha256) mismatches.push(`zipSha256 ${pkg.zipSha256} -> ${hash}`);
  if (z.entries !== pkg.entries) mismatches.push(`entries ${pkg.entries} -> ${z.entries}`);
  if (z.uncompressedBytes !== pkg.uncompressedBytes) mismatches.push(`uncompressedBytes ${pkg.uncompressedBytes} -> ${z.uncompressedBytes}`);

  if (mismatches.length) {
    if (WRITE) {
      pkg.zipBytes = bytes;
      pkg.zipSha256 = hash;
      pkg.entries = z.entries;
      pkg.uncompressedBytes = z.uncompressedBytes;
      changed = true;
      console.log(`updated ${pkg.id}: ${mismatches.join('; ')}`);
    } else {
      problems.push(`${pkg.id}: ${mismatches.join('; ')}`);
    }
  } else {
    console.log(`ok ${pkg.id} ${pkg.version}  ${bytes} B  ${z.entries} entries  ${hash.slice(0, 16)}…`);
  }
}

if (WRITE && changed) {
  index.updatedAt = new Date().toISOString();
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n', 'utf8');
  console.log('index.json written');
}

if (problems.length) {
  console.error('MISMATCH:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log(`all ${index.packages.length} package(s) verified`);
