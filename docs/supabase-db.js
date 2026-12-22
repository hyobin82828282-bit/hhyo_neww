// GitHub Pages 에서 열 때: Claude 저장소(claude.use) 대신 Supabase 를 쓰게 해 주는 연결 파일.
// Claude 안에서 열면 window.claude 가 이미 있으므로 아무것도 하지 않음.
(function () {
  if (window.claude && window.claude.use) return;

  var LS = "ob_supabase_v1"; // {url, key} — anon(public) 키만. service 키 넣지 말 것.
  var cfg = null;
  try { cfg = JSON.parse(localStorage.getItem(LS) || "null"); } catch (e) {}
  if (!cfg || !cfg.url || !cfg.key) {
    var url = prompt("Supabase 프로젝트 주소 (https://xxxx.supabase.co)");
    var key = url && prompt("Supabase anon public 키 (Settings > API)");
    if (!url || !key) { window.claude = { use: function () { return Promise.resolve(null); } }; return; }
    cfg = { url: url.trim(), key: key.trim() };
    localStorage.setItem(LS, JSON.stringify(cfg));
  }
  var sb = window.supabase.createClient(cfg.url, cfg.key);

  // ---- 로그인 (Supabase > Authentication > Users 에서 만든 계정) ----
  var ready = sb.auth.getSession().then(function (r) {
    if (r.data.session) return;
    return new Promise(function (resolve) {
      var box = document.createElement("form");
      box.style.cssText = "position:fixed;inset:0;z-index:99999;display:grid;place-content:center;gap:8px;background:rgba(0,0,0,.45);font:14px system-ui";
      box.innerHTML = '<div style="background:#fff;color:#1c1e21;padding:20px;border-radius:10px;display:grid;gap:8px;width:280px">' +
        '<b>물류 관리 로그인</b><input name="e" type="email" placeholder="이메일" required autocomplete="username">' +
        '<input name="p" type="password" placeholder="비밀번호" required autocomplete="current-password">' +
        '<button>로그인</button><small style="color:#c0392b"></small>' +
        '<a href="#" style="font-size:12px;color:#62666d">Supabase 주소 다시 입력</a></div>';
      box.querySelector("a").onclick = function (ev) { ev.preventDefault(); localStorage.removeItem(LS); location.reload(); };
      box.onsubmit = function (ev) {
        ev.preventDefault();
        sb.auth.signInWithPassword({ email: box.e.value, password: box.p.value }).then(function (r) {
          if (r.error) { box.querySelector("small").textContent = "로그인 실패: " + r.error.message; return; }
          box.remove(); resolve();
        });
      };
      (document.body ? Promise.resolve() : new Promise(function (r) { addEventListener("DOMContentLoaded", r); }))
        .then(function () { document.body.appendChild(box); });
    });
  });

  // ---- Firestore 비슷한 최소 API (페이지가 쓰는 것만) ----
  function split(path) { var i = path.lastIndexOf("/"); return { col: path.slice(0, i), id: path.slice(i + 1) }; }
  function chk(r) { if (r.error) throw r.error; return r.data; }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function fetchCol(col) { // 1000건 제한 넘게 페이지 단위로 전부
    var out = [];
    return (function page(from) {
      return sb.from("docs").select("id,data").eq("col", col).order("id").range(from, from + 999).then(function (r) {
        var rows = chk(r); out = out.concat(rows);
        return rows.length === 1000 ? page(from + 1000) : out;
      });
    })(0).then(function (rows) {
      return { docs: rows.map(function (x) { return { id: x.id, data: function () { return x.data; } }; }) };
    });
  }

  // 변경 알림: docs 테이블 하나를 구독하고, 바뀐 컬렉션만 다시 읽음
  // ponytail: 바뀔 때마다 컬렉션 통째로 다시 읽음 — 문서 수천 건 넘어 느려지면 payload 로 부분 갱신
  var listeners = {}, timers = {};
  function notify(col) {
    clearTimeout(timers[col]);
    timers[col] = setTimeout(function () {
      var ls = listeners[col]; if (!ls || !ls.length) return;
      fetchCol(col).then(function (s) { ls.slice().forEach(function (l) { l.ok(s); }); },
        function (e) { ls.slice().forEach(function (l) { l.err && l.err(e); }); });
    }, 150);
  }
  ready.then(function () {
    sb.channel("docs").on("postgres_changes", { event: "*", schema: "public", table: "docs" }, function (p) {
      notify((p.new && p.new.col) || (p.old && p.old.col));
    }).subscribe();
  });

  function docRef(path) {
    var p = split(path);
    return {
      id: p.id,
      get: function () {
        return sb.from("docs").select("data").eq("col", p.col).eq("id", p.id).maybeSingle().then(function (r) {
          var row = chk(r);
          return { id: p.id, exists: !!row, data: function () { return row ? row.data : undefined; } };
        });
      },
      set: function (data) {
        return sb.from("docs").upsert({ col: p.col, id: p.id, data: data }).then(chk).then(function () { notify(p.col); });
      },
      update: function (patch) {
        return sb.rpc("doc_update", { p_col: p.col, p_id: p.id, p_patch: patch }).then(chk).then(function () { notify(p.col); });
      },
      delete: function () {
        return sb.from("docs").delete().eq("col", p.col).eq("id", p.id).then(chk).then(function () { notify(p.col); });
      }
    };
  }
  function colRef(col) {
    return {
      doc: function (id) { return docRef(col + "/" + (id || newId())); },
      add: function (data) { var d = docRef(col + "/" + newId()); return d.set(data).then(function () { return d; }); },
      get: function () { return fetchCol(col); },
      onSnapshot: function (ok, err) {
        var l = { ok: ok, err: err };
        (listeners[col] = listeners[col] || []).push(l);
        fetchCol(col).then(ok, function (e) { err && err(e); });
        return function () { var a = listeners[col]; a.splice(a.indexOf(l), 1); };
      }
    };
  }
  // where / orderBy / limit: 컬렉션을 읽은 뒤 브라우저에서 거름 (행사 달력 등)
  function match(v, op, x) {
    if (op === "==") return v === x;
    if (op === "!=") return v !== x;
    if (op === "<") return v < x;
    if (op === "<=") return v <= x;
    if (op === ">") return v > x;
    if (op === ">=") return v >= x;
    if (op === "in") return [].concat(x).indexOf(v) >= 0;
    if (op === "not-in") return [].concat(x).indexOf(v) < 0;
    if (op === "array-contains") return Array.isArray(v) && v.indexOf(x) >= 0;
    if (op === "array-contains-any") return Array.isArray(v) && [].concat(x).some(function (y) { return v.indexOf(y) >= 0; });
    return false;
  }
  function query(col, conds, ord, lim) {
    function apply(s) {
      var docs = s.docs.filter(function (d) {
        var v = d.data() || {};
        return conds.every(function (c) { return match(v[c[0]], c[1], c[2]); });
      });
      ord.forEach(function (o) {
        docs.sort(function (a, b) { var x = (a.data() || {})[o[0]], y = (b.data() || {})[o[0]]; var r = x < y ? -1 : x > y ? 1 : 0; return o[1] === "desc" ? -r : r; });
      });
      if (lim != null) docs = docs.slice(0, lim);
      return { docs: docs, size: docs.length, empty: !docs.length };
    }
    var base = colRef(col);
    return {
      where: function (f, op, x) { return query(col, conds.concat([[f, op, x]]), ord, lim); },
      orderBy: function (f, dir) { return query(col, conds, ord.concat([[f, dir || "asc"]]), lim); },
      limit: function (n) { return query(col, conds, ord, n); },
      get: function () { return fetchCol(col).then(apply); },
      onSnapshot: function (ok, err) { return base.onSnapshot(function (s) { ok(apply(s)); }, err); }
    };
  }
  var colRef0 = colRef;
  colRef = function (col) {
    var r = colRef0(col);
    r.where = function (f, op, x) { return query(col, [[f, op, x]], [], null); };
    r.orderBy = function (f, dir) { return query(col, [], [[f, dir || "asc"]], null); };
    r.limit = function (n) { return query(col, [], [], n); };
    return r;
  };
  var db = { collection: colRef, doc: docRef };

  var downloads = { // 브라우저 기본 다운로드
    save: function (o) {
      var a = document.createElement("a"), u = URL.createObjectURL(o.data);
      a.href = u; a.download = o.filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 10000);
      return Promise.resolve();
    }
  };

  // ---- 구글 시트·드라이브 (Claude 커넥터 대신 Google API 직접) ----
  // 페이지는 mcp.callTool("Google Sheets"|"Google Drive", 도구, 입력) 으로 부름 → 같은 모양으로 응답
  var GOOGLE_CLIENT_ID = "586430270220-3ruakj2kjlsh6hmsqufli3b9ntfvmj7v.apps.googleusercontent.com"; // Google Cloud > 사용자 인증 정보 > OAuth 클라이언트 ID
  var GLS = "ob_google_client_v1";
  var gTok = null, gExp = 0, gClient = null, gWait = null, gBtn = null;
  function gClientId() {
    var id = GOOGLE_CLIENT_ID || localStorage.getItem(GLS) || "";
    if (!id) {
      id = (prompt("구글 OAuth 클라이언트 ID (xxxx.apps.googleusercontent.com)") || "").trim();
      if (id) localStorage.setItem(GLS, id);
    }
    return id;
  }
  function gLoad() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    return new Promise(function (ok, no) {
      var s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client";
      s.onload = ok; s.onerror = function () { no({ code: "server_unavailable", message: "구글 로그인 스크립트를 못 불러왔어요" }); };
      document.head.appendChild(s);
    });
  }
  function gLogin() { // 클릭 직후에만 호출 (팝업 차단 방지)
    var id = gClientId();
    if (!id) return Promise.reject({ code: "consent_required", message: "구글 클라이언트 ID가 없어요" });
    return gLoad().then(function () {
      if (gWait) return gWait;
      gWait = new Promise(function (ok, no) {
        gClient = google.accounts.oauth2.initTokenClient({
          client_id: id,
          scope: "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive",
          callback: function (r) {
            gWait = null;
            if (r.error) return no({ code: "consent_required", message: r.error });
            gTok = r.access_token; gExp = Date.now() + (r.expires_in - 60) * 1000;
            if (gBtn) { gBtn.textContent = "✅ 구글 연결됨"; gBtn.style.color = "var(--ok,#2f7d4f)"; gBtn.style.borderColor = "var(--ok,#2f7d4f)"; gBtn.style.background = "var(--ok-soft,#e3f2e8)"; setTimeout(function () { gBtn.hidden = true; }, 3000); }
            ok();
          },
          error_callback: function (e) { gWait = null; no({ code: "consent_required", message: (e && e.type) || "구글 로그인 취소" }); }
        });
        gClient.requestAccessToken();
      });
      return gWait;
    });
  }
  function gShowBtn() {
    if (!gBtn) {
      gBtn = document.createElement("button");
      gBtn.type = "button"; gBtn.textContent = "🔗 구글 시트 연결";
      gBtn.style.cssText = "padding:3px 10px;border:1px solid;border-radius:999px;font:600 10px/1.4 inherit;cursor:pointer;white-space:nowrap";
      var spot = document.getElementById("sync"); // 위쪽 '실시간 공유 중' 옆
      if (!spot) gBtn.style.cssText += ";position:fixed;right:12px;top:12px;z-index:99998";
      gBtn.onclick = function () { gLogin().catch(function (e) { console.error(e); gBtn.style.color = "var(--red,#c0392b)"; gBtn.style.borderColor = "var(--red,#c0392b)"; gBtn.style.background = "var(--red-soft,#fbe5e2)"; gBtn.textContent = "⚠ 구글 연결 실패: " + ((e && e.message) || e) + " (다시 누르기)"; }); };
      spot ? spot.parentNode.appendChild(gBtn) : document.body.appendChild(gBtn);
    }
    gBtn.textContent = "🔗 구글 연결"; gBtn.style.color = "var(--accent,#2b5fd9)"; gBtn.style.borderColor = "var(--accent,#2b5fd9)"; gBtn.style.background = "var(--accent-soft,#e8eefc)";
    gBtn.hidden = false;
  }
  // 페이지가 열리면 바로 버튼 표시 (구글 작업을 기다리지 않음)
  (document.body ? Promise.resolve() : new Promise(function (r) { addEventListener("DOMContentLoaded", r); }))
    .then(function () { if (!gTok) gShowBtn(); });
  function gToken() {
    if (gTok && Date.now() < gExp) return Promise.resolve(gTok);
    var act = navigator.userActivation && navigator.userActivation.isActive;
    if (act) return gLogin().then(function () { return gTok; }); // '지금 맞추기' 등 클릭 직후면 바로 로그인 창
    gShowBtn();
    return Promise.reject({ code: "consent_required", message: "구글 연결 필요" });
  }
  function gFetch(method, url, body) {
    return gToken().then(function (t) {
      return fetch(url, {
        method: method,
        headers: Object.assign({ Authorization: "Bearer " + t }, body ? { "Content-Type": "application/json" } : {}),
        body: body ? JSON.stringify(body) : undefined
      }).catch(function (e) { throw { code: "server_unavailable", message: String(e && e.message || e) }; });
    }).then(function (res) {
      return res.text().then(function (txt) {
        var j = null; try { j = txt ? JSON.parse(txt) : {}; } catch (e) { j = { raw: txt }; }
        if (res.ok) return j;
        var msg = res.status + " " + ((j && j.error && (j.error.status || "") + " " + (j.error.message || "")) || txt).trim();
        if (res.status === 401) { gTok = null; gShowBtn(); throw { code: "consent_required", message: msg }; }
        if (res.status === 429) throw { code: "rate_limited", message: msg };
        if (res.status >= 500) throw { code: "upstream_error", message: msg };
        throw { code: "tool_error", message: msg };
      });
    });
  }
  var SH = "https://sheets.googleapis.com/v4/spreadsheets/", DR = "https://www.googleapis.com/drive/v3/files/";
  function enc(s) { return encodeURIComponent(s); }
  var gTools = {
    "Google Sheets": {
      get_spreadsheet: function (a) {
        var p = [];
        if (a.includeGridData) p.push("includeGridData=true");
        (a.ranges || []).forEach(function (r) { p.push("ranges=" + enc(r)); });
        if (a.fields && a.fields.length) p.push("fields=" + enc([].concat(a.fields).map(function (f) { return f.replace(/\./g, "/"); }).join(",")));
        return gFetch("GET", SH + enc(a.spreadsheetId) + (p.length ? "?" + p.join("&") : ""));
      },
      get_values: function (a) { // 행사 일정 달력: 공유 시트 탭 읽기
        return gFetch("GET", SH + enc(a.spreadsheetId) + "/values/" + enc(a.range));
      },
      update_values: function (a) {
        return gFetch("PUT", SH + enc(a.spreadsheetId) + "/values/" + enc(a.range) + "?valueInputOption=USER_ENTERED",
          { range: a.range, values: a.values });
      },
      update_spreadsheet: function (a) { return gFetch("POST", SH + enc(a.spreadsheetId) + ":batchUpdate", { requests: a.requests }); },
      batch_clear_values: function (a) { return gFetch("POST", SH + enc(a.spreadsheetId) + "/values:batchClear", { ranges: a.ranges }); }
    },
    "Google Drive": {
      copy_file: function (a) {
        var b = { name: a.title }; if (a.parentId) b.parents = [a.parentId];
        return gFetch("POST", DR + enc(a.fileId) + "/copy?supportsAllDrives=true&fields=id,name", b);
      }
    }
  };
  var mcp = {
    callTool: function (server, tool, input) {
      var f = gTools[server] && gTools[server][tool];
      if (!f) return Promise.reject({ code: "not_in_manifest", server: server, message: tool + " 은(는) 지원하지 않아요" });
      return f(input || {}).then(function (j) { return { payload: j }; }, function (e) { e.server = server; throw e; });
    }
  };

  // ---- OMS 자동 수집 주문(outbound_raw) 송장 조회: 통합내역과 같은 모양 {m,n,s,it:[[코드,상품,수량,금액]]} ----
  var outbound = {
    lookup: function (wb) {
      wb = String(wb || "").replace(/\D/g, "");
      if (!wb) return Promise.resolve(null);
      return ready.then(function () {
        return sb.from("outbound_raw").select("*").eq("tracking_no", wb).order("line_no");
      }).then(function (r) {
        var rows = chk(r) || [];
        if (!rows.length) return null;
        var o = { m: "", n: "", s: "", it: [], src: "oms" };
        rows.forEach(function (x) {
          if (!o.m && x.channel) o.m = String(x.channel).trim();
          if (!o.n && x.receiver) o.n = String(x.receiver).trim();
          if (!o.s && x.out_date) o.s = String(x.out_date).slice(0, 10);
          var code = x.item_code || "", pr = String(x.item_name || "").trim(), q = Number(x.qty) || 1, am = Number(x.paid_amount) || 0;
          if (!pr) return;
          var ex = o.it.filter(function (a) { return a[0] === code && a[1] === pr; })[0];
          if (ex) { ex[2] += q; ex[3] += am; } else o.it.push([code, pr, q, am]);
        });
        if (/도착보장/.test(o.m)) o.m = "도착보장";
        return o;
      });
    }
  };

  // ---- OMS 자동 수집 로케이션재고(stock_snapshot): 가장 최근 날짜 하루치 ----
  var stock = {
    // 새 재고가 올라왔는지만 가볍게 확인 (가장 최근 loaded_at 한 줄)
    stamp: function () {
      return ready.then(function () {
        return sb.from("stock_snapshot").select("snap_date,loaded_at").order("loaded_at", { ascending: false }).limit(1).maybeSingle();
      }).then(function (r) { var t = chk(r); return t ? t.snap_date + "|" + t.loaded_at : ""; });
    },
    latest: function () {
      return ready.then(function () {
        return sb.from("stock_snapshot").select("snap_date").order("snap_date", { ascending: false }).limit(1).maybeSingle();
      }).then(function (r) {
        var top = chk(r);
        if (!top) return null;
        var out = [];
        return (function page(from) {
          return sb.from("stock_snapshot").select("*").eq("snap_date", top.snap_date).order("id").range(from, from + 999).then(function (r) {
            var rows = chk(r) || []; out = out.concat(rows);
            return rows.length === 1000 ? page(from + 1000) : out;
          });
        })(0).then(function (rows) {
          var at = rows.reduce(function (m, x) { return x.loaded_at > m ? x.loaded_at : m; }, "");
          return { date: top.snap_date, loadedAt: at, rows: rows };
        });
      });
    }
  };

  window.claude = {
    use: function (name) {
      if (name === "outbound") return Promise.resolve(outbound);
      if (name === "stock") return Promise.resolve(stock);
      if (name === "mcp") return Promise.resolve(mcp);
      if (name === "downloads") return Promise.resolve(downloads);
      if (name === "db") return ready.then(function () { return db; });
      return Promise.resolve(null);
    }
  };
})();
