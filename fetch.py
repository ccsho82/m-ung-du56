"""KRX 전 종목 일봉을 받아 data/raw.json 으로 저장합니다.
무료 데이터(FinanceDataReader → 네이버 일봉)를 사용합니다. 이 값이 KRX 단독인지 통합(KRX+NXT)인지는
아직 확인하지 못했습니다. 증권플러스 차트와 거래량을 비교해서 확인해야 합니다.
"""
import concurrent.futures as cf
import datetime as dt
import json
import os
import re
import sys
import time

import pandas as pd
import FinanceDataReader as fdr

CFG = json.load(open("config.json", encoding="utf-8"))
KST = dt.timezone(dt.timedelta(hours=9))
T0 = time.time()


def log(*a):
    print(f"[{time.time() - T0:6.0f}s]", *a, flush=True)


def pick(df, names):
    for n in names:
        if n in df.columns:
            return n
    return None


def normalize(df):
    c_code = pick(df, ["Code", "Symbol", "종목코드", "단축코드"])
    c_name = pick(df, ["Name", "회사명", "종목명"])
    c_mkt = pick(df, ["Market", "시장구분", "MarketId"])
    c_cap = pick(df, ["Marcap", "MarCap", "시가총액"])
    if not c_code or not c_name:
        raise ValueError(f"종목 목록 열을 못 찾음: {list(df.columns)}")
    out = []
    for _, r in df.iterrows():
        code = str(r[c_code]).strip().upper().zfill(6)
        mkt = str(r[c_mkt]).strip() if c_mkt else ""
        mkt = {"유가": "KOSPI", "코스닥": "KOSDAQ", "코넥스": "KONEX"}.get(mkt, mkt)
        cap = None
        if c_cap and pd.notna(r[c_cap]):
            try:
                cap = float(r[c_cap])
            except Exception:
                cap = None
        out.append({"code": code, "name": str(r[c_name]).strip(), "market": mkt, "marcap": cap})
    return out


def load_universe():
    errs = []
    for name in ("KRX", "KRX-DESC"):
        try:
            df = fdr.StockListing(name)
            if df is not None and len(df) > 1000:
                log(f"종목 목록: StockListing('{name}') {len(df)}행")
                return normalize(df)
            errs.append(f"{name}: {0 if df is None else len(df)}행")
        except Exception as e:  # noqa
            errs.append(f"{name}: {e!r}")
    log("FinanceDataReader 목록 실패 →", errs, "→ KIND 목록으로 시도")
    df = pd.read_html("http://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13",
                      header=0, encoding="euc-kr")[0]
    log(f"종목 목록: KIND {len(df)}행")
    return normalize(df)


def filter_universe(items):
    kw = CFG.get("exclude_name_keywords", [])
    out = []
    for it in items:
        if it["market"] and not (it["market"].startswith("KOSPI") or it["market"].startswith("KOSDAQ")):
            continue
        if not re.fullmatch(r"[0-9A-Z]{6}", it["code"]):
            continue
        if CFG.get("exclude_preferred", True) and not it["code"].endswith("0"):
            continue
        if any(k in it["name"] for k in kw):
            continue
        if CFG.get("min_marcap_won", 0) and it["marcap"] is not None and it["marcap"] < CFG["min_marcap_won"]:
            continue
        out.append(it)
    return out


def get_rows(code, start):
    last = None
    for attempt in range(3):
        try:
            df = fdr.DataReader(code, start)
            if df is None or len(df) == 0:
                return None
            rows = []
            for d, r in df.iterrows():
                vals = [r.get("Open"), r.get("High"), r.get("Low"), r.get("Close"), r.get("Volume")]
                if any(pd.isna(v) for v in vals):
                    continue
                o, h, l, c, v = (int(x) for x in vals)
                if c <= 0:
                    continue
                if o <= 0:      # 시가가 비어 있는 날은 종가로 대체
                    o = h = l = c
                rows.append([pd.Timestamp(d).strftime("%Y-%m-%d"), o, max(h, o, c), min(l, o, c) if l > 0 else min(o, c), c, v])
            # 장 마감(15:30) 직후 확정 전 값이 섞이지 않도록: 15:40 이전이면 오늘 날짜 봉은 제외
            now = dt.datetime.now(KST)
            if now.weekday() < 5 and (now.hour, now.minute) < (15, 40):
                today = now.strftime("%Y-%m-%d")
                rows = [r for r in rows if r[0] != today]
            return rows
        except Exception as e:  # noqa
            last = e
            time.sleep(1.5 * (attempt + 1))
    return ("ERR", repr(last))


def main():
    items = filter_universe(load_universe())
    log(f"대상 종목 {len(items)}개 (스팩·리츠·우선주 등 제외 후)")
    start = (dt.datetime.now(KST) - dt.timedelta(days=CFG.get("history_days", 560))).strftime("%Y-%m-%d")
    min_bars = CFG.get("min_bars", 250)
    stocks, errs, short = [], [], 0
    with cf.ThreadPoolExecutor(max_workers=CFG.get("workers", 6)) as ex:
        futs = {ex.submit(get_rows, it["code"], start): it for it in items}
        for i, f in enumerate(cf.as_completed(futs), 1):
            it = futs[f]
            res = f.result()
            if isinstance(res, tuple):
                errs.append((it["code"], res[1]))
            elif res is None or len(res) < min_bars:
                short += 1
            else:
                stocks.append({**it, "rows": res})
            if i % 200 == 0:
                log(f"{i}/{len(items)} 처리 (성공 {len(stocks)}, 오류 {len(errs)}, 기간 부족 {short})")
    log(f"완료: 성공 {len(stocks)}, 오류 {len(errs)}, 기간 부족·데이터 없음 {short}")
    if errs:
        log("오류 예시:", errs[:5])
    if len(stocks) < max(100, 0.4 * len(items)):
        log("성공한 종목이 너무 적어서 중단합니다. 위 오류 내용을 확인하세요.")
        sys.exit(1)
    os.makedirs("data", exist_ok=True)
    stocks.sort(key=lambda s: s["code"])
    with open("data/raw.json", "w", encoding="utf-8") as fp:
        json.dump({"fetched_at": dt.datetime.now(KST).isoformat(), "universe": len(items), "stocks": stocks}, fp, ensure_ascii=False)
    log("data/raw.json 저장")


if __name__ == "__main__":
    main()
