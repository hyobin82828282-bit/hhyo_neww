import os
import sys
import time
import pandas as pd
from supabase import create_client

supabase = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])

# 왼쪽: OMS 주문관리 > 통합관리 엑셀 열 이름 / 오른쪽: Supabase 열 이름
COLS = {
    "주문송장번호": "tracking_no",
    "주문번호": "order_id",
    "주문확인일시": "out_date",
    "채널명": "channel",
    "수취인 명": "receiver",
    "상품명": "item_name",
    "주문수량": "qty",
    "결제 금액": "paid_amount",
}


def upload(file_path):
    df = pd.read_excel(file_path, engine="calamine")
    df.columns = df.columns.str.strip()          # 헤더 공백 제거

    missing = [c for c in COLS if c not in df.columns]
    if missing:
        sys.exit(f"엑셀에 없는 열: {missing}\n실제 열: {list(df.columns)}")

    codes = df["상품코드"] if "상품코드" in df.columns else pd.Series("", index=df.index)
    df = df[list(COLS)].rename(columns=COLS)

    # 번호가 숫자로 망가지는 것 방지 (689012345678.0 → 689012345678)
    for c in ["tracking_no", "order_id"]:
        df[c] = (df[c].astype(str).str.replace(r"\.0$", "", regex=True).str.strip()
                 .replace({"nan": None, "None": None, "": None}))

    # 송장 없는 행 제외
    df = df.dropna(subset=["tracking_no"])

    df["out_date"] = pd.to_datetime(df["out_date"], errors="coerce").dt.strftime("%Y-%m-%d")
    df["qty"] = pd.to_numeric(df["qty"], errors="coerce").astype("Int64")
    # 금액: "12,300" 같은 쉼표 제거 후 숫자로
    df["paid_amount"] = pd.to_numeric(
        df["paid_amount"].astype(str).str.replace(",", "").str.strip(), errors="coerce")

    # 합포장 줄번호: 엑셀 행 순서가 바뀌어도 같은 번호가 나오게 정렬 후 1, 2, 3...
    df["_code"] = codes.loc[df.index].astype(str)
    df = df.sort_values(["tracking_no", "order_id", "_code", "item_name", "qty"],
                        kind="stable", na_position="last")
    df["line_no"] = df.groupby("tracking_no").cumcount() + 1
    df = df.drop(columns="_code")
    df["item_code"] = (codes.loc[df.index].astype(str).str.replace(r"\.0$", "", regex=True).str.strip()
                       .replace({"nan": None, "None": None, "": None}))

    records = df.astype(object).where(df.notna(), None).to_dict(orient="records")
    if not records:
        print("올릴 데이터가 없습니다 (송장번호가 있는 행 0건).")
        return

    # 송장 단위 '지우고 다시 넣기'를 Supabase 함수(replace_outbound) 하나로 처리
    #  → 묶음마다 전부 성공 or 전부 취소. 끊겨도 기존 데이터 그대로, 다시 실행하면 이어짐
    trackings = list(dict.fromkeys(r["tracking_no"] for r in records))
    done = 0
    for i in range(0, len(trackings), 200):
        chunk = set(trackings[i:i + 200])
        batch = [r for r in records if r["tracking_no"] in chunk]
        for attempt in range(1, 4):  # 네트워크 끊김 대비 3번까지 재시도
            try:
                supabase.rpc("replace_outbound", {"rows": batch}).execute()
                break
            except Exception as e:
                if attempt == 3:
                    raise RuntimeError(f"{done}건까지 반영, 나머지 실패 (다시 실행하면 됨): {e}")
                print(f"  재시도 {attempt}/2: {e}")
                time.sleep(3 * attempt)
        done += len(batch)
        print(f"{done} / {len(records)}건 완료")


# oms_sync.py 와 같은 폴더에 두면, 그 폴더의 downloads 를 그대로 씀
DOWNLOAD_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "downloads")


def latest_excel(folder=DOWNLOAD_DIR):
    """oms_sync.py 가 받은 '통합관리_화주사_시각.xlsx' 중 가장 최근 파일"""
    if not os.path.isdir(folder):
        sys.exit(f"폴더가 없습니다: {folder}\nupload.py 를 oms_sync.py 와 같은 폴더에 두세요.")
    files = [os.path.join(folder, f) for f in os.listdir(folder)
             if f.startswith("통합관리") and f.lower().endswith(".xlsx")]
    if not files:
        sys.exit(f"{folder} 에 통합관리 엑셀이 없습니다. oms_sync.py 를 먼저 실행하세요.")
    return max(files, key=os.path.getmtime)


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else latest_excel()
    print(f"업로드 파일: {path}")
    upload(path)
