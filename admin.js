/* ============================================================
   SONA — admin console logic  (self-contained, no frameworks)
   The admin token is typed at runtime, kept only in sessionStorage,
   and sent as the x-admin-token header. No secrets live in this file.
   The anon/publishable key below is public-safe by design.
   ============================================================ */
(function () {
  "use strict";

  /* ---------- config ---------- */
  var ENDPOINT = "https://hxymdwlbdrjthwkifmbx.supabase.co/functions/v1/admin-export";
  var ANON_KEY = "sb_publishable_cHp63KocOOnb7SwCwRJo7g_BXu0rd6Y";
  var TOKEN_KEY = "sona_admin_token";

  /* common headers for the public Supabase function gateway.
     The admin token is added per-request via x-admin-token. */
  function baseHeaders(adminToken) {
    return {
      "Content-Type": "application/json",
      "apikey": ANON_KEY,
      "Authorization": "Bearer " + ANON_KEY,
      "x-admin-token": adminToken
    };
  }

  /* ---------- element refs ---------- */
  var lockedView   = document.getElementById("locked-view");
  var unlockedView = document.getElementById("unlocked-view");
  var unlockForm   = document.getElementById("unlock-form");
  var tokenInput   = document.getElementById("token-input");
  var unlockBtn    = document.getElementById("unlock-btn");
  var lockError    = document.getElementById("lock-error");

  var refreshBtn   = document.getElementById("refresh-btn");
  var copyBtn      = document.getElementById("copy-btn");
  var csvBtn       = document.getElementById("csv-btn");
  var lockBtn      = document.getElementById("lock-btn");

  var regBody      = document.getElementById("reg-body");
  var emptyState   = document.getElementById("empty-state");
  var regTable     = document.getElementById("reg-table");
  var statTotal    = document.getElementById("stat-total");
  var statLatest   = document.getElementById("stat-latest");

  var statusLine   = document.getElementById("status");

  /* current dataset (newest-first) */
  var subscribers = [];

  /* ---------- tiny helpers ---------- */
  function setStatus(msg, tone) {
    statusLine.textContent = msg || "";
    if (tone) { statusLine.setAttribute("data-tone", tone); }
    else { statusLine.removeAttribute("data-tone"); }
  }

  function setBusy(btn, busy) {
    if (!btn) { return; }
    if (busy) {
      btn.setAttribute("aria-busy", "true");
      btn.setAttribute("disabled", "");
    } else {
      btn.removeAttribute("aria-busy");
      btn.removeAttribute("disabled");
    }
  }

  function setControlsDisabled(disabled) {
    [refreshBtn, copyBtn, csvBtn, lockBtn].forEach(function (b) {
      if (!b) { return; }
      if (disabled) { b.setAttribute("disabled", ""); }
      else { b.removeAttribute("disabled"); }
    });
  }

  function showLockError(msg) {
    lockError.textContent = msg;
    lockError.hidden = false;
    tokenInput.setAttribute("aria-invalid", "true");
  }
  function clearLockError() {
    lockError.textContent = "";
    lockError.hidden = true;
    tokenInput.removeAttribute("aria-invalid");
  }

  /* format an ISO timestamp into a readable date + time */
  function fmtDateTime(iso) {
    if (!iso) { return "—"; }
    var d = new Date(iso);
    if (isNaN(d.getTime())) { return iso; }
    try {
      return d.toLocaleString(undefined, {
        year: "numeric", month: "short", day: "2-digit",
        hour: "2-digit", minute: "2-digit"
      });
    } catch (e) {
      return d.toISOString().replace("T", " ").slice(0, 16);
    }
  }

  /* format a short date for the telemetry stat */
  function fmtDateShort(iso) {
    if (!iso) { return "—"; }
    var d = new Date(iso);
    if (isNaN(d.getTime())) { return "—"; }
    try {
      return d.toLocaleDateString(undefined, {
        year: "numeric", month: "short", day: "2-digit"
      });
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  /* ---------- view switching ---------- */
  function showLocked() {
    unlockedView.hidden = true;
    lockedView.hidden = false;
    subscribers = [];
    regBody.innerHTML = "";
    tokenInput.value = "";
    clearLockError();
    setStatus("Locked. Token required.");
    tokenInput.focus();
  }

  function showUnlocked() {
    lockedView.hidden = true;
    unlockedView.hidden = false;
  }

  /* ---------- render ---------- */
  function render() {
    var n = subscribers.length;
    statTotal.textContent = String(n);

    if (n === 0) {
      regTable.hidden = true;
      emptyState.hidden = false;
      regBody.innerHTML = "";
      statLatest.textContent = "—";
      return;
    }

    regTable.hidden = false;
    emptyState.hidden = true;

    /* newest first — latest is the first row's created_at */
    statLatest.textContent = fmtDateShort(subscribers[0].created_at);

    var frag = document.createDocumentFragment();
    subscribers.forEach(function (sub, i) {
      var tr = document.createElement("tr");

      var tdNum = document.createElement("td");
      tdNum.className = "cell-num";
      tdNum.textContent = String(i + 1);

      var tdEmail = document.createElement("td");
      tdEmail.className = "cell-email";
      tdEmail.textContent = sub.email || "—";

      var tdSource = document.createElement("td");
      tdSource.className = "cell-source";
      tdSource.textContent = sub.source || "—";

      var tdDate = document.createElement("td");
      tdDate.className = "cell-date";
      tdDate.textContent = fmtDateTime(sub.created_at);

      tr.appendChild(tdNum);
      tr.appendChild(tdEmail);
      tr.appendChild(tdSource);
      tr.appendChild(tdDate);
      frag.appendChild(tr);
    });

    regBody.innerHTML = "";
    regBody.appendChild(frag);
  }

  /* sort newest-first by created_at (stable, defensive) */
  function sortNewestFirst(list) {
    return list.slice().sort(function (a, b) {
      var ta = new Date(a && a.created_at).getTime() || 0;
      var tb = new Date(b && b.created_at).getTime() || 0;
      return tb - ta;
    });
  }

  /* ---------- network: fetch JSON list ----------
     Returns a promise that resolves with the data, or rejects with
     an Error whose .code is "unauthorized" on 401. */
  function fetchList(token) {
    return fetch(ENDPOINT, {
      method: "GET",
      headers: baseHeaders(token)
    }).then(function (res) {
      if (res.status === 401) {
        var e401 = new Error("unauthorized");
        e401.code = "unauthorized";
        throw e401;
      }
      if (!res.ok) {
        var e = new Error("request failed (" + res.status + ")");
        e.code = "http";
        throw e;
      }
      return res.json();
    }).then(function (data) {
      var list = (data && Array.isArray(data.subscribers)) ? data.subscribers : [];
      return sortNewestFirst(list);
    });
  }

  /* ---------- unlock flow ---------- */
  function attemptUnlock(token, opts) {
    opts = opts || {};
    var fromStorage = !!opts.fromStorage;

    setBusy(unlockBtn, true);
    if (!fromStorage) { clearLockError(); }
    setStatus(fromStorage ? "Restoring session…" : "Authenticating…");

    fetchList(token).then(function (list) {
      /* success — persist token for this session only */
      try { sessionStorage.setItem(TOKEN_KEY, token); } catch (e) { /* private mode */ }
      subscribers = list;
      showUnlocked();
      render();
      setStatus("Authenticated · " + list.length + " subscriber" + (list.length === 1 ? "" : "s") + " loaded.", "ok");
      setBusy(unlockBtn, false);
    }).catch(function (err) {
      setBusy(unlockBtn, false);
      /* a stored token that no longer works should drop us to a clean lock */
      try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}

      if (err && err.code === "unauthorized") {
        showLockError("Invalid token");
        setStatus("Authentication failed.", "error");
      } else {
        showLockError("Could not reach the server. Check your connection and try again.");
        setStatus("Request failed.", "error");
      }
      tokenInput.focus();
      tokenInput.select();
    });
  }

  /* ---------- refresh (already unlocked) ---------- */
  function refreshList() {
    var token = getToken();
    if (!token) { showLocked(); return; }

    setBusy(refreshBtn, true);
    setControlsDisabled(true);
    setStatus("Refreshing…");

    fetchList(token).then(function (list) {
      subscribers = list;
      render();
      setStatus("Updated · " + list.length + " subscriber" + (list.length === 1 ? "" : "s") + ".", "ok");
      setBusy(refreshBtn, false);
      setControlsDisabled(false);
    }).catch(function (err) {
      setBusy(refreshBtn, false);
      setControlsDisabled(false);
      if (err && err.code === "unauthorized") {
        setStatus("Session expired. Please unlock again.", "error");
        clearToken();
        showLocked();
      } else {
        setStatus("Refresh failed. Try again.", "error");
      }
    });
  }

  /* ---------- CSV download ---------- */
  function downloadCsv() {
    var token = getToken();
    if (!token) { showLocked(); return; }

    setBusy(csvBtn, true);
    setStatus("Preparing CSV…");

    fetch(ENDPOINT + "?format=csv", {
      method: "GET",
      headers: baseHeaders(token)
    }).then(function (res) {
      if (res.status === 401) {
        var e = new Error("unauthorized"); e.code = "unauthorized"; throw e;
      }
      if (!res.ok) { throw new Error("csv failed"); }
      return res.blob();
    }).then(function (blob) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "sona-subscribers.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      setStatus("CSV downloaded.", "ok");
      setBusy(csvBtn, false);
    }).catch(function (err) {
      setBusy(csvBtn, false);
      if (err && err.code === "unauthorized") {
        setStatus("Session expired. Please unlock again.", "error");
        clearToken();
        showLocked();
      } else {
        setStatus("CSV download failed.", "error");
      }
    });
  }

  /* ---------- copy emails ---------- */
  function copyEmails() {
    if (!subscribers.length) {
      setStatus("No emails to copy.", "error");
      return;
    }
    var text = subscribers.map(function (s) { return s.email; })
                          .filter(Boolean)
                          .join(", ");

    function done() {
      setStatus("Copied " + subscribers.length + " email" + (subscribers.length === 1 ? "" : "s") + " to clipboard.", "ok");
    }
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "absolute";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        done();
      } catch (e) {
        setStatus("Copy failed. Select the emails manually.", "error");
      }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  /* ---------- token storage ---------- */
  function getToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ""; }
    catch (e) { return ""; }
  }
  function clearToken() {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }

  /* ---------- wire up events ---------- */
  unlockForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var token = tokenInput.value.trim();
    if (!token) {
      showLockError("Enter the admin token.");
      tokenInput.focus();
      return;
    }
    attemptUnlock(token, { fromStorage: false });
  });

  /* clear the inline error as the operator retypes */
  tokenInput.addEventListener("input", function () {
    if (!lockError.hidden) { clearLockError(); }
  });

  refreshBtn.addEventListener("click", refreshList);
  csvBtn.addEventListener("click", downloadCsv);
  copyBtn.addEventListener("click", copyEmails);
  lockBtn.addEventListener("click", function () {
    clearToken();
    showLocked();
  });

  /* ---------- boot: auto-attempt unlock if a session token exists ---------- */
  (function boot() {
    var existing = getToken();
    if (existing) {
      /* keep the locked card on screen, show a restoring state, then try */
      setStatus("Restoring session…");
      attemptUnlock(existing, { fromStorage: true });
    } else {
      setStatus("Locked. Token required.");
      tokenInput.focus();
    }
  })();

})();
