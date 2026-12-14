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


def upload(file_path, shipper="목우촌"):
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

    df["shipper"] = shipper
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


# ---------------------------------------------------------------- 로케이션재고
# 엑셀 열 이름 후보 (앞에 있는 것부터 사용). 나머지 열은 전부 extra 에 보관
STOCK_COLS = {
    "item_code":   ["상품코드"],
    "item_name":   ["상품명"],
    "location":    ["로케이션", "로케이션코드", "로케이션명"],
    "lot_no":      ["LOT", "LOT번호", "로트", "로트번호"],
    "expire_date": ["유통기한", "소비기한", "유효기한", "유통기한일자"],
    "qty":         ["재고수량", "현재고", "수량"],
    "avail_qty":   ["가용수량"],
}


def _clean(v):
    v = "" if v is None else str(v).strip()
    return None if v in ("", "nan", "None") else v


def stock_records(df):
    """로케이션재고 DataFrame(열 이름 = 엑셀 머리글) → stock_snapshot 행 목록"""
    found = {k: next((c for c in cands if c in df.columns), None) for k, cands in STOCK_COLS.items()}
    if not found["item_code"]:
        raise RuntimeError(f"로케이션재고에 '상품코드' 열이 없음. 실제 열: {list(df.columns)}")
    lost = [k for k in ("location", "qty", "avail_qty") if not found[k]]
    if lost:
        print(f"  주의: {lost} 열을 못 찾음 (extra 에만 저장). 실제 열: {list(df.columns)}")
    used = {c for c in found.values() if c}
    rows = []
    for _, r in df.iterrows():
        rec = {k: _clean(r[c]) if c else None for k, c in found.items()}
        if not rec["item_code"]:
            continue
        rec["item_code"] = rec["item_code"].removesuffix(".0")
        for k in ("qty", "avail_qty"):
            q = pd.to_numeric(str(rec[k] or "").replace(",", ""), errors="coerce")
            rec[k] = 0 if pd.isna(q) else int(q)
        d = pd.to_datetime(rec["expire_date"], errors="coerce")
        rec["expire_date"] = None if pd.isna(d) else d.strftime("%Y-%m-%d")
        rec["extra"] = {c: v for c in df.columns if c not in used and (v := _clean(r[c])) is not None}
        rows.append(rec)
    return rows


def upload_stock(df, snap_date, shipper="목우촌"):
    """그날·그 화주사 재고를 Supabase stock_snapshot 에 통째로 교체 (replace_stock 함수, 한 트랜잭션)"""
    rows = stock_records(df)
    for attempt in range(1, 4):
        try:
            n = supabase.rpc("replace_stock",
                             {"p_date": snap_date, "p_shipper": shipper, "rows": rows}).execute().data
            break
        except Exception as e:
            if attempt == 3:
                raise RuntimeError(f"재고 업로드 실패 (기존 데이터 그대로, 다시 실행하면 됨): {e}")
            print(f"  재시도 {attempt}/2: {e}")
            time.sleep(3 * attempt)
    print(f"Supabase 재고: {snap_date} {shipper} {n}행 저장 / 재고수량 {sum(r['qty'] for r in rows):,} / 가용수량 {sum(r['avail_qty'] for r in rows):,}")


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
