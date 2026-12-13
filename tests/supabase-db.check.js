// node tests/supabase-db.check.js — docs/supabase-db.js 를 가짜 Supabase 로 돌려 보는 점검
const assert = require("assert"), fs = require("fs"), path = require("path");
const rows = []; // {col,id,data}
function q() { // 아주 작은 가짜 쿼리 빌더
  const f = {}; let op = "select", payload, lo = 0, hi = 1e9, single = false;
  const b = {
    select() { return b; }, order() { return b; },
    eq(k, v) { f[k] = v; return b; }, range(a, z) { lo = a; hi = z; return b; },
    maybeSingle() { single = true; return b; },
    upsert(r) { op = "upsert"; payload = r; return b; }, delete() { op = "delete"; return b; },
    then(res, rej) {
      const m = r => Object.keys(f).every(k => r[k] === f[k]);
      let data = null;
      if (op === "upsert") { const i = rows.findIndex(r => r.col === payload.col && r.id === payload.id); i < 0 ? rows.push(payload) : rows[i] = payload; }
      else if (op === "delete") { for (let i = rows.length - 1; i >= 0; i--) if (m(rows[i])) rows.splice(i, 1); }
      else { const hit = rows.filter(m).sort((a, z) => a.id < z.id ? -1 : 1).slice(lo, hi + 1); data = single ? hit[0] || null : hit; }
      return Promise.resolve({ data, error: null }).then(res, rej);
    }
  };
  return b;
}
global.localStorage = { getItem: () => JSON.stringify({ url: "u", key: "k" }), setItem() {}, removeItem() {} };
const added = [];
global.document = { body: { appendChild: e => added.push(e) }, head: { appendChild() {} }, createElement: () => ({ style: {} }), getElementById: () => null };
Object.defineProperty(global, "navigator", { value: { userActivation: { isActive: false } }, configurable: true });
global.prompt = () => "";
global.window = global;
global.supabase = { createClient: () => ({
  auth: { getSession: () => Promise.resolve({ data: { session: {} } }) },
  from: () => q(),
  rpc: (n, a) => { const r = rows.find(r => r.col === a.p_col && r.id === a.p_id); Object.assign(r.data, a.p_patch); return Promise.resolve({ data: null, error: null }); },
  channel: () => ({ on() { return this; }, subscribe() {} }),
}) };
eval(fs.readFileSync(path.join(__dirname, "../docs/supabase-db.js"), "utf8"));

(async () => {
  const db = await claude.use("db");
  for (let i = 0; i < 1500; i++) rows.push({ col: "big", id: String(i).padStart(4, "0"), data: { i } });
  assert.equal((await db.collection("big").get()).docs.length, 1500, "1000건 넘게 다 읽기");

  await db.doc("uploads/a1/parts/p0").set({ b64: "xx", i: 0 });
  const s = await db.collection("uploads/a1/parts").get();
  assert.deepEqual(s.docs.map(d => [d.id, d.data().b64]), [["p0", "xx"]], "하위 경로");

  await db.doc("claims/c1").set({ a: 1, b: 2 });
  await db.collection("claims").doc("c1").update({ b: 3 });
  const g = await db.doc("claims/c1").get();
  assert.ok(g.exists); assert.deepEqual(g.data(), { a: 1, b: 3 }, "update 는 합치기");

  let seen = null; const un = db.collection("claims").onSnapshot(x => seen = x);
  await new Promise(r => setTimeout(r, 10)); assert.equal(seen.docs.length, 1, "첫 스냅샷");
  await db.doc("claims/c1").delete();
  await new Promise(r => setTimeout(r, 300)); assert.equal(seen.docs.length, 0, "삭제 후 다시 알림");
  un();
  assert.equal((await db.doc("claims/c1").get()).exists, false);
  assert.ok(await claude.use("downloads"));

  // 구글: 로그인 전 자동 호출 → consent_required + 연결 버튼
  const mcp = await claude.use("mcp");
  await assert.rejects(mcp.callTool("Google Sheets", "get_spreadsheet", { spreadsheetId: "S" }), e => e.code === "consent_required");
  assert.equal(added.at(-1).textContent, "🔗 구글 연결", "연결 버튼 표시");
  await assert.rejects(mcp.callTool("Google Sheets", "nope", {}), e => e.code === "not_in_manifest");

  // 클릭 직후 → 로그인 후 API 호출
  const calls = [];
  global.localStorage.getItem = k => k === "ob_google_client_v1" ? "cid" : JSON.stringify({ url: "u", key: "k" });
  global.google = { accounts: { oauth2: { initTokenClient: o => ({ requestAccessToken() { o.callback({ access_token: "T", expires_in: 3600 }); } }) } } };
  global.fetch = (url, o) => { calls.push([o.method, url, o.headers.Authorization, o.body && JSON.parse(o.body)]);
    const st = /NOTFOUND/.test(url) ? 404 : 200;
    return Promise.resolve({ ok: st === 200, status: st, text: () => Promise.resolve(st === 200 ? '{"id":"NEW","sheets":[]}' : '{"error":{"status":"NOT_FOUND","message":"x"}}') }); };
  navigator.userActivation.isActive = true;
  const r = await mcp.callTool("Google Drive", "copy_file", { fileId: "TPL", parentId: "F", title: "제목" });
  assert.equal(r.payload.id, "NEW");
  assert.deepEqual(calls[0], ["POST", "https://www.googleapis.com/drive/v3/files/TPL/copy?supportsAllDrives=true&fields=id,name", "Bearer T", { name: "제목", parents: ["F"] }]);
  navigator.userActivation.isActive = false; // 토큰 있으면 클릭 없어도 됨
  await mcp.callTool("Google Sheets", "get_spreadsheet", { spreadsheetId: "S", includeGridData: true, ranges: ["'일반'!A1:B2"], fields: ["sheets.properties.title"] });
  assert.equal(calls[1][1], "https://sheets.googleapis.com/v4/spreadsheets/S?includeGridData=true&ranges='%EC%9D%BC%EB%B0%98'!A1%3AB2&fields=sheets%2Fproperties%2Ftitle");
  await mcp.callTool("Google Sheets", "update_values", { spreadsheetId: "S", range: "A1", values: [[1]] });
  assert.equal(calls[2][0] + " " + calls[2][1], "PUT https://sheets.googleapis.com/v4/spreadsheets/S/values/A1?valueInputOption=USER_ENTERED");
  await mcp.callTool("Google Sheets", "batch_clear_values", { spreadsheetId: "S", ranges: ["A2"] });
  await mcp.callTool("Google Sheets", "update_spreadsheet", { spreadsheetId: "S", requests: [{ deleteSheet: { sheetId: 1 } }] });
  assert.deepEqual(calls.slice(3).map(c => c[1]), ["https://sheets.googleapis.com/v4/spreadsheets/S/values:batchClear", "https://sheets.googleapis.com/v4/spreadsheets/S:batchUpdate"]);
  await assert.rejects(mcp.callTool("Google Sheets", "get_spreadsheet", { spreadsheetId: "NOTFOUND" }), e => e.code === "tool_error" && /NOT_FOUND/.test(e.message));

  // OMS 주문(outbound_raw) 송장 조회 → 통합내역 모양
  rows.push({ tracking_no: "689012345678", line_no: 2, channel: "스마트스토어(도착보장)", receiver: "홍길동", out_date: "2026-12-01", item_name: "뚝심 200g", item_code: "A1", qty: 1, paid_amount: 3000 });
  rows.push({ tracking_no: "689012345678", line_no: 1, channel: "스마트스토어(도착보장)", receiver: "홍길동", out_date: "2026-12-01", item_name: "뚝심 200g", item_code: "A1", qty: 2, paid_amount: 6000 });
  rows.push({ tracking_no: "689012345678", line_no: 3, channel: "스마트스토어(도착보장)", receiver: "홍길동", out_date: "2026-12-01", item_name: "육포 35g", item_code: null, qty: null, paid_amount: null });
  const ob = await claude.use("outbound");
  const o = await ob.lookup("6890-1234-5678");
  assert.deepEqual(o, { m: "도착보장", n: "홍길동", s: "2026-12-01", src: "oms", it: [["A1", "뚝심 200g", 3, 9000], ["", "육포 35g", 1, 0]] });
  assert.equal(await ob.lookup("111"), null, "없는 송장 = null");
  assert.equal(await ob.lookup(""), null);
  console.log("OK");
})().catch(e => { console.error(e); process.exit(1); });
