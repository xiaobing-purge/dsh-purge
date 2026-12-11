# 联系方式 · 群号

AI 交流群：**1132128572**

- 仓库：<https://github.com/xiaobing-purge/dsh-purge>
- 群号（QQ）：`1132128572`
- 用途：AI 交流、插件使用答疑、版本更新通知

## 标注规则

从 2026-12-11 起，**每一个上传进本仓库的文件都带群号标注**：

| 文件类型 | 标注方式 |
|---|---|
| 文本类（`.md` `.txt` `.json` `.yml` `.js` `.py` `.ps1` 等） | 在文件头部插入一行注释 / 引用，含群号 |
| 二进制类（`.zip` `.7z` `.png` `.exe` 等） | 在旁边生成 `<文件名>.about.md` 说明文件，含群号与 SHA256 |
| GitHub Release | 正文固定带群号 |
| 回执 `receipts/*.md` | 头部固定带群号 |

这条规则由 `scripts/stamp.mjs` 执行，并已接进 `scripts/repo.mjs` 的 `intake`，收件时自动打标，不需要手动加。

## 单文件打标

```bash
node scripts/stamp.mjs <文件或目录...>      # 打标
node scripts/stamp.mjs --check <路径>       # 只检查缺标，exit 1 表示有缺
node scripts/stamp.mjs --strip <路径>       # 去掉已有标注（回滚用）
```

## 已有标注的位置

- `README.md` 顶部横幅
- `config/contact.json` 规范源
- `releases/index.json` 每个包的 `contact` 字段
- `releases/README.md` 表格与页首
- 每个 Release 的正文
- 每次 intake 落进 `files/` 的文件本体或 `.about.md` 旁注
- 每份 `receipts/*.md` 回执头部
