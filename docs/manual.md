> AI 交流群 1132128572 ｜ https://github.com/xiaobing-purge/dsh-purge
# 收发台运行手册

## 一、流程

```
丢文件 → intake（落 files/ + 记账）→ upload（commit + push）→ receipt（回执）
```

一条命令走完：

```bash
node scripts/repo.mjs sync "C:\path\to\thing.zip"
```

## 二、命令细节

### status

```bash
node scripts/repo.mjs status
```

输出：远端、分支、当前 HEAD、脏文件数、环境里有没有 token、inbox/files/receipts 计数。

### intake

```bash
node scripts/repo.mjs intake a.txt b.txt "C:\dir"
```

- 目录递归。
- 单文件上限由 `config/repo.config.json` 的 `upload.maxFileBytes` 控制，默认 50 MiB，超了跳过并报一行。
- 存储名 `<sha256前12位>-<basename>`；同名文件同样内容只存一份。
- 账本写入 `inbox/_ledger.json`，条目保留最近 `maxFilesPerRun * 20` 条。

### upload

```bash
node scripts/repo.mjs upload --message "intake: 2026-12-10 批次"
```

- 先 `git add -A`，没东西可提交就直接返回 `pushed:false`。
- 提交作者取 `config.upload.authorName / authorEmail`。
- 推送走 `HEAD:main`，失败重试 `upload.retry` 次，间隔 `upload.retryDelayMs`。
- 认证错误（`could not read Username` / `Authentication failed`）不重试，直接 `exit 3`。

### receipt

```bash
node scripts/repo.mjs receipt
```

按当前 HEAD 生成：

- `receipts/<时间戳>-<短提交号>.json`
- `receipts/<时间戳>-<短提交号>.md`

内容包括提交号、作者、时间、说明、文件表（名字 / 字节 / SHA256 前 16 位 / 提交号）、GitHub 校验链接。

## 三、凭据

三种来源，按顺序命中即用：

| 顺序 | 来源 | 设置方式 |
|---|---|---|
| 1 | `GITHUB_TOKEN` / `GH_TOKEN` | 会话内 `$env:GITHUB_TOKEN="ghp_..."`，或不写进仓库的 `.secrets/token.txt` 由外层注入 |
| 2 | git credential manager | `git credential-manager github login` 一次，之后长期有效 |
| 3 | 远端匿名可写 | 基本不存在 |

token 类型建议 fine-grained PAT，权限最小集：

- Repository access：只勾 `xiaobing-purge/dsh-purge`
- Permissions → Contents: **Read and write**
- Permissions → Metadata: Read（自动附带）

经典 PAT 也行，勾 `repo` 即可。

## 四、失败处理

| 现象 | 原因 | 处理 |
|---|---|---|
| `Connection was reset` | HTTP/2 被中间设备打断 | `git config --global http.version HTTP/1.1`（本仓库已固定） |
| `could not read Username` | 没有可用凭据 | 设 token，或 `git credential-manager github login` |
| `Authentication failed` | token 过期 / 权限不足 | 换 token，确认 Contents: Read and write |
| `remote rejected ... non-fast-forward` | 远端有新提交 | `git pull --rebase origin main` 后再 upload |
| intake 报 `skip oversize` | 超过 50 MiB | 调 `upload.maxFileBytes`，或用 Git LFS |

## 五、边界

- `outbox/` 里的东西不会被自动推，需要显式 `intake outbox` 才进入流程。
- `.secrets/`、`*.token`、`*.pat`、`.env*` 已在 `.gitignore`，不会进仓库。
- 大件（`*.zip`/`*.7z`/`*.asar`/`node_modules/`）默认忽略，需要时单独改 `.gitignore` 或改用 LFS。
