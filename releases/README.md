# 发布包索引

本目录存放可直接下载的插件发布包。每个子目录一个包，包旁边带校验信息。

| 包 | 版本 | 大小 | SHA256（前 16 位） | 条目 |
|---|---|---|---|---|
| [dsh-purge](dsh-purge-6.6.66/dsh-purge-6.6.66.zip) | 6.6.66 | 4.61 MiB | `28ADF7FF69DAFC79` | 1128 |
| [dsh-multi-agent-gateway](dsh-multi-agent-gateway-1.0/dsh-multi-agent-gateway-1.0.zip) | 1.0.0 | 1.17 MiB | `9F67175FDC16822D` | 121 |

机器可读的索引在同目录 `index.json`，字段含完整 SHA256、解压体积、包根路径、安装命令。

## 校验

```powershell
Get-FileHash .\dsh-purge-6.6.66\dsh-purge-6.6.66.zip -Algorithm SHA256
# 应为 28ADF7FF69DAFC792B161EFC39C56F17C81283BA569DC923795ED00963D8526A

Get-FileHash .\dsh-multi-agent-gateway-1.0\dsh-multi-agent-gateway-1.0.zip -Algorithm SHA256
# 应为 9F67175FDC16822DD84B9078A52C2551A9EFC7FD45F0F936BB98434FA5553CB2
```

## dsh-purge 6.6.66

- 包名 `dsh-purge`，`main: lib/merged.js`，MIT
- 1128 条目 / 解压后 11092465 字节
- 解压后包根在 **第三层**：`dsh-purge-6.6.66/dsh-purge-6.6.66-install/dsh-purge-6.6.66/`
- 装法：`powershell -ExecutionPolicy Bypass -File install.ps1`

## dsh-multi-agent-gateway 1.0.0

- 包名 `dsh-multi-agent-gateway`，`main: lib/index.js`，MIT
- 121 条目 / 解压后 3185252 字节
- 解压后包根在**第一层**：`dsh-multi-agent-gateway/`
- 适配器：opencode / qoder / workbuddy / raccoon / xiaohuanxiong

## 新增包的做法

1. 建 `releases/<包名>-<版本>/` 目录
2. zip 丢进去，文件名保持 `<包名>-<版本>.zip`
3. 改 `index.json` 加一条，跑一次 `node scripts/index-releases.mjs --write` 让工具回填 sha256 与条目数
4. `node scripts/repo.mjs sync releases` 推送
