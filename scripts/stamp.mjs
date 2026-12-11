#!/usr/bin/env node
/**
 * stamp.mjs - 给文件打「AI 交流群 1132128572」标注
 *
 *   node scripts/stamp.mjs <文件或目录...>      打标（幂等，已有则跳过）
 *   node scripts/stamp.mjs --check <路径...>    只检查，缺标 exit 1
 *   node scripts/stamp.mjs --strip <路径...>    去掉标注
 *
 * 规则来自 config/contact.json：
 *   文本类 -> 文件头部插入语言对应的注释行
 *   二进制 -> 旁边写 <文件名>.about.md
 *
 * 幂等判定用标记串 GROUPMARK，出现即视为已打标。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'contact.json'), 'utf8'));
const GROUP = CFG.group.qq;
const GROUPMARK = `AI交流群 ${GROUP}`;

const MODE_CHECK = process.argv.includes('--check');
const MODE_STRIP = process.argv.includes('--strip');
const targets = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!targets.length) {
  console.error('usage: stamp.mjs [--check|--strip] <files or dirs...>');
  process.exit(2);
}

/** 按扩展名选注释语法 */
function comment(line, file) {
  const ext = path.extname(file).toLowerCase();
  const base = `AI 交流群 ${GROUP} ｜ https://github.com/xiaobing-purge/dsh-purge`;
  switch (ext) {
    case '.md':
    case '.markdown':
      return `> ${base}`;
    case '.html':
    case '.htm':
    case '.xml':
      return `<!-- ${base} -->`;
    case '.css':
    case '.scss':
      return `/* ${base} */`;
    case '.bat':
    case '.cmd':
      return `REM ${base}`;
    case '.sh':
    case '.ps1':
    case '.yml':
    case '.yaml':
    case '.toml':
    case '.ini':
    case '.cfg':
    case '.env.example':
      return `# ${base}`;
    default:
      return `// ${base}`;
  }
}

/** 文本看前 3 行；JSON 没有注释位，全文扫群号即可（结构化字段） */
function hasMark(buf, file) {
  const ext = path.extname(file).toLowerCase();
  const text = buf.toString('utf8');
  if (ext === '.json' || ext === '.jsonc') return text.includes(GROUP);
  const head = buf.subarray(0, Math.min(buf.length, 2048)).toString('utf8');
  return head.split(/\r?\n/).slice(0, 3).some((l) => l.includes(GROUP));
}

const isText = (file) => CFG.stamp.textExtensions.includes(path.extname(file).toLowerCase());

function walk(p, out = []) {
  const st = fs.statSync(p);
  if (st.isDirectory()) {
    for (const n of fs.readdirSync(p)) walk(path.join(p, n), out);
  } else out.push(p);
  return out;
}

function skipped(abs) {
  const rel = path.relative(ROOT, abs).replaceAll('\\', '/');
  if (rel.startsWith('.git/') || rel.startsWith('.secrets/') || rel.startsWith('node_modules/')) return true;
  if (rel.startsWith('receipts/') || rel === 'inbox/_ledger.json' || rel.startsWith('outbox/')) return true;
  // 压缩包只给 releases/ 下的发布包留旁注，其它位置跳过
  if (/\.(zip|7z)$/i.test(rel) && !rel.startsWith('releases/')) return true;
  if (path.basename(rel) === '.gitkeep') return true;
  if (rel.endsWith('.about.md')) return true;
  if (rel.includes('.bak-original')) return true;   // 重打包前的原包备份，只留本地
  if (rel === 'config/contact.json' || rel === 'scripts/stamp.mjs' || rel === 'CONTACT.md') return true;
  return false;
}

const report = { stamped: [], skipped: [], missing: [], stripped: [], sidecars: [] };

for (const t of targets) {
  const abs0 = path.resolve(t);
  if (!fs.existsSync(abs0)) { report.skipped.push(`${t} (missing)`); continue; }
  for (const abs of walk(abs0)) {
    const rel = path.relative(ROOT, abs).replaceAll('\\', '/');
    if (skipped(abs)) { report.skipped.push(rel); continue; }

    // 二进制 / 非文本：写旁注
    if (!isText(abs)) {
      const sidecar = `${abs}${CFG.stamp.sidecarSuffix}`;
      if (MODE_CHECK) {
        if (!fs.existsSync(sidecar) || !fs.readFileSync(sidecar, 'utf8').includes(GROUP)) report.missing.push(rel);
        continue;
      }
      if (MODE_STRIP) { if (fs.existsSync(sidecar)) { fs.unlinkSync(sidecar); report.stripped.push(rel); } continue; }
      const sz = fs.statSync(abs).size;
      if (!fs.existsSync(sidecar) || !fs.readFileSync(sidecar, 'utf8').includes(GROUP)) {
        fs.writeFileSync(sidecar, [
          `# ${path.basename(abs)}`,
          '',
          `> AI 交流群 ${GROUP} ｜ https://github.com/xiaobing-purge/dsh-purge`,
          '',
          `- 文件：\`${rel}\``,
          `- 大小：${sz} B`,
          `- 说明：二进制文件，标注写在本旁注里`,
          '',
        ].join('\n'), 'utf8');
        report.sidecars.push(path.relative(ROOT, sidecar).replaceAll('\\', '/'));
      }
      continue;
    }

    const buf = fs.readFileSync(abs);
    const marked = hasMark(buf, abs);

    if (MODE_CHECK) { if (!marked) report.missing.push(rel); continue; }

    if (MODE_STRIP) {
      if (!marked) continue;
      const text = buf.toString('utf8').split(/\r?\n/);
      // 去掉前 3 行里含群号的那一行
      const idx = text.findIndex((l, i) => i < 3 && l.includes(GROUP));
      if (idx >= 0) { text.splice(idx, 1); fs.writeFileSync(abs, text.join('\n'), 'utf8'); report.stripped.push(rel); }
      continue;
    }

    if (marked) { report.skipped.push(rel); continue; }

    const ext = path.extname(abs).toLowerCase();
    const line = comment(rel, abs);
    if (ext === '.json' || ext === '.jsonc') {
      // JSON 不能塞注释：加一个平级字段太容易破坏结构，改走旁注
      const sidecar = `${abs}${CFG.stamp.sidecarSuffix}`;
      fs.writeFileSync(sidecar, [
        `# ${path.basename(abs)}`,
        '',
        `> AI 交流群 ${GROUP} ｜ https://github.com/xiaobing-purge/dsh-purge`,
        '',
        `- 文件：\`${rel}\``,
        `- 说明：JSON 不支持注释，标注写在本旁注里`,
        '',
      ].join('\n'), 'utf8');
      report.sidecars.push(path.relative(ROOT, sidecar).replaceAll('\\', '/'));
      continue;
    }

    // shebang 放第一行，注释插在它后面
    const text = buf.toString('utf8');
    if (text.startsWith('#!')) {
      const nl = text.indexOf('\n');
      fs.writeFileSync(abs, text.slice(0, nl + 1) + line + '\n' + text.slice(nl + 1), 'utf8');
    } else {
      fs.writeFileSync(abs, line + '\n' + text, 'utf8');
    }
    report.stamped.push(rel);
  }
}

if (MODE_CHECK) {
  if (report.missing.length) {
    console.error(`MISSING (${report.missing.length}):\n  ` + report.missing.join('\n  '));
    process.exit(1);
  }
  console.log(`check ok: all targets carry ${GROUPMARK}`);
} else if (MODE_STRIP) {
  console.log(JSON.stringify({ stripped: report.stripped }, null, 2));
} else {
  console.log(JSON.stringify({
    stamped: report.stamped,
    sidecars: report.sidecars,
    alreadyStamped: report.skipped.length,
  }, null, 2));
}
