@echo off
chcp 65001 >nul
rem 다운로드 폴더의 최신 "오산센터 물류 관리*.html" 을 GitHub Pages 에 올림
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update_page.ps1"
echo.
pause
