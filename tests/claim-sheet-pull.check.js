// node tests/claim-sheet-pull.check.js — 누적 클레임 시트에서 고친 값을 홈페이지로 가져오기 점검
const assert = require("assert"), fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../docs/index.html"), "utf8");
const grab = name => { const i = html.indexOf("function " + name + "("); assert(i >= 0, name); let d = 0, j = html.indexOf("{", i);
  for (; j < html.length; j++) { if (html[j] === "{") d++; else if (html[j] === "}" && --d === 0) break; } return html.slice(i, j + 1); };
const vars = html.match(/var CGS_F=\[[\s\S]*?\]\];\s*var CGS_AUTO=[^;]+;/)[0] + "var cgsMadeKeys={};";
global.thisMonth = () => "2026-12";
global.fees = () => ({ taxi: 0, work: 0, box: 0, cool: 0, delivery: 0, material: 0, total: 0, tz: "" });
global.blank = v => v == null || String(v).trim() === "";
global.record = d => Object.assign({}, d, { updatedAt: 1 });
global.mok = s => !s || /목우촌/.test(String(s));
eval(vars + ["normDate", "gsOut", "gsFromSheet", "cgsDateV", "cgsNv", "cgsSheetV", "cgsBase", "cgsKey", "cgsParse", "cgsPull", "cgsRow"].map(grab).join(";") +
  ";Object.assign(global,{CGS_F,CGS_AUTO,cgsPull,cgsRow,cgsBase,cgsNv,cgsDateV,cgsMadeKeys});");

// 홈페이지 클레임 (Supabase에 저장된 모양)
const home = [
  { id: "a", raw: { recv: "2026-12-16", ship: "2026-12-11", waybill: "302056936313", name: "박인경", type: "택배사고", reason: "파손수령", productCode: "201978000079", product: "[M냉장] 생생 삼계탕 1kg", qty: 3, accidentCode: "201978000079", accident: "[M냉장] 생생 삼계탕 1kg", accQty: 3, reship: "302251288373", courierOk: "필요", price: 44900, claimDelivery: 0, tempZone: "냉장", deliveryManual: null, materialManual: null, mall: "도착보장", note: "", updatedAt: 100 } },
  { id: "b", raw: { recv: "2026-12-01", ship: "2026-11-27", waybill: "302045090703", name: "김희정", type: "아워사고", reason: "누락", productCode: "201978000043", product: "[M냉장] 로스구이햄 250g", qty: 2, missingCode: "201978000043", missing: "[M냉장] 로스구이햄 250g", misQty: 2, reship: "재출고", courierOk: "X", price: null, claimDelivery: null, tempZone: "냉장", deliveryManual: 0, materialManual: 0, mall: "AliExpress", note: "", updatedAt: 100 } },
  { id: "c", raw: { recv: "2026-12-21", ship: "2026-12-15", waybill: "302231549622", name: "정현수", type: "택배사고", reason: "파손반송", productCode: "201978000045", product: "[M냉장] 프랑크소시지 500g", qty: 3, reship: "재출고", courierOk: "", price: 0, mall: "목우촌", updatedAt: 900 } } // 지난번 보낸 뒤 홈페이지에서 고침
];
home.forEach(r => r.data = r.raw);
global.rows = home;
global.cgsList = mon => home.filter(r => String(r.data.recv).slice(0, 7) === mon);

// 시트가 보여 주는 모양: 날짜 'MM월 DD일', 숫자 회계 서식, 송장은 숫자+공백, 수식 칸은 수식
const fmtD = v => { const m = String(v).match(/^\d{4}-(\d{2})-(\d{2})$/); return m ? m[1] + "월 " + m[2] + "일" : v; };
const fmtN = v => typeof v === "number" ? (v === 0 ? "  - " : "  " + v.toLocaleString("en-US") + " ") : v;
function sheetOf(list) {
  return list.map((r, i) => cgsRow(r.data, i + 2, 983).map((v, c) => {
    if (typeof v === "string" && /^=/.test(v)) return { userEnteredValue: { formulaValue: v }, formattedValue: "계산값" };
    if (v === "" || v == null) return {};
    if (c === 2 || c === 3 || c === 20) return { userEnteredValue: { numberValue: 46000 }, formattedValue: fmtD(v) };
    if (typeof v === "number") return { userEnteredValue: { numberValue: v }, formattedValue: [4, 8, 11, 14, 17].includes(c) ? v + " " : fmtN(v) };
    return { userEnteredValue: { stringValue: String(v).replace(/^'/, "") }, formattedValue: String(v).replace(/^'/, "") };
  }));
}
const ops = [];
global.db = { doc: p => ({ update: d => { ops.push(["update", p, d]); return Promise.resolve(); }, set: d => { ops.push(["set", p, d]); return Promise.resolve(); } }) };

(async () => {
  // 1) 시트를 안 고쳤으면 아무것도 안 넣음 (처음: 기준 b 없음)
  let sheet = sheetOf(home);
  let x = await cgsPull("2026-12", { at: 500 }, sheet);
  assert.deepEqual([x.n, x.m, ops.length], [0, 0, 0], "안 고친 시트는 그대로");

  // 2) 시트에서 고친 칸만 가져옴 (박인경: 사유·택배사고 접수·사고접수 택배비)
  sheet = sheetOf(home);
  sheet[0][7] = { userEnteredValue: { stringValue: "파손반송" }, formattedValue: "파손반송" };
  sheet[0][18] = { userEnteredValue: { stringValue: "O" }, formattedValue: "O" };
  sheet[0][23] = { userEnteredValue: { numberValue: 2100 }, formattedValue: "2100" };
  sheet[0][22] = { userEnteredValue: { numberValue: 7983 }, formattedValue: "  7,983 " };
  // 정현수 줄은 홈페이지에서 지난번 보낸 뒤 고쳐서 기준에서 빠짐 → 시트 값으로 되돌리지 않음
  sheet[2][17] = { userEnteredValue: { stringValue: "옛값" }, formattedValue: "옛값" };
  x = await cgsPull("2026-12", { at: 500 }, sheet);
  assert.equal(x.n, 4); assert.equal(ops.length, 1);
  const p = ops[0][2];
  assert.equal(ops[0][1], "claims/a");
  assert.deepEqual([p.reason, p.courierOk, p.claimDelivery, p.price], ["파손반송", "O", 2100, 7983]);
  assert.equal(p.recv, "2026-12-16", "나머지 칸은 홈페이지 값 그대로");

  // 3) 기준(b)이 있으면: 홈페이지에서 고친 칸은 그대로 두고, 시트에서만 고친 칸만 가져옴. 새 줄은 새 클레임
  ops.length = 0;
  const b = home.map(r => [r.id, cgsBase(cgsRow(r.data, 2, 983), "2026-12")]);
  sheet = sheetOf(home);
  home[1].raw.note = "홈페이지에서 고침"; // 시트는 옛값(빈칸)
  const extra = sheetOf([{ data: { recv: "2026-12-22", ship: "2026-12-20", waybill: "302251999999", name: "새사람", type: "아워사고", reason: "누락", productCode: "201991000002", product: "[M냉장] 비엔나 450g", qty: 1, mall: "쿠팡" } }])[0];
  sheet.push(extra);
  x = await cgsPull("2026-12", { at: 500, b }, sheet);
  assert.deepEqual([x.n, x.m], [0, 1], "홈페이지에서 고친 비고는 덮지 않고, 새 줄 1개");
  assert.equal(ops[0][0], "set"); assert.equal(ops[0][2].waybill, "302251999999"); assert.equal(ops[0][2].qty, 1); assert.equal(ops[0][2].recv, "2026-12-22");
  // 같은 새 줄을 다시 읽어도 두 번 만들지 않음
  ops.length = 0; x = await cgsPull("2026-12", { at: 500, b }, sheet); assert.equal(x.m, 0);

  // 4) 기준이 없을 때(처음)는 새 줄을 만들지 않음 (홈페이지에서 지운 줄이 되살아나지 않게)
  ops.length = 0; cgsMadeKeys["x"] = 1;
  x = await cgsPull("2026-12", { at: 500 }, sheetOf(home).concat([sheetOf([{ data: { recv: "2026-12-22", waybill: "302251888888", productCode: "1", product: "p", qty: 1 } }])[0]]));
  assert.equal(x.m, 0);

  // 5) 1월 탭의 12월 출고일은 작년으로
  assert.equal(cgsDateV("12월 30일", "2027-01"), "2026-12-30");
  assert.equal(cgsNv("n", "  - ", "2026-12"), 0); assert.equal(cgsNv("n", "", "2026-12"), "");
  console.log("claim-sheet-pull ok");
})().catch(e => { console.error(e); process.exit(1); });
