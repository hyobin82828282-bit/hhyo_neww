// node tests/trnsf.check.js — 임박재고 → OMS 품목 이동 업로드 양식 행 만들기 점검
const assert = require("assert"), fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../docs/index.html"), "utf8");
const grab = name => { const i = html.indexOf("function " + name + "("); assert(i >= 0, name); let d = 0, j = html.indexOf("{", i);
  for (; j < html.length; j++) { if (html[j] === "{") d++; else if (html[j] === "}" && --d === 0) break; } return html.slice(i, j + 1); };
const v = name => html.match(new RegExp("var " + name + "=[^;]+;"))[0];
eval(v("TRNSF_ST") + grab("stockDate") + ";" + grab("itFromSnapshot") + ";" + grab("trnsfStCode") + ";" + grab("trnsfRows") + ";" +
  "global.itFromSnapshot=itFromSnapshot;global.trnsfRows=trnsfRows;global.trnsfStCode=trnsfStCode;");

const x = itFromSnapshot({ item_code: "P1", item_name: "햄", location: "A-01-01", lot_no: "L1", expire_date: "2026-12-20", qty: 10, avail_qty: 8,
  extra: { "업체 품목코드": "8801", "재고상태": "가용", "물류센터": "OSAN", "입고일자": "2026-11-02 00:00:00", "제조일자": "2026-11-01", "배치번호": "B9" } });
let t = trnsfRows([{ x }], "통합기본", "EE-01-01");
assert.deepEqual(t.rows[0], ["통합기본", "P1", "2026-11-01", "2026-12-20", "B9", "L1", "2026-11-02", 8, "00", "04", "A-01-01", "EE-01-01", "99", "소비기한 임박"]);
assert.equal(t.miss.length, 0);
t = trnsfRows([{ x }], "", ""); assert.equal(t.rows[0][0], "OSAN", "창고 비우면 물류센터 값"); assert.equal(t.miss.length, 1, "이동 후 로케이션 없으면 경고");
t = trnsfRows([{ x: Object.assign({}, x, { ind: "" }) }], "통합기본", "EE-01-01"); assert.equal(t.miss.length, 1, "입고일자 없으면 경고");
t = trnsfRows([{ x: Object.assign({}, x, { a: 0 }) }], ""); assert.equal(t.rows.length, 0, "가용 0은 제외");
assert.equal(trnsfStCode("불용(임박)"), "04"); assert.equal(trnsfStCode("정상"), "00"); assert.equal(trnsfStCode(""), "00");
console.log("trnsf ok");

// 브라우저 알림: 임박 건수 세기 (가용 있고 N일 이내, 기한 지남 포함)
eval(grab("itToday") + ";" + grab("itDday") + ";" + grab("nearNotiCount") + ";global.nearNotiCount=nearNotiCount;");
const iso = d => { const t = new Date(); t.setDate(t.getDate() + d); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); };
const c = nearNotiCount({ rows: [{ ok: true, e: iso(3), a: 5 }, { ok: true, e: iso(-1), a: 2 }, { ok: true, e: iso(10), a: 9 }, { ok: false, e: iso(1), a: 0 }, { ok: true, e: "2999-12-31", a: 1 }] }, 7);
assert.deepEqual(c, { n: 2, q: 7 });
console.log("noti ok");
