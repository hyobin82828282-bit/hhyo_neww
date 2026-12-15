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

## 자동 실행 (작업 스케줄러: 주문 08:50 · 재고 17:20)

- `실행.bat 주문` = 재고는 건너뛰고 **주문만** 받아 저장·Supabase에 올립니다. 결과는 `주문_자동실행.log`
- `실행.bat 재고` = 주문은 건너뛰고 **로케이션재고만** 받아 Supabase에 올립니다. 웹 임박재고 화면이 이 데이터를 씁니다. 결과는 `재고_자동실행.log`
- 둘 다 질문·멈춤 없이 끝납니다.
- **등록: `작업등록.bat` 더블클릭** → 매일 08:50 "OMS 주문 자동수집", 17:20 "OMS 재고 자동수집" 작업이 만들어집니다 (다시 눌러도 덮어쓰기)
- 직접 설정할 때: 작업 스케줄러 > 작업 > 동작 > 편집 → **인수 추가**에 `주문` 또는 `재고` 입력 (다른 화주사는 `주문 빙그레`)
- **PC가 켜져 있고 로그인돼 있어야 실행됩니다** (화면 잠금은 괜찮음. 꺼짐·절전·로그아웃 상태면 그날은 건너뜀)
- 그냥 더블클릭하면 지금처럼 주문 + 재고를 받습니다.

## PC 없이 자동 실행 (GitHub Actions, 시험 중)

`.github/workflows/oms-orders.yml` = 매일 08:50(한국시간) GitHub 서버가 **주문만** 받아 Supabase에 올립니다. PC가 꺼져 있어도 됩니다.

1. 저장소 > Settings > Secrets and variables > Actions > **New repository secret** 으로 4개 등록: `OMS_ID`, `OMS_PW`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`
2. Actions 탭 > "OMS 주문 자동수집" > **Run workflow** 로 시험
3. 실패하면 그 실행 화면 아래 `debug-screen` 파일(화면 캡처)로 원인 확인

- 시작이 10~30분 늦을 수 있습니다. PC의 `osan_logistics.db`에는 쌓이지 않습니다 (Supabase만).
- OMS 로그인 보안 확인이 해외 서버를 막으면 동작하지 않습니다 → 그땐 작업 스케줄러 방식 사용
- 잘 되면 PC 작업 스케줄러의 "OMS 주문 자동수집"은 "사용 안 함"으로 (두 번 실행 방지)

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

**송장 조회 = 통합내역 + OMS 주문**
- 클레임 추가 · 택배사고 사진 · 고객반품에서 송장을 조회하면, 올린 통합내역을 먼저 찾고 없으면 `실행.bat`이 쌓은 OMS 주문(`outbound_raw`)에서 찾습니다.
- OMS 주문에서 찾으면 "OMS 주문에서 조회 완료"로 나오고, 날짜는 출고일이 아니라 주문확인일입니다.
- 이 기능을 켜려면 `supabase_setup.sql`을 SQL Editor에서 한 번 더 실행하세요. (로그인한 사람만 읽기 권한 + 상품코드 열 추가)

**구글 시트·드라이브 연동 (처음 한 번)**
1. https://console.cloud.google.com → 새 프로젝트 만들기
2. API 및 서비스 > 라이브러리 → **Google Sheets API**, **Google Drive API** 사용 설정
3. OAuth 동의 화면 → 외부 → 앱 이름 입력 → **테스트 사용자**에 쓸 구글 계정 추가 (게시 안 해도 됨)
4. 사용자 인증 정보 > 만들기 > OAuth 클라이언트 ID → 웹 애플리케이션 → 승인된 JavaScript 원본 `https://hyobin82828282-bit.github.io`
5. 클라이언트 ID는 `docs/supabase-db.js` 의 `GOOGLE_CLIENT_ID` 에 넣어 둠 → 홈페이지 오른쪽 아래 **🔗 구글 시트 연결** 클릭 → 구글 로그인·허용
   - 로그인은 약 1시간 유지. 끊기면 버튼이 다시 나오니 누르면 됨

**페이지를 고친 뒤**
Claude 채팅에서 **"페이지 업데이트해줘"** (osan-page-update 스킬) 또는 HTML 다운로드 후 `웹페이지_올리기.bat` 더블클릭.
다운로드 폴더의 가장 최근 `오산센터 물류 관리*.html` 을 넣고 GitHub 에 올립니다. 1~2분 뒤 반영.

점검: `node tests/supabase-db.check.js` → `OK`
