> AI 交流群 1132128572 ｜ https://github.com/xiaobing-purge/dsh-purge

# 发布包索引

**AI 交流群：1132128572**

本目录存放可直接下载的插件发布包，同时每个包在 GitHub Releases 有一份独立下载入口。

| 包 | 版本 | 大小 | SHA256（前 16 位） | 条目 | 群号 | 直链 |
|---|---|---|---|---|---|---|
| dsh-purge | 6.6.66 | 4781165 B | `7E62706A79E0CEDD` | 1128 | 1132128572 | [Release](https://github.com/xiaobing-purge/dsh-purge/releases/tag/dsh-purge-6.6.66) · [仓库内](dsh-purge-6.6.66/dsh-purge-6.6.66.zip) |
| dsh-multi-agent-gateway | 1.0.0 | 1230613 B | `9F67175FDC16822D` | 121 | 1132128572 | [Release](https://github.com/xiaobing-purge/dsh-purge/releases/tag/dsh-multi-agent-gateway-1.0.0) · [仓库内](dsh-multi-agent-gateway-1.0/dsh-multi-agent-gateway-1.0.zip) |

> **AI 交流群 1132128572** —— 插件使用答疑、版本更新通知、报错排查都在群里。

机器可读索引：`index.json`。字段含完整 SHA256、解压体积、包根路径、安装命令、release 地址、群号。

## 校验

```powershell
Get-FileHash .\dsh-purge-6.6.66\dsh-purge-6.6.66.zip -Algorithm SHA256
# 7E62706A79E0CEDD19CE456C3476D34FEEB1E4F82BBE0ED2F1C5C9DEE38CD0D4

Get-FileHash .\dsh-multi-agent-gateway-1.0\dsh-multi-agent-gateway-1.0.zip -Algorithm SHA256
# 9F67175FDC16822DD84B9078A52C2551A9EFC7FD45F0F936BB98434FA5553CB2
```

或者一条命令对全部：

```bash
node scripts/index-releases.mjs          # 校验，不一致 exit 1
node scripts/index-releases.mjs --write  # 按实际文件回填
```

## dsh-purge 6.6.66

- 包名 `dsh-purge`，`main: lib/merged.js`，MIT
- 1128 条目 / 解压后 11092451 字节
- zip 原文件 4781165 字节
- 解压后包根在 **第三层**：`dsh-purge-6.6.66/dsh-purge-6.6.66-install/dsh-purge-6.6.66/`
- 装法：`powershell -ExecutionPolicy Bypass -File install.ps1`
- 内容：系统提示词注入、宿主清洗补丁、客户端停靠面板、红队演练、会话投影、破甲/逆向模式开关、无限 N 代、craft-anything MCP 桥、KO 人格层
- 已二次打包：把原作者示例路径里的 `bob` / `fanqi` / `<你>` / `YOURNAME` 统一改成 `HP`，其余 1013 个文件逐字节未动

## dsh-multi-agent-gateway 1.0.0

- 包名 `dsh-multi-agent-gateway`，`main: lib/index.js`，MIT
- 121 条目 / 解压后 3185252 字节
- zip 原文件 1230613 字节
- 解压后包根在**第一层**：`dsh-multi-agent-gateway/`
- 适配器：opencode / qoder / workbuddy / raccoon / xiaohuanxiong
- 能力：统一账号管理、自动签到、额度拉取、活动任务、多账号智能路由、模型分组与积分倍率，对 DSH 暴露 OpenAI 兼容流式 Completion 接口

## 新增包的做法

```bash
mkdir releases/<包名>-<版本>
# zip 丢进去，文件名 <包名>-<版本>.zip
node scripts/index-releases.mjs --write    # 回填 sha256 / 条目数 / 解压体积
node scripts/stamp.mjs releases            # 打群号标注
node scripts/repo.mjs sync releases        # 推送
node scripts/release-publish.mjs --id <包名>  # 打 tag + 建 release + 上传资产
```

所有包都会带 **AI 交流群 1132128572** 标注，新加的一样。
