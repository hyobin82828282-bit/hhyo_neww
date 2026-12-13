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
global.document = { body: {} };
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
  console.log("OK");
})().catch(e => { console.error(e); process.exit(1); });
