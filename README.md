# OMS 자동 수집 (oms_sync.py)

OMS 통합관리 주문 엑셀과 로케이션재고 엑셀을 받아 `osan_logistics.db`(SQLite)에 누적합니다.

## 처음 한 번 설치 (Windows cmd)

```
pip install playwright pandas openpyxl
```

- 크롬(Chrome)이 설치돼 있어야 합니다. (playwright 브라우저 설치는 필요 없음)

## 실행

**같은 cmd 창에서** 아래 3줄을 차례로 실행합니다. (`set`은 그 창에서만 유효)

```
set OMS_ID=아이디
set OMS_PW=비밀번호
python oms_sync.py
```

다른 화주사: `python oms_sync.py 빙그레` (기본 목우촌)

## 안 될 때

| 증상 | 해결 |
|---|---|
| `OMS_ID / OMS_PW 가 설정되지 않음` | 같은 cmd 창에서 `set` 후 실행 |
| `No module named ...` | `pip install playwright pandas openpyxl` |
| `크롬 연결 실패` | 열린 크롬 창을 모두 닫고 다시 실행 |
| `chrome.exe를 찾지 못함` | `CHROME_PATHS`에 크롬 경로 추가 |
| `테이블 키가 ...` | 예전 `osan_logistics.db` 삭제 후 재실행 |
| `'...' 버튼 못 찾음` | 같은 폴더의 `debug_screen.png` 확인 |
