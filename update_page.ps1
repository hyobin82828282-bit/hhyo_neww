# 물류 관리 HTML 을 docs\index.html 로 넣고(Supabase 연결 2줄 추가) GitHub 에 올림
#   powershell -File update_page.ps1                 # 다운로드 폴더의 최신 "오산센터 물류 관리*.html"
#   powershell -File update_page.ps1 -Source x.html  # 지정한 파일 (Claude 스킬이 씀)
param([string]$Source, [string]$Note = "웹페이지 갱신", [switch]$NoPush)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not $NoPush) { git pull --rebase -q; if ($LASTEXITCODE) { throw "git pull 실패" } }

if (-not $Source) {
  $f = Get-ChildItem "$env:USERPROFILE\Downloads\오산센터 물류 관리*.html" -ErrorAction SilentlyContinue |
       Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $f) { throw "다운로드 폴더에 오산센터 물류 관리*.html 이 없습니다" }
  $Source = $f.FullName
}
Write-Host "가져온 파일: $Source"

$t = [IO.File]::ReadAllText($Source)
if ($t -notmatch '</title>') { throw "HTML 이 아닌 것 같습니다 (</title> 없음)" }
if ($t -notmatch 'supabase-db\.js') {
  $tags = "`n<script src=""https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2""></script>`n<script src=""supabase-db.js""></script>"
  $i = $t.IndexOf('</title>') + 8
  $t = $t.Insert($i, $tags)
}
# 앱 이름(ourbox)·아이콘: docs\manifest.webmanifest, docs\icons 를 씀
$t = ([regex]'<title>[^<]*</title>').Replace($t, '<title>ourbox</title>', 1)
if ($t -notmatch 'manifest\.webmanifest') {
  $icon = "`n<link rel=""manifest"" href=""manifest.webmanifest"">`n<link rel=""icon"" href=""icons/favicon.svg"" type=""image/svg+xml"">`n<link rel=""icon"" href=""icons/favicon-32.png"" sizes=""32x32"" type=""image/png"">`n<link rel=""apple-touch-icon"" href=""icons/apple-touch-icon.png"">"
  $i = $t.IndexOf('</title>') + 8
  $t = $t.Insert($i, $icon)
}
$dst = Join-Path $PSScriptRoot "docs\index.html"
[IO.File]::WriteAllText($dst, $t, (New-Object Text.UTF8Encoding $false))

if (-not (git status --porcelain docs/index.html)) { Write-Host "바뀐 내용 없음"; exit 0 }
if ($NoPush) { Write-Host "docs\index.html 갱신 (커밋 안 함)"; exit 0 }
git add docs/index.html
git commit -q -m $Note
git push -q
if ($LASTEXITCODE) { throw "push 실패 — 'gh auth login' 으로 GitHub 로그인했는지 확인" }
Write-Host "올렸습니다. 1~2분 뒤 GitHub Pages 에 반영됩니다."
