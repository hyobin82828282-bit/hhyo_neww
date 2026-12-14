// node tests/stock.check.js — 임박재고: Supabase stock_snapshot 읽기(supabase-db.js) + 화면 행 변환(index.html) 점검
const assert = require("assert"), fs = require("fs"), path = require("path");
const table = [];
for (let i = 1; i <= 1200; i++) table.push({ id: i, snap_date: "2026-12-13", item_code: "OLD", qty: 1, avail_qty: 1, extra: {}, loaded_at: "2026-12-13T01:00:00Z" });
table.push({ id: 2001, snap_date: "2026-12-14", item_code: "P1", item_name: "햄", location: "A-01", lot_no: "L1", expire_date: "2026-12-20",
  qty: 10, avail_qty: 8, extra: { "업체 품목코드": "8801.0", "재고상태": "정상", "구역": "냉장", "제조일자": "2026-12-01 00:00:00" }, loaded_at: "2026-12-14T03:00:00Z" });
for (let i = 1; i <= 1100; i++) table.push({ id: 3000 + i, snap_date: "2026-12-14", item_code: "X" + i, qty: 1, avail_qty: 0, extra: { "재고상태": "보류" }, loaded_at: "2026-12-14T02:00:00Z" });
function q() {
  let f = {}, lo = 0, hi = 1e9, single = false, desc = false, col = "id", lim = 1e9;
  const b = {
    select() { return b; }, eq(k, v) { f[k] = v; return b; },
    order(c, o) { col = c; desc = !!(o && o.ascending === false); return b; },
    limit(n) { lim = n; return b; }, range(a, z) { lo = a; hi = z; return b; }, maybeSingle() { single = true; return b; },
    then(res, rej) {
      let hit = table.filter(r => Object.keys(f).every(k => r[k] === f[k]))
        .sort((x, y) => (x[col] < y[col] ? -1 : x[col] > y[col] ? 1 : 0) * (desc ? -1 : 1)).slice(lo, hi + 1).slice(0, lim);
      return Promise.resolve({ data: single ? hit[0] || null : hit, error: null }).then(res, rej);
    }
  };
  return b;
}
global.localStorage = { getItem: () => JSON.stringify({ url: "u", key: "k" }), setItem() {}, removeItem() {} };
global.document = { body: { appendChild() {} }, head: { appendChild() {} }, createElement: () => ({ style: {} }), getElementById: () => null };
global.window = global;
global.supabase = { createClient: () => ({ auth: { getSession: () => Promise.resolve({ data: { session: {} } }) }, from: () => q(), channel: () => ({ on() { return this; }, subscribe() {} }) }) };
eval(fs.readFileSync(path.join(__dirname, "../docs/supabase-db.js"), "utf8"));

// index.html 에서 변환 함수 두 개만 꺼내 씀
const html = fs.readFileSync(path.join(__dirname, "../docs/index.html"), "utf8");
const grab = name => { const i = html.indexOf("function " + name + "("); let d = 0, j = html.indexOf("{", i);
  for (; j < html.length; j++) { if (html[j] === "{") d++; else if (html[j] === "}" && --d === 0) break; } return html.slice(i, j + 1); };
eval(grab("stockDate") + ";" + grab("itFromSnapshot") + ";global.itFromSnapshot=itFromSnapshot;");

(async () => {
  const sv = await claude.use("stock");
  const r = await sv.latest();
  assert.equal(r.date, "2026-12-14", "가장 최근 날짜");
  assert.equal(r.rows.length, 1101, "1000건 넘게 그날 것만 전부");
  assert.equal(r.loadedAt, "2026-12-14T03:00:00Z");
  const x = itFromSnapshot(r.rows.find(z => z.item_code === "P1"));
  assert.deepEqual(x, { c: "8801", c2: "P1", n: "햄", e: "2026-12-20", l: "A-01", z: "냉장", st: "정상", ok: true, b: "", lot: "L1", mf: "2026-12-01", q: 10, a: 8, wh: "", ind: "" });
  assert.equal(itFromSnapshot(r.rows.find(z => z.item_code === "X1")).ok, false, "보류·가용 0 은 임박 대상 아님");
  table.length = 0;
  assert.equal(await sv.latest(), null, "데이터 없으면 null");
  console.log("OK");
})().catch(e => { console.error(e); process.exit(1); });
