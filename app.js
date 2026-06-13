/* ============================================================
   SONA — interaction
   Starfield · voice orb · HUD state machine · scroll-reveal ·
   nav state · mobile drawer. Dependency-free, rAF, DPR-aware.
   ============================================================ */
(function () {
  "use strict";

  var ACCENT = "#2de2f0";

  /* ---------- Supabase (email-gated download) ----------
     These are intentionally PUBLIC. The anon/publishable key is meant to ship
     in client code — it only grants access to the `subscribe` edge function,
     which validates input server-side. Do NOT put any service-role key here. */
  var SUBSCRIBE_URL = "https://hxymdwlbdrjthwkifmbx.supabase.co/functions/v1/subscribe";
  var ANON_KEY = "sb_publishable_cHp63KocOOnb7SwCwRJo7g_BXu0rd6Y";
  var DOWNLOAD_HREF = "./downloads/Sona.zip";

  /* ---------- prefers-reduced-motion, live ----------
     REDUCED is mutable and re-evaluated when the OS setting changes, so the
     orb / starfield / HUD respond without a page reload. Modules register a
     callback via onReducedChange() to react to the live transition. */
  var rmq = window.matchMedia("(prefers-reduced-motion: reduce)");
  var REDUCED = rmq.matches;
  var reducedCbs = [];
  function onReducedChange(cb) { reducedCbs.push(cb); }
  function handleReducedChange() {
    REDUCED = rmq.matches;
    for (var i = 0; i < reducedCbs.length; i++) { try { reducedCbs[i](REDUCED); } catch (e) {} }
  }
  if (rmq.addEventListener) rmq.addEventListener("change", handleReducedChange);
  else if (rmq.addListener) rmq.addListener(handleReducedChange); // Safari < 14

  /* ---------- tiny helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* =========================================================
     1. NAV — scroll state, scan-line, mobile drawer, smooth scroll
     ========================================================= */
  (function nav() {
    var nav = $("#nav");
    var scan = $("#navScan");
    var menuBtn = $("#navMenu");

    var lastScrolled = null;
    function onScroll() {
      var y = window.pageYOffset || document.documentElement.scrollTop;
      var scrolled = y > 12;
      if (scrolled !== lastScrolled) {
        nav.classList.toggle("is-scrolled", scrolled);
        lastScrolled = scrolled;
      }
      if (scan) {
        // scan-line tracks scroll progress of the first viewport via scaleX
        // (compositor-only — no per-frame layout write)
        var p = clamp(y / (window.innerHeight * 0.9), 0, 1);
        scan.style.transform = "scaleX(" + p + ")";
      }
    }
    var ticking = false;
    window.addEventListener("scroll", function () {
      if (!ticking) { window.requestAnimationFrame(function () { onScroll(); ticking = false; }); ticking = true; }
    }, { passive: true });
    onScroll();

    /* build mobile drawer from the section links */
    var drawer = document.createElement("nav");
    drawer.className = "nav-drawer";
    drawer.id = "navDrawer";
    drawer.setAttribute("aria-label", "Mobile navigation");
    drawer.innerHTML = '<a href="#overview">Overview</a><a href="#capabilities">Capabilities</a><a href="#how">How it works</a><a href="#download">Download</a>';
    document.body.appendChild(drawer);
    var drawerLinks = $all("a", drawer);

    function openDrawer() {
      nav.classList.add("is-open");
      drawer.classList.add("is-open");
      if (menuBtn) menuBtn.setAttribute("aria-expanded", "true");
      if (drawerLinks[0]) drawerLinks[0].focus();
    }
    function closeDrawer(returnFocus) {
      var wasOpen = drawer.classList.contains("is-open");
      nav.classList.remove("is-open");
      drawer.classList.remove("is-open");
      if (menuBtn) menuBtn.setAttribute("aria-expanded", "false");
      if (returnFocus && wasOpen && menuBtn) menuBtn.focus();
    }
    if (menuBtn) {
      menuBtn.addEventListener("click", function () {
        if (drawer.classList.contains("is-open")) closeDrawer(); else openDrawer();
      });
    }
    drawerLinks.forEach(function (a) { a.addEventListener("click", function () { closeDrawer(); }); });

    // Escape closes the drawer and restores focus to the toggle
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && drawer.classList.contains("is-open")) closeDrawer(true);
    });

    /* nav height — read live from --nav-h so the anchor offset never desyncs */
    function navHeight() {
      return parseInt(getComputedStyle(document.documentElement).getPropertyValue("--nav-h"), 10) || 64;
    }

    /* smooth-scroll for in-page anchors (accounts for fixed nav) */
    $all('a[href^="#"]').forEach(function (a) {
      a.addEventListener("click", function (e) {
        var id = a.getAttribute("href");
        if (id === "#" || id === "#top") {
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: REDUCED ? "auto" : "smooth" });
          closeDrawer();
          return;
        }
        var target = document.querySelector(id);
        if (!target) return;
        e.preventDefault();
        var top = target.getBoundingClientRect().top + window.pageYOffset - navHeight();
        window.scrollTo({ top: top, behavior: REDUCED ? "auto" : "smooth" });
        closeDrawer();
      });
    });
  })();

  /* =========================================================
     2. SCROLL REVEAL — IntersectionObserver fade/translate
     ========================================================= */
  (function reveal() {
    var els = $all(".reveal");
    if (REDUCED || !("IntersectionObserver" in window)) {
      els.forEach(function (el) { el.classList.add("is-in"); });
      return;
    }
    // Reveal above-the-fold hero content immediately (next frame) so the H1 and
    // download CTAs never depend on an IO callback to become visible.
    var hero = $(".hero");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("is-in");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.14, rootMargin: "0px 0px -8% 0px" });
    els.forEach(function (el) {
      if (hero && hero.contains(el)) {
        window.requestAnimationFrame(function () { el.classList.add("is-in"); });
      } else {
        io.observe(el);
      }
    });
  })();

  /* =========================================================
     3. STARFIELD — parallax canvas, DPR-aware
     ========================================================= */
  (function starfield() {
    var canvas = $("#stars");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    var stars = [];
    var w = 0, h = 0, dpr = 1;
    var scrollY = 0;
    var visible = true;
    var raf = null;

    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
    }
    function build() {
      // density scales with area; clamped low so the field stays recessive.
      // Monochrome only — no cyan twinkle stars competing with the signal orb.
      var count = Math.round(clamp((w * h) / 9000, 50, 140));
      stars = [];
      for (var i = 0; i < count; i++) {
        var layer = Math.random();
        stars.push({
          x: Math.random() * w,
          y: Math.random() * h,
          z: 0.35 + layer * 1.0,                  // depth → parallax + brightness
          r: 0.35 + layer * 1.1,
          base: 0.18 + layer * 0.5,
          tw: Math.random() * Math.PI * 2,        // twinkle phase
          tws: 0.6 + Math.random() * 1.4          // twinkle speed
        });
      }
    }

    var t = 0;
    function frame() {
      t += 0.016;
      render();
      raf = window.requestAnimationFrame(frame);
    }
    function render() {
      // single fillStyle for the whole field; alpha per-star via globalAlpha.
      // No shadowBlur anywhere — the costly offscreen gaussian is gone.
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#ffffff";
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        var py = REDUCED ? s.y : (s.y - scrollY * 0.12 * s.z);
        py = ((py % h) + h) % h;
        var tw = REDUCED ? 1 : (0.65 + 0.35 * Math.sin(t * s.tws + s.tw));
        ctx.globalAlpha = clamp(s.base * tw, 0, 1);
        ctx.beginPath();
        ctx.arc(s.x, py, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    /* run/pause control — truly idle when off-screen or motion is reduced */
    function play() {
      if (REDUCED) { render(); return; }     // static frame, no loop
      if (raf == null) raf = window.requestAnimationFrame(frame);
    }
    function pause() {
      if (raf != null) { window.cancelAnimationFrame(raf); raf = null; }
    }

    var rt;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(function () { size(); render(); }, 150);
    }, { passive: true });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (e) {
        visible = e[0].isIntersecting;
        if (visible) play(); else pause();
      }, { threshold: 0 }).observe(canvas);
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden || !visible) pause(); else play();
    });
    window.addEventListener("scroll", function () { scrollY = window.pageYOffset || 0; }, { passive: true });

    // react live to a reduce-motion toggle: freeze or resume
    onReducedChange(function (reduced) {
      if (reduced) { pause(); render(); } else if (visible) play();
    });

    size();
    play();
  })();

  /* =========================================================
     4. VOICE ORB — luminous breathing waveform ring on canvas
     ========================================================= */
  (function orb() {
    var canvas = $("#orb");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    var orbWrap = $(".hero__orb");
    var glow = $(".hero__glow");
    var w = 0, h = 0, dpr = 1, cx = 0, cy = 0, R = 0;
    var visible = true;
    var raf = null;

    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx = w / 2; cy = h / 2; R = Math.min(w, h) * 0.34;
    }

    var t = 0;
    function frame() {
      t += 0.018;
      render();
      raf = window.requestAnimationFrame(frame);
    }
    function render() {
      ctx.clearRect(0, 0, w, h);

      var breathe = 1 + (REDUCED ? 0 : 0.04 * Math.sin(t * 1.1));
      var r = R * breathe;

      // soft inner glow
      var g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 1.5);
      g.addColorStop(0, "rgba(45,226,240,0.16)");
      g.addColorStop(0.5, "rgba(45,226,240,0.05)");
      g.addColorStop(1, "rgba(45,226,240,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, r * 1.5, 0, Math.PI * 2); ctx.fill();

      // aperture ring (hairline)
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();

      // outer signal-radius ring
      ctx.strokeStyle = "rgba(45,226,240,0.10)";
      ctx.beginPath(); ctx.arc(cx, cy, r * 1.28, 0, Math.PI * 2); ctx.stroke();

      // carrier trace
      ctx.strokeStyle = "rgba(255,255,255,0.10)";
      ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.stroke();

      // voice-envelope waveform across the diameter — symmetric, peaks center
      var bars = 25;
      var span = r * 1.74;
      var step = span / (bars - 1);
      var startX = cx - span / 2;
      for (var i = 0; i < bars; i++) {
        var nx = (i / (bars - 1)) * 2 - 1;            // -1..1
        var env = Math.pow(Math.cos(nx * Math.PI / 2), 1.4); // symmetric envelope, peak center
        var wob = REDUCED ? 0.55 : (0.5 + 0.5 * Math.abs(Math.sin(t * 1.6 + i * 0.55)));
        var amp = env * (0.35 + wob * 0.65) * r * 0.9;
        var x = startX + i * step;
        var center = i === Math.floor(bars / 2);
        ctx.lineWidth = center ? 3 : 2;
        ctx.lineCap = "round";
        if (center) {
          ctx.strokeStyle = ACCENT;
          ctx.shadowColor = ACCENT; ctx.shadowBlur = 8;
        } else {
          var fade = 1 - Math.abs(nx) * 0.55;
          ctx.strokeStyle = "rgba(255,255,255," + (0.28 + fade * 0.32) + ")";
          ctx.shadowBlur = 0;
        }
        ctx.beginPath();
        ctx.moveTo(x, cy - amp);
        ctx.lineTo(x, cy + amp);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;

      // core dot
      ctx.fillStyle = ACCENT;
      ctx.shadowColor = ACCENT; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(cx, cy, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }

    function play() {
      if (REDUCED) { render(); return; }
      if (raf == null) raf = window.requestAnimationFrame(frame);
    }
    function pause() {
      if (raf != null) { window.cancelAnimationFrame(raf); raf = null; }
    }

    /* subtle counter-parallax: the orb + glow drift gently against the
       starfield so the hero reads as layered depth, not a flat plane.
       Magnitudes are tiny and layer-ranked (glow slowest, orb faster). */
    var pTicking = false;
    function applyParallax() {
      pTicking = false;
      if (REDUCED) return;
      var y = window.pageYOffset || 0;
      if (orbWrap) orbWrap.style.transform = "translate(-50%, calc(-50% + " + (y * -0.05) + "px))";
      if (glow) glow.style.transform = "translate(-50%, calc(-50% + " + (y * -0.03) + "px))";
    }
    window.addEventListener("scroll", function () {
      if (!pTicking) { window.requestAnimationFrame(applyParallax); pTicking = true; }
    }, { passive: true });

    var rt;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(function () { size(); render(); }, 150);
    }, { passive: true });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (e) {
        visible = e[0].isIntersecting;
        if (visible) play(); else pause();
      }, { threshold: 0 }).observe(canvas);
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden || !visible) pause(); else play();
    });

    onReducedChange(function (reduced) {
      if (reduced) {
        pause(); render();
        if (orbWrap) orbWrap.style.transform = "translate(-50%, -50%)";
        if (glow) glow.style.transform = "translate(-50%, -50%)";
      } else if (visible) { play(); }
    });

    size();
    play();
  })();

  /* =========================================================
     5. HUD — state machine cycling listening → thinking → result
     ========================================================= */
  (function hud() {
    var capsule = $("#hudCapsule");
    if (!capsule) return;
    var barsWrap = $("#hudBars");
    var bars = barsWrap ? $all("span", barsWrap) : [];
    var modeEl = $("#hudMode");
    var transcriptEl = $("#hudTranscript");
    var captionEl = $("#hudCaption");

    // scripted scenarios mirroring the real app
    var SCENES = [
      {
        mode: "DICTATION",
        type: "Meet me at the launch site at nine tomorrow.",
        caption: "INSERTED INTO FOCUSED FIELD",
        result: true
      },
      {
        mode: "COMMAND",
        type: "What's the weather in Austin?",
        caption: "It's 72° and clear in Austin right now.",
        result: true
      },
      {
        mode: "COMMAND",
        type: "Open System Settings and turn on dark mode.",
        caption: "DARK MODE — ON",
        result: true
      },
      {
        mode: "COMMAND",
        type: "Find the Q3 deck and reveal it in Finder.",
        caption: "REVEALED — Q3-DECK.KEY",
        result: true
      }
    ];

    var sceneIdx = 0;
    var barsRaf = null;
    // stable per-bar phase + speed so the level meter shimmers smoothly off a
    // time-based function instead of a 95ms setInterval beating against vsync
    var barPhase = bars.map(function () { return Math.random() * Math.PI * 2; });
    var barSpeed = bars.map(function () { return 2.4 + Math.random() * 2.2; });

    function staticEnvelope() {
      bars.forEach(function (b, i) {
        var nx = (i / (bars.length - 1)) * 2 - 1;
        var env = Math.cos(nx * Math.PI / 2);
        b.style.height = (6 + env * 22) + "px";
      });
    }

    function barsTick() {
      var now = window.performance.now() / 1000;
      for (var i = 0; i < bars.length; i++) {
        var nx = (i / (bars.length - 1)) * 2 - 1;
        var env = Math.cos(nx * Math.PI / 2);              // symmetric, peaks center
        var wob = 0.5 + 0.5 * Math.abs(Math.sin(now * barSpeed[i] + barPhase[i]));
        var hgt = 4 + env * (8 + wob * 24);
        bars[i].style.height = hgt.toFixed(1) + "px";
      }
      barsRaf = window.requestAnimationFrame(barsTick);
    }

    function setBarsActive(on) {
      if (REDUCED) { stopBars(); staticEnvelope(); return; }
      if (on) {
        if (barsRaf == null) barsRaf = window.requestAnimationFrame(barsTick);
      } else {
        stopBars();
        bars.forEach(function (b) { b.style.height = "5px"; });
      }
    }
    function stopBars() {
      if (barsRaf != null) { window.cancelAnimationFrame(barsRaf); barsRaf = null; }
    }

    var timeouts = [];
    function later(fn, ms) { var id = setTimeout(fn, ms); timeouts.push(id); return id; }
    function clearAll() { timeouts.forEach(clearTimeout); timeouts = []; }

    // persistent text node + single caret span — each keystroke mutates only a
    // text node (no innerHTML reparse, no XSS surface, no caret churn)
    var typedNode = document.createTextNode("");
    var caretEl = document.createElement("span");
    caretEl.className = "caret";
    caretEl.textContent = "▍";
    function mountTranscript() {
      transcriptEl.textContent = "";
      transcriptEl.appendChild(typedNode);
      transcriptEl.appendChild(caretEl);
    }
    function setTranscript(str) {
      transcriptEl.textContent = "";
      typedNode.nodeValue = str;
      transcriptEl.appendChild(typedNode);  // committed line, no caret
    }

    function typeText(text, done) {
      var i = 0;
      typedNode.nodeValue = "";
      mountTranscript();
      (function tick() {
        i++;
        typedNode.nodeValue = text.slice(0, i);
        if (i < text.length) {
          later(tick, 28 + Math.random() * 34);
        } else if (done) {
          later(done, 360);
        }
      })();
    }

    function runScene() {
      var sc = SCENES[sceneIdx];

      // --- LISTENING ---
      capsule.setAttribute("data-state", "listening");
      modeEl.textContent = sc.mode;
      captionEl.textContent = "LISTENING — " + sc.mode;
      setBarsActive(true);

      if (REDUCED) {
        // static: just show end state, hold, advance slowly
        setTranscript(sc.type);
        capsule.setAttribute("data-state", "result");
        captionEl.textContent = sc.caption;
        later(next, 4200);
        return;
      }

      // type the transcript while "listening"
      later(function () {
        typeText(sc.type, function () {
          // --- THINKING ---
          setBarsActive(false);
          capsule.setAttribute("data-state", "thinking");
          captionEl.textContent = "THINKING…";
          setTranscript(sc.type);

          later(function () {
            // --- RESULT ---
            capsule.setAttribute("data-state", "result");
            captionEl.textContent = sc.caption;
            later(next, 2600);
          }, 900);
        });
      }, 520);
    }

    function next() {
      clearAll();
      sceneIdx = (sceneIdx + 1) % SCENES.length;
      runScene();
    }

    // only animate while in view (and not on a backgrounded tab)
    var running = false;
    var inView = true;
    function start() { if (running) return; running = true; sceneIdx = 0; clearAll(); runScene(); }
    function stop() { running = false; clearAll(); stopBars(); }

    function sync() {
      var shouldRun = inView && !document.hidden;
      if (shouldRun) start(); else stop();
    }

    if ("IntersectionObserver" in window && !REDUCED) {
      new IntersectionObserver(function (e) {
        inView = e[0].isIntersecting;
        sync();
      }, { threshold: 0.4 }).observe(capsule);
      document.addEventListener("visibilitychange", sync);
    } else {
      start();
    }

    // react live to a reduce-motion toggle: stop animation and freeze on the
    // static envelope, or resume the scene loop
    onReducedChange(function (reduced) {
      if (reduced) { stop(); staticEnvelope(); }
      else { sync(); }
    });
  })();

  /* =========================================================
     6. EMAIL GATE — capture email, then start the download
     POST {email, source, company} → SUBSCRIBE_URL. On 200 {ok:true} we swap to
     the success state and fire the .zip download programmatically. We never
     email a link — the copy says "download is starting".
     ========================================================= */
  (function gate() {
    var form = $("#gateForm");
    if (!form) return;
    var input = $("#gateEmail");
    var hp = $("#company");                 // honeypot — sent as-is
    var submit = $("#gateSubmit");
    var submitLabel = $(".gate__submit-label", form);
    var statusEl = $("#gateStatus");
    var successEl = $("#gateSuccess");
    var trigger = $("#gateTrigger");        // hidden <a download> we click
    var pending = false;

    function setStatus(msg) {
      statusEl.textContent = msg || "";
    }
    function setInvalid(on) {
      if (on) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
    function setLoading(on) {
      pending = on;
      submit.disabled = on;
      if (submitLabel) submitLabel.textContent = on ? "Sending…" : "Get Sona";
    }

    /* fire the actual file download via a hidden <a download> click, with a
       hard fallback to navigation if the click is swallowed for any reason. */
    function startDownload() {
      try {
        if (trigger && typeof trigger.click === "function") { trigger.click(); return; }
      } catch (e) { /* fall through */ }
      window.location.href = DOWNLOAD_HREF;
    }

    /* swap form → success panel and begin the download */
    function succeed() {
      form.hidden = true;
      if (successEl) successEl.hidden = false;
      // let the success copy paint before the browser's download prompt steals focus
      window.setTimeout(startDownload, 220);
    }

    /* last-resort: network is down. Keep the form, show a message, and reveal a
       direct link so a determined user isn't fully blocked. */
    function revealDirectFallback() {
      setStatus("");
      // append a one-time direct link under the field if not already there
      if ($("#gateDirect")) return;
      var p = document.createElement("p");
      p.className = "gate__status mono";
      p.id = "gateDirect";
      p.innerHTML =
        "Couldn't reach the server. " +
        '<a href="' + DOWNLOAD_HREF + '" download style="color:var(--accent);border-bottom:1px solid rgba(45,226,240,.4)">Download Sona.zip directly</a>.';
      statusEl.parentNode.insertBefore(p, statusEl.nextSibling);
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (pending) return;

      var email = (input.value || "").trim();
      setInvalid(false);
      var stale = $("#gateDirect");
      if (stale) stale.parentNode.removeChild(stale);

      // client-side guard: non-empty (server does the authoritative validation)
      if (!email) {
        setInvalid(true);
        setStatus("Enter your email to get the build.");
        input.focus();
        return;
      }

      setLoading(true);
      setStatus("Sending…");

      var payload = {
        email: email,
        source: "site",
        company: hp ? hp.value : ""      // honeypot value, sent as-is
      };

      fetch(SUBSCRIBE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": ANON_KEY,
          "Authorization": "Bearer " + ANON_KEY
        },
        body: JSON.stringify(payload)
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { status: res.status, ok: res.ok, data: data };
        });
      }).then(function (r) {
        setLoading(false);
        if (r.status === 200 && r.data && r.data.ok) {
          succeed();
          return;
        }
        if (r.status === 400) {
          setInvalid(true);
          setStatus((r.data && r.data.error) || "That email doesn't look right.");
          input.focus();
          return;
        }
        // 401/403/429/500/etc — keep the form, let them retry
        setStatus("Something went wrong. Please try again.");
      }).catch(function () {
        // network failure / offline — friendly message + direct fallback link
        setLoading(false);
        setStatus("Network error — check your connection and try again.");
        revealDirectFallback();
      });
    });
  })();

})();
