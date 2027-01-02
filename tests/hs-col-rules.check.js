// node tests/hs-col-rules.check.js — 홈쇼핑 출고현황: 공영 인식, 품목별 열 지정(hsrule)이 다음부터 자동으로 들어가는지 점검
const assert = require("assert"), fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../docs/index.html"), "utf8");
const grab = name => { const i = html.indexOf("function " + name + "("); assert(i >= 0, name); let d = 0, j = html.indexOf("{", i);
  for (; j < html.length; j++) { if (html[j] === "{") d++; else if (html[j] === "}" && --d === 0) break; } return html.slice(i, j + 1); };
const line = re => { const m = html.match(re); assert(m, String(re)); return m[0]; };
const fns = ["shHsCol","hsMk","hsKey","hsResolve","hsGroupsOf","hsDaysFor","hsGroupBoxes","hsUnresolved","shHomeshop","shHead","shNs","shStr","shNum","shDay","shPick","shNewFmt","shDateOf","shQtyOf"];
global.hsRules = {}; global.shDocs = {}; global.hsOpts = null;
eval(line(/var SH_CH=\{[\s\S]*?\n  \};/) + line(/var SH_NEW_DC=[^\n]*/) + line(/var HS_MAP=\[[^;]*;/) + fns.map(grab).join(";") + ";global.T={" + fns.map(f => f + ":" + f).join(",") + "};");

// 공영: 쇼핑몰명이 '공영홈쇼핑'이어도 기본표의 공영(빈 쇼핑몰) 규칙을 씀
assert.equal(T.shHsCol("201991000083", "공영홈쇼핑"), "Y");
assert.equal(T.shHsCol("201991000083", ""), "Y");
assert.equal(T.shHsCol("201991000083", "NS홈쇼핑(직송)"), "");
assert.equal(T.hsMk("NS홈쇼핑(직송)"), "NS"); assert.equal(T.hsMk(""), "공영"); assert.equal(T.hsMk("CJ온스타일"), "CJ");

// 12월 모양: 쏘바삭 두 종 합포(공영), 만두(NS), 우슬 삼계탕(공영)
const H = ["출고처리일","쇼핑몰명","합포장번호","수령인","품목코드","품목명","수량"];
const rows = [H,
  ["2026-12-03","공영홈쇼핑","P1","가","S1","[M냉동]쏘바삭 허니소이","2"],
  ["2026-12-03","공영홈쇼핑","P1","가","S2","[M냉동]쏘바삭 청양레드","2"],
  ["2026-12-03","공영홈쇼핑","P2","나","S1","[M냉동]쏘바삭 허니소이","2"],
  ["2026-12-03","공영홈쇼핑","P2","나","S2","[M냉동]쏘바삭 청양레드","2"],
  ["2026-12-04","NS홈쇼핑(직송)","P3","다","201978000108","[M냉동]교자만두","1"],
  ["2026-12-04","공영홈쇼핑","P4","라","201991000083","[M냉장]우슬삼계탕","3"]];
const r = T.shHomeshop([rows]);
const gs = Object.values(r.groups); assert.equal(gs.length, 3);
global.shDocs = { "hs-202612": { days: r.days, groups: r.groups } };
let un = T.hsUnresolved("202612"); assert.equal(un.length, 1); assert.equal(un[0].mk, "공영"); assert.equal(T.hsGroupBoxes(un[0]), 2);
let d = T.hsDaysFor("202612");
assert.deepEqual(d["2026-12-04"], { AP: 1, Y: 1 });
assert.equal(d["2026-12-03"], undefined, "쏘바삭은 아직 열이 없어서 빠짐");

// 한 번 고르면 (모든 PC 공유 저장소) 그 묶음이 자동으로 들어감
global.hsRules = { [un[0].key]: { key: un[0].key, col: "W" } };
assert.equal(T.hsUnresolved("202612").length, 0);
assert.deepEqual(T.hsDaysFor("202612")["2026-12-03"], { W: 2 });
// 품목 하나씩 같은 열로 골라도 합포 박스가 그 열로 감
global.hsRules = { "공영|S1": { col: "X" }, "공영|S2": { col: "X" } };
assert.deepEqual(T.hsDaysFor("202612")["2026-12-03"], { X: 2 });
// 기본표 품목도 고른 열이 이김 (예: 만두를 1호 냉동으로)
global.hsRules = { "NS|201978000108": { col: "AJ" } };
assert.deepEqual(T.hsDaysFor("202612")["2026-12-04"], { AJ: 1, Y: 1 });
// 묶음 정보가 없는 예전 자료는 저장된 날짜별 값을 그대로 씀
global.shDocs = { "hs-202611": { days: { "2026-11-02": { B: 4 } } } };
assert.deepEqual(T.hsDaysFor("202611"), { "2026-11-02": { B: 4 } });
console.log("hs-col-rules ok");
// 양식 박스 열 목록을 알면, 그 밖의 열(예: 빈 V열)로 고른 것은 못 찾은 것으로 봄
global.shDocs = { "hs-202612": { days: r.days, groups: r.groups } };
global.hsOpts = ["W","X","Y","Z","AA","AH","AJ","AP"].map(c => ({ col: c }));
global.hsRules = {};
const sbs = Object.values(r.groups).find(g => g.mk === "공영" && g.codes.length === 2);
global.hsRules = { [sbs.key]: { col: "V" } };
assert.ok(T.hsUnresolved("202612").some(g => g.key === sbs.key), "양식 밖 V열은 못 찾은 것");
global.hsRules = { [sbs.key]: { col: "Z" } };
assert.equal(T.hsUnresolved("202612").length, 0);
console.log("hs-col-rules template-cols ok");
