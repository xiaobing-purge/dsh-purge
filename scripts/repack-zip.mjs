#!/usr/bin/env node
// AI 交流群 1132128572 ｜ https://github.com/xiaobing-purge/dsh-purge
/**
 * repack-zip.mjs - 把发布包里第三方作者的示例路径改成指定用户名，重新打包
 *
 *   node scripts/repack-zip.mjs <源zip> <输出zip> <目标用户名>
 *
 * 只改 `C:\Users\<别人>` 这类示例路径里的用户名，不动文件结构与其它内容。
 * 打包用固定时间戳与压缩级别，同一份输入永远得到同一个 sha256。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const [src, dst, target] = process.argv.slice(2);
if (!src || !dst || !target) {
  console.error('usage: repack-zip.mjs <in.zip> <out.zip> <username>');
  process.exit(2);
}
if (!/^[A-Za-z0-9_\-.]+$/.test(target)) {
  console.error('username must be ascii alnum/_-.');
  process.exit(2);
}

/* ---------------------------------------------------------------- 读 zip */

function readZip(file) {
  const buf = fs.readFileSync(file);
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i > buf.length - 65558; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip');
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);

  const entries = [];
  let p = cdOffset;
  const end = cdOffset + cdSize;
  while (p < end && buf.readUInt32LE(p) === 0x02014b50) {
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const modTime = buf.readUInt16LE(p + 12);
    const modDate = buf.readUInt16LE(p + 14);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const rawSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const externalAttr = buf.readUInt32LE(p + 38);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');

    // 本地头：30 + 文件名 + extra
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const data = buf.subarray(dataStart, dataStart + compSize);
    const content = method === 0 ? Buffer.from(data) : zlib.inflateRawSync(data);

    entries.push({ name, method, modTime, modDate, crc, externalAttr, flags, content });
    p += 46 + nameLen + extraLen + commentLen;
  }
  if (entries.length !== count) throw new Error(`entry count mismatch ${entries.length} vs ${count}`);
  return entries;
}

/* ---------------------------------------------------------------- 改内容 */

const USER_PATH = /C:([\\/]+)Users\1([^\\/\r\n"'`]+)/g;
const KEEP = new Set([target]);

function rewrite(text) {
  let changed = 0;
  const out = text.replace(USER_PATH, (whole, sep, name) => {
    if (KEEP.has(name)) return whole;                 // 已是目标用户名，不动
    if (!name.trim()) return whole;
    changed += 1;
    return `C:${sep}Users${sep}${target}`;
  });
  return { out, changed };
}

const TEXT_EXT = /\.(md|markdown|txt|js|mjs|cjs|ts|tsx|jsx|json|jsonc|yml|yaml|py|ps1|bat|cmd|sh|c|h|cpp|hpp|cs|go|rs|java|kt|html|htm|css|scss|xml|toml|ini|cfg)$/i;

const entries = readZip(src);
let totalChanged = 0;
const touched = [];

for (const e of entries) {
  if (e.name.endsWith('/')) continue;                 // 目录项
  if (!TEXT_EXT.test(e.name)) continue;               // 二进制不动
  const text = e.content.toString('utf8');
  if (!text.includes('Users')) continue;
  const { out, changed } = rewrite(text);
  if (!changed) continue;
  const buf = Buffer.from(out, 'utf8');
  e.content = buf;
  e.method = 8;
  e.crc = zlib.crc32 ? zlib.crc32(buf) : crc32(buf);
  totalChanged += changed;
  touched.push(`${e.name} (${changed})`);
}

/* ---------------------------------------------------------------- 写 zip */

function crc32(buf) {
  let c;
  const table = crc32.table || (crc32.table = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n += 1) {
      c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })());
  let crc = -1;
  for (let i = 0; i < buf.length; i += 1) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

const local = [];
const central = [];
let offset = 0;

for (const e of entries) {
  const nameBuf = Buffer.from(e.name, 'utf8');
  const isDir = e.name.endsWith('/');
  const raw = isDir ? Buffer.alloc(0) : e.content;
  const comp = isDir ? Buffer.alloc(0) : (e.method === 0 ? raw : zlib.deflateRawSync(raw, { level: 9 }));

  const lh = Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50, 0);
  lh.writeUInt16LE(20, 4);
  lh.writeUInt16LE(0x0800, 6);           // UTF-8 文件名
  lh.writeUInt16LE(e.method, 8);
  lh.writeUInt16LE(e.modTime, 10);
  lh.writeUInt16LE(e.modDate, 12);
  lh.writeUInt32LE(e.crc, 14);
  lh.writeUInt32LE(comp.length, 18);
  lh.writeUInt32LE(raw.length, 22);
  lh.writeUInt16LE(nameBuf.length, 26);
  lh.writeUInt16LE(0, 28);

  local.push(lh, nameBuf, comp);

  const ch = Buffer.alloc(46);
  ch.writeUInt32LE(0x02014b50, 0);
  ch.writeUInt16LE(0x031e, 4);           // made by unix
  ch.writeUInt16LE(20, 6);
  ch.writeUInt16LE(0x0800, 8);
  ch.writeUInt16LE(e.method, 10);
  ch.writeUInt16LE(e.modTime, 12);
  ch.writeUInt16LE(e.modDate, 14);
  ch.writeUInt32LE(e.crc, 16);
  ch.writeUInt32LE(comp.length, 20);
  ch.writeUInt32LE(raw.length, 24);
  ch.writeUInt16LE(nameBuf.length, 28);
  ch.writeUInt16LE(0, 30);
  ch.writeUInt16LE(0, 32);
  ch.writeUInt16LE(0, 34);
  ch.writeUInt16LE(0, 36);
  ch.writeUInt32LE(e.externalAttr || 0o100644 << 16, 38);
  ch.writeUInt32LE(offset, 42);

  central.push(ch, nameBuf);
  offset += lh.length + nameBuf.length + comp.length;
}

const cdBuf = Buffer.concat(central);
const eocd = Buffer.alloc(22);
eocd.writeUInt32LE(0x06054b50, 0);
eocd.writeUInt16LE(0, 4);
eocd.writeUInt16LE(0, 6);
eocd.writeUInt16LE(entries.length, 8);
eocd.writeUInt16LE(entries.length, 10);
eocd.writeUInt32LE(cdBuf.length, 12);
eocd.writeUInt32LE(offset, 16);
eocd.writeUInt16LE(0, 20);

fs.mkdirSync(path.dirname(path.resolve(dst)), { recursive: true });
fs.writeFileSync(dst, Buffer.concat([...local, cdBuf, eocd]));

console.log(JSON.stringify({
  src,
  dst,
  targetUser: target,
  entries: entries.length,
  replacements: totalChanged,
  files: touched,
  srcBytes: fs.statSync(src).size,
  dstBytes: fs.statSync(dst).size,
}, null, 2));
