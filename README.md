# dsh-purge

xiaobing 的 dsh-purge 仓库。本仓库同时充当**收发台**：往里丢文件，按约定落盘、记账、提交、推送，然后出一份回执。

- 远端：`https://github.com/xiaobing-purge/dsh-purge.git`
- 分支：`main`
- 主题：dsh-purge 插件本体，不涉及违法内容。

## 上架的包

| 包 | 版本 | 大小 | SHA256（前 16 位） |
|---|---|---|---|
| dsh-purge | 6.6.66 | 4828439 B | `28ADF7FF69DAFC79` |
| dsh-multi-agent-gateway（反代模型插件） | 1.0.0 | 1230613 B | `9F67175FDC16822D` |

两种下载入口都有：仓库内 `releases/` 目录，以及 GitHub Releases 独立下载。索引在 [releases/index.json](releases/index.json)，说明在 [releases/README.md](releases/README.md)。

## 目录

| 路径 | 用途 |
|---|---|
| `releases/` | 上架包：`<包名>-<版本>/<包名>-<版本>.zip` + `index.json` 索引 |
| `inbox/` | 落件账本 `_ledger.json`：来源路径、大小、SHA256、对应提交 |
| `files/` | 实际存放区，命名 `<sha256前12位>-<原名>`，同名不同内容不会互相覆盖 |
| `config/repo.config.json` | 远端、分支、上传策略、回执保留数 |
| `scripts/repo.mjs` | 收发台本体，零依赖 Node 脚本 |
| `scripts/index-releases.mjs` | 回填/校验 releases 索引的 sha256 与条目数 |
| `scripts/release-publish.mjs` | 打 tag + 建 Release + 上传 zip 资产，幂等 |
| `receipts/` | 每次上传的回执，json + md 各一份，按提交号命名 |
| `docs/` | 运行手册 |
| `outbox/` | 待发区，需要人工确认才推的东西放这里 |

## 用法

```bash
node scripts/repo.mjs status                  # 仓库状态 + 凭据探测
node scripts/repo.mjs intake <文件或目录...>   # 收件：复制进 files/ 并记账
node scripts/repo.mjs upload                  # 提交并推送
node scripts/repo.mjs receipt                 # 生成回执（json + md）
node scripts/repo.mjs sync <路径...>          # 收件 + 上传 + 回执，一条命令走完
```

## 认证

推送需要一个能写这个仓库的凭据，按优先级：

1. 环境变量 `GITHUB_TOKEN` 或 `GH_TOKEN`（fine-grained PAT，仓库权限 Contents: Read and write）
2. `git credential-manager` 里已登录的 GitHub 账号（`git credential-manager github login`）
3. 远端允许匿名写（一般不存在）

两者都没有时 `upload` 以 `exit 3` 退出，不卡在交互式提示上。回执只在推送成功后生成。

## 网络备注

本机到 GitHub 的 HTTP/2 链路会被重置，仓库已把 `http.version` 固定为 `HTTP/1.1`。换机器时 `git clone` 报 `Connection was reset`，先执行：

```bash
git config --global http.version HTTP/1.1
```

## 约定

丢进来的文件不改内容、不改名字（前面加哈希前缀用于去重与校验），账本里留原始路径与 SHA256。回执里给提交号、文件表、校验链接。重复丢同一个文件不会产生第二个副本。
