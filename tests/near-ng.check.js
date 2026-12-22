// node tests/near-ng.check.js — 임박재고 화면: 재고상태 불용(임박) 재고도 함께 보이기 점검
const assert = require("assert"), fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../docs/index.html"), "utf8");
const grab = name => { const i = html.indexOf("function " + name + "("); assert(i >= 0, name); let d = 0, j = html.indexOf("{", i);
  for (; j < html.length; j++) { if (html[j] === "{") d++; else if (html[j] === "}" && --d === 0) break; } return html.slice(i, j + 1); };
const el = { nrQ: "", nrTemp: "", nrDays: "7", nrView: "", nrToLoc: "EE-01-01" };
global.$ = id => ({ get value() { return el[id]; } });
global.pdTempOf = () => "";
global.IT = { meta: null, rows: [] };
eval(["itToday", "itDday", "itTemp", "itNg", "nrNeedMove", "nrQty", "nearList", "nearSrc"].map(grab).join(";") +
  ";global.nearList=nearList;global.itNg=itNg;");
const iso = d => { const t = new Date(); t.setDate(t.getDate() + d); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); };
IT.auto = { meta: { up: 1 }, rows: [
  { c: "A", n: "가용 임박", e: iso(3), l: "A-01-01", st: "가용", ok: true, q: 5, a: 5 },
  { c: "B", n: "가용 먼 것", e: iso(40), l: "A-01-02", st: "가용", ok: true, q: 5, a: 5 },
  { c: "C", n: "불용임박 셀 그대로", e: iso(5), l: "D-12-01", st: "불용(임박)", ok: false, q: 4, a: 0 },
  { c: "D", n: "불용임박 이동 완료", e: iso(30), l: "EE-01-01", st: "불용(임박)", ok: false, q: 2, a: 0 },
  { c: "E", n: "불용(파손)", e: iso(2), l: "A-02-01", st: "불용(파손)", ok: false, q: 3, a: 0 },
  { c: "F", n: "불용임박 수량 0", e: iso(2), l: "D-01-01", st: "불용(임박)", ok: false, q: 0, a: 0 } ] };
let r = nearList();
assert.deepEqual(r.list.map(i => i.x.c), ["A", "C", "D"], "가용 임박 + 불용(임박)은 소비기한 상관없이, 파손·수량 0은 제외");
assert.equal(r.list.find(i => i.x.c === "C").mv, true, "로케이션이 이동 후 로케이션과 다르면 셀 이동 필요");
assert.equal(r.list.find(i => i.x.c === "D").mv, false);
assert.equal(r.list.find(i => i.x.c === "A").ng, false);
el.nrView = "ng"; assert.deepEqual(nearList().list.map(i => i.x.c), ["C", "D"], "불용(임박)만 보기");
el.nrView = ""; el.nrToLoc = "d-12-01"; assert.equal(nearList().list.find(i => i.x.c === "C").mv, false, "대소문자 무시");
assert(itNg({ st: "불용 ( 임박 )" }) && !itNg({ st: "임박" }) && !itNg({ st: "불용(대기)" }));
console.log("near-ng ok");

// 품목이동 업로드: 셀 이동 안 된 불용(임박)도 포함 (04→04, 재고수량), 이미 옮긴 건 제외
eval([grab("trnsfStCode"), grab("trnsfRows")].join(";") + ";global.trnsfRows=trnsfRows;global.trnsfStCode=trnsfStCode;");
global.TRNSF_ST = eval("(" + html.match(/var TRNSF_ST=([^;]+);/)[1] + ")");
el.nrToLoc = "EE-01-01"; el.nrView = "";
const tr = trnsfRows(nearList().list, "통합기본", "EE-01-01").rows;
assert.deepEqual(tr.map(r => [r[1], r[7], r[8], r[9], r[10], r[11]]),
  [["A", 5, "00", "04", "A-01-01", "EE-01-01"], ["C", 4, "04", "04", "D-12-01", "EE-01-01"]]);
console.log("trnsf-ng ok");
