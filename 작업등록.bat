@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 재고 자동 실행 등록

rem 매일 17:20 에 "실행.bat 재고" (로케이션재고만) 를 실행하도록 Windows 작업 스케줄러에 등록
rem  - 로그인해 있을 때만 실행 (크롬 화면이 필요해서)
rem  - 다시 실행해도 같은 작업을 덮어씀 (중복 안 생김)

set "TASK=OMS 재고 자동수집"
schtasks /create /f /tn "%TASK%" /sc daily /st 17:20 /tr "\"%~dp0실행.bat\" 재고"
if errorlevel 1 (
    echo.
    echo 등록하지 못했어요. 이 파일을 마우스 오른쪽 - "관리자 권한으로 실행" 으로 다시 해 보세요.
) else (
    echo.
    echo 등록 완료: 매일 17:20 "%TASK%"
    echo 결과는 이 폴더의 재고_자동실행.log 에 쌓입니다.
    echo 지금 바로 시험하려면: schtasks /run /tn "%TASK%"
    echo.
    echo 예전에 직접 만든 17:20 작업이 있으면 작업 스케줄러에서 "사용 안 함" 으로 바꿔 주세요. ^(두 번 실행 방지^)
)
echo.
echo ===== 아무 키나 누르면 창이 닫힙니다 =====
pause >nul
