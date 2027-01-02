// node tests/one-upload.check.js — 새 전산 통합관리 파일을 버튼 하나에 올리면 쿠팡·홈쇼핑·일반·도착보장에 나눠 저장되는지 점검
const assert = require("assert"), fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../docs/index.html"), "utf8");
const grab = name => { const i = html.indexOf("function " + name + "("); assert(i >= 0, name); let d = 0, j = html.indexOf("{", i);
  for (; j < html.length; j++) { if (html[j] === "{") d++; else if (html[j] === "}" && --d === 0) break; } return html.slice(i, j + 1); };
const line = re => { const m = html.match(re); assert(m, String(re)); return m[0]; };
const fns = ["shHead","shNs","shStr","shNum","shDay","shPick","shNewFmt","shDateOf","shQtyOf","shOutbound","shAirDay","shCmp","shCoupang","shCpCol","shHomeshop","shHsCol","hsMk","hsKey","shErr","shRun","shIsNew"];
const handler = html.slice(html.indexOf('  $("shFile").addEventListener("change", function(){'), html.indexOf('  $("shBxOpen").onclick='));

const H = ["합포장 번호","상품코드","상품명","판매 채널명","주문수량","박스별 수량","출고상태","비고","송장번호","출고확정일"];
const R = o => H.map(h => o[h] == null ? "" : String(o[h]));
const b = { "주문수량": "2", "박스별 수량": "2", "출고상태": "출고완료", "출고확정일": "2026-12-20 10:00:00" };
const rows = (extra) => [H,
  R(Object.assign({}, b, { "합포장 번호": "A", "상품코드": "201978000041", "상품명": "[M냉장] 주부9단 살코기햄 1kg", "판매 채널명": "목우촌", "비고": "쿠팡로켓프레시", "주문수량": "10", "박스별 수량": "10", "송장번호": "1" })),
  R(Object.assign({}, b, { "합포장 번호": "B", "상품코드": "201978000108", "상품명": "[M냉동]교자만두", "판매 채널명": "ns홈쇼핑", "송장번호": "2" })),
  R(Object.assign({}, b, { "합포장 번호": "C", "상품코드": "201978000042", "상품명": "[M상온]뚝심 200g", "판매 채널명": "토스(풀필먼트)", "송장번호": "3" })),
  R(Object.assign({}, b, { "합포장 번호": "D", "상품코드": "201978000042", "상품명": "[M상온]뚝심 200g", "판매 채널명": "목우촌", "비고": "카카오", "송장번호": "4" }))].concat(extra || []);

function run(kind, grid) {
  const els = { shMsg: { textContent: "" }, shFile: { files: [{ name: "통합관리.xlsx" }], addEventListener: (ev, fn) => { els.fn = fn; } } };
  const saved = {};
  const ctx = { $: id => els[id], db: {}, shKind: kind, shGrids: () => Promise.resolve([grid]), xlsxErr: e => "ERR " + e.message,
    SH_KIND: { cp: { label: "🛒 쿠팡 출고현황" }, hs: { label: "📺 홈쇼핑 출고현황" }, il: { label: "📦 출고완료 (일반)" }, ar: { label: "🚚 출고완료 (도착보장)" } },
    shSave: (k, res) => { saved[k] = res.days; return Promise.resolve(["202612"]); } };
  const src = "(function(){" + Object.keys(ctx).map(k => "var " + k + "=ctx." + k + ";").join("") + line(/var SH_CH=\{[\s\S]*?\n  \};/) + line(/var SH_NEW_DC=[^\n]*/) + line(/var AIR_FIND=[^\n]*/) + line(/var SH_IPSU=\{[^\n]*?\};/) + line(/var SH_ALL=[^\n]*/) + line(/var HS_MAP=\[[^;]*;/) + fns.map(grab).join(";") + ";" + handler + "})()";
  eval(src); els.fn.call(els.shFile);
  return new Promise(r => setTimeout(() => r({ saved, msg: els.shMsg.textContent }), 50));
}
(async () => {
  // 홈쇼핑 버튼 하나에 올려도 네 곳 모두 저장
  let r = await run("hs", rows());
  assert.deepEqual(Object.keys(r.saved).sort(), ["ar","cp","hs","il"]);
  assert.deepEqual(r.saved.cp, { "2026-12-20": { D: 1 } });
  assert.deepEqual(r.saved.hs, { "2026-12-20": { AP: 1 } });
  assert(/나눠 저장했어요/.test(r.msg));
  // 쿠팡 줄이 없으면 쿠팡은 그대로 두고 나머지만
  r = await run("il", rows().filter((x, i) => i !== 1));
  assert.deepEqual(Object.keys(r.saved).sort(), ["ar","hs","il"]); assert(/그대로 둔 곳: 쿠팡 출고현황/.test(r.msg));
  // 예전 양식은 누른 버튼 하나만
  r = await run("il", [["출고확정일","송장번호","품목명","수량","쇼핑몰명"], ["2026-12-03","W1","[M상온]뚝심 200g","6","스마트스토어"]]);
  assert.deepEqual(Object.keys(r.saved), ["il"]);
  console.log("one-upload ok");
})().catch(e => { console.error(e); process.exit(1); });
