// node tests/close-car-list.check.js — 물류비 마감 '차량출고 목록'(엑셀·붙여넣기)이 차량출고 시트에 단가 그대로 들어가는지 점검
const assert = require("assert"), fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../docs/index.html"), "utf8");
const grab = name => { const i = html.indexOf("function " + name + "("); assert(i >= 0, name); let d = 0, j = html.indexOf("{", i);
  for (; j < html.length; j++) { if (html[j] === "{") d++; else if (html[j] === "}" && --d === 0) break; } return html.slice(i, j + 1); };
const line = re => { const m = html.match(re); assert(m, String(re)); return m[0]; };
const fns = ["ccKey","ccNum","ccP2","ccDate","ccParse","ccTsv","ccVals","ccRowsOf","xSerial","carRowVals","clCars","mok","SheetEd","colL","edText","totalRow","fillCar","sstList","xesc"];
global.ccDocs = {}; global.carRows = [];
eval(line(/var CC_COLS=\[[^\]]*\];/) + line(/var CC_NUMS=\[[^\]]*\];/) + line(/var CL_CAR_KEYS=\["마감반영"[^\]]*\];/) + fns.map(grab).join(";") +
  ";global.T={" + fns.map(f => f + ":" + f).join(",") + ",CC_COLS:CC_COLS};");

// 사용자 차량출고목록 2줄 (엑셀에서 복사한 모양, 제목 줄 포함)
const head = ["마감반영","출고일","상차지","도착지","제품","BOX","P/T","아이스팩(중)","아이스팩(대)","드라이","기타부자재","박스 단가","아이스팩(중) 단가","아이스팩(대) 단가","드라이아이스 단가","기타부자재 단가","작업비 단가","상하차비 단가","파렛트 이동전표 단가","박스비 합계","아이스팩 합계","드라이 합계","기타부자재 합계","작업비 합계","상하차비 합계","파렛트 이동합계","배차비용","총합계","비고"];
const r1 = ["","12/4(금)","오산센터","서청주농협경제부","[M냉장] 오메가3 오리훈제 180g","40","0","40","","","","","165","","","","825","","","0","6600","0","0","33000","0","0","182000","221600","아워박스 배차, 아이스팩 중1"];
const r2 = ["","12/28(월)","오산센터","도도아이엠씨","[M상온] 생생육포 블랙페퍼 30g","39","1","","","","","","","","","","","4400","3300","0","0","0","0","0","4400","3300","0","7700",""];
const r3 = ["","12/7(월)","오산센터","목우촌 차량출고","\"육포\n여러줄\"","1","0","3","","","","1100","165","","","","1320","","","1100","495","0","0","1320","0","0","0","2915",""];
const tsv = [head, r2, r1, r3].map(r => r.join("\t")).join("\r\n") + "\r\n";
const grid = T.ccTsv(tsv);
assert.equal(grid.length, 4); assert.equal(grid[3][4], "육포\n여러줄");
const p = T.ccParse(grid, "2026-12");
assert.equal(p.rows.length, 3); assert.deepEqual(p.warn, []);
assert.equal(p.rows[1].date, "2026-12-04"); assert.equal(p.rows[0]["파렛트이동전표단가"], "3300");
assert.equal(T.ccDate("12/30", "2027-01"), "2026-12-30"); assert.equal(T.ccDate("46000", "2026-12"), "2025-12-09"); assert.equal(T.ccDate("2026.12.04", "2026-01"), "2026-12-04");
p.rows.forEach(o => { const c = T.ccVals(o); assert.equal(c.total, c.fileTotal, o["도착지"] + " 합계"); });
// 제목 줄 없이 붙여넣어도 열 순서로 읽음
assert.equal(T.ccParse(T.ccTsv(r1.join("\t")), "2026-12").rows[0]["배차비용"], "182000");

// 마감 월에 B2B 입력 건과 합쳐서 날짜순
global.ccDocs = { "202612": { mon: "2026-12", rows: p.rows } };
global.carRows = [{ id: "b1", data: { date: "2026-12-10", shipper: "목우촌", dest: "B2B건", boxes: 0, plt: 0 } }];
const cars = T.clCars("2026-12");
assert.deepEqual(cars.map(r => r.data.date), ["2026-12-04","2026-12-07","2026-12-10","2026-12-28"]);
assert.equal(T.clCars("2026-11").length, 0);

// 차량출고 시트 채우기: 제목 줄 + 빈 4줄 + 합계 줄인 작은 양식
const hdrKeys = head.slice(0, 11).concat(["박스 단가","아이스팩(중) 단가","아이스팩(대) 단가","PCM 단가","드라이아이스 단가","기타부자재 단가","작업비 단가","상하차비 단가","파렛트 이동전표 단가","배차비용","총합계","비고"]);
const sst = hdrKeys.concat(["합계"]);
const cellXml = (ref, i) => '<c r="' + ref + '" t="s"><v>' + i + '</v></c>';
let rowsXml = '<row r="1">' + hdrKeys.map((h, j) => cellXml(T.colL(j) + "1", j)).join("") + "</row>";
for (let r = 2; r <= 5; r++) rowsXml += '<row r="' + r + '"></row>';
rowsXml += '<row r="6">' + cellXml("A6", sst.length - 1) + "</row>";
const xmlT = '<worksheet><sheetData>' + rowsXml + '</sheetData></worksheet>';
global.carRows = [];
const out = T.fillCar(xmlT, T.clCars("2026-12"), sst);
const ed = T.SheetEd(out), col = {}; hdrKeys.forEach((h, j) => col[h.replace(/\s+/g, "")] = T.colL(j));
const val = ref => { const c = ed.get(ref); return c ? c.v : undefined; };
assert.equal(String(val(col["출고일"] + "2")), String(T.xSerial("2026-12-04")));
assert.equal(String(val(col["작업비단가"] + "2")), "825");
assert.equal(String(val(col["배차비용"] + "2")), "182000");
assert.equal(String(val(col["상하차비단가"] + "4")), "4400");
assert.equal(String(val(col["파렛트이동전표단가"] + "4")), "3300");
assert.ok(T.edText(ed, col["도착지"] + "4", T.sstList("")) !== undefined);
console.log("close-car-list ok");
assert.ok(!("마감반영" in T.ccVals(p.rows[0]).v), "목록 건은 마감반영을 넣지 않아요");

// 실제 12월 정산 양식(구글 시트 차량출고 탭)의 제목 줄과 수식으로 다시 점검
{
  const H = ["마감반영","출고일","상차지","도착지","제품","BOX","P/T","아이스팩(중)","아이스팩(대)","PCM","드라이","기타부자재","박스\n단가","아이스팩(중) 단가","아이스팩(대) 단가","PCM\n단가","드라이아이스\n단가","기타부자재\n단가","작업비\n단가","상하차비\n단가","파렛트\n이동전표 단가","박스비\n합계","아이스팩\n합계","드라이\n합계","기타부자재\n합계","작업비\n합계 ","상하차비\n합계","파렛트\n이동합계","배차비용","총합계","비고"];
  const S = H.concat(["합계"]);
  const ce = (ref, i) => '<c r="' + ref + '" t="s"><v>' + i + '</v></c>';
  let x = '<row r="1">' + H.map((h, j) => ce(T.colL(j) + "1", j)).join("") + "</row>";
  for (let r = 2; r <= 31; r++) x += '<row r="' + r + '"></row>';
  x += '<row r="32">' + ce("A32", S.length - 1) + "</row>";
  global.ccDocs = { "202612": { mon: "2026-12", rows: p.rows } }; global.carRows = [];
  const e = T.SheetEd(T.fillCar('<worksheet><sheetData>' + x + '</sheetData></worksheet>', T.clCars("2026-12"), S));
  const n = ref => { const c = e.get(ref); return c && c.v != null && c.v !== "" ? Number(c.v) || 0 : 0; };
  const fileTot = { 2: 221600, 3: 2915, 4: 7700 };
  for (const r of [2, 3, 4]) {
    assert.equal(e.get("A" + r), null, "마감반영은 비워 둠");
    const V = n("F"+r)*n("M"+r), W = n("H"+r)*n("N"+r)+n("I"+r)*n("O"+r)+n("J"+r)*n("P"+r), X = n("K"+r)*n("Q"+r), Y = n("L"+r)*n("R"+r), Z = n("S"+r)*n("F"+r), AA = n("T"+r)*n("G"+r), AB = n("G"+r)*n("U"+r);
    assert.equal(V+W+X+Y+Z+AA+AB+n("AC"+r), fileTot[r], r + "행 총합계가 엑셀과 같아야 해요");
  }
  console.log("close-car-list real-template ok");
}
