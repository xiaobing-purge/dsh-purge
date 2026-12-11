# AI 交流群 1132128572 ｜ https://github.com/xiaobing-purge/dsh-purge
param(
  [Parameter(Mandatory = $true)][string]$Token,
  [switch]$Api
)
# 一次激活：写 token 到 .secrets\token.txt（已 gitignore），然后立刻 preflight + sync
# 仓库根取脚本自己所在目录的上一级，不写死本机路径
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$t = $Token.Trim()
if ($t -notmatch '^(ghp_|github_pat_|gho_|ghu_|ghs_)') {
  Write-Host '[warn] token 前缀不像 GitHub PAT，继续写入但不保证可用' -ForegroundColor Yellow
}

New-Item -ItemType Directory -Force -Path (Join-Path $root '.secrets') | Out-Null
Set-Content -Path (Join-Path $root '.secrets\token.txt') -Value $t -NoNewline -Encoding ascii
Write-Host ('token written: {0} chars -> .secrets\token.txt' -f $t.Length) -ForegroundColor Green

node scripts/repo.mjs preflight
if ($LASTEXITCODE -ne 0) { Write-Host '[warn] preflight 非零退出' -ForegroundColor Yellow }

if ($Api) {
  node scripts/repo.mjs sync --api
} else {
  node scripts/repo.mjs sync
}
