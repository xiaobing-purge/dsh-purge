#!/usr/bin/env node
// AI 交流群 1132128572 ｜ https://github.com/xiaobing-purge/dsh-purge
/**
 * repo.mjs - dsh-purge 仓库收发台
 *
 * 一个文件承担四件事：收件登记、上传、回执、状态。
 * 不依赖任何第三方包，node 20+ 直接跑。
 *
 *   node scripts/repo.mjs status
 *   node scripts/repo.mjs intake  <path...>        # 把文件放进 inbox/ + files/ 并登记
 *   node scripts/repo.mjs upload  [--message "..."] # 提交并推到 origin
 *   node scripts/repo.mjs receipt                   # 生成回执（json + md）
 *   node scripts/repo.mjs sync                      # intake + upload + receipt 一把过
 *
 * 认证优先级：
 *   1. 环境变量 GITHUB_TOKEN / GH_TOKEN（走 git 的 http extraHeader）
 *   2. git credential manager 已存的凭据（走原生 git push）
 *   3. 远端可匿名写（通常不成立）
 * 三者都不成立时 upload 会以 exit 3 退出，并写明缺哪一样。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CFG_PATH = path.join(ROOT, 'config', 'repo.config.json');

const readJson = (p, fallback) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
};
const writeJson = (p, v) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n', 'utf8');
};
const cfg = readJson(CFG_PATH, null);
if (!cfg) {
  console.error('missing config/repo.config.json');
  process.exit(2);
}

const L = cfg.layout;
const ABS = (k) => path.join(ROOT, L[k]);
const sha256 = (file) =>
  crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const git = (args, opts = {}) =>
  spawnSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: process.env.GIT_TERMINAL_PROMPT ?? '0',
      GCM_INTERACTIVE: process.env.GCM_INTERACTIVE ?? 'never',
      ...(opts.env || {}),
    },
    maxBuffer: 64 * 1024 * 1024,
  });

const gitOut = (args, opts) => {
  const r = git(args, opts);
  if (r.status !== 0) {
    const e = new Error(`git ${args.join(' ')} failed (${r.status}): ${(r.stderr || r.stdout || '').trim()}`);
    e.code = r.status;
    e.stderr = r.stderr;
    throw e;
  }
  return (r.stdout || '').trim();
};

/* ------------------------------------------------------- 群号标注（每文件） */
/*
 * 规则源：config/contact.json。文本类在头部插一行注释，二进制在旁边写 .about.md。
 * intake 时对落进 files/ 的副本打标；receipt 时给回执头打标；release 正文带群号。
 */
const CONTACT = readJson(path.join(ROOT, 'config', 'contact.json'), null);
const GROUP_QQ = CONTACT?.group?.qq || '1132128572';
const GROUP_MARK = `AI 交流群 ${GROUP_QQ}`;
const contactTag = () => GROUP_MARK;

function commentLineFor(file) {
  const ext = path.extname(file).toLowerCase();
  const body = `${GROUP_MARK} ｜ https://github.com/xiaobing-purge/dsh-purge`;
  if (['.md', '.markdown'].includes(ext)) return `> ${body}`;
  if (['.html', '.htm', '.xml'].includes(ext)) return `<!-- ${body} -->`;
  if (['.css', '.scss'].includes(ext)) return `/* ${body} */`;
  if (['.bat', '.cmd'].includes(ext)) return `REM ${body}`;
  if (['.sh', '.yml', '.yaml', '.toml', '.ini', '.cfg'].includes(ext)) return `# ${body}`;
  return `// ${body}`;
}

/** 给单个文件打标；返回 'inline' / 'sidecar' / 'already' / 'skip' */
function stampFile(abs) {
  const ext = path.extname(abs).toLowerCase();
  const textExts = CONTACT?.stamp?.textExtensions || ['.md', '.txt', '.js'];
  const isText = textExts.includes(ext);

  if (!isText || ext === '.json' || ext === '.jsonc') {
    const sidecar = `${abs}${CONTACT?.stamp?.sidecarSuffix || '.about.md'}`;
    if (fs.existsSync(sidecar) && fs.readFileSync(sidecar, 'utf8').includes(GROUP_QQ)) return 'already';
    const sz = fs.existsSync(abs) ? fs.statSync(abs).size : 0;
    fs.writeFileSync(sidecar, [
      `# ${path.basename(abs)}`,
      '',
      `> ${GROUP_MARK} ｜ https://github.com/xiaobing-purge/dsh-purge`,
      '',
      `- 文件：\`${path.basename(abs)}\``,
      `- 大小：${sz} B`,
      `- 说明：二进制或 JSON 不支持行内注释，标注写在本旁注里`,
      '',
    ].join('\n'), 'utf8');
    return 'sidecar';
  }

  const buf = fs.readFileSync(abs);
  if (buf.subarray(0, Math.min(buf.length, 4096)).toString('utf8').includes(GROUP_QQ)) return 'already';

  const text = buf.toString('utf8');
  const line = commentLineFor(abs);
  if (text.startsWith('#!')) {
    const nl = text.indexOf('\n');
    fs.writeFileSync(abs, text.slice(0, nl + 1) + line + '\n' + text.slice(nl + 1), 'utf8');
  } else {
    fs.writeFileSync(abs, line + '\n' + text, 'utf8');
  }
  return 'inline';
}

/* ---------------------------------------------------------------- status */

function status() {
  const remote = gitOut(['config', '--get', 'remote.origin.url']);
  const branch = cfg.repo.branch;
  const head = gitOut(['rev-parse', '--short', 'HEAD']);
  const porcelain = gitOut(['status', '--porcelain']);
  const token = Boolean(process.env.GITHUB_TOKEN || process.env.GH_TOKEN);
  const inbox = countFiles(ABS('inbox'));
  const files = countFiles(ABS('files'));
  const receipts = fs.existsSync(ABS('receipts'))
    ? fs.readdirSync(ABS('receipts')).filter((f) => f.endsWith('.json')).length
    : 0;
  const out = {
    root: ROOT,
    remote,
    branch,
    head,
    dirty: porcelain.length > 0,
    dirtyCount: porcelain ? porcelain.split('\n').filter(Boolean).length : 0,
    tokenInEnv: token,
    inboxFiles: inbox,
    filesFiles: files,
    receipts,
    gitVersion: gitOut(['--version']),
  };
  console.log(JSON.stringify(out, null, 2));
  return out;
}

function countFiles(dir) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.gitkeep') continue;
    if (e.isDirectory()) n += countFiles(path.join(dir, e.name));
    else n += 1;
  }
  return n;
}

/* ---------------------------------------------------------------- intake */

function intake(paths) {
  if (!paths.length) {
    console.error('intake: no paths given');
    process.exit(2);
  }
  const ledgerPath = path.join(ABS('inbox'), '_ledger.json');
  const ledger = readJson(ledgerPath, { updatedAt: null, entries: [] });
  const stamp = new Date().toISOString();
  const added = [];

  for (const src of paths) {
    const abs = path.resolve(src);
    if (!fs.existsSync(abs)) {
      console.error(`intake: skip missing ${abs}`);
      continue;
    }
    const stack = [abs];
    while (stack.length) {
      const cur = stack.pop();
      const st = fs.statSync(cur);
      if (st.isDirectory()) {
        for (const name of fs.readdirSync(cur)) stack.push(path.join(cur, name));
        continue;
      }
      if (st.size > cfg.upload.maxFileBytes) {
        console.error(`intake: skip oversize ${cur} (${st.size}B)`);
        continue;
      }
      const base = path.basename(cur);
      const digest = sha256(cur);
      const short = digest.slice(0, 12);
      const target = path.join(ABS('files'), `${short}-${base}`);
      if (!fs.existsSync(target)) fs.copyFileSync(cur, target);
      const stamped = stampFile(target);
      const entry = {
        at: stamp,
        // 只记文件名，不记本机绝对路径：仓库是公开的，路径会暴露用户名与目录结构
        source: base,
        stored: path.relative(ROOT, target).replaceAll('\\', '/'),
        name: base,
        bytes: st.size,
        sha256: digest,
        stamped,
        contact: contactTag(),
        uploaded: false,
        commit: null,
      };
      ledger.entries.push(entry);
      added.push(entry);
    }
  }

  ledger.updatedAt = stamp;
  ledger.entries = ledger.entries.slice(-cfg.upload.maxFilesPerRun * 20);
  writeJson(ledgerPath, ledger);
  console.log(JSON.stringify({ added: added.length, entries: added.map((e) => e.stored) }, null, 2));
  return added;
}

/* ---------------------------------------------------------------- upload */

function readTokenFile() {
  // .secrets/token.txt 已被 .gitignore 挡在外面，作为环境变量之外的备用注入点
  for (const name of ['token.txt', 'github.token', 'pat.txt']) {
    const p = path.join(ABS('secrets'), name);
    if (!fs.existsSync(p)) continue;
    const t = fs.readFileSync(p, 'utf8').trim();
    if (t) return t;
  }
  return null;
}

function detectCredentials() {
  const t = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || readTokenFile();
  if (t) return { kind: 'token', token: t };
  return { kind: 'git-credential-manager' };
}

function gitEnvFor(cred) {
  if (cred.kind !== 'token') return {};
  const basic = Buffer.from(`x-access-token:${cred.token}`).toString('base64');
  return {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `http.https://github.com/.extraheader`,
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  };
}

function upload(message) {
  const cred = detectCredentials();
  const env = gitEnvFor(cred);
  const run = (args) => gitOut(args, { env });

  run(['config', `http.version`, cfg.upload.httpVersion]);
  run(['config', 'user.name', cfg.upload.authorName]);
  run(['config', 'user.email', cfg.upload.authorEmail]);

  run(['add', '-A']);
  const staged = git(['diff', '--cached', '--name-only'], { env }).stdout.trim();
  if (!staged) {
    console.log(JSON.stringify({ pushed: false, reason: 'nothing to commit' }, null, 2));
    return { pushed: false };
  }
  const files = staged.split('\n').filter(Boolean);
  const msg = message || `${cfg.upload.commitPrefix} ${new Date().toISOString()} (${files.length} file${files.length === 1 ? '' : 's'})`;
  run(['commit', '-m', msg]);

  let lastErr;
  for (let attempt = 1; attempt <= cfg.upload.retry; attempt += 1) {
    const r = git(['push', 'origin', `HEAD:${cfg.repo.branch}`], { env });
    if (r.status === 0) {
      const head = run(['rev-parse', 'HEAD']);
      console.log(JSON.stringify({
        pushed: true,
        attempt,
        commit: head,
        commitShort: head.slice(0, 8),
        message: msg,
        files,
        cred: cred.kind,
      }, null, 2));
      markUploaded(files, head);
      return { pushed: true, commit: head, files, message: msg };
    }
    lastErr = (r.stderr || r.stdout || '').trim();
    if (/Authentication failed|could not read Username|cannot prompt/i.test(lastErr)) break;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, cfg.upload.retryDelayMs);
  }

  console.error(`upload failed: ${lastErr}`);
  if (/could not read Username|Authentication failed|cannot prompt/i.test(lastErr || '')) {
    console.error('need credentials: set GITHUB_TOKEN, or run `git credential-manager github login` once.');
    process.exit(3);
  }
  process.exit(1);
}

/* ------------------------------------------------------------- api upload */
/*
 * 走 GitHub Contents API 直传，不碰 git 协议。
 * 这台机器到 github.com:443 时通时不通，但 api.github.com 一直 200，
 * 所以留一条纯 HTTPS 的旁路：git 推不动时改走这里。
 */

const API = 'https://api.github.com';

async function api(pathname, init = {}) {
  const cred = detectCredentials();
  if (cred.kind !== 'token') {
    throw Object.assign(new Error('api upload needs GITHUB_TOKEN / .secrets/token.txt'), { code: 'noToken' });
  }
  const res = await fetch(`${API}${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${cred.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'dsh-purge-intake',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, ok: res.ok, body };
}

async function apiGetFileSha(repoPath) {
  const r = await api(`/repos/${cfg.repo.owner}/${cfg.repo.name}/contents/${encodeURI(repoPath)}?ref=${cfg.repo.branch}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`api get ${repoPath}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  return r.body?.sha ?? null;
}

async function apiPutFile(repoPath, absFile, message) {
  const sha = await apiGetFileSha(repoPath);
  const content = fs.readFileSync(absFile).toString('base64');
  const r = await api(`/repos/${cfg.repo.owner}/${cfg.repo.name}/contents/${encodeURI(repoPath)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      content,
      branch: cfg.repo.branch,
      ...(sha ? { sha } : {}),
    }),
  });
  if (!r.ok) {
    throw Object.assign(
      new Error(`api put ${repoPath}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`),
      { status: r.status },
    );
  }
  return r.body?.commit?.sha ?? null;
}

async function apiUpload(message) {
  // 与 git 分支不同：这里只能提交工作区里已存在的文件，按 git status 的结果挑
  const list = git(['status', '--porcelain'], {}).stdout
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !l.startsWith('D'))
    .map((l) => l.replace(/^\?\?\s+|^[AMRD]\s+/, '').replace(/^"|"$/g, ''))
    .filter((p) => p && fs.existsSync(path.join(ROOT, p)));

  if (!list.length) {
    console.log(JSON.stringify({ pushed: false, reason: 'nothing to push', mode: 'api' }, null, 2));
    return { pushed: false };
  }

  const msg = message || `${cfg.upload.commitPrefix} ${new Date().toISOString()} (${list.length} file${list.length === 1 ? '' : 's'})`;
  const results = [];
  let lastCommit = null;
  for (const rel of list) {
    try {
      const sha = await apiPutFile(rel.replaceAll('\\', '/'), path.join(ROOT, rel), msg);
      lastCommit = sha || lastCommit;
      results.push({ path: rel, ok: true, commit: sha ? sha.slice(0, 8) : null });
    } catch (e) {
      results.push({ path: rel, ok: false, error: String(e.message).slice(0, 200) });
      if (e.status === 401 || e.status === 403) break;
    }
  }
  const ok = results.filter((r) => r.ok).length;
  console.log(JSON.stringify({ mode: 'api', pushed: ok > 0, uploaded: ok, failed: results.length - ok, results }, null, 2));
  if (!ok) process.exit(3);
  return { pushed: true, mode: 'api', commit: lastCommit, files: results.filter((r) => r.ok).map((r) => r.path), message: msg };
}

function markUploaded(files, commit) {
  const ledgerPath = path.join(ABS('inbox'), '_ledger.json');
  const ledger = readJson(ledgerPath, { entries: [] });
  const set = new Set(files);
  for (const e of ledger.entries) {
    if (set.has(e.stored)) { e.uploaded = true; e.commit = commit; }
  }
  ledger.updatedAt = new Date().toISOString();
  writeJson(ledgerPath, ledger);
}

/* --------------------------------------------------------------- receipt */

function receipt() {
  const led = readJson(path.join(ABS('inbox'), '_ledger.json'), { entries: [] });
  const head = gitOut(['rev-parse', 'HEAD']);
  const short = head.slice(0, 8);
  const remote = gitOut(['config', '--get', 'remote.origin.url']);
  const lastCommit = gitOut(['log', '-1', '--pretty=%H%x09%an%x09%ad%x09%s', '--date=iso-strict']);
  const [c, an, ad, subj] = lastCommit.split('\t');
  const pick = led.entries.filter((e) => e.commit === head);
  const rows = (pick.length ? pick : led.entries.slice(-20)).map((e) => ({
    name: e.name,
    bytes: e.bytes,
    sha256: e.sha256,
    stored: e.stored,
    uploaded: e.uploaded,
    commit: e.commit ? e.commit.slice(0, 8) : null,
    at: e.at,
  }));
  const r = {
    kind: 'upload-receipt',
    generatedAt: new Date().toISOString(),
    contact: GROUP_MARK,
    groupQq: GROUP_QQ,
    remote,
    branch: cfg.repo.branch,
    head,
    headShort: short,
    commitAuthor: an,
    commitDate: ad,
    commitSubject: subj,
    filesInCommit: rows.length,
    totalBytes: rows.reduce((n, x) => n + x.bytes, 0),
    files: rows,
    verifyUrl: `${remote.replace(/\.git$/, '')}/commit/${head}`,
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const jsonPath = path.join(ABS('receipts'), `${stamp}-${short}.json`);
  writeJson(jsonPath, r);

  const md = [];
  md.push(`# 上传回执 · ${short}`);
  md.push('');
  md.push(`> ${GROUP_MARK} ｜ https://github.com/xiaobing-purge/dsh-purge`);
  md.push('');
  md.push(`- 仓库：${remote}`);
  md.push(`- 分支：${cfg.repo.branch}`);
  md.push(`- 提交：\`${head}\``);
  md.push(`- 作者：${an} · ${ad}`);
  md.push(`- 说明：${subj}`);
  md.push(`- 文件：${r.filesInCommit} 个 / ${r.totalBytes} 字节`);
  md.push(`- 校验：${r.verifyUrl}`);
  md.push('');
  md.push('| 文件 | 字节 | SHA256 | 提交 |');
  md.push('|---|---|---|---|');
  for (const f of rows) {
    md.push(`| ${f.name} | ${f.bytes} | \`${f.sha256.slice(0, 16)}…\` | ${f.commit ?? '—'} |`);
  }
  const mdPath = path.join(ABS('receipts'), `${stamp}-${short}.md`);
  fs.writeFileSync(mdPath, md.join('\n') + '\n', 'utf8');

  // 滚动保留
  const all = fs.readdirSync(ABS('receipts')).sort();
  while (all.length > cfg.receipt.keepLast * 2) {
    const victim = path.join(ABS('receipts'), all.shift());
    try { fs.unlinkSync(victim); } catch { /* ignore */ }
  }

  console.log(JSON.stringify({ receiptJson: path.relative(ROOT, jsonPath), receiptMd: path.relative(ROOT, mdPath), head: short, files: rows.length }, null, 2));
  return r;
}

/* ------------------------------------------------------------------ main */

const [cmd, ...rest] = process.argv.slice(2);
const argvMessage = (() => {
  const i = rest.indexOf('--message');
  return i >= 0 ? rest[i + 1] : null;
})();
const positional = rest.filter((a, i) => !a.startsWith('--') && rest[i - 1] !== '--message');

switch (cmd) {
  case 'status': status(); break;
  case 'intake': intake(positional); break;
  case 'upload': {
    if (rest.includes('--api')) { apiUpload(argvMessage); break; }
    upload(argvMessage);
    break;
  }
  case 'receipt': receipt(); break;
  case 'sync': {
    if (positional.length) intake(positional);
    if (rest.includes('--api')) { apiUpload(argvMessage); break; }
    const up = upload(argvMessage);
    if (up && up.pushed) receipt(); else console.log(JSON.stringify({ skippedReceipt: true }, null, 2));
    break;
  }
  case 'preflight': {
    (async () => {
      const out = { transport: {}, auth: {} };
      for (const [name, u] of [['github', 'https://github.com'], ['api', `${API}/rate_limit`]]) {
        const t0 = Date.now();
        try {
          const r = await fetch(u, { method: 'HEAD' });
          out.transport[name] = { ok: r.ok || r.status < 500, status: r.status, ms: Date.now() - t0 };
        } catch (e) {
          out.transport[name] = { ok: false, error: String(e.message).slice(0, 120), ms: Date.now() - t0 };
        }
      }
      const cred = detectCredentials();
      out.auth.mode = cred.kind;
      if (cred.kind === 'token') {
        const r = await api(`/repos/${cfg.repo.owner}/${cfg.repo.name}`);
        out.auth.tokenValid = r.ok;
        out.auth.repoPrivate = r.body?.private ?? null;
        out.auth.canPush = r.body?.permissions?.push ?? null;
        out.auth.status = r.status;
        const who = await api('/user');
        out.auth.login = who.body?.login ?? null;
      }
      console.log(JSON.stringify(out, null, 2));
    })();
    break;
  }
  default:
    console.error('usage: repo.mjs <status|preflight|intake|upload|receipt|sync> [--api] [--message "..."] [args]');
    process.exit(2);
}
