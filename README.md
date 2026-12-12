# dsh-purge

xiaobing 的 dsh-purge 仓库。本仓库同时充当**收发台**：往里丢文件，落盘、记账、提交、推送，然后出一份回执。

- 远端：`https://github.com/xiaobing-purge/dsh-purge.git`
- 分支：`main`
- 主题：dsh-purge 插件本体，不涉及违法内容。

## 上架的包

| 包 | 版本 | 大小 | SHA256（前 16 位） |
|---|---|---|---|
| dsh-purge | 6.6.66 | 4781165 B | `7E62706A79E0CEDD` |
| dsh-multi-agent-gateway（反代模型插件） | 1.0.0 | 1230613 B | `9F67175FDC16822D` |

两种下载入口都有：仓库内 `releases/` 目录，以及 GitHub Releases 独立下载。索引在 [releases/index.json](releases/index.json)，说明在 [releases/README.md](releases/README.md)。

## 目录

| 路径 | 用途 |
|---|---|
| `releases/` | 上架包：`<包名>-<版本>/<包名>-<版本>.zip` + `index.json` 索引 |
| `inbox/` | 落件账本 `_ledger.json`：文件名、大小、SHA256、对应提交 |
| `files/` | 实际存放区，命名 `<sha256前12位>-<原名>`，同名不同内容不会互相覆盖 |
| `config/repo.config.json` | 远端、分支、上传策略、回执保留数 |
| `scripts/repo.mjs` | 收发台本体，零依赖 Node 脚本 |
| `scripts/index-releases.mjs` | 回填/校验 releases 索引的 sha256 与条目数 |
| `scripts/release-publish.mjs` | 打 tag + 建 Release + 上传 zip 资产，幂等 |
| `scripts/repack-zip.mjs` | 发布包内容替换后确定性重打包 |
| `receipts/` | 每次上传的回执，json + md 各一份，按提交号命名 |
| `docs/` | 运行手册 |
| `outbox/` | 待发区，需要人工确认才推的东西放这里 |

## 用法

```bash
node scripts/repo.mjs status                  # 仓库状态
node scripts/repo.mjs preflight               # 连接与权限体检
node scripts/repo.mjs intake <文件或目录...>   # 收件：复制进 files/ 并记账
node scripts/repo.mjs upload                  # 提交并推送
node scripts/repo.mjs receipt                 # 生成回执（json + md）
node scripts/repo.mjs sync <路径...>          # 收件 + 上传 + 回执，一条命令走完
```
