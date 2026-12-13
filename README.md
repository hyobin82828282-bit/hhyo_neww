# OMS 자동 수집 (oms_sync.py)

OMS 통합관리 주문 엑셀과 로케이션재고 엑셀을 받아 `osan_logistics.db`(SQLite)에 누적합니다.

## 처음 한 번 설치 (Windows cmd)

```
pip install playwright pandas openpyxl supabase python-calamine
```

- 크롬(Chrome)이 설치돼 있어야 합니다. (playwright 브라우저 설치는 필요 없음)

## 실행 (가장 쉬운 방법)

`실행.bat` 을 **더블클릭**하세요.

- 처음 한 번만 OMS 아이디·비밀번호를 물어봅니다. (같은 폴더 `oms_login.bat`에 저장, GitHub에는 안 올라감)
- 이어서 Supabase 주소·**service_role** 키를 물어봅니다. (`supabase_login.bat`에 저장, GitHub에는 안 올라감) 그냥 Enter면 업로드 안 함
  - 바꾸려면 `supabase_login.bat`을 지우고 다시 실행
- 화주사를 물으면 그냥 Enter = 목우촌, 다른 화주사는 이름 입력
- 끝나면 "아무 키나 누르면 창이 닫힙니다"가 나옵니다.
- 로그인 정보를 바꾸려면 `oms_login.bat`을 지우고 다시 실행하세요.

## 실행 (cmd로 직접)

1. `oms_sync.py`가 있는 폴더로 이동합니다. (예: 바탕화면 `OMS` 폴더)

```
cd /d %USERPROFILE%\Desktop\OMS
```

   팁: 탐색기에서 그 폴더를 열고 주소창에 `cmd` 입력 후 Enter 하면 바로 그 폴더에서 cmd가 열립니다.

2. **같은 cmd 창에서** 아래 3줄을 차례로 실행합니다. (`set`은 그 창에서만 유효)

```
set OMS_ID=아이디
set OMS_PW=비밀번호
python oms_sync.py
```

다른 화주사: `python oms_sync.py 빙그레` (기본 목우촌)

## 안 될 때

| 증상 | 해결 |
|---|---|
| `'oms_sync.py'은(는) 내부 또는 외부 명령...이 아닙니다` | 앞에 `python`을 붙이고(`python oms_sync.py`), 파일이 있는 폴더로 `cd` 한 뒤 실행 |
| `can't open file ... oms_sync.py` | 파일이 있는 폴더로 `cd` 후 실행 |
| `'python'은(는) 내부 또는 외부 명령...` | python.org에서 Python 설치 시 "Add python.exe to PATH" 체크 |
| `OMS_ID / OMS_PW 가 설정되지 않음` | 같은 cmd 창에서 `set` 후 실행 |
| `No module named ...` | `pip install playwright pandas openpyxl supabase python-calamine` |
| `크롬 연결 실패` | 열린 크롬 창을 모두 닫고 다시 실행 |
| `chrome.exe를 찾지 못함` | `CHROME_PATHS`에 크롬 경로 추가 |
| `테이블 키가 ...` | 예전 `osan_logistics.db` 삭제 후 재실행 |
| `Supabase 업로드 건너뜀` | `supabase_login.bat` 지우고 다시 실행해서 주소·키 입력 |
| `'...' 버튼 못 찾음` | 같은 폴더의 `debug_screen.png` 확인 |

## 웹페이지 (GitHub Pages)

`docs/index.html` = 오산센터 물류 관리 페이지. 데이터는 Supabase `docs` 테이블에 저장되어 여러 PC가 실시간 공유합니다.

**처음 한 번**
1. Supabase > SQL Editor 에서 `supabase_setup.sql` 실행 (`docs` 테이블 추가됨)
2. Supabase > Authentication > Users > Add user 로 쓸 사람 계정(이메일·비밀번호) 만들기
3. GitHub 저장소 > Settings > Pages > Branch `main`, 폴더 `/docs` > Save
4. `https://hyobin82828282-bit.github.io/hhyo_neww/` 열기 → Supabase 주소·**anon public** 키 입력(PC마다 처음 한 번) → 로그인
   - service 키는 절대 넣지 마세요 (`upload.py` 전용)

**페이지를 고친 뒤**
Claude 채팅에서 **"페이지 업데이트해줘"** (osan-page-update 스킬) 또는 HTML 다운로드 후 `웹페이지_올리기.bat` 더블클릭.
다운로드 폴더의 가장 최근 `오산센터 물류 관리*.html` 을 넣고 GitHub 에 올립니다. 1~2분 뒤 반영.

점검: `node tests/supabase-db.check.js` → `OK`
