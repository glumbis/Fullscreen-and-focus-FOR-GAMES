// ==UserScript==
// @name         Always Fullscreen & Focused (+ Page Monitor)
// @namespace    https://github.com/glumbis/Fullscreen-and-focus-FOR-GAMES
// @version      4.1
// @description  FOR BROWSER GAMES ONLY. Makes pages believe the window is fullscreen, focused and visible, keeps games running in the background, and logs what pages check. NEVER use for school tests, exams, quizzes or proctoring.
// @author       glumbis
// @homepageURL  https://glumbis.github.io/Fullscreen-and-focus-FOR-GAMES/
// @supportURL   https://github.com/glumbis/Fullscreen-and-focus-FOR-GAMES/issues
// @updateURL    https://raw.githubusercontent.com/glumbis/Fullscreen-and-focus-FOR-GAMES/main/fullscreen-and-focus.user.js
// @downloadURL  https://raw.githubusercontent.com/glumbis/Fullscreen-and-focus-FOR-GAMES/main/fullscreen-and-focus.user.js
// @match        *://*/*
//
// NOT FOR SCHOOL. This script is for games only. It switches itself off on the
// school, test and proctoring sites below, but no list can catch everything:
// never use it for tests, exams, quizzes, proctoring or anything school-monitored.
// @exclude      *://*.inspera.no/*
// @exclude      *://*.inspera.com/*
// @exclude      *://*.wiseflow.net/*
// @exclude      *://*.itslearning.com/*
// @exclude      *://*.inschool.visma.no/*
// @exclude      *://*.instructure.com/*
// @exclude      *://classroom.google.com/*
// @exclude      *://docs.google.com/forms/*
// @exclude      *://forms.gle/*
// @exclude      *://forms.office.com/*
// @exclude      *://forms.microsoft.com/*
// @exclude      *://*.schoology.com/*
// @exclude      *://*.blackboard.com/*
// @exclude      *://*.brightspace.com/*
// @exclude      *://*.desire2learn.com/*
// @exclude      *://*.moodlecloud.com/*
// @exclude      *://*/mod/quiz/*
// @exclude      *://*.proctorio.com/*
// @exclude      *://*.honorlock.com/*
// @exclude      *://*.respondus.com/*
// @exclude      *://*.proctoru.com/*
// @exclude      *://*.examity.com/*
// @exclude      *://*.examsoft.com/*
// @exclude      *://*.examplify.com/*
// @exclude      *://*.edpuzzle.com/*
// @exclude      *://*.quizizz.com/*
// @exclude      *://*.wayground.com/*
// @exclude      *://*.collegeboard.org/*
// @exclude      *://*.deltamath.com/*
// @exclude      *://*.ixl.com/*
// @exclude      *://*.mathspace.co/*
// @exclude      *://*.formative.com/*
// @exclude      *://*.goguardian.com/*
// @exclude      *://*.securly.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  "use strict";
  if (window.pageLog) return;

  // ---------- Settings ----------
  const CONFIG = {
    fakeFullscreenButton: false,
    hideFocusLoss: true,
    // While the tab is really hidden, drive requestAnimationFrame and short timers from a Worker so the game keeps running.
    keepRunningHidden: true,
    unblockClipboard: true,
    fakeSizes: true,
  };

  const disguised = new WeakMap(); // proxy -> what it replaced
  const original = (f) => { while (disguised.has(f)) f = disguised.get(f); return f; };

  function wrapFn(orig, apply, construct) {
    const handler = { apply };
    if (construct) handler.construct = construct;
    const proxy = new Proxy(orig, handler);
    disguised.set(proxy, orig);
    return proxy;
  }

  function findDescriptor(obj, prop) {
    for (let o = obj; o; o = Object.getPrototypeOf(o)) {
      const desc = Object.getOwnPropertyDescriptor(o, prop);
      if (desc) return { owner: o, desc };
    }
    return null;
  }

  function fakeGetter(where, prop, override) {
    const found = where && findDescriptor(where, prop);
    if (!found || !found.desc.get || !found.desc.configurable) return; // missing in this browser: skip
    const { owner, desc } = found;
    Object.defineProperty(owner, prop, {
      ...desc,
      get: wrapFn(desc.get, (fn, self, args) => {
        const value = override(self);
        return value ? value() : Reflect.apply(fn, self, args);
      }),
    });
  }

  function fakeProperty(target, prop, getValue) {
    fakeGetter(target, prop, (self) => (self === target ? getValue : undefined));
  }

  function fakeMethod(target, prop, impl) {
    const found = target && findDescriptor(target, prop);
    if (!found || typeof found.desc.value !== "function" || !found.desc.configurable) return;
    Object.defineProperty(found.owner, prop, {
      ...found.desc,
      value: wrapFn(found.desc.value, (fn, self, args) => impl(fn, self, args)),
    });
  }

  function hookResult(where, prop, after) {
    const found = where && findDescriptor(where, prop);
    if (!found || !found.desc.get || !found.desc.configurable) return;
    Object.defineProperty(found.owner, prop, {
      ...found.desc,
      get: wrapFn(found.desc.get, (fn, self, args) => {
        const value = Reflect.apply(fn, self, args);
        try { after(value); } catch (e) {}
        return value;
      }),
    });
  }

  const realms = new WeakMap(); // Document.prototype of a realm -> its spoof state
  const FS_PSEUDO = /:(?:-webkit-|-moz-|-ms-)?full-?screen(?![\w-])/gi;
  const ATTR = "data-" + Math.random().toString(36).slice(2, 10); // random: not a fixed fingerprint

  function patchRealm(w) {
    let d, docProto;
    try { d = w.document; docProto = w.Document.prototype; } catch (e) { return null; } // cross-origin / null
    if (!d || !docProto) return null;
    if (realms.has(docProto)) return realms.get(docProto);

    fakeMethod(w.Function.prototype, "toString", (fn, self, args) => Reflect.apply(fn, original(self), args));

    const realGetters = ["fullscreenElement", "webkitFullscreenElement", "mozFullScreenElement", "msFullscreenElement"]
      .map((p) => findDescriptor(d, p))
      .filter((f) => f && f.desc.get)
      .map((f) => f.desc.get);

    function realFullscreenElement() {
      for (const get of realGetters) {
        const el = get.call(d);
        if (el) return el;
      }
      return null;
    }

    let fakeElement = "root";
    function currentFullscreenElement() {
      return realFullscreenElement() || (fakeElement === "root" ? d.documentElement : fakeElement);
    }
    const isFullscreen = () => !!currentFullscreenElement();

    for (const type of ["fullscreenchange", "webkitfullscreenchange"]) {
      d.addEventListener(type, () => {
        const el = realFullscreenElement();
        if (el) fakeElement = el;
      }, true);
    }

    for (const p of ["fullscreenElement", "webkitFullscreenElement", "webkitCurrentFullScreenElement",
      "mozFullScreenElement", "msFullscreenElement"]) fakeProperty(d, p, currentFullscreenElement);
    for (const p of ["fullscreen", "webkitIsFullScreen", "mozFullScreen"]) fakeProperty(d, p, isFullscreen);
    for (const p of ["fullscreenEnabled", "webkitFullscreenEnabled", "mozFullScreenEnabled", "msFullscreenEnabled"])
      fakeProperty(d, p, () => true);
    fakeProperty(w, "fullScreen", isFullscreen); // Firefox only

    const nativeDispatch = w.EventTarget.prototype.dispatchEvent;
    const hasWebkitEvents = "onwebkitfullscreenchange" in d;
    function fireFullscreenChange(el) {
      const target = el && el.isConnected ? el : d;
      const fire = (type) => nativeDispatch.call(target, new w.Event(type, { bubbles: true, composed: true }));
      fire("fullscreenchange");
      try { nativeDispatch.call(w, new w.Event("resize")); } catch (e) {}
      if (hasWebkitEvents) fire("webkitfullscreenchange");
    }

    if (CONFIG.fakeFullscreenButton) {
      for (const name of ["requestFullscreen", "webkitRequestFullscreen", "webkitRequestFullScreen",
        "mozRequestFullScreen", "msRequestFullscreen"]) {
        fakeMethod(w.Element.prototype, name, (fn, el) => {
          const done = new Promise((resolve) => setTimeout(() => {
            fakeElement = el;
            fireFullscreenChange(el);
            resolve();
          }, 0));
          return name === "requestFullscreen" ? done : undefined;
        });
      }
      for (const name of ["exitFullscreen", "webkitExitFullscreen", "webkitCancelFullScreen",
        "mozCancelFullScreen", "msExitFullscreen"]) {
        fakeMethod(w.Document.prototype, name, (fn, doc, args) => {
          if (realFullscreenElement()) return Reflect.apply(fn, doc, args);
          const previous = currentFullscreenElement();
          const done = new Promise((resolve) => setTimeout(() => {
            fakeElement = null;
            if (previous) fireFullscreenChange(previous);
            resolve();
          }, 0));
          return name === "exitFullscreen" ? done : undefined;
        });
      }
    }

    if (!CONFIG.fakeFullscreenButton) {
      // Remember the element the game asks to fullscreen (even if the browser refuses), so
      // document.fullscreenElement === thatElement holds; swallow refusals so the game thinks it worked.
      for (const name of ["requestFullscreen", "webkitRequestFullscreen", "webkitRequestFullScreen",
        "mozRequestFullScreen", "msRequestFullscreen"]) {
        fakeMethod(w.Element.prototype, name, (fn, el, args) => {
          fakeElement = el;
          let r;
          try { r = Reflect.apply(fn, el, args); } catch (e) { r = undefined; }
          // Refused by the browser: still tell the game its fullscreenchange happened.
          const settle = () => setTimeout(() => { if (!realFullscreenElement()) fireFullscreenChange(el); }, 50);
          Promise.resolve(r).then(settle, settle);
          return name === "requestFullscreen" ? Promise.resolve(r).catch(() => {}) : r;
        });
      }
      // Leaving when not really fullscreen: pretend it worked, stay "fullscreen" to the page.
      for (const name of ["exitFullscreen", "webkitExitFullscreen", "webkitCancelFullScreen",
        "mozCancelFullScreen", "msExitFullscreen"]) {
        fakeMethod(w.Document.prototype, name, (fn, doc, args) => {
          if (realFullscreenElement()) return Reflect.apply(fn, doc, args);
          return name === "exitFullscreen" ? Promise.resolve() : undefined;
        });
      }
    }

    const nativeSetAttr = w.Element.prototype.setAttribute;
    const nativeRemoveAttr = w.Element.prototype.removeAttribute;
    for (const proto of [w.Element.prototype, w.Document.prototype, w.DocumentFragment.prototype]) {
      for (const name of ["matches", "webkitMatchesSelector", "closest", "querySelector", "querySelectorAll"]) {
        if (!Object.prototype.hasOwnProperty.call(proto, name)) continue;
        fakeMethod(proto, name, (fn, self, args) => {
          if (typeof args[0] !== "string") return Reflect.apply(fn, self, args);
          const rewritten = args[0].replace(FS_PSEUDO, "[" + ATTR + "]");
          if (rewritten === args[0]) return Reflect.apply(fn, self, args);
          const el = currentFullscreenElement();
          if (el) nativeSetAttr.call(el, ATTR, "");
          try {
            return Reflect.apply(fn, self, [rewritten, ...args.slice(1)]);
          } finally {
            if (el) nativeRemoveAttr.call(el, ATTR);
          }
        });
      }
    }

    const fakeMql = new WeakMap(); // MediaQueryList -> function returning the fake value
    fakeGetter(w.MediaQueryList && w.MediaQueryList.prototype, "matches", (self) => fakeMql.get(self));
    fakeMethod(w, "matchMedia", (fn, self, args) => {
      const mql = Reflect.apply(fn, self, args);
      const q = String(args[0]);
      if (CONFIG.fakeSizes) {
        // (width: 1920px) and (min-height: 1080px) ... compared against the real screen
        const parts = q.trim().split(/\s+and\s+/i);
        const ok = parts.every((p) => /^\(\s*(?:min-|max-)?(?:device-)?(?:width|height)\s*:\s*[\d.]+px\s*\)$/i.test(p));
        if (ok && parts.length) {
          fakeMql.set(mql, () => parts.every((p) => {
            const [, kind, dim, num] = /\(\s*(min-|max-)?(?:device-)?(width|height)\s*:\s*([\d.]+)px/i.exec(p);
            const v = dim.toLowerCase() === "width" ? w.screen.width : w.screen.height;
            return kind ? (kind.toLowerCase() === "min-" ? v >= +num : v <= +num) : v === +num;
          }));
        }
      }
      if (/display-mode:\s*fullscreen/i.test(q)) fakeMql.set(mql, isFullscreen);
      else if (/display-mode:\s*browser/i.test(q)) fakeMql.set(mql, () => !isFullscreen());
      return mql;
    });

    const hiddenGet = (findDescriptor(d, "hidden") || { desc: {} }).desc.get;
    const realHidden = () => { try { return hiddenGet ? !!hiddenGet.call(d) : false; } catch (e) { return false; } };
    const activeGet = (findDescriptor(d, "activeElement") || { desc: {} }).desc.get;

    if (CONFIG.hideFocusLoss && CONFIG.keepRunningHidden) {
      const NativeWorker = w.Worker, nativeCancelRAF = original(w.cancelAnimationFrame);
      const nativeSetTimeout = original(w.setTimeout), nativeClear = original(w.clearTimeout);
      const rafs = new Map(), natRaf = new Map(), rafAt = new Map(), timers = new Map();
      let seq = 1e9, ticker = null, dead = false;
      const report = (e) => { try { w.reportError ? w.reportError(e) : console.error(e); } catch (x) {} };
      const empty = () => !rafs.size && !timers.size;
      function stop() { if (ticker) { ticker.terminate(); ticker = null; } }
      function ensureTicker() {
        if (ticker || dead) return;
        try {
          const url = w.URL.createObjectURL(new w.Blob(["setInterval(()=>postMessage(0),16)"], { type: "text/javascript" }));
          ticker = new NativeWorker(url);
          ticker.onmessage = tick;
          ticker.onerror = () => { // blocked (e.g. by CSP): hand timers back to the browser
            dead = true; stop();
            for (const [, t] of timers) Reflect.apply(nativeSetTimeout, w, [() => t.cb(...t.args), t.every || 0]);
            timers.clear();
          };
        } catch (e) { dead = true; ticker = null; }
      }
      function fireRaf(id, t) {
        const cb = rafs.get(id);
        if (!cb) return;
        rafs.delete(id);
        const nid = natRaf.get(id); natRaf.delete(id); rafAt.delete(id);
        if (nid != null) { try { Reflect.apply(nativeCancelRAF, w, [nid]); } catch (e) {} }
        cb(t);
      }
      function tick() {
        const now = w.performance.now();
        for (const [id, t] of [...timers]) {
          if (t.due > now) continue;
          if (t.every) { t.due += t.every; if (t.due < now) t.due = now + t.every; } else timers.delete(id);
          try { t.cb(...t.args); } catch (e) { report(e); }
        }
        // Fire frames the browser has stopped delivering: tab hidden, or a frame overdue by >50 ms
        const hidden = realHidden();
        for (const id of [...rafs.keys()]) {
          if (hidden || now - rafAt.get(id) > 50) { try { fireRaf(id, now); } catch (e) { report(e); } }
        }
        if (!hidden && empty()) stop();
      }
      fakeMethod(w, "requestAnimationFrame", (fn, self, args) => {
        const cb = args[0];
        if (typeof cb !== "function") return Reflect.apply(fn, self, args);
        const id = ++seq;
        rafs.set(id, cb); rafAt.set(id, w.performance.now());
        natRaf.set(id, Reflect.apply(fn, self, [(t) => fireRaf(id, t)]));
        ensureTicker(); // also covers a tab that gets hidden mid-frame, when no visibilitychange arrives
        return id;
      });
      fakeMethod(w, "cancelAnimationFrame", (fn, self, args) => {
        const id = args[0];
        if (rafs.has(id)) {
          rafs.delete(id); rafAt.delete(id);
          const nid = natRaf.get(id); natRaf.delete(id);
          if (nid != null) Reflect.apply(fn, self, [nid]);
          return undefined;
        }
        return Reflect.apply(fn, self, args);
      });
      for (const [name, repeat] of [["setTimeout", false], ["setInterval", true]]) {
        fakeMethod(w, name, (fn, self, args) => {
          const [cb, delay, ...rest] = args, ms = Math.max(0, Number(delay) || 0);
          if (typeof cb !== "function" || !realHidden() || ms >= 1000) return Reflect.apply(fn, self, args);
          ensureTicker();
          if (!ticker) return Reflect.apply(fn, self, args);
          const id = ++seq;
          timers.set(id, { due: w.performance.now() + ms, every: repeat ? Math.max(ms, 4) : 0, cb, args: rest });
          return id;
        });
      }
      for (const name of ["clearTimeout", "clearInterval"]) {
        fakeMethod(w, name, (fn, self, args) => (timers.delete(args[0]) ? undefined : Reflect.apply(fn, self, args)));
      }
      w.addEventListener("visibilitychange", () => { if (realHidden()) ensureTicker(); }, true);
    }

    if (CONFIG.hideFocusLoss) {
      fakeProperty(d, "hidden", () => false);
      fakeProperty(d, "mozHidden", () => false);
      fakeProperty(d, "msHidden", () => false);
      fakeProperty(d, "msVisibilityState", () => "visible");
      fakeProperty(d, "prerendering", () => false);
      // An iframe having the keyboard focus makes the parent look unfocused: report <body> instead
      if (activeGet) fakeProperty(d, "activeElement", () => {
        const a = activeGet.call(d);
        return a && a.localName === "iframe" ? d.body : a;
      });
      // Page Visibility history shown by the Performance API: drop the "hidden" entries
      for (const name of ["getEntries", "getEntriesByType", "getEntriesByName"]) {
        fakeMethod(w.Performance && w.Performance.prototype, name, (fn, self, args) =>
          Reflect.apply(fn, self, args).filter((e) => e.entryType !== "visibility-state" || e.name !== "hidden"));
      }
      // IntersectionObserver v2 occlusion check
      fakeGetter(w.IntersectionObserverEntry && w.IntersectionObserverEntry.prototype, "isVisible", () => () => true);
      fakeProperty(d, "webkitHidden", () => false);
      fakeProperty(d, "visibilityState", () => "visible");
      fakeProperty(d, "webkitVisibilityState", () => "visible");
      fakeMethod(w.Document.prototype, "hasFocus", () => true);
      // Also hides focusout, the cursor leaving the page (mouseleave/mouseout to nowhere), pagehide, freeze.
      for (const type of ["blur", "focusout", "visibilitychange", "webkitvisibilitychange", "mozvisibilitychange",
        "msvisibilitychange", "pagehide",
        "freeze", "mouseleave", "mouseout", "pointerleave"]) {
        w.addEventListener(type, (e) => {
          const t = e.target;
          const pageLevel = t === w || t === d || t === d.documentElement || t === d.body;
          if (pageLevel && (!/^(mouse|pointer)/.test(type) || !e.relatedTarget)) e.stopImmediatePropagation();
        }, true);
      }
      // Tell pages that already missed it that the window has focus.
      d.addEventListener("DOMContentLoaded", () => {
        for (const type of ["focus"]) w.dispatchEvent(new w.Event(type));
      }, { once: true });
    }

    if (CONFIG.unblockClipboard) {
      const isField = (t) => t instanceof w.HTMLInputElement || t instanceof w.HTMLTextAreaElement;
      const isCanvas = (t) => t instanceof w.HTMLCanvasElement;
      const FIELD_EVENTS = new Set(["paste", "cut", "copy", "beforepaste", "beforecut", "beforecopy", "drop",
        "dragover", "dragenter", "dragstart", "selectstart", "contextmenu"]);
      const PAGE_EVENTS = new Set(["copy", "cut", "beforecopy", "beforecut", "selectstart"]);
      const KEY_EVENTS = new Set(["keydown", "keypress", "keyup"]);
      const isClipboardKey = (e) =>
        ((e.ctrlKey || e.metaKey) && /^[acvxz]$/i.test(e.key)) ||
        ((e.ctrlKey || e.shiftKey) && e.key === "Insert");

      const unblock = (e) => {
        if (!e.isTrusted) return;
        const t = e.composedPath()[0];
        if (!t || t.isContentEditable || isCanvas(t)) return;
        const field = isField(t);
        const block = KEY_EVENTS.has(e.type) ? field && isClipboardKey(e)
          : (field ? FIELD_EVENTS : PAGE_EVENTS).has(e.type);
        if (block) e.stopImmediatePropagation();
      };
      for (const type of [...FIELD_EVENTS, ...KEY_EVENTS]) w.addEventListener(type, unblock, true);

      const css = "*:not(canvas),input,textarea{-webkit-user-select:text!important;user-select:text!important}";
      try {
        const sheet = new w.CSSStyleSheet();
        sheet.replaceSync(css);
        d.adoptedStyleSheets = [...d.adoptedStyleSheets, sheet];
      } catch (e) {
        d.addEventListener("DOMContentLoaded", () => {
          const s = d.createElement("style");
          s.textContent = css;
          (d.head || d.documentElement).appendChild(s);
        }, { once: true });
      }
    }

    if (CONFIG.fakeSizes) {
      const screenW = () => w.screen.width;
      const screenH = () => w.screen.height;
      const zero = () => 0;
      fakeProperty(w, "innerWidth", screenW);
      fakeProperty(w, "innerHeight", screenH);
      fakeProperty(w, "outerWidth", screenW);
      fakeProperty(w, "outerHeight", screenH);
      for (const p of ["screenX", "screenY", "screenLeft", "screenTop"]) fakeProperty(w, p, zero);
      // <html>/<body> size, which many games read instead of innerWidth
      const isRoot = (el) => el === d.documentElement || el === d.body;
      fakeGetter(w.Element.prototype, "clientWidth", (el) => (isRoot(el) ? screenW : undefined));
      fakeGetter(w.Element.prototype, "clientHeight", (el) => (isRoot(el) ? screenH : undefined));
      fakeProperty(w.screen, "availWidth", screenW);
      fakeProperty(w.screen, "availHeight", screenH);
      fakeProperty(w.screen, "availLeft", zero);
      fakeProperty(w.screen, "availTop", zero);
      fakeProperty(w.visualViewport, "width", screenW);
      fakeProperty(w.visualViewport, "height", screenH);
      fakeProperty(w.visualViewport, "offsetLeft", zero);
      fakeProperty(w.visualViewport, "offsetTop", zero);
    }

    fakeProperty(w.navigator, "deviceMemory", () => 8);
    // Pretend the user has interacted (autoplay / fullscreen gates)
    const activation = { isActive: true, hasBeenActive: true };
    fakeProperty(w.navigator, "userActivation", () => activation);
    // Never report a discarded or frozen page
    fakeProperty(d, "wasDiscarded", () => false);
    // Pretend the page is not embedded in a PiP / other display mode
    fakeProperty(d, "pictureInPictureElement", () => null);

    // Browser UI looks hidden, as in real fullscreen
    for (const bar of ["toolbar", "menubar", "locationbar", "personalbar", "statusbar", "scrollbars"])
      fakeProperty(w[bar], "visible", () => false);

    // Orientation / keyboard locks games request after going fullscreen: pretend they succeeded
    fakeMethod(w.ScreenOrientation && w.ScreenOrientation.prototype, "lock", () => Promise.resolve());
    fakeMethod(w.ScreenOrientation && w.ScreenOrientation.prototype, "unlock", () => undefined);
    fakeMethod(w.Keyboard && w.Keyboard.prototype, "lock", () => Promise.resolve());
    fakeMethod(w.Keyboard && w.Keyboard.prototype, "unlock", () => undefined);

    // Let every iframe go fullscreen (games embedded on other sites)
    try {
      new w.MutationObserver((muts) => {
        for (const m of muts) for (const n of m.addedNodes) {
          const frames = n.nodeType === 1 ? (n.localName === "iframe" ? [n] : [...n.querySelectorAll("iframe")]) : [];
          for (const f of frames) {
            if (!f.allowFullscreen) f.allowFullscreen = true;
            const allow = f.getAttribute("allow") || "";
            if (!/fullscreen/.test(allow)) nativeSetAttr.call(f, "allow", (allow ? allow + "; " : "") + "fullscreen *; autoplay *");
          }
        }
      }).observe(d, { childList: true, subtree: true });
    } catch (e) {}

    for (const C of ["HTMLIFrameElement", "HTMLFrameElement"]) {
      const p = w[C] && w[C].prototype;
      hookResult(p, "contentWindow", (win) => patchRealm(win));
      hookResult(p, "contentDocument", (doc) => doc && patchRealm(doc.defaultView));
    }
    fakeMethod(w, "open", (fn, self, args) => {
      const win = Reflect.apply(fn, self, args);
      if (win) { try { patchRealm(win); } catch (e) {} }
      return win;
    });

    const state = { currentFullscreenElement };
    realms.set(docProto, state);
    return state;
  }

  const spoof = patchRealm(window);

  // =====================================================================
  //  Page monitor
  // =====================================================================

  const entries = [];
  const counts = new Map();
  const lastLogged = new Map();
  const THROTTLE_MS = 1000;
  let busy = false;

  const api = {
    live: false,
    entries,
    config: CONFIG,
    fullscreen: () => spoof.currentFullscreenElement(),
    show(category) {
      const rows = [...entries]
        .sort((a, b) => a.ms - b.ms)
        .filter((e) => !category || e.category === category);
      console.table(rows);
    },
    totals() {
      const rows = [...counts]
        .map(([item, times]) => ({ item, times }))
        .sort((a, b) => b.times - a.times);
      console.table(rows);
    },
    download() {
      const sorted = [...entries].sort((a, b) => a.ms - b.ms);
      const blob = new Blob([JSON.stringify(sorted, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "page-log.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    clear() {
      entries.length = 0;
      counts.clear();
      lastLogged.clear();
    },
  };

  const urlRe = /((?:https?|file|blob|chrome-extension|moz-extension):[^\s()]+?):\d+:\d+/;
  const selfURL = ((new Error().stack || "").match(urlRe) || [])[1];

  function caller() {
    for (const line of (new Error().stack || "").split("\n")) {
      const m = line.match(urlRe);
      if (m && m[1] !== selfURL) return m[0];
    }
    return "";
  }

  function describeTarget(t) {
    if (t === window) return "window";
    if (t === document) return "document";
    if (t instanceof Element) return "<" + t.tagName.toLowerCase() + (t.id ? "#" + t.id : "") + ">";
    return (t && t.constructor && t.constructor.name) || String(t);
  }

  function summarize(v) {
    try {
      if (typeof v === "function") v = v();
      if (v == null || typeof v !== "object") return String(v).slice(0, 300);
      if (v instanceof Element) return describeTarget(v);
      return JSON.stringify(v).slice(0, 300);
    } catch (e) {
      return "[unreadable]";
    }
  }

  function record(category, name, detail, opts = {}) {
    if (busy) return;
    busy = true;
    try {
      const key = category + " " + name;
      const n = (counts.get(key) || 0) + 1;
      counts.set(key, n);
      const at = opts.at ?? performance.now();
      if (opts.throttle && at - (lastLogged.get(key) ?? -Infinity) < THROTTLE_MS) return;
      lastLogged.set(key, at);
      const entry = {
        ms: Math.round(at),
        clock: new Date(performance.timeOrigin + at).toLocaleTimeString(),
        category,
        name,
        detail: summarize(detail),
        nth: n,
        source: opts.source ?? caller(),
      };
      entries.push(entry);
      if (api.live) console.log(`[${entry.ms} ms] ${category}: ${name}`, entry.detail);
    } finally {
      busy = false;
    }
  }

  function watchProperty(target, prop, label) {
    const found = target && findDescriptor(target, prop);
    if (!found) return;
    const { owner, desc } = found;
    if (!desc.get || !desc.configurable) return;
    const name = label + "." + prop;
    const replacement = {
      ...desc,
      get: wrapFn(desc.get, (fn, self, args) => {
        const value = Reflect.apply(fn, self, args);
        record("reads", name, () => value, { throttle: true });
        return value;
      }),
    };
    if (desc.set) {
      replacement.set = wrapFn(desc.set, (fn, self, args) => {
        record("writes", name, () => args[0], { throttle: true });
        return Reflect.apply(fn, self, args);
      });
    }
    Object.defineProperty(owner, prop, replacement);
  }

  function watchMethod(target, prop, category, label, describe) {
    fakeMethod(target, prop, (fn, thisArg, args) => {
      record(category, label + "." + prop, () => describe(args, thisArg));
      return Reflect.apply(fn, thisArg, args);
    });
  }

  const urlOf = (a) => String(a[0] && a[0].url ? a[0].url : a[0]);
  watchMethod(window, "fetch", "requests", "window", urlOf);
  watchMethod(XMLHttpRequest.prototype, "open", "requests", "XMLHttpRequest", (a) => a[0] + " " + a[1]);
  watchMethod(Navigator.prototype, "sendBeacon", "requests", "navigator", urlOf);
  for (const C of ["WebSocket", "EventSource", "Worker"]) {
    const found = findDescriptor(window, C);
    if (!found || typeof found.desc.value !== "function" || !found.desc.configurable) continue;
    Object.defineProperty(found.owner, C, {
      ...found.desc,
      value: wrapFn(
        found.desc.value,
        (T, self, args) => Reflect.apply(T, self, args),
        (T, args, newTarget) => {
          record("requests", C, () => String(args[0]));
          return Reflect.construct(T, args, newTarget);
        }
      ),
    });
  }

  function observe(type) {
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          record("loaded", e.initiatorType || type, `${e.name} (${Math.round(e.duration)} ms)`,
            { at: e.startTime, source: "" });
        }
      }).observe({ type, buffered: true });
    } catch (e) {}
  }
  observe("navigation");
  observe("resource");

  ["innerWidth", "innerHeight", "outerWidth", "outerHeight", "devicePixelRatio",
    "scrollX", "scrollY", "screenX", "screenY", "fullScreen"].forEach((p) => watchProperty(window, p, "window"));
  ["width", "height", "availWidth", "availHeight", "colorDepth", "orientation"]
    .forEach((p) => watchProperty(screen, p, "screen"));
  ["userAgent", "language", "languages", "platform", "hardwareConcurrency", "deviceMemory",
    "maxTouchPoints", "webdriver", "cookieEnabled", "userActivation"].forEach((p) => watchProperty(navigator, p, "navigator"));
  ["fullscreenElement", "webkitFullscreenElement", "fullscreen", "webkitIsFullScreen", "fullscreenEnabled",
    "visibilityState", "hidden", "cookie", "referrer"].forEach((p) => watchProperty(document, p, "document"));

  watchMethod(window, "matchMedia", "calls", "window", (a) => a[0]);
  watchMethod(Element.prototype, "requestFullscreen", "calls", "element", (a, el) => describeTarget(el));
  watchMethod(Element.prototype, "webkitRequestFullscreen", "calls", "element", (a, el) => describeTarget(el));
  watchMethod(Document.prototype, "exitFullscreen", "calls", "document", () => "");
  watchMethod(Document.prototype, "hasFocus", "calls", "document", () => "");
  watchMethod(HTMLCanvasElement.prototype, "toDataURL", "calls", "canvas", () => "canvas read as image");
  watchMethod(CanvasRenderingContext2D.prototype, "getImageData", "calls", "canvas", (a) => a.join(", "));
  watchMethod(navigator.geolocation, "getCurrentPosition", "calls", "geolocation", () => "");
  watchMethod(navigator.geolocation, "watchPosition", "calls", "geolocation", () => "");
  watchMethod(navigator.mediaDevices, "getUserMedia", "calls", "mediaDevices", (a) => a[0]);
  watchMethod(navigator.mediaDevices, "enumerateDevices", "calls", "mediaDevices", () => "");
  watchMethod(Navigator.prototype, "getBattery", "calls", "navigator", () => "");

  const NOISY = new Set(["mousemove", "pointermove", "pointerrawupdate", "mouseover", "mouseout",
    "pointerover", "pointerout", "scroll", "wheel", "touchmove", "drag", "dragover"]);
  const wrappers = new WeakMap();
  const delivered = new WeakSet();

  function eventDetail(e) {
    const d = { target: describeTarget(e.target) };
    if ("clientX" in e) { d.x = e.clientX; d.y = e.clientY; }
    if ("key" in e) d.key = e.key;
    return d;
  }

  function wrapListener(listener) {
    const usable = typeof listener === "function" ||
      (listener && typeof listener.handleEvent === "function");
    if (!usable) return listener;
    let w = wrappers.get(listener);
    if (!w) {
      w = function (event) {
        if (!delivered.has(event)) {
          delivered.add(event);
          record("sees", event.type, () => eventDetail(event), { throttle: NOISY.has(event.type) });
        }
        return typeof listener === "function"
          ? listener.call(this, event)
          : listener.handleEvent(event);
      };
      wrappers.set(listener, w);
    }
    return w;
  }

  const ET = EventTarget.prototype;
  const nativeAdd = ET.addEventListener;
  fakeMethod(ET, "addEventListener", (fn, self, [type, listener, ...rest]) => {
    record("listens", type, () => describeTarget(self));
    return Reflect.apply(fn, self, [type, wrapListener(listener), ...rest]);
  });
  fakeMethod(ET, "removeEventListener", (fn, self, [type, listener, ...rest]) =>
    Reflect.apply(fn, self, [type, (listener && wrappers.get(listener)) || listener, ...rest]));

  nativeAdd.call(document, "DOMContentLoaded", () => record("milestone", "DOMContentLoaded", "", { source: "" }));
  nativeAdd.call(window, "load", () => record("milestone", "load", "", { source: "" }));

  Object.defineProperty(window, "pageLog", { value: api, writable: true, configurable: true, enumerable: false });
  console.log("Page Monitor active (fullscreen spoof on). Use pageLog.show(), pageLog.totals(), " +
    "pageLog.download(), pageLog.fullscreen().");
})();
