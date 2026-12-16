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

rem Supabase 업로드 정보: 처음 한 번만 물어보고 supabase_login.bat 에 저장 (그냥 Enter = 업로드 안 함)
if not exist "supabase_login.bat" (
    set "IN_URL="
    set "IN_KEY="
    echo Supabase 업로드 정보를 저장합니다. 업로드를 안 쓰려면 둘 다 그냥 Enter.
    set /p "IN_URL=Supabase 주소 (https://xxxx.supabase.co): "
    set /p "IN_KEY=Supabase service_role 키 (Settings - API): "
    call :save_supabase
    echo 저장 완료. 바꾸려면 supabase_login.bat 파일을 지우고 다시 실행하세요.
    echo.
)
call "supabase_login.bat"

where python >nul 2>nul && (set "PY=python") || (set "PY=py")

rem 재고 전용 모드: "실행.bat 재고" (작업 스케줄러 17:20 자동 실행용)
rem  → 로케이션재고만 받아 Supabase에 올림. 화주사 질문·마지막 멈춤 없음. 화주사는 "실행.bat 재고 빙그레"처럼 지정 (기본 목우촌)
if /i "%~1"=="재고" (
    set "PYTHONIOENCODING=utf-8"
    set "PYTHONUNBUFFERED=1"
    echo ===== %date% %time% >> "재고_자동실행.log"
    %PY% oms_sync.py --stock-only %~2 >> "재고_자동실행.log" 2>&1
    exit /b
)

rem 주문 전용 모드: "실행.bat 주문" (작업 스케줄러 08:50 자동 실행용)
rem  → 주문만 받아 저장·Supabase 업로드. 질문·멈춤 없음. 화주사는 "실행.bat 주문 빙그레"처럼 지정 (기본 목우촌)
if /i "%~1"=="주문" (
    set "PYTHONIOENCODING=utf-8"
    set "PYTHONUNBUFFERED=1"
    echo ===== %date% %time% >> "주문_자동실행.log"
    %PY% oms_sync.py --orders-only %~2 >> "주문_자동실행.log" 2>&1
    exit /b
)

rem 화주사 (그냥 Enter = 목우촌)
set "SHIPPER="
set /p "SHIPPER=화주사 이름 (그냥 Enter = 목우촌): "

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

:save_supabase
setlocal EnableDelayedExpansion
> "supabase_login.bat" (
    echo @set "SUPABASE_URL=!IN_URL!"
    echo @set "SUPABASE_SERVICE_KEY=!IN_KEY!"
)
endlocal
exit /b
