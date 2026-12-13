@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem 다운로드 폴더의 가장 최근 "오산센터 물류 관리*.html" 을 docs\index.html 로 넣고 GitHub 에 올림
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$f = Get-ChildItem \"$env:USERPROFILE\Downloads\오산센터 물류 관리*.html\" | Sort-Object LastWriteTime -Descending | Select-Object -First 1;" ^
  "if (-not $f) { Write-Host '다운로드 폴더에 오산센터 물류 관리*.html 이 없습니다'; exit 1 };" ^
  "Write-Host ('가져온 파일: ' + $f.Name);" ^
  "$t = [IO.File]::ReadAllText($f.FullName);" ^
  "if ($t -notmatch 'supabase-db.js') { $t = $t -replace '(</title>)', ('$1' + [char]10 + '<script src=\"https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2\"></script>' + [char]10 + '<script src=\"supabase-db.js\"></script>') };" ^
  "[IO.File]::WriteAllText((Join-Path (Get-Location) 'docs\index.html'), $t, (New-Object Text.UTF8Encoding $false))"
if errorlevel 1 goto end
git pull --rebase -q
git add docs/index.html
git commit -q -m "웹페이지 갱신" && git push -q && echo 올렸습니다. 1~2분 뒤 GitHub Pages 주소에 반영됩니다.
:end
echo.
pause