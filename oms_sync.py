"""
OMS(oms.ourbox.co.kr) 주문관리 > 통합관리 엑셀 다운로드 → SQLite 누적

실행 (cmd):
  set OMS_ID=아이디
  set OMS_PW=비밀번호
  python oms_sync.py

자동화 브라우저는 로그인 보안 확인에서 막히므로,
스크립트가 '일반 크롬'을 직접 띄우고(원격 조작 포트 9222) 거기에 연결해서 작업함.
"""
import os
import time
import subprocess
import sys
import sqlite3
import pandas as pd
from playwright.sync_api import sync_playwright

DOWNLOAD_DIR = "./downloads"
DB_PATH = "./osan_logistics.db"
TABLE = "outbound_history"

LOGIN_URL = "https://oms.ourbox.co.kr/om/login/login.do"
MAIN_URL = "https://oms.ourbox.co.kr/om/main.do"
PROFILE_DIR = os.path.abspath("./oms_chrome")  # 로그인 세션 저장 폴더 (공유 금지)
CDP_PORT = 9222
CHROME_PATHS = [
    os.environ.get("CHROME_PATH", ""),  # 직접 지정할 때
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
    "/usr/bin/google-chrome",  # GitHub Actions(리눅스)
]
IN_ACTIONS = os.environ.get("GITHUB_ACTIONS") == "true"  # GitHub 서버에서 실행 중
LOCATION_STOCK_URL = "https://oms.ourbox.co.kr/wm/stock/sach/sachList.do"  # 비우면 메뉴 클릭으로 이동
MANAGE_URL = "https://oms.ourbox.co.kr/om/order/manage/manageList.do"
OMS_ID = os.environ.get("OMS_ID", "")
OMS_PW = os.environ.get("OMS_PW", "")
if not OMS_ID or not OMS_PW:
    sys.exit("OMS_ID / OMS_PW 가 설정되지 않음.\n"
             "같은 cmd 창에서 먼저 실행하세요:\n"
             "  set OMS_ID=아이디\n  set OMS_PW=비밀번호\n  python oms_sync.py")
# 화주사: 기본 목우촌, 실행할 때 이름을 붙이면 그 화주사로 (예: python oms_sync.py 빙그레)
# --stock-only : 주문은 건너뛰고 로케이션재고만 (예: 17시20분 자동 실행, 임박재고 기준)
# --orders-only: 로케이션재고는 건너뛰고 주문만 (예: 8시50분 자동 실행)
STOCK_ONLY = "--stock-only" in sys.argv[1:]
ORDERS_ONLY = "--orders-only" in sys.argv[1:]
_ARGS = [a for a in sys.argv[1:] if a not in ("--stock-only", "--orders-only")]
SHIPPER = _ARGS[0] if _ARGS else "목우촌"

DOWNLOAD_REASON = "ddddd"  # 다운로드 사유

# 출고 테이블: 주문번호+송장+상품 단위로 묶고 수량 합산 (송장 빈 행 제외)
KEY_COLS = ["주문번호", "주문송장번호", "상품코드"]
QTY_COL = "주문수량"

# 반품 테이블: 반품 줄은 송장이 비어 있어 OMS 행 고유번호로 구분
RETURN_TABLE = "return_history"

# 로케이션재고 테이블: 날짜별 스냅샷 (같은 날 다시 받으면 그날 데이터 교체)
STOCK_TABLE = "location_stock"
RETURN_KEY = ["주문일련번호"]


# ---------------------------------------------------------------- 1. 다운로드
def logout(page):
    """ERROR 화면(로그인 해제) → 사람 모양 아이콘 → 로그아웃"""
    print("로그인 해제 화면 감지 → 로그아웃 후 다시 로그인")
    try:
        page.locator("header img, .navbar img").last.click(timeout=5000)
        page.get_by_text("로그아웃", exact=True).first.click(timeout=5000)
        page.wait_for_url("**/login**", timeout=15000)
    except Exception:
        # 아이콘을 못 찾으면 쿠키를 지워 강제로 로그아웃 상태로 만듦
        page.context.clear_cookies()
        page.goto(LOGIN_URL)


def ensure_login(page):
    page.goto(MAIN_URL)
    if "error" in page.url or page.get_by_text("로그인이 해제").count():
        logout(page)
    if "login" in page.url:
        page.locator('input[type="text"]').first.fill(OMS_ID)
        page.locator('input[type="password"]').first.fill(OMS_PW)
        # 보안 확인이 자동 통과되면(응답 토큰이 채워지면) 로그인 버튼 자동 클릭
        print("보안 확인 대기 중... (안 넘어가면 크롬 창에서 직접 체크 + 로그인)")
        captcha_ok = """() => { const t = document.querySelector('[name="cf-turnstile-response"]');
                                return !t || t.value.length > 0; }"""
        deadline = time.time() + 300  # 최대 5분
        last_click = 0
        while "main.do" not in page.url:
            if time.time() > deadline:
                page.screenshot(path=os.path.abspath("debug_screen.png"))
                raise RuntimeError("로그인 5분 초과 (보안 확인을 못 넘었을 수 있음, debug_screen.png 확인)")
            # '중복 로그인' 팝업 → 확인 (기존 로그인 해제)
            dup = page.get_by_text("중복 로그인")
            if dup.count() and dup.first.is_visible():
                print("중복 로그인 팝업 → 확인")
                page.get_by_role("button", name="확인", exact=True).last.click()
                page.wait_for_timeout(1500)
                last_click = 0  # 확인 후 로그인 버튼 다시 누르도록
                continue
            # 보안 확인 통과됐으면 로그인 버튼 클릭 (5초 간격으로만)
            if "login" in page.url and time.time() - last_click > 5:
                try:
                    if page.evaluate(captcha_ok):
                        page.get_by_role("button", name="로그인").first.click(timeout=3000)
                        last_click = time.time()
                except Exception:
                    pass  # 페이지 이동 중이면 다음 반복에서 재시도
            page.wait_for_timeout(1000)
        print("로그인 완료 — 세션 저장됨")


def select_shipper(page):
    """상단 입력칸에 화주사명 입력 → '선택하세요' 목록(#pwn_header_change)에서 선택"""
    select = page.locator("#pwn_header_change")
    option = select.locator("option", has_text=SHIPPER).first

    # 목록에 이미 있으면 바로 선택, 없으면 바로 앞 '보이는' 입력칸에 검색어 입력
    if not option.count():
        shipper_input = select.locator(
            "xpath=preceding::input[not(@type='hidden')][1]")
        shipper_input.fill(SHIPPER)
        shipper_input.press("Enter")

    try:
        option.wait_for(state="attached", timeout=15000)
    except Exception:
        names = select.locator("option").all_inner_texts()
        raise RuntimeError(f"화주사 목록에 '{SHIPPER}' 없음. 현재 목록: {names}")
    select.select_option(value=option.get_attribute("value"))
    page.wait_for_load_state("networkidle")
    print(f"화주사 선택: {option.inner_text().strip()}")


def start_chrome():
    """일반 크롬을 원격 조작 포트를 열어 실행 (자동화 표시 없음 → 보안 확인 통과)"""
    chrome = next((c for c in CHROME_PATHS if c and os.path.exists(c)), None)
    if not chrome:
        raise RuntimeError("chrome.exe를 찾지 못함. CHROME_PATHS에 크롬 경로 추가 필요")
    subprocess.Popen([
        chrome, f"--remote-debugging-port={CDP_PORT}", f"--user-data-dir={PROFILE_DIR}",
        "--no-first-run", "--no-default-browser-check", MAIN_URL,
    ])
    time.sleep(3)


def connect_chrome(p):
    url = f"http://localhost:{CDP_PORT}"
    try:
        return p.chromium.connect_over_cdp(url)  # 이미 띄워둔 크롬이 있으면 재사용
    except Exception:
        start_chrome()
        for _ in range(10):
            try:
                return p.chromium.connect_over_cdp(url)
            except Exception:
                time.sleep(1)
        raise RuntimeError("크롬 연결 실패. 열려 있는 크롬 창을 모두 닫고 다시 실행해 주세요")


def click_text(page, text, scope=None, timeout=20000):
    """버튼/링크/input 중 글자가 text인 '보이는' 요소를 찾아 클릭. 못 찾으면 화면 정보 남김"""
    root = scope or page
    candidates = [
        root.get_by_role("button", name=text, exact=True),
        root.get_by_role("link", name=text, exact=True),
        root.locator(f"input[value='{text}']"),
        root.locator(f"button:has-text('{text}')"),
        root.locator(f"a:has-text('{text}')"),
        root.get_by_text(text, exact=True),
    ]
    end = time.time() + timeout / 1000
    while time.time() < end:
        for loc in candidates:
            for i in range(loc.count()):
                el = loc.nth(i)
                if el.is_visible():
                    el.click()
                    return
        page.wait_for_timeout(500)

    # 실패: 현재 화면에 보이는 버튼 글자 + 스크린샷 저장
    shot = os.path.abspath("debug_screen.png")
    page.screenshot(path=shot, full_page=True)
    texts = page.locator("button:visible, a.btn:visible, input[type=button]:visible").all_inner_texts()
    texts = [t.strip() for t in texts if t.strip()]
    raise RuntimeError(f"'{text}' 버튼 못 찾음. 현재 주소: {page.url}\n"
                       f"보이는 버튼: {texts[:40]}\n화면 캡처: {shot}")


def wait_search_done(page, max_sec=180):
    """검색 결과 대기: 서버 통신이 멈추고(networkidle) 로딩 표시가 없으면 완료"""
    print("검색 결과 기다리는 중...")
    start = time.time()
    try:
        page.wait_for_load_state("networkidle", timeout=max_sec * 1000)
    except Exception:
        print("⚠ 통신 대기 시간 초과 — 그대로 진행")
    spinner = page.locator(".loading:visible, .loader:visible, .spinner:visible, .blockUI:visible")
    while spinner.count() and time.time() - start < max_sec:
        page.wait_for_timeout(1000)
    page.wait_for_timeout(5000)  # 표 그리는 시간 여유
    print(f"검색 완료 ({int(time.time() - start)}초)")


def export_excel(page, label, menu_item=None, max_sec=300):
    """'엑셀 다운로드' 클릭 → (메뉴 항목) → 사유 팝업이면 입력·저장 → 파일 저장.
    '데이터가 없습니다' 팝업이면 조회 덜 끝난 것 → OK 후 10초 뒤 재시도"""
    downloads = []

    def on_download(d):  # 내장 함수(list.append)는 최신 playwright에서 핸들러로 못 씀
        downloads.append(d)

    page.on("download", on_download)
    reason = page.locator("textarea:visible").first
    no_data = page.get_by_text("데이터가 없습니다")
    end = time.time() + max_sec
    try:
        while not downloads:
            if time.time() > end:
                raise RuntimeError(f"[{label}] {max_sec}초 기다려도 엑셀 다운로드 안 됨")
            click_text(page, "엑셀 다운로드")
            if menu_item:
                click_text(page, menu_item)
            for _ in range(30):  # 다운로드 / 사유 팝업 / 데이터 없음 중 하나 기다림
                if downloads or reason.count() or (no_data.count() and no_data.first.is_visible()):
                    break
                page.wait_for_timeout(1000)
            if downloads:
                break
            if reason.count():
                reason.fill(DOWNLOAD_REASON)
                click_text(page, "저장")  # 화면에 보이는 '저장'은 팝업 것 하나뿐
                for _ in range(180):  # 파일 생성 최대 3분
                    if downloads:
                        break
                    page.wait_for_timeout(1000)
                continue
            if no_data.count() and no_data.first.is_visible():
                print(f"[{label}] 아직 조회 중 (데이터 없음 팝업) → 10초 후 재시도")
                click_text(page, "OK")
                page.wait_for_timeout(10000)
    finally:
        page.remove_listener("download", on_download)

    file_path = os.path.abspath(os.path.join(DOWNLOAD_DIR, f"{label}_{SHIPPER}_{int(time.time())}.xlsx"))
    downloads[0].save_as(file_path)
    print(f"[{label}] 다운로드 완료: {file_path}")
    return file_path


def open_oms_page(p):
    browser = connect_chrome(p)
    context = browser.contexts[0]
    # 이미 열린 OMS 탭이 있으면 재사용, 없으면 새 탭 (탭·크롬 창은 끝나도 닫지 않음)
    page = next((pg for pg in context.pages if "oms.ourbox.co.kr" in pg.url), None) \
        or context.new_page()
    page.bring_to_front()
    page.set_default_timeout(30000)
    return page


def download_orders(page):
    """① 주문관리 > 통합관리 > 검색 > 엑셀 다운로드 > 일반(주문상품 기준)"""
    page.goto(MANAGE_URL)
    page.wait_for_load_state("networkidle")
    click_text(page, "검색")
    wait_search_done(page)
    return export_excel(page, "통합관리", menu_item="일반(주문상품 기준)")


def download_location_stock(page):
    """② 재고관리 > 재고 현황 > 로케이션재고 > (검색) > 엑셀 다운로드"""
    if LOCATION_STOCK_URL:
        page.goto(LOCATION_STOCK_URL)
    else:  # 주소 모르면 왼쪽 메뉴 클릭으로 이동
        click_text(page, "재고 관리")
        page.wait_for_timeout(500)
        click_text(page, "재고 현황")
        page.wait_for_timeout(500)
        click_text(page, "로케이션재고")
    page.wait_for_load_state("networkidle")
    try:
        click_text(page, "검색", timeout=5000)
        wait_search_done(page)
    except RuntimeError:
        pass  # 검색 버튼 없으면 바로 다운로드
    return export_excel(page, "로케이션재고")


# ---------------------------------------------------------------- 2. DB 누적
def q(c):
    return '"' + c.replace('"', '""') + '"'


def upsert(conn, table, df, key):
    """table에 df 저장. 키 같으면 최신값으로 갱신. (신규, 갱신) 건수 반환"""
    cols = list(df.columns)
    conn.execute(f"""
        CREATE TABLE IF NOT EXISTS {table} (
            {", ".join(f"{q(c)} TEXT" for c in cols)},
            loaded_at  TEXT,
            updated_at TEXT,
            PRIMARY KEY ({", ".join(map(q, key))})
        )""")

    # 기존 테이블의 키가 다르면 중단 (예전 방식으로 만든 DB)
    pk = [r[1] for r in sorted(conn.execute(f"PRAGMA table_info({table})"), key=lambda r: r[5]) if r[5]]
    if pk != key:
        raise RuntimeError(f"{table} 테이블 키가 {pk} (현재 설정 {key}). "
                           f"예전 DB 파일({DB_PATH})을 지우고 다시 실행하세요")

    existing = {r[1] for r in conn.execute(f"PRAGMA table_info({table})")}
    for c in cols:  # 엑셀에 새 열이 생기면 자동 추가
        if c not in existing:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {q(c)} TEXT")

    before = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
    non_key = [c for c in cols if c not in key]
    conn.executemany(f"""
        INSERT INTO {table} ({", ".join(map(q, cols))}, loaded_at, updated_at)
        VALUES ({", ".join("?" * len(cols))}, datetime('now','localtime'), datetime('now','localtime'))
        ON CONFLICT ({", ".join(map(q, key))}) DO UPDATE SET
          {", ".join(f"{q(c)}=excluded.{q(c)}" for c in non_key)},
          updated_at = datetime('now','localtime')
    """, df.itertuples(index=False, name=None))
    added = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] - before
    return added, len(df) - added


def save_to_sqlite(file_path):
    df = pd.read_excel(file_path, dtype=str).fillna("")
    df.columns = [c.strip() for c in df.columns]
    df = df.drop(columns=["No", "No."], errors="ignore")  # 화면 순번이라 저장 불필요
    for c in df.columns:
        df[c] = df[c].str.strip()

    if df.empty:
        print("저장할 데이터 없음")
        return

    is_return = df["주문상태"] == "반품"
    ret = df[is_return].copy()
    out = df[~is_return & (df["주문송장번호"] != "")].copy()
    skipped = (~is_return & (df["주문송장번호"] == "")).sum()

    # ---- 출고: 주문번호+송장+상품코드 기준 수량 합산, 나머지 열은 첫 행 값
    out[QTY_COL] = pd.to_numeric(out[QTY_COL], errors="coerce").fillna(0)
    agg = {c: "first" for c in out.columns if c not in KEY_COLS}
    agg[QTY_COL] = "sum"
    merged_lines = out.groupby(KEY_COLS).size().rename("합산행수")
    out = out.groupby(KEY_COLS, as_index=False).agg(agg)
    out = out.merge(merged_lines.reset_index(), on=KEY_COLS)
    out[QTY_COL] = out[QTY_COL].astype(int).astype(str)
    out["합산행수"] = out["합산행수"].astype(str)

    # ---- 반품: 원주문송장번호 열 추가 (DB 저장 후 출고 테이블에서 채움)
    ret["원주문송장번호"] = ""

    with sqlite3.connect(DB_PATH) as conn:
        o_new, o_upd = upsert(conn, TABLE, out, KEY_COLS)
        r_new, r_upd = upsert(conn, RETURN_TABLE, ret, RETURN_KEY) if len(ret) else (0, 0)

        # 원주문 송장 찾기: ①주문번호+상품주문번호 ②없으면 주문번호+상품코드
        # (오늘 파일에 없던 원주문도 DB에 예전 데이터가 있으면 찾음)
        # 반품이 한 번도 없었으면 반품 테이블이 없음 → 건너뜀
        has_ret = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (RETURN_TABLE,)).fetchone()
        missing = 0
        if has_ret:
            for match in (["주문번호", "상품주문번호"], ["주문번호", "상품코드"]):
                cond = " AND ".join(f"o.{q(c)} = {RETURN_TABLE}.{q(c)}" for c in match)
                conn.execute(f"""
                    UPDATE {RETURN_TABLE} SET 원주문송장번호 = (
                        SELECT group_concat(DISTINCT o.주문송장번호) FROM {TABLE} o WHERE {cond})
                    WHERE COALESCE(원주문송장번호, '') = ''
                      AND EXISTS (SELECT 1 FROM {TABLE} o WHERE {cond})""")
            missing = conn.execute(f"""SELECT COUNT(*) FROM {RETURN_TABLE}
                                       WHERE COALESCE(원주문송장번호,'') = ''""").fetchone()[0]
        o_total = conn.execute(f"SELECT COUNT(*) FROM {TABLE}").fetchone()[0]

    print(f"출고 DB: 신규 {o_new} / 갱신 {o_upd} / 누적 {o_total}  "
          f"(송장 없는 행 {skipped}개 제외)")
    print(f"반품 DB: 신규 {r_new} / 갱신 {r_upd}  (원주문 송장 못 찾음 {missing}건)")


def save_location_stock(file_path):
    """로케이션재고는 '그날 상태' 기록 → 스냅샷일자+화주사 단위로 통째 교체"""
    # 엑셀 위쪽에 제목·검색조건 줄이 있음 → 'No'와 '상품코드'가 있는 줄을 머리글로 사용
    raw = pd.read_excel(file_path, header=None, dtype=str).fillna("")
    hdr = next(i for i, row in raw.iterrows()
               if "No" in row.str.strip().values and "상품코드" in row.str.strip().values)
    df = raw.iloc[hdr + 1:].copy()
    df.columns = [str(c).strip() for c in raw.iloc[hdr]]
    df = df.loc[:, [c for c in df.columns if c]]  # 이름 없는 열 제거
    for c in df.columns:
        df[c] = df[c].str.strip()
    df = df[df["상품코드"] != ""].drop(columns=["No"], errors="ignore")
    for c in [c for c in df.columns if c.endswith("수량")]:  # '3,860' → '3860'
        df[c] = df[c].str.replace(",", "", regex=False)
    today = time.strftime("%Y-%m-%d")
    df.insert(0, "스냅샷일자", today)
    df.insert(1, "수집화주사", SHIPPER)
    cols = list(df.columns)

    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(f"""CREATE TABLE IF NOT EXISTS {STOCK_TABLE} (
            {", ".join(f"{q(c)} TEXT" for c in cols)}, loaded_at TEXT)""")
        existing = {r[1] for r in conn.execute(f"PRAGMA table_info({STOCK_TABLE})")}
        for c in cols:
            if c not in existing:
                conn.execute(f"ALTER TABLE {STOCK_TABLE} ADD COLUMN {q(c)} TEXT")
        removed = conn.execute(f"DELETE FROM {STOCK_TABLE} WHERE 스냅샷일자=? AND 수집화주사=?",
                               (today, SHIPPER)).rowcount
        conn.executemany(
            f"""INSERT INTO {STOCK_TABLE} ({", ".join(map(q, cols))}, loaded_at)
                VALUES ({", ".join("?" * len(cols))}, datetime('now','localtime'))""",
            df.itertuples(index=False, name=None))
    note = f" (오늘 먼저 받은 {removed}행 교체)" if removed else ""
    total = pd.to_numeric(df.get("재고수량", pd.Series(dtype=str)), errors="coerce").sum()
    print(f"로케이션재고 DB: {today} {len(df)}행 / 재고수량 합계 {int(total):,} 저장{note}")
    return df.drop(columns=["스냅샷일자", "수집화주사"]), today


def supabase_ready():
    if os.environ.get("SUPABASE_URL") and os.environ.get("SUPABASE_SERVICE_KEY"):
        return True
    if IN_ACTIONS:
        raise RuntimeError("GitHub Secrets에 SUPABASE_URL / SUPABASE_SERVICE_KEY 를 넣어 주세요")
    print("Supabase 업로드 건너뜀 (SUPABASE_URL / SUPABASE_SERVICE_KEY 미설정)")
    return False


def upload_to_supabase(file_path):
    """방금 받은 통합관리 엑셀을 Supabase(outbound_raw)에도 올림 (upload.py 사용)"""
    if not supabase_ready():
        return
    try:
        from upload import upload
        print(f"Supabase 업로드: {file_path}")
        upload(file_path, SHIPPER)
    except (Exception, SystemExit) as e:  # 업로드 실패해도 나머지 수집은 계속
        print(f"Supabase 업로드 실패: {e}")
        if IN_ACTIONS:  # 서버 실행은 실패로 표시해야 알 수 있음
            raise


def upload_stock_to_supabase(df, snap_date):
    """로케이션재고를 Supabase(stock_snapshot)에도 올림. 같은 날 다시 하면 그날 것만 교체"""
    if not supabase_ready():
        return
    try:
        from upload import upload_stock
        upload_stock(df, snap_date, SHIPPER)
    except (Exception, SystemExit) as e:
        print(f"Supabase 재고 업로드 실패: {e}")
        if IN_ACTIONS:
            raise


def main():
    os.makedirs(DOWNLOAD_DIR, exist_ok=True)
    with sync_playwright() as p:
        page = open_oms_page(p)
        ensure_login(page)
        select_shipper(page)
        if STOCK_ONLY:
            print("로케이션재고만 받습니다 (주문 건너뜀)")
        else:
            order_file = download_orders(page)
            save_to_sqlite(order_file)  # 받자마자 저장 (뒤 단계 실패해도 남음)
            upload_to_supabase(order_file)
        if ORDERS_ONLY:
            print("주문만 받습니다 (로케이션재고 건너뜀)")
            return
        stock_df, snap_date = save_location_stock(download_location_stock(page))
        upload_stock_to_supabase(stock_df, snap_date)


if __name__ == "__main__":
    main()
