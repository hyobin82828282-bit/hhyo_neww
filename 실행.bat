@echo off
chcp 65001 >nul
cd /d "%~dp0"
title OMS 자동 수집

rem 로그인 정보: 처음 한 번만 물어보고 같은 폴더의 oms_login.bat 에 저장 (GitHub에는 안 올라감)
if not exist "oms_login.bat" (
    echo 처음 실행이라 OMS 로그인 정보를 저장합니다.
    set /p "IN_ID=OMS 아이디: "
    set /p "IN_PW=OMS 비밀번호: "
    call :save_login
    echo 저장 완료. 바꾸려면 oms_login.bat 파일을 지우고 다시 실행하세요.
    echo.
)
call "oms_login.bat"

rem 화주사 (그냥 Enter = 목우촌)
set "SHIPPER="
set /p "SHIPPER=화주사 이름 (그냥 Enter = 목우촌): "

where python >nul 2>nul && (set "PY=python") || (set "PY=py")
%PY% oms_sync.py %SHIPPER%

echo.
echo ===== 끝났습니다. 아무 키나 누르면 창이 닫힙니다 =====
pause >nul
exit /b

:save_login
setlocal EnableDelayedExpansion
> "oms_login.bat" (
    echo @set "OMS_ID=!IN_ID!"
    echo @set "OMS_PW=!IN_PW!"
)
endlocal
exit /b
