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
  var db = { collection: colRef, doc: docRef };

  var downloads = { // 브라우저 기본 다운로드
    save: function (o) {
      var a = document.createElement("a"), u = URL.createObjectURL(o.data);
      a.href = u; a.download = o.filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 10000);
      return Promise.resolve();
    }
  };

  window.claude = {
    use: function (name) {
      if (name === "downloads") return Promise.resolve(downloads);
      if (name === "db") return ready.then(function () { return db; });
      return Promise.resolve(null);
    }
  };
})();
