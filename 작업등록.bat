@echo off
chcp 65001 >nul
cd /d "%~dp0"
title OMS 자동 실행 등록

rem Windows 작업 스케줄러에 두 작업 등록
rem  - 매일 08:50 "실행.bat 주문" (주문만)
rem  - 매일 17:20 "실행.bat 재고" (로케이션재고만)
rem  - 로그인해 있을 때만 실행 (크롬 화면이 필요해서)
rem  - 다시 실행해도 같은 작업을 덮어씀 (중복 안 생김)

set "FAIL="
set "TASK1=OMS 주문 자동수집"
schtasks /create /f /tn "%TASK1%" /sc daily /st 08:50 /tr "\"%~dp0실행.bat\" 주문" || set "FAIL=1"
set "TASK2=OMS 재고 자동수집"
schtasks /create /f /tn "%TASK2%" /sc daily /st 17:20 /tr "\"%~dp0실행.bat\" 재고" || set "FAIL=1"

echo.
if defined FAIL (
    echo 등록하지 못한 작업이 있어요. 이 파일을 마우스 오른쪽 - "관리자 권한으로 실행" 으로 다시 해 보세요.
) else (
    echo 등록 완료
    echo   매일 08:50 "%TASK1%"  -^> 결과: 주문_자동실행.log
    echo   매일 17:20 "%TASK2%"  -^> 결과: 재고_자동실행.log
    echo 지금 바로 시험하려면: schtasks /run /tn "%TASK1%"
    echo.
    echo 예전에 직접 만든 같은 시간 작업이 있으면 작업 스케줄러에서 "사용 안 함" 으로 바꿔 주세요. ^(두 번 실행 방지^)
)
echo.
echo ===== 아무 키나 누르면 창이 닫힙니다 =====
pause >nul
