(() => {
  const SCRIPT_URL = "https://raw.githubusercontent.com/glumbis/Fullscreen-and-focus-FOR-GAMES/main/fullscreen-and-focus.user.js";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const store = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} },
  };

  let toastTimer;
  function toast(msg) {
    const t = $("[data-toast]");
    if (!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
  }

  /* ---------- Your other site (set in config.js) ---------- */
  const OS = window.MY_OTHER_SITE || {};
  const otherUrl = (OS.url || "").trim();
  const isLocal = location.protocol === "file:" || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const showOther = !!otherUrl || isLocal; // on your own computer you always see where it will appear
  $$("[data-other]").forEach((el) => { el.hidden = !showOther; });
  $$("[data-other-href]").forEach((a) => { a.href = otherUrl || "#"; });
  $$("[data-other-name]").forEach((el) => { el.textContent = OS.name || "min andre nettside"; });
  $$("[data-other-blurb]").forEach((el) => { el.textContent = OS.blurb || ""; });
  $$("[data-other-placeholder]").forEach((el) => { el.hidden = !!otherUrl || !isLocal; });

  /* ---------- Installer (front page only) ---------- */
  const wiz = $("[data-wiz]");
  if (wiz) {
    // The script may run in Tampermonkey's sandbox, where window.pageLog is invisible to us: the DOM mark is the reliable signal.
    const isInstalled = () => {
      if (document.documentElement.hasAttribute("data-ff-installed")) return true;
      try { return typeof window.pageLog === "object" && typeof window.pageLog.show === "function"; } catch (e) { return false; }
    };

    const CHROME_ID = "dhdgffkkebhmkfjojejmpbldmpobfkfo";
    const EDGE_ID = "iikmkjmpaadaobahmlepeloendndfphd";
    const CWS = "https://chromewebstore.google.com/detail/tampermonkey/" + CHROME_ID;
    const BROWSERS = {
      chrome:  { name: "Chrome",  store: CWS, button: "Legg til i Chrome", ext: "chrome://extensions/?id=" + CHROME_ID },
      edge:    { name: "Edge",    store: "https://microsoftedge.microsoft.com/addons/detail/tampermonkey/" + EDGE_ID, button: "Hent", ext: "edge://extensions/?id=" + EDGE_ID },
      brave:   { name: "Brave",   store: CWS, button: "Legg til i Brave", ext: "brave://extensions/?id=" + CHROME_ID },
      opera:   { name: "Opera",   store: CWS, button: "Legg til i Opera", ext: "opera://extensions/?id=" + CHROME_ID },
      firefox: { name: "Firefox", store: "https://addons.mozilla.org/firefox/addon/tampermonkey/", button: "Legg til i Firefox", ext: null },
    };
    const ua = navigator.userAgent;
    const isSafari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua);
    const isPhone = /Android|iPhone|iPad|Mobile/i.test(ua);
    let browser = /Firefox\//.test(ua) ? "firefox" : /Edg\//.test(ua) ? "edge" : /OPR\//.test(ua) ? "opera" : navigator.brave ? "brave" : "chrome";
    const saved = store.get("ff-browser");
    if (saved && BROWSERS[saved]) browser = saved;

    const select = $("[data-browser]");
    for (const [id, b] of Object.entries(BROWSERS)) select.add(new Option(b.name, id));
    select.value = browser;
    select.addEventListener("change", () => { browser = select.value; store.set("ff-browser", browser); applyBrowser(); show(current, true); });

    function applyBrowser() {
      const b = BROWSERS[browser];
      $("[data-store-link]").href = b.store;
      $("[data-store-label]").textContent = `Hent for ${b.name}`;
      let hint = `Trykk <b>«${b.button}»</b> på siden som åpnes. Kom så tilbake hit.`;
      if (browser === "opera") hint += " Spør Opera om et tillegg for Chrome-utvidelser, si ja først.";
      if (isSafari) hint = "Det ser ut som Safari. Tampermonkey koster penger der, så Chrome, Edge eller Firefox er enklest.";
      if (isPhone) hint = "Dette er laget for datamaskiner. Mobiler og nettbrett kan som regel ikke kjøre det.";
      $("[data-store-hint]").innerHTML = hint;
      if (b.ext) $("[data-ext-url]").textContent = b.ext;
      $("[data-switch-link]").hidden = !b.ext;
    }

    const flow = () => ["promise", "tm", ...(BROWSERS[browser].ext ? ["switch"] : []), "script"];
    let current = "promise";
    function show(name, quiet) {
      if (name === "switch" && !BROWSERS[browser].ext) name = "script";
      current = name;
      if (!["missing", "done"].includes(name)) store.set("ff-step", name);
      $$("[data-pane]").forEach((p) => p.classList.toggle("on", p.dataset.pane === name));
      const steps = flow(), i = steps.indexOf(name), total = steps.length;
      $("[data-wiz-count]").textContent =
        name === "done" ? "Ferdig" : name === "missing" ? `Steg ${total} av ${total}` : `Steg ${i + 1} av ${total}`;
      $("[data-wiz-fill]").style.width = (name === "done" ? 100 : name === "missing" ? 92 : ((i + 1) / (total + 1)) * 100) + "%";
      if (name === "done") setTimeout(() => $("[data-done-ring]").classList.add("on"), 300);
      if (!quiet) wiz.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "nearest" });
    }
    const next = () => { const s = flow(); show(s[Math.min(s.indexOf(current) + 1, s.length - 1)]); };
    const back = () => { const s = flow(); show(s[Math.max(s.indexOf(current) - 1, 0)]); };
    $$("[data-next]").forEach((b) => b.addEventListener("click", next));
    $$("[data-back]").forEach((b) => b.addEventListener("click", back));
    $$("[data-goto]").forEach((b) => b.addEventListener("click", () => show(b.dataset.goto)));

    // 1. Promise
    const promiseBox = $("[data-promise-box]");
    const continueBtn = $('[data-pane="promise"] [data-next]');
    function setPromise(on) {
      promiseBox.checked = on;
      $("[data-pledge]").classList.toggle("signed", on);
      continueBtn.disabled = !on;
      store.set("ff-promise", on ? "1" : null);
    }
    promiseBox.addEventListener("change", () => setPromise(promiseBox.checked));

    // 2. Tampermonkey store
    $("[data-store-link]").addEventListener("click", () => setTimeout(next, 500));

    // 3. Copy the settings address
    $("[data-copy]").addEventListener("click", async () => {
      const code = $("[data-ext-url]");
      let ok = false;
      try { await navigator.clipboard.writeText(code.textContent); ok = true; } catch (err) {
        const r = document.createRange(); r.selectNodeContents(code);
        const s = getSelection(); s.removeAllRanges(); s.addRange(r);
        try { ok = document.execCommand("copy"); } catch (x) {}
      }
      $("[data-copy-label]").textContent = ok ? "Kopiert! Lim inn i en ny fane" : "Trykk Ctrl C for å kopiere";
      toast(ok ? "Kopiert. Åpne en ny fane og lim inn." : "Adressen er markert under. Trykk Ctrl C.");
      setTimeout(() => { $("[data-copy-label]").textContent = "Kopier adressen"; }, 4000);
    });

    // 4. Install, then reload and check when the person comes back to this tab
    let armedAt = 0;
    function recheck() { store.set("ff-wait", "1"); location.reload(); }
    $("[data-install-link]").href = SCRIPT_URL;
    $("[data-install-link]").addEventListener("click", () => {
      armedAt = Date.now();
      store.set("ff-wait", "1");
      $("[data-waiting]").hidden = false;
      $("[data-not-waiting]").hidden = true;
    });
    $$("[data-check]").forEach((b) => b.addEventListener("click", recheck));
    const onReturn = () => {
      if (armedAt && document.visibilityState === "visible" && Date.now() - armedAt > 1500) { armedAt = 0; recheck(); }
    };
    addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);

    // Start after parsing: the script's mark can land on readystatechange, after this file has run.
    function start() {
      applyBrowser();
      setPromise(store.get("ff-promise") === "1");
      const waited = store.get("ff-wait") === "1";
      store.set("ff-wait", null);
      if (isInstalled()) {
        show("done", true);
        $("[data-status]").classList.add("on");
        $("[data-status-text]").textContent = "Installert og kjører";
        setTimeout(() => $("[data-status-ring]").classList.add("on"), 1200);
        if (waited) setTimeout(() => toast("Det virker. Ha det gøy!"), 600);
      } else if (waited) {
        show("missing", true);
        setTimeout(() => wiz.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" }), 400);
      } else {
        const step = store.get("ff-step");
        show(promiseBox.checked && step && flow().includes(step) ? step : "promise", true);
      }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }

  /* ---------- Motion ---------- */
  requestAnimationFrame(() => requestAnimationFrame(() => $$("[data-draw-now]").forEach((el) => el.classList.add("in"))));
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }, { threshold: .15, rootMargin: "0px 0px -6% 0px" });
  $$(".reveal, .nots").forEach((el) => io.observe(el));
  $$(".feats .reveal, .clauses .reveal, .faq-list .reveal").forEach((el, i) => { el.style.transitionDelay = (i % 5) * 80 + "ms"; });

  const bar = $("[data-scrollbar]");
  const onScroll = () => {
    const h = document.documentElement.scrollHeight - document.documentElement.clientHeight;
    bar.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})`;
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  const cursor = $("[data-cursor]");
  if (cursor && !calm && matchMedia("(pointer:fine)").matches) {
    let x = -100, y = -100, cx = x, cy = y;
    addEventListener("pointermove", (e) => { x = e.clientX; y = e.clientY; }, { passive: true });
    addEventListener("pointerover", (e) => cursor.classList.toggle("big", !!e.target.closest("a, button, summary, label, select")), { passive: true });
    (function loop() {
      cx += (x - cx) * .22; cy += (y - cy) * .22;
      cursor.style.transform = `translate(${cx}px,${cy}px)`;
      requestAnimationFrame(loop);
    })();
  }

  // Seamless loops for the scrolling bands: repeat the content until one copy is
  // wider than the screen, then double it so the -50% slide never shows a gap.
  $$("[data-loop]").forEach((t) => {
    if (!t.getClientRects().length) return; // hidden
    const unit = t.innerHTML;
    const need = Math.max(innerWidth, screen.width || 0) + 200;
    for (let i = 0; t.scrollWidth < need && i < 30; i++) t.innerHTML += unit;
    t.innerHTML += t.innerHTML;
    t.style.animationDuration = Math.max(12, t.scrollWidth / 2 / 70) + "s"; // ~70px per second
  });
})();
