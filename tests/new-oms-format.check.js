// node tests/new-oms-format.check.js — 새 전산(통합관리) 양식으로 쿠팡·홈쇼핑·출고완료(일반/도착보장)를 읽는지 점검
const assert = require("assert"), fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../docs/index.html"), "utf8");
const grab = name => { const i = html.indexOf("function " + name + "("); assert(i >= 0, name); let d = 0, j = html.indexOf("{", i);
  for (; j < html.length; j++) { if (html[j] === "{") d++; else if (html[j] === "}" && --d === 0) break; } return html.slice(i, j + 1); };
const line = re => { const m = html.match(re); assert(m, String(re)); return m[0]; };
const fns = ["shHead","shNs","shStr","shNum","shDay","shPick","shNewFmt","shDateOf","shQtyOf","shOutbound","shAirDay","shCmp","shCoupang","shCpCol","shHomeshop","shHsCol","hsMk","hsKey"];
eval(line(/var SH_CH=\{[\s\S]*?\n  \};/) + line(/var AIR_FIND=[^\n]*/) + line(/var SH_IPSU=\{[^\n]*?\};/) + line(/var HS_MAP=\[[^;]*;/) + fns.map(grab).join(";") + ";global.T={" + fns.map(f => f + ":" + f).join(",") + "};");

// 새 양식 머리글 (필요한 칸만, 순서는 실제 파일과 같게)
const H = ["No.","출고일련번호","합포장 번호","상품코드","업체 품목코드","상품명","판매 채널명","주문수량","송장/박스 번호","박스별 수량","수취인 명","출고상태","송장번호","출고등록일","WAVE처리일","출고지시일"];
const row = o => H.map(h => o[h] == null ? "" : String(o[h]));
const base = { "출고상태": "출고확정", "출고등록일": "2027-01-02 15:03:05", "WAVE처리일": "2027-01-02 15:03:33", "출고지시일": "2027-01-02 15:06:19", "업체 품목코드": "1282101" };
const R = o => row(Object.assign({}, base, o));

// 1) 출고완료: 도착보장·토스 채널은 도착보장 버튼만, 나머지는 일반 버튼. 한 주문이 여러 박스면 박스별 수량으로 셈
const out = [H,
  R({ "합포장 번호": "P1", "상품코드": "201978000042", "상품명": "[M상온]뚝심 200g", "판매 채널명": "스마트스토어(도착보장)", "주문수량": "12", "송장번호": "S1", "박스별 수량": "6" }),
  R({ "합포장 번호": "P2", "상품코드": "201978000042", "상품명": "[M상온]뚝심 200g", "판매 채널명": "스마트스토어(도착보장)", "주문수량": "0", "송장번호": "S2", "박스별 수량": "6" }),
  R({ "합포장 번호": "P3", "상품코드": "201978000041", "상품명": "[M냉장] 주부9단 살코기햄 1kg", "판매 채널명": "토스(풀필먼트)", "주문수량": "2", "송장번호": "T1", "박스별 수량": "2", "출고상태": "포장지시" }),
  R({ "합포장 번호": "P4", "상품코드": "201978000041", "상품명": "[M냉장] 주부9단 살코기햄 1kg", "판매 채널명": "지마켓 스타배송", "주문수량": "2", "송장번호": "", "박스별 수량": "", "출고상태": "WAVE", "출고지시일": "" }),
  R({ "합포장 번호": "P5", "상품코드": "201978000041", "상품명": "[M냉장] 주부9단 살코기햄 1kg", "판매 채널명": "옥션 스타배송", "주문수량": "2", "송장번호": "X1", "박스별 수량": "2", "출고상태": "취소" })];
const ar = T.shOutbound([out], true);
assert.deepEqual(ar.days, { "2027-01-02": { air: 4, set: 0 } });   // 뚝심 6개 박스 2개 → 에어캡 2+2 (박스별 수량으로 셈, 주문수량 12로 세면 3+0)
// 토스(풀필먼트)도 도착보장 (효빈님 확인 2027-01-02)
assert.equal(ar.lines, 3); assert(!/토스/.test(ar.note));
const il = T.shOutbound([out], false);
assert.equal(il.lines, 0); assert.deepEqual(il.days, {});
assert(/스마트스토어\(도착보장\) 2줄/.test(il.note) && /토스\(풀필먼트\) 1줄/.test(il.note) && /취소 1줄/.test(il.note));

// 2) 쿠팡: 쿠팡 채널 줄만, 상품코드로 입수 찾기 (살코기햄 1kg 입수 10 → 23개 = 2박스 + 샘플 1)
const cp = [H,
  R({ "합포장 번호": "C1", "상품코드": "201978000041", "상품명": "[M냉장] 주부9단 살코기햄 1kg", "판매 채널명": "쿠팡", "주문수량": "23", "송장번호": "K1", "박스별 수량": "" }),
  R({ "합포장 번호": "C2", "상품코드": "201978000041", "상품명": "[M냉장] 주부9단 살코기햄 1kg", "판매 채널명": "토스(풀필먼트)", "주문수량": "50", "송장번호": "K2", "박스별 수량": "50" })];
const c = T.shCoupang([cp]);
assert.deepEqual(c.days, { "2027-01-02": { D: 2, C: 1 } });
assert.throws(() => T.shCoupang([out]), /^Error: chan:쿠팡\|/);

// 3) 홈쇼핑: 합포장 번호 = 한 박스, 판매 채널명으로 NS·공영 구분
const hs = [H,
  R({ "합포장 번호": "H1", "상품코드": "201978000108", "상품명": "[M냉동]교자만두", "판매 채널명": "NS홈쇼핑", "주문수량": "1", "송장번호": "N1", "박스별 수량": "1" }),
  R({ "합포장 번호": "H2", "상품코드": "201991000083", "상품명": "[M냉장]우슬삼계탕", "판매 채널명": "공영홈쇼핑", "주문수량": "3", "송장번호": "N2", "박스별 수량": "3" }),
  R({ "합포장 번호": "H3", "상품코드": "201991000083", "상품명": "[M냉장]우슬삼계탕", "판매 채널명": "토스(풀필먼트)", "주문수량": "3", "송장번호": "N3", "박스별 수량": "3" })];
const h = T.shHomeshop([hs]);
assert.deepEqual(h.days, { "2027-01-02": { AP: 1, Y: 1 } });

// 4) 예전 MATE 양식은 그대로
const old = [["출고확정일","송장번호","품목명","수량","쇼핑몰명"], ["2026-12-03","W1","[M상온]뚝심 200g","6","스마트스토어"]];
const o = T.shOutbound([old], false); assert.deepEqual(o.days, { "2026-12-03": { air: 2, set: 0 } }); assert.equal(o.note, "");
console.log("new-oms-format ok");
