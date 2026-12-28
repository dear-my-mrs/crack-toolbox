(() => {
  const EXT_VER = (() => {
    try { return globalThis.chrome?.runtime?.getManifest?.()?.version || "1.10.1"; } catch (_) { return "1.10.1"; }
  })();
  const LOAD_TAG = `${globalThis.chrome?.runtime?.id || "ext"}@${EXT_VER}`;
  if (window.__CRACK_TXT_AUTOFILL_LOADED_TAG__ === LOAD_TAG && window.__CRACK_TXT_AUTOFILL_API__?.version === EXT_VER) return;
  window.__CRACK_TXT_AUTOFILL_LOADED_TAG__ = LOAD_TAG;
  window.__CRACK_TXT_AUTOFILL_V51__ = true;

  const P = new Proxy({}, {
    get(_target, prop) {
      const cur = globalThis.CrackTxtParser;
      const val = cur?.[prop];
      return typeof val === "function" ? val.bind(cur) : val;
    },
  });
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const norm = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  let abortRequested = false;
  let currentStage = "대기";
  let lastError = "";
  let debuggerAttached = false;

  async function debuggerCommand(type, payload = {}) {
    if (!globalThis.chrome?.runtime?.sendMessage) return { ok: false, reason: "runtime-unavailable" };
    try {
      return await chrome.runtime.sendMessage({ type, ...payload });
    } catch (error) {
      return { ok: false, reason: String(error?.message || error) };
    }
  }

  async function startTrustedInput() {
    const result = await debuggerCommand("CRACK_TXT_DEBUGGER_START_V26");
    if (!result?.ok) {
      throw new Error(`브라우저 신뢰 클릭 연결 실패: ${result?.reason || "알 수 없는 오류"}. Chrome 개발자도구가 열려 있다면 닫고 다시 실행하세요.`);
    }
    debuggerAttached = true;
  }

  async function stopTrustedInput() {
    if (!debuggerAttached) return;
    debuggerAttached = false;
    await debuggerCommand("CRACK_TXT_DEBUGGER_STOP_V26");
  }

  async function trustedPointClick(x, y) {
    const result = await debuggerCommand("CRACK_TXT_DEBUGGER_CLICK_V26", { x, y });
    if (!result?.ok) throw new Error(`브라우저 신뢰 클릭 실패: ${result?.reason || "알 수 없는 오류"}`);
    return true;
  }

  async function trustedEnter() {
    const result = await debuggerCommand("CRACK_TXT_DEBUGGER_KEY_V30", { key: "Enter" });
    if (!result?.ok) throw new Error(`브라우저 Enter 입력 실패: ${result?.reason || "알 수 없는 오류"}`);
    return true;
  }

  function directMainButtonClick(button) {
    return new Promise((resolve) => {
      if (!(button instanceof HTMLButtonElement) || isDraftOrTopActionHeader(button)) return resolve(false);
      const requestId = `direct-click-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const token = `crack-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      button.dataset.crackTxtDirectClickToken = token;
      const timer = setTimeout(() => {
        window.removeEventListener("message", onMessage);
        delete button.dataset.crackTxtDirectClickToken;
        resolve(false);
      }, 1800);
      function onMessage(event) {
        if (event.source !== window || event.data?.type !== "CRACK_TXT_DIRECT_BUTTON_CLICK_RESULT_V30" || event.data?.requestId !== requestId) return;
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        delete button.dataset.crackTxtDirectClickToken;
        resolve(Boolean(event.data.ok));
      }
      window.addEventListener("message", onMessage);
      window.postMessage({ type: "CRACK_TXT_DIRECT_BUTTON_CLICK_V30", requestId, token }, "*");
    });
  }

  function directMainElementClick(el) {
    if (!(el instanceof HTMLElement) || isDraftOrTopActionHeader(el)) return Promise.resolve(false);
    if (el instanceof HTMLButtonElement) return directMainButtonClick(el);
    if (document.documentElement.dataset.crackTxtBridgeVersion !== "31") {
      try {
        el.focus?.({ preventScroll: true });
        HTMLElement.prototype.click.call(el);
        return Promise.resolve(true);
      } catch (_) {
        return Promise.resolve(false);
      }
    }
    return new Promise((resolve) => {
      const requestId = `direct-el-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const token = `crack-el-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      el.dataset.crackTxtDirectElToken = token;
      const timer = setTimeout(() => {
        window.removeEventListener("message", onMessage);
        delete el.dataset.crackTxtDirectElToken;
        resolve(false);
      }, 1800);
      function onMessage(event) {
        if (event.source !== window || event.data?.type !== "CRACK_TXT_DIRECT_ELEMENT_CLICK_RESULT_V31" || event.data?.requestId !== requestId) return;
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        delete el.dataset.crackTxtDirectElToken;
        resolve(Boolean(event.data.ok));
      }
      window.addEventListener("message", onMessage);
      window.postMessage({ type: "CRACK_TXT_DIRECT_ELEMENT_CLICK_V31", requestId, token }, "*");
    });
  }

  function assertRunning() {
    if (abortRequested) throw new Error("사용자가 작업을 중단했습니다.");
  }

  function visible(el) {
    if (!(el instanceof Element)) return false;
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity || 1) > 0 && rect.width > 0 && rect.height > 0;
  }

  function clickable(el) {
    return el?.closest?.("button,[role='button'],[role='tab'],[role='option'],[role='menuitem'],a,label,[data-radix-collection-item]") || el;
  }

  function leafTexts(root = document) {
    return all("button,label,p,span,div,h1,h2,h3,h4,h5,h6,li,a,strong,b,small,input,textarea", root).filter((el) => {
      if (!visible(el)) return false;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return false;
      const text = norm(el.textContent).replace(/\s*\*$/, "");
      if (!text) return false;
      return ![...el.children].some((child) => {
        const childText = norm(child.textContent).replace(/\s*\*$/, "");
        return childText === text;
      });
    });
  }

  function exactText(text, root = document) {
    const wanted = norm(text);
    return leafTexts(root).filter((el) => norm(el.textContent).replace(/\s*\*$/, "") === wanted);
  }

  function textContaining(text, root = document) {
    const wanted = norm(text);
    return leafTexts(root).filter((el) => norm(el.textContent).includes(wanted));
  }

  function findButtonText(text, root = document) {
    const wanted = norm(text);
    const buttons = all("button,[role='button'],[role='tab'],[role='option'],[role='menuitem'],a,label", root).filter(visible);
    const exactButton = buttons.find((el) => norm(el.textContent).replace(/^\+\s*/, "") === wanted);
    if (exactButton) return exactButton;
    const containsButton = buttons.find((el) => norm(el.textContent).includes(wanted));
    if (containsButton) return containsButton;
    const exact = exactText(text, root).map(clickable).find((el) => visible(el));
    if (exact) return exact;
    return textContaining(text, root).map(clickable).find((el) => visible(el)) || null;
  }

  async function waitFor(test, timeout = 5000, interval = 100) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      assertRunning();
      try {
        const result = test();
        if (result) return result;
      } catch (_) {}
      await sleep(interval);
    }
    return null;
  }

  let _topBarCacheAt = 0;
  let _topBarCacheHref = "";
  let _topActionRootsCache = [];
  let _stepBarRootsCache = [];
  let _stickyBottomCache = 0;

  function ensureTopChromeCache() {
    const now = Date.now();
    const href = location.href;
    if (
      now - _topBarCacheAt < 600 &&
      _topBarCacheHref === href &&
      _topActionRootsCache.every((el) => el?.isConnected) &&
      _stepBarRootsCache.every((el) => el?.isConnected)
    ) {
      return;
    }
    _topBarCacheAt = now;
    _topBarCacheHref = href;

    const actionRoots = new Set();
    const climbTopBar = (seed) => {
      let best = seed;
      let p = seed.parentElement;
      for (let d = 0; p && p !== document.body && p !== document.documentElement && d < 7; d++, p = p.parentElement) {
        if (p.closest("[role='dialog'],[role='alertdialog'],#crack-txt-autofill-overlay-v20,#crack-dearest-auto-panel")) break;
        if (p.querySelector("fieldset") || p.querySelector("a[href*='step=']")) break;
        const pr = p.getBoundingClientRect();
        if (pr.height > 120) break;
        best = p;
      }
      return best;
    };

    for (const b of all("button,[role='button']")) {
      if (!b.isConnected || b.closest("[role='dialog'],[role='alertdialog'],fieldset,.react-flow,#crack-txt-autofill-overlay-v20,#crack-dearest-auto-panel")) continue;
      const r = b.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.height > 72 || r.top > 130) continue;
      const txt = norm(b.textContent);
      const label = `${b.getAttribute("aria-label") || ""} ${b.getAttribute("title") || ""} ${txt}`;
      if (/임시\s*저장/.test(label) || (r.top < 110 && /^(수정|등록)$/.test(txt))) {
        actionRoots.add(climbTopBar(b));
      }
    }

    for (const bar of all("header")) {
      if (!visible(bar) || bar.closest("[role='dialog'],[role='alertdialog'],#crack-txt-autofill-overlay-v20,#crack-dearest-auto-panel")) continue;
      const st = getComputedStyle(bar);
      if (st.position !== "fixed" && st.position !== "sticky") continue;
      const r = bar.getBoundingClientRect();
      if (r.top > 12 || r.height < 28 || r.height > 110 || r.width < innerWidth * 0.45) continue;
      if (bar.querySelector("fieldset") || bar.querySelector("a[href*='step=']")) continue;
      actionRoots.add(bar);
    }
    _topActionRootsCache = [...actionRoots];

    const stepRoots = new Set();
    const stepLinks = all("a[href*='step=']").filter(visible);
    for (const link of stepLinks.slice(0, 3)) {
      let best = link;
      let p = link.parentElement;
      for (let d = 0; p && p !== document.body && p !== document.documentElement && d < 6; d++, p = p.parentElement) {
        if (p.querySelector("fieldset")) break;
        const pr = p.getBoundingClientRect();
        if (pr.height > 110) break;
        best = p;
      }
      stepRoots.add(best);
    }
    _stepBarRootsCache = [...stepRoots];

    let bottom = 0;
    const bars = [
      ..._topActionRootsCache,
      ..._stepBarRootsCache,
      ...all("header,nav,[role='tablist']").filter((el) => visible(el) && !el.querySelector("fieldset")),
    ];
    for (const bar of bars) {
      const r = bar.getBoundingClientRect();
      if (r.top <= 140 && r.bottom > bottom && r.bottom <= 220) bottom = r.bottom;
    }
    _stickyBottomCache = bottom;
  }

  function builderTopActionBarRoots() {
    ensureTopChromeCache();
    return _topActionRootsCache;
  }

  function builderStepBarRoots() {
    ensureTopChromeCache();
    return _stepBarRootsCache;
  }

  function isDraftOrTopActionHeader(el) {
    if (!(el instanceof Element)) return false;
    for (const root of builderTopActionBarRoots()) {
      if (root === el || root.contains(el)) return true;
    }
    const ctrl = el.closest("button,[role='button'],a,label") || el;
    const label = `${ctrl.getAttribute("aria-label") || ""} ${ctrl.getAttribute("title") || ""}`;
    if (/임시\s*저장/.test(label)) return true;
    const txt = (ctrl.textContent || "").trim();
    if (txt.length <= 24 && /임시\s*저장/.test(txt)) {
      const cr = ctrl.getBoundingClientRect();
      if (cr.height <= 80 && cr.top < 140) return true;
    }
    return false;
  }

  function isBuilderTopChromeOrDraft(el) {
    if (!(el instanceof Element)) return false;
    if (el.closest("#crack-txt-autofill-overlay-v20,#crack-dearest-auto-panel,header,nav,[role='tablist'],a[href*='step=']")) return true;
    if (isDraftOrTopActionHeader(el)) return true;
    for (const root of builderStepBarRoots()) {
      if (root === el || root.contains(el)) return true;
    }
    return false;
  }

  function stickyTopChromeBottom() {
    ensureTopChromeCache();
    return _stickyBottomCache;
  }

  async function click(el, delay = 180) {
    assertRunning();
    if (!el || isDraftOrTopActionHeader(el)) return false;
    try { el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); }
    catch (_) { el.scrollIntoView({ block: "center", inline: "nearest" }); }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await sleep(60);
    const box = document.getElementById("crack-txt-autofill-overlay-v20");
    const dearestBox = document.getElementById("crack-dearest-auto-panel");
    const previousVisibility = box?.style.visibility || "";
    const previousDearestVis = dearestBox?.style.visibility || "";
    if (box) box.style.visibility = "hidden";
    if (dearestBox) dearestBox.style.visibility = "hidden";
    try {
      let r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      let x = Math.max(1, Math.min(innerWidth - 2, r.left + r.width / 2));
      let y = Math.max(1, Math.min(innerHeight - 2, r.top + r.height / 2));
      const targetIsStepTab = !isDraftOrTopActionHeader(el) && isBuilderTopChromeOrDraft(el);
      const isBlockedByTopChrome = (hitEl) => {
        if (!hitEl || el === hitEl || el.contains(hitEl) || hitEl.contains(el)) return false;
        return targetIsStepTab ? isDraftOrTopActionHeader(hitEl) : isBuilderTopChromeOrDraft(hitEl);
      };
      let hit = document.elementFromPoint(x, y);
      if (isBlockedByTopChrome(hit)) {
        const safeTop = Math.max(116, stickyTopChromeBottom() + 24);
        if (r.top < safeTop) {
          let scroller = el.parentElement;
          let adjusted = false;
          while (scroller && scroller !== document.body && scroller !== document.documentElement) {
            const st = getComputedStyle(scroller);
            if (/auto|scroll|overlay/.test(st.overflowY) && scroller.scrollHeight > scroller.clientHeight + 4 && scroller.scrollTop > 0) {
              scroller.scrollTop = Math.max(0, scroller.scrollTop - (safeTop - r.top));
              adjusted = true;
              break;
            }
            scroller = scroller.parentElement;
          }
          if (!adjusted && window.scrollY > 0) {
            window.scrollBy(0, -(safeTop - r.top));
          }
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          await sleep(40);
          r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return false;
          x = Math.max(1, Math.min(innerWidth - 2, r.left + r.width / 2));
          y = Math.max(1, Math.min(innerHeight - 2, r.top + r.height / 2));
          hit = document.elementFromPoint(x, y);
        }
      }
      if (isBlockedByTopChrome(hit)) {
        if (!(el instanceof HTMLButtonElement && await directMainButtonClick(el))) {
          nativeTabClick(el);
        }
      } else {
        await trustedPointClick(x, y);
      }
    } finally {
      if (box) box.style.visibility = previousVisibility;
      if (dearestBox) dearestBox.style.visibility = previousDearestVis;
    }
    await sleep(delay);
    return true;
  }

  async function fastClick(el, delay = 35) {
    assertRunning();
    if (!el || isDraftOrTopActionHeader(el)) return false;
    const safeTop = Math.max(116, stickyTopChromeBottom() + 20);
    const safeBottom = innerHeight - 14;
    let r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.top < safeTop || r.bottom > safeBottom || r.left < 2 || r.right > innerWidth - 2) {
      try { el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); }
      catch (_) { el.scrollIntoView({ block: "center", inline: "nearest" }); }
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await sleep(16);
    }
    const box = document.getElementById("crack-txt-autofill-overlay-v20");
    const dearestBox = document.getElementById("crack-dearest-auto-panel");
    const previousVisibility = box?.style.visibility || "";
    const previousDearestVis = dearestBox?.style.visibility || "";
    if (box) box.style.visibility = "hidden";
    if (dearestBox) dearestBox.style.visibility = "hidden";
    try {
      r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      let x = Math.max(1, Math.min(innerWidth - 2, r.left + r.width / 2));
      let y = Math.max(1, Math.min(innerHeight - 2, r.top + r.height / 2));
      const targetIsStepTab = !isDraftOrTopActionHeader(el) && isBuilderTopChromeOrDraft(el);
      const isBlockedByTopChrome = (hitEl) => {
        if (!hitEl || el === hitEl || el.contains(hitEl) || hitEl.contains(el)) return false;
        return targetIsStepTab ? isDraftOrTopActionHeader(hitEl) : isBuilderTopChromeOrDraft(hitEl);
      };
      let hit = document.elementFromPoint(x, y);
      if (isBlockedByTopChrome(hit)) {
        if (r.top < safeTop) {
          let scroller = el.parentElement;
          let adjusted = false;
          while (scroller && scroller !== document.body && scroller !== document.documentElement) {
            const st = getComputedStyle(scroller);
            if (/auto|scroll|overlay/.test(st.overflowY) && scroller.scrollHeight > scroller.clientHeight + 4 && scroller.scrollTop > 0) {
              scroller.scrollTop = Math.max(0, scroller.scrollTop - (safeTop - r.top));
              adjusted = true;
              break;
            }
            scroller = scroller.parentElement;
          }
          if (!adjusted && window.scrollY > 0) {
            window.scrollBy(0, -(safeTop - r.top));
          }
          await new Promise((resolve) => requestAnimationFrame(resolve));
          await sleep(16);
          r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return false;
          x = Math.max(1, Math.min(innerWidth - 2, r.left + r.width / 2));
          y = Math.max(1, Math.min(innerHeight - 2, r.top + r.height / 2));
          hit = document.elementFromPoint(x, y);
        }
      }
      if (isBlockedByTopChrome(hit)) {
        if (!(el instanceof HTMLButtonElement && await directMainButtonClick(el))) {
          nativeTabClick(el);
        }
      } else {
        await trustedPointClick(x, y);
      }
    } finally {
      if (box) box.style.visibility = previousVisibility;
      if (dearestBox) dearestBox.style.visibility = previousDearestVis;
    }
    if (delay > 0) await sleep(delay);
    return true;
  }

  async function setEventFieldExact(el, value, label) {
    if (!el) throw new Error(`${label}: 입력칸을 찾지 못했습니다.`);
    const target = String(value ?? "");
    if (readValue(el) === target) return;
    try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
    nativeSetValue(el, target);
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", code: "Tab", keyCode: 9, which: 9, bubbles: true }));
    el.blur();
    if (readValue(el) === target) return;
    const ok = await waitFor(() => readValue(el) === target ? true : null, 1200, 20);
    if (!ok) {
      try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
      nativeSetValue(el, target);
      el.blur();
      await sleep(50);
    }
    if (readValue(el) !== target) {
      throw new Error(`${label}: 화면 값이 TXT와 다릅니다. 현재 ${readValue(el).length}자, TXT ${target.length}자.`);
    }
  }

  function readValue(el) {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value;
    if (el?.isContentEditable) return el.innerText;
    return "";
  }

  function nativeSetValue(el, value) {
    const next = String(value ?? "");
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const old = el.value;
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (setter) setter.call(el, next);
      else el.value = next;
      if (el._valueTracker) el._valueTracker.setValue(old);
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: next }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    if (el?.isContentEditable) {
      el.focus();
      el.textContent = next;
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: next }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    return false;
  }

  async function setExact(el, value, label) {
    if (!el) throw new Error(`${label}: 입력칸을 찾지 못했습니다.`);
    el.scrollIntoView({ block: "center", inline: "nearest" });
    el.focus();
    nativeSetValue(el, value);
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", code: "Tab", keyCode: 9, which: 9, bubbles: true }));
    el.blur();
    const ok = await waitFor(() => readValue(el) === String(value) ? true : null, 1800, 80);
    if (!ok) {
      el.focus();
      nativeSetValue(el, value);
      el.blur();
      await sleep(180);
    }
    if (readValue(el) !== String(value)) {
      throw new Error(`${label}: 화면 값이 TXT와 다릅니다. 현재 ${readValue(el).length}자, TXT ${String(value).length}자.`);
    }
  }

  function isChatPreviewElement(el) {
    if (!(el instanceof Element)) return false;
    if (el.matches(".__chat_input_textarea,.ProseMirror,.tiptap,.react-flow") || el.closest(".__chat_input_textarea,.ProseMirror,.tiptap,.react-flow,[data-testid^='rf__']")) return true;
    const fieldset = document.querySelector("fieldset");
    if (!fieldset || !fieldset.contains(el)) {
      let node = el;
      for (let i = 0; node && i < 10; i++, node = node.parentElement) {
        const txt = norm(node.textContent);
        if (txt.startsWith("채팅 미리보기") || txt.startsWith("이벤트 정렬하기채팅 미리보기")) return true;
      }
    }
    return false;
  }

  function nearestFieldForLabel(labelText, selector, root = document, maxGap = 560) {
    const labels = exactText(labelText, root)
      .filter((el) => !isChatPreviewElement(el))
      .sort((a, b) => (a.closest("fieldset,[data-slot='field']") ? 0 : 1) - (b.closest("fieldset,[data-slot='field']") ? 0 : 1));
    // 1순위: Shadcn 필드 래퍼([data-slot="field"]) 안의 직접 입력칸
    for (const label of labels) {
      const slot = label.closest("[data-slot='field']");
      if (!slot) continue;
      const inSlot = all(selector, slot).filter(visible).filter((el) => !isChatPreviewElement(el));
      if (inSlot[0]) return inSlot[0];
    }
    for (const label of labels) {
      const lr = label.getBoundingClientRect();
      let node = label.parentElement;
      for (let depth = 0; node && depth < 7; depth++, node = node.parentElement) {
        const candidates = all(selector, node)
          .filter(visible)
          .filter((el) => !isChatPreviewElement(el))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.top >= lr.bottom - 8 && r.top <= lr.bottom + maxGap;
          })
          .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
        if (candidates[0]) return candidates[0];
      }
    }
    return null;
  }

  function controlAfterLabel(labelText, root = document, nextLabelText = null) {
    const label = exactText(labelText, root)[0];
    if (!label) return null;
    const lr = label.getBoundingClientRect();
    let lowerLimit = lr.bottom + 230;
    if (nextLabelText) {
      const next = exactText(nextLabelText, root).find((el) => el.getBoundingClientRect().top > lr.bottom);
      if (next) lowerLimit = Math.min(lowerLimit, next.getBoundingClientRect().top);
    }
    const candidates = all("[role='combobox'],[aria-haspopup='listbox'],button,div", root)
      .filter(visible)
      .map((el) => ({ el, r: el.getBoundingClientRect(), s: getComputedStyle(el) }))
      .filter(({ r }) => r.top > lr.bottom - 2 && r.top < lowerLimit && r.width > 360 && r.height >= 34 && r.height <= 140)
      .map((entry) => {
        let score = 0;
        if (entry.el.matches("[role='combobox'],[aria-haspopup='listbox'],button")) score += 12;
        if (entry.el.querySelector("input")) score += 8;
        if (entry.el.querySelector("svg")) score += 4;
        if (parseFloat(entry.s.borderTopWidth) > 0) score += 3;
        score -= Math.abs(entry.r.top - lr.bottom) / 80;
        return { ...entry, score };
      })
      .sort((a, b) => b.score - a.score || a.r.top - b.r.top || a.r.height - b.r.height);
    return candidates[0]?.el || null;
  }

  // 상단 스텝 메뉴는 2026-09 개편에서 <button>이 아니라
  // Next.js <Link>가 만든 a[href*="step="]로 바뀌었습니다.
  // 텍스트/마크업이 또 바뀌어도 버티도록 href의 step 값을 1순위 기준으로 씁니다.
  const TOP_TAB_STEPS = {
    "프로필": "profile",
    "스토리 설정": "detail",
    "시작 설정": "starting_set",
    "이벤트 설정": "event",
    "스탯 설정": "stats",
    "미디어": "media",
    "키워드북": "keyword_book",
    "위키": "wiki",
    "단축어": "slash_command",
    "엔딩 설정": "ending",
    "등록": "register",
  };

  const TOP_TAB_SELECTOR = "a[href],button,[role='tab'],[role='link']";

  function stripTabText(value) {
    return norm(value).replace(/\*+$/, "").trim();
  }

  function currentBuilderStep() {
    try { return new URL(location.href).searchParams.get("step") || ""; } catch (_) { return ""; }
  }

  function hrefStep(el) {
    const href = el?.getAttribute?.("href");
    if (!href) return "";
    try { return new URL(href, location.origin).searchParams.get("step") || ""; } catch (_) { return ""; }
  }

  function topTabButton(name) {
    const wanted = stripTabText(name);
    const step = TOP_TAB_STEPS[wanted] || "";
    const nodes = all(TOP_TAB_SELECTOR);

    if (step) {
      const byStep = nodes
        .filter((el) => hrefStep(el) === step)
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      if (byStep.length) return byStep[0];
    }

    const byText = nodes.filter((el) => stripTabText(el.textContent) === wanted);
    const nearTop = byText.filter((el) => el.getBoundingClientRect().top < 220);
    return nearTop[0] || byText[0] || null;
  }

  function topTabSnapshot() {
    const seen = new Set();
    for (const el of all(TOP_TAB_SELECTOR)) {
      if (el.getBoundingClientRect().top >= 220) continue;
      const text = stripTabText(el.textContent);
      if (text && text.length <= 12) seen.add(text);
    }
    return [...seen].slice(0, 20).join(" / ");
  }

  // 앵커/버튼/커스텀 탭을 가리지 않고 "사람이 누른 것과 같은" 순서로 이벤트를 보냅니다.
  // 앵커의 기본 이동은 Next.js Link 핸들러가 막아 주므로 페이지가 새로고침되지 않고,
  // 지금까지 입력한 내용도 유지됩니다.
  function nativeTabClick(el) {
    if (!el) return false;
    try {
      el.focus?.({ preventScroll: true });
      const r = el.getBoundingClientRect();
      const opts = {
        bubbles: true, cancelable: true, composed: true, button: 0,
        clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
      };
      el.dispatchEvent(new PointerEvent("pointerdown", { ...opts, pointerType: "mouse", isPrimary: true, buttons: 1 }));
      el.dispatchEvent(new MouseEvent("mousedown", { ...opts, buttons: 1 }));
      el.dispatchEvent(new PointerEvent("pointerup", { ...opts, pointerType: "mouse", isPrimary: true, buttons: 0 }));
      el.dispatchEvent(new MouseEvent("mouseup", { ...opts, buttons: 0 }));
      HTMLElement.prototype.click.call(el);
      return true;
    } catch (_) {
      try { el.click(); return true; } catch (_) { return false; }
    }
  }

  function bridgeClickTopTab(name) {
    return new Promise((resolve) => {
      const requestId = `top-tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const timeout = setTimeout(() => {
        window.removeEventListener("message", onMessage);
        resolve({ ok: false, reason: "bridge-timeout" });
      }, 2500);
      function onMessage(event) {
        if (event.source !== window || event.data?.type !== "CRACK_TXT_TOP_TAB_CLICK_RESULT_V1" || event.data?.requestId !== requestId) return;
        clearTimeout(timeout);
        window.removeEventListener("message", onMessage);
        resolve(event.data);
      }
      window.addEventListener("message", onMessage);
      window.postMessage({ type: "CRACK_TXT_TOP_TAB_CLICK_V1", requestId, name }, "*");
    });
  }

  function markerVisible(markerText) {
    if (typeof markerText === "function") return Boolean(markerText());
    if (!markerText) return true;
    return textContaining(markerText).some((el) => {
      if (isBuilderTopChromeOrDraft(el)) return false;
      if (el.closest("a[href*='step='],[role='tablist'],[role='tab'],#crack-txt-autofill-overlay-v20")) return false;
      if (isChatPreviewElement(el)) return false;
      const r = el.getBoundingClientRect();
      return visible(el) && r.bottom > 70 && r.top < innerHeight;
    });
  }

  async function openTopTab(name, markerText) {
    currentStage = `${name} 탭 열기`;
    const wanted = stripTabText(name);
    const step = TOP_TAB_STEPS[wanted] || "";
    const stepOk = () => Boolean(step) && currentBuilderStep() === step;
    const stepMatchesIfPresent = () => !step || !currentBuilderStep() || stepOk();
    const opened = () => stepMatchesIfPresent() && (markerText ? markerVisible(markerText) : stepOk() || !step);

    if (opened()) return;

    let target = topTabButton(name);
    if (!target) {
      const snapshot = topTabSnapshot();
      throw new Error(`상단 ‘${name}’ 탭을 찾지 못했습니다. 현재 상단 메뉴: ${snapshot || "감지된 항목 없음"}`);
    }

    // 상단 메뉴는 overflow-hidden 캐러셀입니다. 뒤쪽 탭에서 앞쪽 탭으로 돌아갈 때
    // 버튼 좌표가 화면 밖으로 나가므로 좌표 클릭을 쓰면 화면 가장자리의 엉뚱한 곳을 누르게 됩니다.
    // 실제 노드의 click 핸들러를 MAIN world에서 직접 호출합니다.
    const bridged = await bridgeClickTopTab(name);
    if (!bridged?.ok) nativeTabClick(target);

    let ok = await waitFor(() => (opened() ? true : null), 700, 30);
    if (!ok) {
      // React가 첫 호출을 놓친 경우 새 DOM에서 한 번 더 직접 호출합니다.
      target = topTabButton(name);
      if (target) nativeTabClick(target);
      ok = await waitFor(() => (opened() ? true : null), 400, 30);
    }
    if (!ok) {
      // 마지막 폴백: 탭 요소를 가로 캐러셀 중앙으로 스크롤한 뒤 신뢰 클릭
      target = topTabButton(name);
      if (target) {
        try { target.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" }); }
        catch (_) { try { target.scrollIntoView({ block: "nearest", inline: "center" }); } catch (_) {} }
        await fastClick(target, 60);
        ok = await waitFor(() => (opened() ? true : null), 2500, 40);
      }
    }
    // 마커 문구가 사이트 개편으로 바뀌었을 수 있으므로,
    // 주소의 step이 목표 탭으로 넘어갔다면 전환에 성공한 것으로 봅니다.
    if (!ok && stepOk()) ok = true;
    if (!ok) {
      const r = target?.getBoundingClientRect?.();
      const position = r ? `left=${Math.round(r.left)}, top=${Math.round(r.top)}, width=${Math.round(r.width)}` : "좌표 없음";
      throw new Error(`‘${name}’ 탭은 찾았지만 화면 전환이 되지 않았습니다. ${position} · step=${currentBuilderStep() || "없음"}`);
    }
  }

  function overlay() {
    document.getElementById("crack-txt-autofill-overlay-v20")?.remove();
    const box = document.createElement("section");
    box.id = "crack-txt-autofill-overlay-v20";
    box.innerHTML = `
      <style>
        #crack-txt-autofill-overlay-v20{--tb-text:#1d1d1f;--tb-text2:#6e6e73;--tb-glass:rgba(242,242,247,.92);--tb-edge:rgba(255,255,255,.65);--tb-ring:rgba(0,0,0,.1);--tb-fill:rgba(120,120,128,.14);--tb-accent:#007aff;--tb-ok:#1a7f37;--tb-warn:#b25f00;--tb-err:#d70015;--tb-shadow:0 22px 60px rgba(0,0,0,.22);
          position:fixed;right:18px;bottom:18px;z-index:2147483647;width:420px;max-height:72vh;overflow:auto;background:var(--tb-glass);color:var(--tb-text);border:.5px solid var(--tb-edge);border-radius:16px;box-shadow:0 0 0 .5px var(--tb-ring),var(--tb-shadow);-webkit-backdrop-filter:blur(30px) saturate(180%);backdrop-filter:blur(30px) saturate(180%);padding:14px 16px;font:12.5px/1.5 -apple-system,BlinkMacSystemFont,"SF Pro Text","Apple SD Gothic Neo","Pretendard","Malgun Gothic",system-ui,sans-serif;letter-spacing:-.01em;word-break:keep-all}
        @media (prefers-color-scheme: dark){#crack-txt-autofill-overlay-v20{--tb-text:#f5f5f7;--tb-text2:#a1a1a6;--tb-glass:rgba(30,30,32,.82);--tb-edge:rgba(255,255,255,.1);--tb-ring:rgba(0,0,0,.5);--tb-fill:rgba(120,120,128,.28);--tb-accent:#0a84ff;--tb-ok:#30d158;--tb-warn:#ff9f0a;--tb-err:#ff453a;--tb-shadow:0 22px 60px rgba(0,0,0,.55)}}
        #crack-txt-autofill-overlay-v20 h3{margin:0 0 8px;font-size:14px;font-weight:700}
        #crack-txt-autofill-overlay-v20 ol{margin:0;padding-left:20px}
        #crack-txt-autofill-overlay-v20 li{margin:4px 0;color:var(--tb-text2);white-space:pre-wrap}
        #crack-txt-autofill-overlay-v20 li.ok{color:var(--tb-ok)} #crack-txt-autofill-overlay-v20 li.warn{color:var(--tb-warn)} #crack-txt-autofill-overlay-v20 li.err{color:var(--tb-err)}
        #crack-txt-autofill-overlay-v20 .live-status{margin-top:8px;padding:6px 9px;border-radius:8px;background:var(--tb-fill);color:var(--tb-accent);font-size:11.5px;font-weight:600;font-variant-numeric:tabular-nums;white-space:pre-wrap}
        #crack-txt-autofill-overlay-v20 .actions{display:flex;gap:8px;align-items:center;padding:10px 0 0;flex-wrap:wrap}
        #crack-txt-autofill-overlay-v20 .actions span{color:var(--tb-warn)!important}
        #crack-txt-autofill-overlay-v20 button{border:0;border-radius:8px;padding:6px 12px;font:inherit;font-weight:600;cursor:pointer;background:var(--tb-fill);color:var(--tb-text)}
        #crack-txt-autofill-overlay-v20 button:hover{filter:brightness(.96)}
        #crack-txt-autofill-overlay-v20 button:disabled{opacity:.45;cursor:default}
        #crack-txt-autofill-overlay-v20 button.primary{background:var(--tb-accent);color:#fff}
        #crack-txt-autofill-overlay-v20 .patch-box{margin-top:10px;padding:10px;border-radius:10px;background:var(--tb-fill);display:flex;flex-direction:column;gap:6px}
        #crack-txt-autofill-overlay-v20 .patch-head{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;font-weight:600}
        #crack-txt-autofill-overlay-v20 .patch-count{font-weight:500;color:var(--tb-text2);font-variant-numeric:tabular-nums}
        #crack-txt-autofill-overlay-v20 .patch-count.over{color:var(--tb-err);font-weight:600}
        #crack-txt-autofill-overlay-v20 .patch-pills{display:flex;flex-wrap:wrap;gap:4px}
        #crack-txt-autofill-overlay-v20 .patch-pills button{padding:3px 8px;font-size:11.5px;border-radius:6px}
        #crack-txt-autofill-overlay-v20 .patch-pills button.on{background:var(--tb-accent);color:#fff}
        #crack-txt-autofill-overlay-v20 .patch-warn{font-size:11.5px;color:var(--tb-warn)}
        #crack-txt-autofill-overlay-v20 .patch-box textarea{width:100%;min-height:84px;resize:vertical;border:.5px solid var(--tb-ring);border-radius:8px;padding:7px 8px;font:12px/1.45 inherit;background:rgba(255,255,255,.72);color:var(--tb-text);outline:none;box-sizing:border-box}
        @media (prefers-color-scheme: dark){#crack-txt-autofill-overlay-v20 .patch-box textarea{background:rgba(0,0,0,.28)}}
      </style>
      <h3>크랙 툴박스 · TXT 자동 입력</h3><ol></ol><div class="live-status" hidden></div><div class="patch-slot"></div><div class="actions"><button data-stop>중단</button></div>`;
    document.body.appendChild(box);
    box.querySelector("[data-stop]").onclick = () => { abortRequested = true; };
    const liveEl = box.querySelector(".live-status");
    return {
      box,
      status(text = "") {
        if (!liveEl) return;
        const msg = String(text || "").trim();
        liveEl.hidden = !msg;
        liveEl.textContent = msg;
      },
      log(text, type = "") {
        const li = document.createElement("li");
        li.className = type;
        li.textContent = text;
        box.querySelector("ol").appendChild(li);
        box.scrollTop = box.scrollHeight;
      },
      mountPatchNote(parsedPatch, pickInfo, warningText, onConfirm) {
        const slot = box.querySelector(".patch-slot");
        slot.innerHTML = "";
        const entries = parsedPatch?.entries || [];
        if (!entries.length) return null;
        let selectedIdx = pickInfo?.index >= 0 ? pickInfo.index : 0;
        const wrap = document.createElement("div");
        wrap.className = "patch-box";
        const head = document.createElement("div");
        head.className = "patch-head";
        const title = document.createElement("span");
        title.textContent = "패치노트 (업데이트 내용)";
        const count = document.createElement("span");
        count.className = "patch-count";
        head.append(title, count);

        const pills = document.createElement("div");
        pills.className = "patch-pills";
        const ta = document.createElement("textarea");

        const updateCount = () => {
          const len = ta.value.length;
          count.textContent = `${len}/300자`;
          count.classList.toggle("over", len > 300);
        };
        const selectIndex = (idx) => {
          selectedIdx = idx;
          ta.value = entries[idx]?.body || "";
          [...pills.children].forEach((b, i) => b.classList.toggle("on", i === idx));
          updateCount();
        };
        entries.forEach((entry, idx) => {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = entry.label;
          b.onclick = () => selectIndex(idx);
          pills.appendChild(b);
        });
        ta.addEventListener("input", updateCount);

        wrap.append(head, pills);
        if (warningText) {
          const w = document.createElement("div");
          w.className = "patch-warn";
          w.textContent = warningText;
          wrap.appendChild(w);
        }
        wrap.appendChild(ta);
        slot.appendChild(wrap);
        selectIndex(selectedIdx);

        const confirmBtn = document.createElement("button");
        confirmBtn.className = "primary";
        confirmBtn.textContent = "수정 확정";
        confirmBtn.onclick = async () => {
          confirmBtn.disabled = true;
          try {
            await onConfirm(ta.value, entries[selectedIdx]?.label || "");
          } finally {
            confirmBtn.disabled = false;
          }
        };
        const actions = box.querySelector(".actions");
        actions.prepend(confirmBtn);
        box.scrollTop = box.scrollHeight;
        return { getText: () => ta.value, getLabel: () => entries[selectedIdx]?.label || "", confirmBtn };
      },
      waitForManualStart(index, label, verify) {
        return new Promise((resolve) => {
          const actions = box.querySelector(".actions");
          actions.innerHTML = "";
          const info = document.createElement("span");
          info.textContent = `${index + 1}번 ‘${label}’ 칩을 직접 누른 뒤`;
          info.style.alignSelf = "center";
          info.style.color = "#ffd278";
          const check = document.createElement("button");
          check.textContent = "계속 확인";
          const stop = document.createElement("button");
          stop.textContent = "중단";
          check.onclick = () => {
            if (!verify()) {
              check.textContent = "아직 해당 칩이 안 열림";
              setTimeout(() => { check.textContent = "계속 확인"; }, 900);
              return;
            }
            actions.innerHTML = '<button data-stop>중단</button>';
            actions.querySelector("[data-stop]").onclick = () => { abortRequested = true; };
            resolve(true);
          };
          stop.onclick = () => { abortRequested = true; resolve(false); };
          actions.append(info, check, stop);
        });
      },
      done(text, type = "ok", withDiagnostic = false) {
        this.status("");
        this.log(text, type);
        const actions = box.querySelector(".actions");
        actions.innerHTML = "";
        if (withDiagnostic) {
          const copy = document.createElement("button");
          copy.textContent = "진단 복사";
          copy.onclick = async () => {
            const buttons = all("button,[role='button'],[role='tab'],[role='link'],a[href]").filter(visible).map((el) => norm(el.textContent)).filter(Boolean).slice(0, 160);
            const topTabs = all(TOP_TAB_SELECTOR).filter((el) => el.getBoundingClientRect().top < 220).map((el) => ({ tag: el.tagName, text: stripTabText(el.textContent), step: hrefStep(el) })).filter((entry) => entry.text).slice(0, 30);
            const labels = leafTexts().map((el) => norm(el.textContent).replace(/\s*\*$/, "")).filter(Boolean).slice(0, 220);
            const fields = all("input,textarea,[contenteditable='true']").filter(visible).map((el) => ({ tag: el.tagName, type: el.getAttribute("type") || "", valueLength: readValue(el).length, placeholder: el.getAttribute("placeholder") || "" }));
            const switches = all("[role='switch'],[data-slot='switch'],button[aria-checked],input[type='checkbox']").slice(0, 40).map((el) => {
              const r = el.getBoundingClientRect();
              return {
                tag: el.tagName,
                role: el.getAttribute("role") || "",
                slot: el.getAttribute("data-slot") || "",
                ariaChecked: el.getAttribute("aria-checked"),
                dataState: el.getAttribute("data-state"),
                checked: el instanceof HTMLInputElement ? el.checked : null,
                vis: visible(el),
                rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
              };
            });
            const openPopups = all("[role='listbox'],[role='menu'],[data-radix-popper-content-wrapper],[data-floating-ui-portal],[data-slot*='content'],[data-slot*='menu']")
              .filter(visible)
              .filter((el) => !el.closest("#crack-txt-autofill-overlay-v20"))
              .slice(0, 8)
              .map((el) => ({
                tag: el.tagName,
                role: el.getAttribute("role") || "",
                slot: el.getAttribute("data-slot") || "",
                text: norm(el.textContent).slice(0, 240),
              }));
            const uploadState = readBridgeUploadSnapshot();
            const report = JSON.stringify({ stage: currentStage, error: lastError, url: location.href, step: currentBuilderStep(), uploadState, topTabs, buttons, switches, openPopups, labels, fields }, null, 2);
            try { await navigator.clipboard.writeText(report); copy.textContent = "복사 완료"; }
            catch (_) { copy.textContent = "복사 실패"; }
          };
          actions.appendChild(copy);
        }
        const close = document.createElement("button");
        close.textContent = "닫기";
        close.onclick = () => box.remove();
        actions.appendChild(close);
      }
    };
  }

  function readTotalCount() {
    // 활성 탭의 `전체 N` 텍스트 자체를 읽는다. 화면 위에서 몇 px인지로 제한하면
    // 창 높이·배율·모니터가 달라졌을 때 같은 탭도 개수를 못 읽을 수 있다.
    const hits = [...document.querySelectorAll("button,span,div")]
      .filter(visible)
      .map((el) => norm(el.textContent).match(/^전체\s*(\d+)$/))
      .filter(Boolean)
      .map((match) => Number(match[1]));
    return hits.length ? Math.min(...hits) : null;
  }

  function startPageVerticalBounds() {
    const topTab = exactText("시작 설정")
      .map(clickable)
      .filter(visible)
      .filter((el) => el.getBoundingClientRect().top < 140)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    const heading = exactText("스토리의 다양한 시작상황을 설정해 보세요")
      .filter(visible)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] ||
      textContaining("스토리의 다양한 시작상황을 설정해 보세요")
        .filter(visible)
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.height <= 80 && norm(el.textContent).length <= 120;
        })
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    const prologue = exactText("프롤로그")
      .filter(visible)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    const lower = topTab ? topTab.getBoundingClientRect().bottom + 8 : 72;
    const upperCandidates = [heading, prologue]
      .filter(Boolean)
      .map((el) => el.getBoundingClientRect().top - 6)
      .filter((value) => value > lower);
    const upper = upperCandidates.length ? Math.min(...upperCandidates) : Math.min(innerHeight * 0.42, lower + 230);
    return { lower, upper };
  }

  function exactNativeStartPillButtons() {
    // 실제 크랙 DOM의 기준점은 첫 칩 안의 <span>기본</span>이다.
    // 좌표/문구 추측 대신 이 버튼의 동일 행 형제 버튼 3개를 그대로 사용한다.
    const basicSpan = all("button > span")
      .filter(visible)
      .find((span) => norm(span.textContent) === "기본");
    const basicButton = basicSpan?.closest("button");
    const basicSlide = basicButton?.closest("[aria-roledescription='slide'][role='group']");
    const row = basicSlide?.parentElement;
    if (row) {
      const direct = all(":scope > [aria-roledescription='slide'][role='group'] > button", row)
        .filter(visible)
        .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      if (direct.length >= 1 && direct.length <= 3) return direct;
    }

    // 래퍼 속성이 바뀐 경우에도 '추가 설정 1/2'가 함께 들어 있는 가장 가까운 행을 찾는다.
    const add1 = all("button").filter(visible).find((button) => norm(button.textContent) === "추가 설정 1");
    const add2 = all("button").filter(visible).find((button) => norm(button.textContent) === "추가 설정 2");
    if (add1 && add2) {
      let node = add1.parentElement;
      while (node && node !== document.body) {
        if (node.contains(add2)) {
          const buttons = all("button", node)
            .filter(visible)
            .filter((button) => {
              const r = button.getBoundingClientRect();
              const a = add1.getBoundingClientRect();
              return Math.abs((r.top + r.bottom) / 2 - (a.top + a.bottom) / 2) <= 18;
            })
            .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
          if (buttons.length >= 2 && buttons.length <= 3) return buttons;
        }
        node = node.parentElement;
      }
    }
    return [];
  }

  async function nativeStartButtonClick(button) {
    if (!(button instanceof HTMLButtonElement)) throw new Error("시작 설정 칩이 button 요소가 아닙니다.");
    button.scrollIntoView({ block: "nearest", inline: "center" });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    button.focus({ preventScroll: true });

    // 이 버튼은 평범한 type=button이다. Chrome Debugger 좌표 클릭을 거치지 않고
    // 브라우저의 native click 메서드를 정확한 버튼 노드에 직접 호출한다.
    HTMLButtonElement.prototype.click.call(button);
    await sleep(80);

    // click 핸들러가 pointerdown을 전제로 한 경우를 위한 보조 경로.
    if (document.activeElement !== button) button.focus({ preventScroll: true });
    const init = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, buttons: 1 };
    try { button.dispatchEvent(new PointerEvent("pointerdown", { ...init, pointerType: "mouse", isPrimary: true })); } catch (_) {}
    button.dispatchEvent(new MouseEvent("mousedown", init));
    try { button.dispatchEvent(new PointerEvent("pointerup", { ...init, buttons: 0, pointerType: "mouse", isPrimary: true })); } catch (_) {}
    button.dispatchEvent(new MouseEvent("mouseup", { ...init, buttons: 0 }));
    return true;
  }

  function exactStartPillRows() {
    const { lower, upper } = startPageVerticalBounds();
    const buttons = all("[aria-roledescription='slide'][role='group'] > button")
      .filter(visible)
      .filter((button) => {
        const r = button.getBoundingClientRect();
        const cy = (r.top + r.bottom) / 2;
        return cy > lower && cy < upper && r.width >= 36 && r.width <= 340 && r.height >= 26 && r.height <= 68;
      });
    const groups = new Map();
    for (const button of buttons) {
      const row = button.parentElement?.parentElement;
      if (!row) continue;
      if (!groups.has(row)) groups.set(row, []);
      groups.get(row).push(button);
    }
    return [...groups.entries()]
      .map(([row, rowButtons]) => ({
        row,
        buttons: rowButtons.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left),
        top: row.getBoundingClientRect().top,
      }))
      .filter((entry) => entry.buttons.length >= 1 && entry.buttons.length <= 3)
      .sort((a, b) => {
        const aScore = (a.buttons.some((button) => /설정/.test(norm(button.textContent))) ? 10 : 0) + (a.buttons[0]?.querySelector("span") ? 2 : 0);
        const bScore = (b.buttons.some((button) => /설정/.test(norm(button.textContent))) ? 10 : 0) + (b.buttons[0]?.querySelector("span") ? 2 : 0);
        return bScore - aScore || a.top - b.top;
      });
  }

  function startRowButtons() {
    const nativeExact = exactNativeStartPillButtons();
    if (nativeExact.length) return nativeExact;
    const exact = exactStartPillRows()[0]?.buttons;
    if (exact?.length) return exact;

    const { lower, upper } = startPageVerticalBounds();
    const excluded = new Set([
      "자동 생성", "고급 설정", "추천 답변 추가", "설정 삭제", "이전", "다음",
      "프로필", "스토리 설정", "시작 설정", "스탯 설정", "미디어", "키워드북", "단축어", "엔딩 설정", "등록",
    ]);
    const candidates = all("button,[role='tab']")
      .filter(visible)
      .filter((button) => {
        const text = norm(button.textContent).replace(/^\+\s*/, "");
        if (!text || excluded.has(text)) return false;
        const r = button.getBoundingClientRect();
        const cy = (r.top + r.bottom) / 2;
        return cy > lower && cy < upper && r.width >= 38 && r.width <= 310 && r.height >= 26 && r.height <= 64;
      });

    const rows = [];
    for (const button of candidates) {
      const cy = (button.getBoundingClientRect().top + button.getBoundingClientRect().bottom) / 2;
      let row = rows.find((entry) => Math.abs(entry.cy - cy) <= 14);
      if (!row) {
        row = { cy, buttons: [] };
        rows.push(row);
      }
      row.buttons.push(button);
      row.cy = row.buttons.reduce((sum, el) => {
        const r = el.getBoundingClientRect();
        return sum + (r.top + r.bottom) / 2;
      }, 0) / row.buttons.length;
    }

    const selected = rows
      .filter((row) => row.buttons.some((button) => /설정/.test(norm(button.textContent))) || row.buttons.length >= 2)
      .sort((a, b) => b.cy - a.cy || b.buttons.length - a.buttons.length)[0] ||
      rows.sort((a, b) => b.cy - a.cy || b.buttons.length - a.buttons.length)[0];
    return (selected?.buttons || []).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  }

  function startAddButton() {
    return startRowButtons().find((button) => norm(button.textContent).replace(/^\+\s*/, "") === "설정 추가") ||
      findButtonText("설정 추가");
  }

  function startPills() {
    return startRowButtons()
      .filter((button) => norm(button.textContent).replace(/^\+\s*/, "") !== "설정 추가")
      .slice(0, 3);
  }


  function startPillLabel(button) {
    if (!button) return "";
    let text = norm(button.textContent);
    const firstSpan = button.querySelector("span");
    if (firstSpan && norm(firstSpan.textContent) === "기본") {
      text = norm(text.replace(/^기본\s*/, ""));
    }
    return text;
  }

  function startPanelName() {
    return norm(readValue(currentStartFields().name));
  }

  function startPillPanelMatches(index, pills = startPills()) {
    const expected = startPillLabel(pills[index]);
    return !!expected && startPanelName() === expected;
  }

  function colorLuminance(value) {
    const parts = String(value || "").match(/[\d.]+/g)?.slice(0, 3).map(Number);
    if (!parts || parts.length < 3) return 255;
    return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2];
  }

  function activeStartPillIndex(pills = startPills()) {
    const semantic = pills.findIndex((pill) =>
      pill.getAttribute("aria-selected") === "true" ||
      pill.getAttribute("aria-current") === "true" ||
      pill.getAttribute("data-state") === "active" ||
      pill.dataset.active === "true"
    );
    if (semantic >= 0) return semantic;

    // 실제 크랙 시작 설정 칩은 선택된 버튼에 아래 Tailwind 클래스가 붙습니다.
    // bg-primary 하나만 보지 않고 2개 이상 일치할 때만 활성으로 판정해 오탐을 막습니다.
    const classMatched = pills.findIndex((pill) => {
      const tokens = new Set(String(pill.className || "").split(/\s+/).filter(Boolean));
      let score = 0;
      if (tokens.has("bg-primary")) score += 1;
      if (tokens.has("text-primary-foreground")) score += 1;
      if (tokens.has("border-chat-foreground")) score += 1;
      return score >= 2;
    });
    if (classMatched >= 0) return classMatched;

    const ranked = pills.map((pill, index) => ({ index, lum: colorLuminance(getComputedStyle(pill).backgroundColor) }));
    if (ranked.length < 2) return ranked[0]?.index ?? -1;
    ranked.sort((a, b) => a.lum - b.lum);
    return ranked[1].lum - ranked[0].lum >= 45 ? ranked[0].index : -1;
  }

  function startFieldSignature() {
    const fields = currentStartFields();
    return {
      prologue: fields.prologue,
      name: fields.name,
      situation: fields.situation,
      values: [readValue(fields.name), readValue(fields.prologue), readValue(fields.situation)],
    };
  }

  async function openStartPill(index, ui = null, expectedName = "") {
    let pills = startPills();
    if (pills.length < 3) throw new Error(`시작 설정 칩이 ${pills.length}개만 감지됐습니다.`);
    if (activeStartPillIndex(pills) === index) return;

    const beforeName = startPanelName();
    const targetLabel = startPillLabel(pills[index]) || `${index + 1}번`;
    currentStage = `시작 설정 ${index + 1}/3 · ${targetLabel} 버튼 클릭`;

    // React 재렌더링으로 노드가 교체될 수 있으므로 클릭 직전에 다시 찾는다.
    pills = startPills();
    const target = pills[index];
    if (!target) throw new Error(`시작 설정 ${index + 1} 버튼을 찾지 못했습니다.`);
    await nativeStartButtonClick(target);

    const activated = await waitFor(() => {
      const fresh = startPills();
      return activeStartPillIndex(fresh) === index ? true : null;
    }, 3500, 60);
    if (!activated) {
      const fresh = startPills();
      const active = activeStartPillIndex(fresh);
      const labels = fresh.map((button, i) => `${i + 1}:${startPillLabel(button)}${i === active ? "[활성]" : ""}`).join(" | ");
      throw new Error(`‘${targetLabel}’ button.click() 후 활성 칩이 바뀌지 않았습니다. ${labels}`);
    }

    // 활성 클래스가 먼저 바뀌고 입력 패널이 한 프레임 뒤 갱신되는 경우가 있어 안정화 대기.
    await waitFor(() => {
      const name = startPanelName();
      if (expectedName && name === norm(expectedName)) return true;
      if (name !== beforeName) return true;
      return activeStartPillIndex(startPills()) === index ? true : null;
    }, 1200, 50);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await sleep(220);

    if (activeStartPillIndex(startPills()) !== index) {
      throw new Error(`시작 설정 ${index + 1} 활성 상태가 입력 직전에 풀렸습니다.`);
    }
    ui?.log(`시작 설정 ${index + 1}: ‘${targetLabel}’ native button.click() 확인`, "ok");
  }

  async function ensureThreeStartTabs() {
    let pills = startPills();
    if (!pills.length) throw new Error("시작 설정 탭 행을 찾지 못했습니다.");
    if (pills.length > 3) throw new Error(`시작 설정 탭이 ${pills.length}개로 감지됐습니다. 최대 3개만 지원합니다.`);
    while (pills.length < 3) {
      const before = pills.length;
      const add = startAddButton();
      if (!add) throw new Error(`시작 설정이 ${before}개인데 ‘설정 추가’ 버튼을 찾지 못했습니다.`);
      await click(add, 300);
      pills = await waitFor(() => {
        const fresh = startPills();
        return fresh.length === before + 1 ? fresh : null;
      }, 5000, 120);
      if (!pills) throw new Error(`시작 설정 ${before + 1}번째 추가가 화면에 반영되지 않았습니다.`);
    }
    return pills;
  }

  function currentStartFields() {
    // 이름은 단일행 input을 우선합니다. 이름 탐색에 contenteditable을 함께 넣으면
    // 사이트 구조에 따라 바로 아래의 시작 상황 편집기를 이름칸으로 오인할 수 있습니다.
    const nameInput = nearestFieldForLabel("시작설정 이름", "input:not([type='file']):not([type='hidden'])") ||
      nearestFieldForLabel("시작 설정 이름", "input:not([type='file']):not([type='hidden'])");
    const nameFallback = nearestFieldForLabel("시작설정 이름", "[contenteditable='true']:not([aria-multiline='true'])") ||
      nearestFieldForLabel("시작 설정 이름", "[contenteditable='true']:not([aria-multiline='true'])");
    const playGuideByPlaceholder = all("textarea")
      .filter(visible)
      .filter((el) => !isChatPreviewElement(el))
      .find((el) => /가이드/.test(el.getAttribute("placeholder") || ""));
    return {
      prologue: nearestFieldForLabel("프롤로그", "textarea") || nearestFieldForLabel("프롤로그", "[contenteditable='true']"),
      name: nameInput || nameFallback,
      situation: nearestFieldForLabel("시작 상황", "textarea") || nearestFieldForLabel("시작 상황", "[contenteditable='true']"),
      playGuide: playGuideByPlaceholder || nearestFieldForLabel("플레이 가이드", "textarea") || nearestFieldForLabel("플레이 가이드", "[contenteditable='true']"),
    };
  }

  const PROMPT_TEMPLATE_NAMES = [
    "기본 프롬프트",
    "1:1 롤플레잉 프롬프트",
    "시뮬레이션 프롬프트",
    "생산성 프롬프트",
    "제작자 커스텀 프롬프트",
    "2차 창작 기반",
  ];

  function promptTemplateControl() {
    const label = exactText("프롬프트 템플릿")[0];
    const lr = label?.getBoundingClientRect() || null;
    // 1순위: Radix Select 트리거(role=combobox) 중 템플릿 값을 표시하는 것.
    const isTemplateTrigger = (el) =>
      PROMPT_TEMPLATE_NAMES.some((name) => norm(el.textContent).includes(name)) ||
      Boolean(el.querySelector("img[src*='prompt-template/']"));
    const combos = all("[role='combobox']").filter(visible).filter(isTemplateTrigger);
    if (combos.length) {
      if (!lr) return combos[0];
      const below = combos
        .map((el) => ({ el, d: el.getBoundingClientRect().top - lr.bottom }))
        .filter(({ d }) => d > -12)
        .sort((a, b) => a.d - b.d);
      return below[0]?.el || combos[0];
    }
    if (!lr) return null;
    // 2순위: 예전 방식(위치 기반). 좁은 화면을 위해 폭 조건을 완화.
    const candidates = all("button,[aria-haspopup='listbox'],[aria-haspopup='menu'],div")
      .filter(visible)
      .map((el) => ({ el, r: el.getBoundingClientRect(), text: norm(el.textContent) }))
      .filter(({ r, text }) => r.top >= lr.bottom - 12 && r.top <= lr.bottom + 180 && r.width >= 200 && r.height >= 36 && r.height <= 90 && PROMPT_TEMPLATE_NAMES.some((name) => text.includes(name)))
      .sort((a, b) => {
        const aInteractive = a.el.matches("button,[aria-haspopup]") ? 0 : 1;
        const bInteractive = b.el.matches("button,[aria-haspopup]") ? 0 : 1;
        return aInteractive - bInteractive || a.r.top - b.r.top || a.r.height - b.r.height;
      });
    return candidates[0]?.el || controlAfterLabel("프롬프트 템플릿", document, "스토리 설정 및 정보") || null;
  }

  function interactiveOptionForText(text, anchor = null) {
    const wanted = norm(text);
    const anchorRect = anchor?.getBoundingClientRect?.() || null;
    const leaves = all("body *")
      .filter(visible)
      .filter((el) => norm(el.textContent) === wanted);
    const candidates = [];
    for (const leaf of leaves) {
      let node = leaf;
      for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
        if (!visible(node)) continue;
        const r = node.getBoundingClientRect();
        const textValue = norm(node.textContent);
        if (!textValue.includes(wanted) || r.width < 220 || r.height < 26 || r.height > 140) continue;
        const role = node.getAttribute("role") || "";
        const interactive = node.matches("button,li,label,[role='option'],[role='menuitem'],[role='button'],[data-radix-collection-item],[cmdk-item]");
        const pointer = getComputedStyle(node).cursor === "pointer";
        if (!interactive && !pointer && depth < 2) continue;
        let score = depth;
        if (interactive) score -= 20;
        if (role === "option" || role === "menuitem") score -= 10;
        if (node.hasAttribute("data-radix-collection-item")) score -= 8;
        if (anchorRect) {
          if (r.top < anchorRect.bottom - 10) score += 100;
          score += Math.abs(r.top - anchorRect.bottom) / 100;
          score += Math.abs(r.left - anchorRect.left) / 500;
        }
        candidates.push({ node, score, area: r.width * r.height });
      }
    }
    return candidates.sort((a, b) => a.score - b.score || a.area - b.area)[0]?.node || null;
  }

  function bridgeClickStartPill(index) {
    return new Promise((resolve) => {
      const requestId = `start-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const timeout = setTimeout(() => {
        window.removeEventListener("message", onMessage);
        resolve({ ok: false, reason: "bridge-timeout" });
      }, 2500);
      function onMessage(event) {
        if (event.source !== window || event.data?.type !== "CRACK_TXT_START_PILL_CLICK_RESULT_V2" || event.data?.requestId !== requestId) return;
        clearTimeout(timeout);
        window.removeEventListener("message", onMessage);
        resolve(event.data);
      }
      window.addEventListener("message", onMessage);
      window.postMessage({ type: "CRACK_TXT_START_PILL_CLICK_V2", requestId, index }, "*");
    });
  }

  async function nativeButtonClick(button, delay = 220) {
    if (!button) return false;
    button.scrollIntoView({ block: "center", inline: "center" });
    await sleep(80);
    try { button.focus({ preventScroll: true }); } catch (_) { button.focus?.(); }
    try { HTMLElement.prototype.click.call(button); }
    catch (_) { try { button.click(); } catch (_) {} }
    await sleep(delay);
    return true;
  }

  async function clickCenter(el, delay = 220) {
    return click(el, delay);
  }

  // ── 프롬프트 템플릿(Radix Select) 선택 ─────────────────────────────
  // 트리거: <button role="combobox" aria-controls="radix-…" aria-expanded>
  // 목록:   #aria-controls  →  [role="listbox"] > [role="option"]
  // 좌표/폭 추측 대신 이 연결 관계를 그대로 사용한다.
  const CUSTOM_TEMPLATE_NAME = "제작자 커스텀 프롬프트";

  function isSelectOpen(trigger) {
    return trigger?.getAttribute("aria-expanded") === "true" || trigger?.getAttribute("data-state") === "open";
  }

  function selectListboxFor(trigger) {
    const id = trigger?.getAttribute("aria-controls");
    const byId = id ? document.getElementById(id) : null;
    if (byId && visible(byId)) return byId;
    const boxes = all("[role='listbox']").filter(visible);
    return boxes[boxes.length - 1] || null;
  }

  function templateOptionIn(listbox, name = CUSTOM_TEMPLATE_NAME) {
    if (!listbox) return null;
    const wanted = norm(name);
    const options = all("[role='option']", listbox);
    return options.find((o) => norm(o.textContent) === wanted) ||
      options.find((o) => norm(o.textContent).includes(wanted)) ||
      options.find((o) => o.querySelector("img[src*='prompt-template/custom']")) ||
      null;
  }

  function customTemplateSelected() {
    const trigger = promptTemplateControl();
    return trigger && norm(trigger.textContent).includes(CUSTOM_TEMPLATE_NAME) ? trigger : null;
  }

  function dispatchKeyDown(el, key, code = key) {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true, composed: true }));
  }

  // 요소 중심을 실제 마우스로 누르되, 그 좌표에 정말 그 요소가 있는지 먼저 확인한다.
  async function trustedClickIfHittable(el) {
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const box = document.getElementById("crack-txt-autofill-overlay-v20");
    const prev = box?.style.visibility || "";
    if (box) box.style.visibility = "hidden";
    try {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (r.width <= 0 || r.height <= 0 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) return "화면 밖";
      const hit = document.elementFromPoint(x, y);
      if (!hit || !(el === hit || el.contains(hit))) {
        return `다른 요소가 가림(${hit ? hit.tagName.toLowerCase() + (hit.id ? "#" + hit.id : "") : "없음"})`;
      }
      await trustedPointClick(x, y);
      return "";
    } finally {
      if (box) box.style.visibility = prev;
    }
  }

  async function openTemplateSelect(log) {
    const attempts = [
      ["신뢰 클릭", async (t) => trustedClickIfHittable(t)],
      ["키보드 ArrowDown", async (t) => { t.focus({ preventScroll: true }); dispatchKeyDown(t, "ArrowDown"); return ""; }],
      ["pointerdown", async (t) => {
        const r = t.getBoundingClientRect();
        t.dispatchEvent(new PointerEvent("pointerdown", {
          bubbles: true, cancelable: true, composed: true, button: 0, buttons: 1,
          pointerType: "mouse", pointerId: 1, isPrimary: true,
          clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
        }));
        return "";
      }],
    ];
    for (const [name, run] of attempts) {
      const trigger = promptTemplateControl();
      if (!trigger) throw new Error("프롬프트 템플릿 드롭다운을 찾지 못했습니다.");
      if (isSelectOpen(trigger) && selectListboxFor(trigger)) return selectListboxFor(trigger);
      const note = await run(trigger);
      const listbox = await waitFor(() => {
        const t = promptTemplateControl();
        return t && isSelectOpen(t) ? selectListboxFor(t) : null;
      }, 1500, 60);
      log.push(`열기/${name}: ${listbox ? "열림" : "안 열림"}${note ? ` (${note})` : ""}`);
      if (listbox) return listbox;
    }
    return null;
  }

  async function closeTemplateSelect() {
    const trigger = promptTemplateControl();
    if (!trigger || !isSelectOpen(trigger)) return;
    const target = selectListboxFor(trigger) || document.activeElement || document.body;
    dispatchKeyDown(target, "Escape");
    await waitFor(() => !isSelectOpen(promptTemplateControl()) || null, 800, 50);
  }

  function templateDiagnostics(log) {
    const trigger = promptTemplateControl();
    const listbox = trigger ? selectListboxFor(trigger) : null;
    const options = listbox ? all("[role='option']", listbox).map((o) => `「${norm(o.textContent).slice(0, 30)}」${o.hasAttribute("data-disabled") ? "(비활성)" : ""}`) : [];
    const dialog = all("[role='dialog'],[role='alertdialog']").filter(visible).map((d) => norm(d.textContent).slice(0, 40));
    return [
      `트리거: ${trigger ? `현재값「${norm(trigger.textContent)}」 aria-expanded=${trigger.getAttribute("aria-expanded")} aria-controls=${trigger.getAttribute("aria-controls")}` : "없음"}`,
      `목록: ${listbox ? `${listbox.id || "(id 없음)"} · 항목 ${options.length}개 ${options.join(" ")}` : "없음"}`,
      dialog.length ? `열린 대화상자: ${dialog.join(" / ")}` : "",
      ...log,
    ].filter(Boolean).join("\n");
  }

  async function selectCustomPromptTemplate() {
    if (customTemplateSelected()) return customTemplateSelected();
    if (!promptTemplateControl()) throw new Error("프롬프트 템플릿 드롭다운을 찾지 못했습니다.");
    const log = [];

    const selectAttempts = [
      ["신뢰 클릭", async (opt) => trustedClickIfHittable(opt)],
      ["키보드 Enter", async (opt) => { opt.focus({ preventScroll: true }); dispatchKeyDown(opt, "Enter"); return ""; }],
      ["브라우저 Enter", async (opt) => { opt.focus({ preventScroll: true }); await trustedEnter(); return ""; }],
      ["element.click()", async (opt) => { HTMLElement.prototype.click.call(opt); return ""; }],
    ];

    for (const [name, run] of selectAttempts) {
      const listbox = await openTemplateSelect(log);
      if (!listbox) break;
      const option = templateOptionIn(listbox);
      if (!option) { log.push("목록은 열렸지만 ‘제작자 커스텀’ 항목이 없음"); break; }
      if (option.hasAttribute("data-disabled") || option.getAttribute("aria-disabled") === "true") {
        log.push("‘제작자 커스텀’ 항목이 비활성 상태(권한/인증 필요 가능성)");
        break;
      }
      const note = await run(option);
      const selected = await waitFor(customTemplateSelected, 1500, 60);
      log.push(`선택/${name}: ${selected ? "성공" : "반영 안 됨"}${note ? ` (${note})` : ""}`);
      if (selected) return selected;
    }

    // 최후 수단: Radix Select는 닫힌 상태에서도 트리거 타이핑으로 항목을 고른다(typeahead).
    await closeTemplateSelect();
    const trigger = promptTemplateControl();
    if (trigger) {
      trigger.focus({ preventScroll: true });
      for (const ch of "제작자") { dispatchKeyDown(trigger, ch, ""); await sleep(40); }
      const selected = await waitFor(customTemplateSelected, 1500, 60);
      log.push(`선택/타이핑: ${selected ? "성공" : "반영 안 됨"}`);
      if (selected) return selected;
    }

    const diag = templateDiagnostics(log);
    await closeTemplateSelect();
    throw new Error(`‘제작자 커스텀 프롬프트’를 선택하지 못했습니다.\n${diag}`);
  }

  function storyMainField() {
    const fields = all("textarea,[contenteditable='true']").filter(visible).filter((el) => !isChatPreviewElement(el));
    const byCustomLabel = nearestFieldForLabel("프롬프트", "textarea", document, 420);
    if (byCustomLabel) return byCustomLabel;
    const byLegacyLabel = nearestFieldForLabel("스토리 설정 및 정보", "textarea,[contenteditable='true']", document, 420);
    if (byLegacyLabel) return byLegacyLabel;
    const byPlaceholder = fields.find((el) => /자동 생성 기능|프롬프트를 참고|초안을 작성/.test(el.getAttribute("placeholder") || ""));
    if (byPlaceholder) return byPlaceholder;
    const byMaxLen = fields.find((el) => el instanceof HTMLTextAreaElement && Number(el.getAttribute("maxlength") || 0) >= 3000);
    if (byMaxLen) return byMaxLen;
    const label = exactText("프롬프트 템플릿")[0];
    if (!label) return fields[0] || null;
    const lr = label.getBoundingClientRect();
    return fields
      .filter((el) => el.getBoundingClientRect().top > lr.bottom)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] || null;
  }

  async function fillStoryMain(main, ui) {
    await openTopTab("스토리 설정", "프롬프트 템플릿");
    currentStage = "제작자 커스텀 프롬프트 선택";
    if (!exactText("프롬프트 템플릿")[0]) throw new Error("‘프롬프트 템플릿’ 항목을 찾지 못했습니다.");
    await selectCustomPromptTemplate();

    currentStage = "main 입력";
    const field = await waitFor(storyMainField, 5000, 100);
    await setExact(field, main, "스토리 설정 main");
    ui.log("스토리 설정: 제작자 커스텀 프롬프트 선택 · main 검증 완료", "ok");
  }


  // ---------------------------------------- 고급 설정: 플레이 가이드 · 추천 답변
  // 추천 답변 칸: textarea[maxlength=200][placeholder="추천 답변 N"], 옆에 내용 없는 삭제(−) 버튼, 아래에 ‘추천 답변 추가’.
  function recommendationFields() {
    const sel = "textarea,input:not([type='file']):not([type='hidden'])";
    const byPlaceholder = all(sel)
      .filter(visible)
      .filter((el) => !isChatPreviewElement(el))
      .filter((el) => /^추천 답변/.test(el.getAttribute("placeholder") || ""));
    if (byPlaceholder.length) return byPlaceholder;
    const label = exactText("추천 답변").find((el) => !isChatPreviewElement(el));
    if (!label) return [];
    const top = label.getBoundingClientRect().bottom;
    return all("textarea[maxlength='200'],input[maxlength='200']")
      .filter(visible)
      .filter((el) => !isChatPreviewElement(el))
      .filter((el) => el.getBoundingClientRect().top > top);
  }

  function recommendationAddButton() {
    return all("button").filter(visible).find((el) => norm(el.textContent) === "추천 답변 추가") || null;
  }

  function recommendationRemoveButton(field) {
    let node = field.parentElement;
    for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
      if (all("textarea,input:not([type='file']):not([type='hidden'])", node).length > 1) return null;
      const button = all("button", node).filter(visible).find((el) => !norm(el.textContent));
      if (button) return button;
    }
    return null;
  }

  async function ensureAdvancedOpen(label) {
    const open = () => !!(currentStartFields().playGuide || recommendationAddButton() || recommendationFields().length);
    if (open()) return;
    const advanced = findButtonText("고급 설정");
    if (!advanced) throw new Error(`${label}: ‘고급 설정’을 찾지 못했습니다.`);
    await click(advanced, 220);
    const ok = await waitFor(() => (open() ? true : null), 3000, 100);
    if (!ok) throw new Error(`${label}: ‘고급 설정’을 열었지만 플레이 가이드·추천 답변 칸이 보이지 않습니다.`);
  }

  async function fillRecommendations(list, label) {
    const wanted = (list || []).map((value) => String(value ?? "").trim()).filter(Boolean).slice(0, 3);
    if (!wanted.length) return 0;
    await ensureAdvancedOpen(label);
    let fields = recommendationFields();
    while (fields.length > wanted.length) {
      const before = fields.length;
      const remove = recommendationRemoveButton(fields[before - 1]);
      if (!remove) throw new Error(`${label}: 남는 추천 답변 칸의 삭제 버튼을 찾지 못했습니다.`);
      await click(remove, 200);
      fields = await waitFor(() => { const now = recommendationFields(); return now.length === before - 1 ? now : null; }, 3000, 100);
      if (!fields) throw new Error(`${label}: 추천 답변 칸 삭제가 화면에 반영되지 않았습니다.`);
    }
    while (fields.length < wanted.length) {
      const before = fields.length;
      const add = recommendationAddButton();
      if (!add) throw new Error(`${label}: ‘추천 답변 추가’ 버튼을 찾지 못했습니다. (현재 ${before}칸)`);
      await click(add, 220);
      fields = await waitFor(() => { const now = recommendationFields(); return now.length === before + 1 ? now : null; }, 3000, 100);
      if (!fields) throw new Error(`${label}: 추천 답변 ${before + 1}번째 칸 추가가 화면에 반영되지 않았습니다.`);
    }
    for (let k = 0; k < wanted.length; k++) {
      await setExact(recommendationFields()[k], wanted[k], `${label} 추천 답변 ${k + 1}`);
    }
    const final = recommendationFields().map(readValue);
    if (final.length !== wanted.length || final.some((value, k) => value !== wanted[k])) {
      throw new Error(`${label}: 추천 답변 최종 검증 실패`);
    }
    return wanted.length;
  }

  // start 없이 플레이가이드·추천답변 파일만 고른 경우: 이미 있는 시작 설정 탭에 그 두 가지만 넣습니다.
  async function fillStartExtras(guides, recs, ui) {
    await openTopTab("시작 설정", "프롤로그");
    const pills = startPills();
    if (!pills.length) throw new Error("시작 설정 탭 행을 찾지 못했습니다.");
    const names = pills.map((pill) => startPillLabel(pill));
    const guide = P.alignExtras(names, guides || []);
    const rec = P.alignExtras(names, recs || []);
    if (guide.byOrder || rec.byOrder) ui.log("시작 설정 이름과 파일의 제목이 달라, 파일에 적힌 순서대로 탭에 넣습니다.", "warn");
    const lost = [...guide.unmatched, ...rec.unmatched];
    if (lost.length) ui.log(`화면에 없는 시작 설정 이름이라 건너뜁니다: ${[...new Set(lost)].join(", ")}`, "warn");

    for (let i = 0; i < pills.length; i++) {
      const g = guide.aligned[i], r = rec.aligned[i];
      if (!g && !r) continue;
      const label = `시작 설정 ${i + 1}(${names[i]})`;
      currentStage = `${label} 플레이 가이드·추천 답변`;
      if (pills.length > 1 && activeStartPillIndex(startPills()) !== i) await openStartPill(i, ui, names[i]);
      if (pills.length > 1 && activeStartPillIndex(startPills()) !== i) throw new Error(`${label}: 대상 탭 활성 확인 실패`);
      const ready = await waitFor(() => (currentStartFields().prologue ? true : null), 5000, 100);
      if (!ready) throw new Error(`${label}: 입력칸을 찾지 못했습니다.`);
      if (g?.body) {
        await ensureAdvancedOpen(label);
        const field = await waitFor(() => currentStartFields().playGuide, 3000, 100);
        await setExact(field, g.body, `${label} 플레이 가이드`);
        ui.log(`${label}: 플레이 가이드 ${g.body.length}자 반영 확인`, "ok");
      }
      if (r?.items?.length) {
        const count = await fillRecommendations(r.items, label);
        ui.log(`${label}: 추천 답변 ${count}개 반영 확인`, "ok");
      }
    }
    currentStage = "플레이 가이드·추천 답변 입력 완료";
  }

  async function fillStart(items, ui) {
    await openTopTab("시작 설정", "프롤로그");
    await ensureThreeStartTabs();

    for (let i = 0; i < items.length; i++) {
      ui.log(`시작 설정 ${i + 1} TXT 인식: 프롤로그 ${items[i].prologue.length}자 · 시작 상황 ${items[i].situation.length}자`, "ok");
      currentStage = `시작 설정 ${i + 1}/3`;
      await openStartPill(i, ui, items[i].name);
      if (activeStartPillIndex(startPills()) !== i) throw new Error(`시작 설정 ${i + 1}: 대상 탭 활성 확인 실패`);
      const ready = await waitFor(() => {
        const f = currentStartFields();
        return f.prologue && f.name && f.situation ? f : null;
      }, 5000, 100);
      if (!ready) throw new Error(`시작 설정 ${i + 1}의 프롤로그·이름·시작 상황 입력칸을 찾지 못했습니다.`);

      // 사이트가 첫 본문 입력 시 시작 설정 이름을 시작 상황 첫 줄로 자동 생성하는 경우가 있어
      // 프롤로그/상황을 먼저 넣고, TXT 헤더에서 읽은 이름을 마지막에 다시 확정합니다.
      let fields = currentStartFields();
      await setExact(fields.prologue, items[i].prologue, `시작 설정 ${i + 1} 프롤로그`);
      ui.log(`시작 설정 ${i + 1}: 프롤로그 ${items[i].prologue.length}자 반영 확인`, "ok");
      fields = currentStartFields();
      await setExact(fields.situation, items[i].situation, `시작 설정 ${i + 1} 시작 상황`);
      ui.log(`시작 설정 ${i + 1}: 시작 상황 ${items[i].situation.length}자 반영 확인`, "ok");

      if (items[i].playGuide) {
        fields = currentStartFields();
        if (!fields.playGuide) {
          const advanced = findButtonText("고급 설정");
          if (!advanced) throw new Error(`시작 설정 ${i + 1}: 플레이 가이드가 있지만 ‘고급 설정’을 찾지 못했습니다.`);
          await click(advanced, 220);
          fields = await waitFor(() => {
            const f = currentStartFields();
            return f.playGuide ? f : null;
          }, 3000, 100);
        }
        await setExact(fields.playGuide, items[i].playGuide, `시작 설정 ${i + 1} 플레이 가이드`);
        ui.log(`시작 설정 ${i + 1}: 플레이 가이드 ${items[i].playGuide.length}자 반영 확인`, "ok");
      }

      if (items[i].recommendations?.length) {
        const count = await fillRecommendations(items[i].recommendations, `시작 설정 ${i + 1}`);
        ui.log(`시작 설정 ${i + 1}: 추천 답변 ${count}개 반영 확인`, "ok");
      }

      await sleep(420);
      fields = currentStartFields();
      await setExact(fields.name, items[i].name, `시작 설정 ${i + 1} 이름`);
      ui.log(`시작 설정 ${i + 1}: 이름 ‘${items[i].name}’ 최종 확정`, "ok");
      // React의 지연 자동제목 업데이트가 뒤늦게 덮어쓰는지 확인합니다.
      await sleep(650);
      fields = currentStartFields();
      if (readValue(fields.name) !== items[i].name || readValue(fields.prologue) !== items[i].prologue || readValue(fields.situation) !== items[i].situation) {
        throw new Error(`시작 설정 ${i + 1}: 세 필드 최종 검증 실패`);
      }
      if (items[i].playGuide && readValue(fields.playGuide) !== items[i].playGuide) {
        throw new Error(`시작 설정 ${i + 1}: 플레이 가이드 최종 검증 실패`);
      }
      ui.log(`시작 설정 ${i + 1}/3: ${items[i].name} 입력 완료${items[i].playGuide ? " · 플레이 가이드 포함" : ""}`, "ok");
    }

    currentStage = "시작 설정 입력 완료";
    ui.log("시작 설정: 각 탭 입력 직후 TXT 값 검증 완료 (추가 재전환 생략)", "ok");
    return items.map((item) => item.name);
  }

  function cardRootsByLabels(labelNames) {
    const firstLabels = exactText(labelNames[0]);
    const roots = [];
    for (const label of firstLabels) {
      let node = label.parentElement;
      for (let depth = 0; node && depth < 12; depth++, node = node.parentElement) {
        if (!visible(node)) continue;
        const r = node.getBoundingClientRect();
        if (r.width < 650 || r.height < 220) continue;
        const ok = labelNames.every((name) => exactText(name, node).length === 1);
        if (!ok) continue;
        roots.push(node);
        break;
      }
    }
    return [...new Set(roots)]
      .filter((root) => !roots.some((other) => other !== root && root.contains(other)))
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  }

  function bottomExpandedCard(labelNames) {
    const roots = cardRootsByLabels(labelNames);
    return roots.length ? roots[roots.length - 1] : null;
  }

  function svgPathData(button) {
    return all("path", button).map((path) => String(path.getAttribute("d") || "")).join(" ");
  }

  function isPencilButton(button) {
    const label = `${button?.getAttribute?.("aria-label") || ""} ${button?.title || ""}`;
    if (/수정|편집|edit|rename/i.test(label)) return true;
    const data = svgPathData(button);
    return data.includes("M16.05 2.01") && data.includes("3.92 14.14");
  }

  function isTrashButton(button) {
    const label = `${button?.getAttribute?.("aria-label") || ""} ${button?.title || ""}`;
    if (/삭제|휴지통|delete|trash/i.test(label)) return true;
    const data = svgPathData(button);
    return data.includes("15.44 4.34") || data.includes("M2.6 5.43");
  }

  function titleHeaderRow(card, firstLabelName) {
    const label = exactText(firstLabelName, card)[0];
    if (!label) return null;
    const labelTop = label.getBoundingClientRect().top;

    // 실제 카드 DOM: 제목 span + 오른쪽 연필/휴지통/접기 버튼 3개가 같은 flex 행에 있습니다.
    const rows = all("div", card)
      .filter(visible)
      .filter((row) => {
        const r = row.getBoundingClientRect();
        if (r.bottom >= labelTop + 12 || r.height > 90 || r.width < 240) return false;
        const directButtons = [...row.children].filter((child) => child instanceof HTMLButtonElement && visible(child));
        const nestedButtons = all(":scope > div > button, :scope > button", row).filter(visible);
        const buttons = [...new Set([...directButtons, ...nestedButtons])];
        return buttons.some(isPencilButton) && buttons.some(isTrashButton);
      })
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return Math.abs(labelTop - ar.bottom) - Math.abs(labelTop - br.bottom) || ar.height - br.height;
      });
    return rows[0] || null;
  }

  function headerButtons(card, firstLabelName) {
    const row = titleHeaderRow(card, firstLabelName);
    if (row) {
      return all("button", row)
        .filter(visible)
        .filter((button) => button.querySelector("svg"))
        .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    }

    const label = exactText(firstLabelName, card)[0];
    if (!label) return [];
    const topLimit = label.getBoundingClientRect().top;
    const cr = card.getBoundingClientRect();
    return all("button", card)
      .filter(visible)
      .filter((button) => button.querySelector("svg"))
      .filter((button) => {
        const r = button.getBoundingClientRect();
        return r.bottom < topLimit + 10 && r.right > cr.right - 320 && r.width <= 58 && r.height <= 58;
      })
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  }

  function titleInputForCard(card, firstLabelName) {
    const label = exactText(firstLabelName, card)[0];
    const labelTop = label?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY;
    return all("input:not([type='file']):not([type='hidden'])", card)
      .filter(visible)
      .filter((input) => {
        const r = input.getBoundingClientRect();
        return r.top < labelTop && r.height >= 28;
      })
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return Math.abs(labelTop - ar.bottom) - Math.abs(labelTop - br.bottom) || br.width - ar.width;
      })[0] || null;
  }

  function titleActionGroup(card, firstLabelName) {
    const label = exactText(firstLabelName, card)[0];
    if (!label) return null;
    const labelTop = label.getBoundingClientRect().top;
    return all("div", card)
      .filter(visible)
      .map((group) => ({
        group,
        buttons: [...group.children].filter((child) => child instanceof HTMLButtonElement && visible(child)),
      }))
      .filter(({ group, buttons }) => {
        if (buttons.length !== 3) return false;
        const r = group.getBoundingClientRect();
        if (r.bottom >= labelTop + 12 || r.height > 72) return false;
        return isPencilButton(buttons[0]) && isTrashButton(buttons[1]) && !isTrashButton(buttons[0]);
      })
      .sort((a, b) => {
        const ar = a.group.getBoundingClientRect();
        const br = b.group.getBoundingClientRect();
        return Math.abs(labelTop - ar.bottom) - Math.abs(labelTop - br.bottom);
      })[0] || null;
  }

  function titleCardLabelNames(firstLabelName) {
    return firstLabelName === "상황"
      ? ["상황", "이미지 적용 대상", "이미지 힌트"]
      : ["정보", "키워드", "키워드북 적용 대상"];
  }

  function expandedCardForTitle(firstLabelName) {
    if (firstLabelName === "상황") {
      // 상황/적용대상 입력칸만 감싸는 내부 폼은 제목 헤더를 포함하지 않습니다.
      // 이미지 변경·코드 복사·제목 아이콘까지 들어 있는 실제 미디어 카드 전체를 사용합니다.
      const cards = mediaCardRootsAny().filter((card) =>
        exactText("상황", card).length && exactText("이미지 적용 대상", card).length
      );
      return cards.length ? cards[cards.length - 1] : null;
    }
    return bottomExpandedCard(titleCardLabelNames(firstLabelName));
  }

  async function waitForStableTitleEditor(firstLabelName, timeout = 30000) {
    let lastEdit = null;
    let stableSince = 0;

    return await waitFor(() => {
      const freshCard = expandedCardForTitle(firstLabelName);
      if (!freshCard || !freshCard.isConnected) {
        lastEdit = null;
        stableSince = 0;
        return null;
      }

      let action;
      let edit;
      if (firstLabelName === "상황") {
        const buttons = mediaHeaderIconButtons(freshCard);
        edit = buttons.find(isPencilButton) || null;
        action = { group: edit?.parentElement || null, buttons };
      } else {
        action = titleActionGroup(freshCard, firstLabelName);
        edit = action?.buttons?.[0] || null;
      }

      if (!(edit instanceof HTMLButtonElement) || !edit.isConnected || edit.disabled || !visible(edit)) {
        lastEdit = null;
        stableSince = 0;
        return null;
      }

      // 같은 실제 버튼이 짧게라도 유지되는지만 확인합니다. 이전 700ms 조건은
      // 카드 헤더가 주기적으로 재렌더링되는 화면에서 영원히 충족되지 않을 수 있었습니다.
      if (edit !== lastEdit) {
        lastEdit = edit;
        stableSince = Date.now();
        return null;
      }
      if (Date.now() - stableSince < 250) return null;

      return { card: freshCard, action, edit };
    }, timeout, 80);
  }

  async function editCardTitle(card, title, firstLabelName) {
    let edit;
    if (firstLabelName === "상황") {
      edit = card?.__crackTxtExactMediaTitleEditButton || null;
      if (!(edit instanceof HTMLButtonElement) || !edit.isConnected) {
        const index = card?.__crackTxtExpectedMediaIndex;
        const header = fixedDelayMediaTitleHeader(index);
        edit = titleEditButtonFromExactHeader(header);
        const freshCard = mediaCardFromTitleHeader(header);
        if (freshCard) card = freshCard;
      }
      if (!(edit instanceof HTMLButtonElement) || !edit.isConnected) {
        throw new Error(`${title}: 4초 대기 후 확정한 제목 연필 버튼이 사라졌습니다.`);
      }
    } else {
      const ready = await waitForStableTitleEditor(firstLabelName, 15000);
      if (!ready) {
        throw new Error(`${title}: 카드 내용은 열렸지만 제목 연필 버튼이 나타나지 않았습니다.`);
      }
      card = ready.card;
      edit = ready.edit;
    }

    // 미디어는 업로드 후 4초 대기 뒤 정확한 제목 행의 첫 번째 버튼만 직접 클릭합니다.
    let clicked = await directMainButtonClick(edit);
    if (!clicked) {
      try {
        edit.focus({ preventScroll: true });
        HTMLButtonElement.prototype.click.call(edit);
        clicked = true;
      } catch (_) {}
    }
    if (!clicked) throw new Error(`${title}: 제목 연필 버튼을 직접 클릭하지 못했습니다.`);

    let titleInput = await waitFor(() => titleInputForCard(card, firstLabelName), 2500, 70);
    if (!titleInput) throw new Error(`${title}: 제목 연필을 눌렀지만 제목 입력칸이 열리지 않았습니다.`);

    await setExact(titleInput, title, `${title} 제목`);
    titleInput.focus({ preventScroll: true });

    // 이 사이트의 제목 편집은 체크 버튼이 아니라 Enter로 확정됩니다.
    try {
      await trustedEnter();
    } catch (_) {
      for (const type of ["keydown", "keypress", "keyup"]) {
        titleInput.dispatchEvent(new KeyboardEvent(type, {
          key: "Enter", code: "Enter", keyCode: 13, which: 13,
          bubbles: true, cancelable: true,
        }));
      }
    }

    const findSavedCard = () => {
      if (firstLabelName === "상황") {
        // 미디어 제목은 내부 입력 폼이 아니라 실제 미디어 카드 헤더에 표시됩니다.
        // 이전 버전은 내부 폼만 검사해서 화면에 제목이 저장됐어도 실패로 판정했습니다.
        const wanted = norm(title);
        const connectedCard = card?.isConnected && norm(card.textContent).includes(wanted) ? card : null;
        if (connectedCard) return connectedCard;
        return mediaCardRootsAny().find((candidate) => norm(candidate.textContent).includes(wanted)) || null;
      }
      const labelNames = titleCardLabelNames(firstLabelName);
      return cardRootsByLabels(labelNames).find((candidate) => norm(candidate.textContent).includes(norm(title))) || null;
    };

    let saved = await waitFor(findSavedCard, 5000, 100);

    // CDP Enter가 페이지 핸들러에 전달되지 않는 경우 MAIN DOM 키 이벤트로 한 번 더 확정합니다.
    if (!saved) {
      titleInput = titleInputForCard(card, firstLabelName) || titleInput;
      try { titleInput.focus({ preventScroll: true }); } catch (_) {}
      for (const type of ["keydown", "keypress", "keyup"]) {
        titleInput.dispatchEvent(new KeyboardEvent(type, {
          key: "Enter", code: "Enter", keyCode: 13, which: 13,
          bubbles: true, cancelable: true,
        }));
      }
      saved = await waitFor(findSavedCard, 3000, 100);
    }

    if (!saved) throw new Error(`${title}: 제목을 입력하고 Enter를 눌렀지만 카드 제목이 저장되지 않았습니다.`);
    return saved;
  }

  function keywordControlAfterLabel(labelName, card, nextLabelName) {
    if (!card) return null;
    const label = exactText(labelName, card)[0];
    if (!label) return null;

    let section = label.parentElement;
    for (let depth = 0; section && section !== card && depth < 8; depth++, section = section.parentElement) {
      if (nextLabelName && exactText(nextLabelName, section).length) continue;
      const controls = all("input:not([type='file']):not([type='hidden']),button,[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='menu']", section)
        .filter((el) => !el.closest("#crack-txt-autofill-overlay-v20"));
      if (controls.length) return section;
    }

    const nextLabel = nextLabelName ? exactText(nextLabelName, card)[0] : null;
    const following = all("input:not([type='file']):not([type='hidden']),button,[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='menu']", card)
      .filter((el) => label.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
      .filter((el) => !nextLabel || (el.compareDocumentPosition(nextLabel) & Node.DOCUMENT_POSITION_FOLLOWING));
    const first = following[0] || null;
    if (!first) return null;
    let wrapper = first.parentElement;
    while (wrapper && wrapper.parentElement !== card && !exactText(labelName, wrapper).length) wrapper = wrapper.parentElement;
    return wrapper || first;
  }

  function smallChipRemoveButtons(control) {
    const buttons = all("button,[role='button']", control)
      .filter((button) => button.isConnected)
      .filter((button) => !button.matches("[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='menu']"))
      .filter((button) => !button.closest("[role='option'],[role='menuitem']"));
    const named = buttons.filter((button) => /삭제|지우기|제거|remove|clear|close/i.test(`${button.getAttribute("aria-label") || ""} ${button.title || ""}`));
    if (named.length) return named;
    return buttons.filter((button) => {
      if (!button.querySelector("svg")) return false;
      if (norm(button.textContent)) return false;
      if (isPencilButton(button) || isTrashButton(button)) return false;
      if (button.hasAttribute("aria-expanded")) return false;
      // 태그 삭제 X는 보통 자기 칩 텍스트와 같은 부모에 있고, 입력 input과 같은 부모에는 없다.
      return !button.parentElement?.querySelector?.("input");
    });
  }

  async function clearChips(getControl, max = 8) {
    for (let i = 0; i < max; i++) {
      const control = getControl();
      if (!control) throw new Error("선택 상자가 사라졌습니다.");
      const button = smallChipRemoveButtons(control)[0];
      if (!button) break;
      if (button instanceof HTMLButtonElement) await directClickButton(button, "기존 키워드 삭제");
      else {
        try { HTMLElement.prototype.click.call(button); } catch (_) { await click(button, 80); }
      }
      await sleep(100);
    }
  }

  function visibleOptionByText(name, control) {
    const candidates = [...new Set(exactText(name).map(clickable))]
      .filter(visible)
      .filter((el) => !control?.contains?.(el))
      .filter((el) => {
        if (el.matches("[role='option'],[role='menuitem'],[data-radix-collection-item]")) return true;
        return Boolean(el.closest("[role='listbox'],[role='menu'],[data-radix-popper-content-wrapper]"));
      });
    return candidates[0] || null;
  }

  function selectionOpenTarget(control) {
    if (!control) return null;
    if (control instanceof HTMLButtonElement || control.matches?.("[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='menu']")) {
      return control;
    }
    const semantic = all("[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='menu']", control)
      .filter((el) => el.isConnected && !el.disabled);
    if (semantic[0]) return semantic[0];

    const removeSet = new Set(smallChipRemoveButtons(control));
    const buttons = all("button", control)
      .filter((el) => el.isConnected && !el.disabled && !removeSet.has(el));
    if (buttons.length) return buttons[buttons.length - 1];
    return control.closest?.("button,[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='menu']") || control;
  }

  async function openSelectionDropdown(control, itemLabel) {
    const target = selectionOpenTarget(control);
    if (!target) throw new Error(`${itemLabel}: 적용 대상 드롭다운 버튼을 찾지 못했습니다.`);
    let opened = false;
    if (target instanceof HTMLButtonElement) opened = await directMainButtonClick(target);
    if (!opened && target instanceof HTMLElement) {
      try {
        target.focus?.({ preventScroll: true });
        HTMLElement.prototype.click.call(target);
        opened = true;
      } catch (_) {}
    }
    if (!opened) await click(target, 120);
  }

  async function selectAllTargets(cardGetter, labelName, nextLabelName, names, itemLabel, controlResolver = controlAfterLabel) {
    const getControl = () => {
      const card = cardGetter();
      return card ? controlResolver(labelName, card, nextLabelName) : null;
    };
    let control = getControl();
    if (!control) throw new Error(`${itemLabel}: ${labelName} 선택 상자를 찾지 못했습니다.`);

    let missing = names.filter((name) => !norm(control.textContent).includes(name));
    if (!missing.length) return;

    for (const name of missing) {
      control = getControl();
      if (!control) throw new Error(`${itemLabel}: ${labelName} 선택 상자가 사라졌습니다.`);
      if (norm(control.textContent).includes(name)) continue;

      await openSelectionDropdown(control, itemLabel);
      const option = await waitFor(() => visibleOptionByText(name, getControl()), 2500, 80);
      if (!option) throw new Error(`${itemLabel}: 적용 대상 ‘${name}’ 옵션을 찾지 못했습니다.`);

      let selected = false;
      if (option instanceof HTMLButtonElement) selected = await directMainButtonClick(option);
      if (!selected && option instanceof HTMLElement) {
        try { HTMLElement.prototype.click.call(option); selected = true; } catch (_) {}
      }
      if (!selected) await click(option, 130);

      const added = await waitFor(() => {
        const c = getControl();
        return c && norm(c.textContent).includes(name) ? true : null;
      }, 2500, 80);
      if (!added) throw new Error(`${itemLabel}: 적용 대상 ‘${name}’ 선택이 반영되지 않았습니다.`);
    }

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    control = getControl();
    if (!control || !names.every((name) => norm(control.textContent).includes(name))) {
      throw new Error(`${itemLabel}: 적용 대상 3개 최종 검증 실패`);
    }
  }

  async function replaceKeywordChips(cardGetter, tags, itemLabel) {
    const getControl = () => {
      const card = cardGetter();
      return card ? keywordControlAfterLabel("키워드", card, "키워드북 적용 대상") : null;
    };
    await clearChips(getControl, 10);
    for (const tag of tags) {
      let control = getControl();
      if (!control) throw new Error(`${itemLabel}: 키워드 입력 상자를 찾지 못했습니다.`);
      let input = all("input:not([type='file']):not([type='hidden'])", control).find((field) => field.isConnected && !field.disabled);
      if (!input) {
        try {
          control.focus?.({ preventScroll: true });
          HTMLElement.prototype.click.call(control);
        } catch (_) {}
        input = all("input:not([type='file']):not([type='hidden'])", getControl()).find((field) => field.isConnected && !field.disabled) ||
          (document.activeElement instanceof HTMLInputElement ? document.activeElement : null);
      }
      if (!input) throw new Error(`${itemLabel}: 키워드 입력용 input을 찾지 못했습니다.`);
      input.focus({ preventScroll: true });
      nativeSetValue(input, tag);
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
      await sleep(140);
      const added = await waitFor(() => {
        const c = getControl();
        return c && norm(c.textContent).includes(tag) ? true : null;
      }, 2000, 80);
      if (!added) throw new Error(`${itemLabel}: 키워드 ‘${tag}’ 입력이 반영되지 않았습니다.`);
    }
    const control = getControl();
    if (!control || !tags.every((tag) => norm(control.textContent).includes(tag))) {
      throw new Error(`${itemLabel}: 키워드 최종 검증 실패`);
    }
  }

  function injectBridge() {
    if (document.documentElement.dataset.crackTxtBridgeVersion === "31" || document.documentElement.dataset.crackTxtBridgeInjected === "31") return;
    const script = document.createElement("script");
    script.src = chrome.runtime.getURL("autofill/page-bridge.js");
    script.onload = () => script.remove();
    (document.head || document.documentElement).appendChild(script);
    document.documentElement.dataset.crackTxtBridgeInjected = "31";
  }

  function dataUrlToFile(spec) {
    const [meta, data] = spec.dataUrl.split(",");
    const mime = spec.type || meta.match(/data:([^;]+)/)?.[1] || "image/png";
    const bytes = atob(data);
    const array = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) array[i] = bytes.charCodeAt(i);
    return new File([array], spec.name, { type: mime, lastModified: Date.now() });
  }

  function assignFile(input, imageSpec) {
    const file = dataUrlToFile(imageSpec);
    const transfer = new DataTransfer();
    transfer.items.add(file);
    try {
      input.files = transfer.files;
    } catch (_) {
      Object.defineProperty(input, "files", { value: transfer.files, configurable: true });
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }


  function armFileCapture() {
    return new Promise((resolve) => {
      const requestId = `file-arm-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const timer = setTimeout(() => {
        window.removeEventListener("message", onMessage);
        resolve(false);
      }, 1800);
      function onMessage(event) {
        if (event.source !== window || event.data?.type !== "CRACK_TXT_FILE_CAPTURE_ARMED_V2" || event.data?.requestId !== requestId) return;
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        resolve(true);
      }
      window.addEventListener("message", onMessage);
      window.postMessage({ type: "CRACK_TXT_ARM_FILE_CAPTURE_V2", requestId }, "*");
    });
  }

  function modalRoot() {
    const title = exactText("이미지 업로드")[0];
    if (!title) return null;
    return title.closest("[role='dialog']") || (() => {
      let node = title.parentElement;
      for (let i = 0; node && i < 8; i++, node = node.parentElement) {
        const style = getComputedStyle(node);
        const r = node.getBoundingClientRect();
        if ((style.position === "fixed" || style.position === "absolute") && r.width > 400 && r.height > 220) return node;
      }
      return title.parentElement;
    })();
  }

  function dialogButtonByText(dialog, label) {
    if (!dialog) return null;
    const wanted = norm(label);
    const buttons = all("button[type='button'],button", dialog).filter(visible);
    return buttons.find((button) => norm(button.innerText || button.textContent).includes(wanted)) || null;
  }

  async function pickDeviceFileInput(modal) {
    const before = new Set(all("input[type='file']").map((el) => el));
    for (const stale of before) delete stale.dataset.crackTxtCapturedFileInput;

    const armed = await armFileCapture();
    if (!armed) throw new Error("이미지 파일 입력 포착 준비에 실패했습니다.");

    const device = dialogButtonByText(modal, "기기에서 가져오기") || findButtonText("기기에서 가져오기", modal) || findButtonText("기기에서 가져오기");
    if (!device) throw new Error("이미지 업로드 창에서 ‘기기에서 가져오기’를 찾지 못했습니다.");

    device.scrollIntoView({ block: "center", inline: "center" });
    await sleep(40);
    try { device.focus({ preventScroll: true }); } catch (_) {}
    try { HTMLButtonElement.prototype.click.call(device); } catch (_) {}
    await sleep(120);

    let input = await waitFor(() => all("input[type='file']").find((el) => el.dataset.crackTxtCapturedFileInput === "1") || null, 1200, 60);
    if (input) return input;

    await click(device, 120);
    input = await waitFor(() => all("input[type='file']").find((el) => el.dataset.crackTxtCapturedFileInput === "1") || null, 1600, 60);
    if (input) return input;

    return await waitFor(() => {
      const captured = all("input[type='file']").find((el) => el.dataset.crackTxtCapturedFileInput === "1");
      if (captured) return captured;
      const fresh = all("input[type='file']").find((el) => !before.has(el));
      if (fresh) return fresh;
      const any = all("input[type='file']").find((el) => {
        const accept = String(el.getAttribute("accept") || "").toLowerCase();
        return !el.disabled && (accept.includes("image") || !accept);
      });
      return any || null;
    }, 2000, 60);
  }

  function fixedDelayMediaTitleHeader(expectedCount) {
    const wanted = String(expectedCount);
    const rows = all("div.flex.flex-row.items-center.w-full").filter(visible);
    return rows.find((row) => {
      const directTitle = [...row.children].find((child) =>
        child instanceof HTMLSpanElement && norm(child.textContent) === wanted
      );
      if (!directTitle) return false;
      const actionGroup = [...row.children].find((child) => {
        if (!(child instanceof HTMLDivElement)) return false;
        const buttons = [...child.children].filter((item) => item instanceof HTMLButtonElement && visible(item));
        return buttons.length === 3 && isPencilButton(buttons[0]) && isTrashButton(buttons[1]);
      });
      return Boolean(actionGroup);
    }) || null;
  }

  function mediaCardFromTitleHeader(row) {
    let node = row;
    for (let depth = 0; node && depth < 14; depth++, node = node.parentElement) {
      if (!(node instanceof HTMLElement) || !visible(node)) continue;
      if (!exactText("이미지 변경", node).length) continue;
      if (!exactText("코드 복사", node).length) continue;
      if (!exactText("상황", node).length) continue;
      return node;
    }
    return null;
  }

  function titleEditButtonFromExactHeader(row) {
    if (!row) return null;
    for (const child of [...row.children]) {
      if (!(child instanceof HTMLDivElement)) continue;
      const buttons = [...child.children].filter((item) => item instanceof HTMLButtonElement && visible(item));
      if (buttons.length === 3 && isPencilButton(buttons[0]) && isTrashButton(buttons[1])) return buttons[0];
    }
    return null;
  }

  async function uploadOneImage(imageSpec, expectedCount) {
    const add = findButtonText("상황 이미지 추가");
    if (!add) throw new Error("‘상황 이미지 추가’ 버튼을 찾지 못했습니다.");
    await click(add, 180);
    let modal = await waitFor(modalRoot, 3500, 80);
    if (!modal) throw new Error("‘이미지 업로드’ 창이 열리지 않았습니다.");

    const input = await pickDeviceFileInput(modal);
    if (!input) throw new Error("‘기기에서 가져오기’를 눌렀지만 실제 이미지 파일 입력칸을 포착하지 못했습니다.");

    assignFile(input, imageSpec);

    const countUpdated = await waitFor(() => readTotalCount() === expectedCount ? true : null, 20000, 150);
    if (!countUpdated) throw new Error(`이미지를 넣었지만 미디어 전체 개수가 ${expectedCount}으로 바뀌지 않았습니다.`);

    let closed = await waitFor(() => !modalRoot() ? true : null, 4500, 100);
    if (!closed) {
      modal = modalRoot();
      const cancel = modal && findButtonText("취소", modal);
      if (!cancel) throw new Error("이미지는 추가됐지만 업로드 창이 닫히지 않았고 ‘취소’ 버튼도 찾지 못했습니다.");
      await click(cancel, 180);
      closed = await waitFor(() => !modalRoot() ? true : null, 3000, 100);
      if (!closed) throw new Error("이미지 업로드 창을 닫지 못했습니다.");
      if (readTotalCount() !== expectedCount) throw new Error("업로드 창을 닫는 과정에서 방금 추가한 미디어가 사라졌습니다.");
    }

    // 사이트가 업로드 개수와 입력칸을 먼저 표시한 뒤 카드 헤더를 완성합니다.
    // 사용자 환경에서 확인된 시간에 맞춰 각 이미지마다 4초만 기다린 뒤 정확한 제목 행을 찾습니다.
    currentStage = `미디어 ${expectedCount} 업로드 완료 · 4초 고정 대기`;
    await sleep(4000);
    assertRunning();

    const header = fixedDelayMediaTitleHeader(expectedCount);
    if (!header) {
      throw new Error(`미디어 ${expectedCount}: 업로드 후 4초를 기다렸지만 제목 ${expectedCount} 행을 찾지 못했습니다.`);
    }
    const edit = titleEditButtonFromExactHeader(header);
    if (!edit) {
      throw new Error(`미디어 ${expectedCount}: 제목 행은 찾았지만 첫 번째 연필 버튼을 찾지 못했습니다.`);
    }
    const card = mediaCardFromTitleHeader(header);
    if (!card) {
      throw new Error(`미디어 ${expectedCount}: 제목 행이 들어 있는 실제 미디어 카드 전체를 찾지 못했습니다.`);
    }
    card.__crackTxtExactMediaTitleEditButton = edit;
    card.__crackTxtExpectedMediaIndex = expectedCount;
    return card;
  }

  async function collapseCurrentCard(card, firstLabelName) {
    const buttons = headerButtons(card, firstLabelName);
    const toggle = buttons[buttons.length - 1];
    if (!toggle) return;
    await click(toggle, 130);
  }

  function mediaCardRootsAny() {
    const roots = [];
    const imageButtons = exactText("이미지 변경").map(clickable).filter(visible);
    for (const imageButton of imageButtons) {
      let node = imageButton.parentElement;
      for (let depth = 0; node && depth < 12; depth++, node = node.parentElement) {
        if (!visible(node)) continue;
        const r = node.getBoundingClientRect();
        if (r.width < 650 || r.height < 80) continue;
        if (!exactText("코드 복사", node).length) continue;
        const icons = all("button", node).filter(visible).filter((button) => button.querySelector("svg"));
        if (icons.length < 3) continue;
        roots.push(node);
        break;
      }
    }
    return [...new Set(roots)]
      .filter((root) => !roots.some((other) => other !== root && root.contains(other)))
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  }

  function mediaHeaderIconButtons(card) {
    const cr = card.getBoundingClientRect();
    return all("button", card)
      .filter(visible)
      .filter((button) => button.querySelector("svg"))
      .filter((button) => {
        const r = button.getBoundingClientRect();
        return r.top < cr.top + 105 && r.right > cr.right - 280 && r.width <= 62 && r.height <= 62;
      })
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  }

  function mediaDeleteButton(card) {
    const buttons = mediaHeaderIconButtons(card);
    const named = buttons.find((button) => /삭제|delete|trash/i.test(`${button.getAttribute("aria-label") || ""} ${button.title || ""}`));
    if (named) return named;
    const trashPath = buttons.find((button) => {
      const d = all("path", button).map((path) => path.getAttribute("d") || "").join(" ");
      return /15\.44|2\.6 5\.43|20\.93|trash/i.test(d);
    });
    if (trashPath) return trashPath;
    return buttons.length >= 3 ? buttons[buttons.length - 2] : null;
  }

  async function confirmDeleteIfNeeded() {
    const confirm = await waitFor(() => {
      const dialogs = all("[role='dialog'],[role='alertdialog']").filter(visible);
      const scopes = dialogs.length ? dialogs : [document];
      for (const scope of scopes) {
        const candidates = all("button", scope).filter(visible).filter((button) => {
          const text = norm(button.textContent);
          return text === "삭제" || text === "확인" || text === "삭제하기";
        });
        if (candidates.length) return candidates[candidates.length - 1];
      }
      return null;
    }, 1400, 80);
    if (!confirm) return false;
    const direct = await directMainButtonClick(confirm);
    if (!direct) await click(confirm, 180);
    else await sleep(180);
    return true;
  }

  async function deleteButtonDirectly(button, label) {
    if (!(button instanceof HTMLButtonElement)) throw new Error(`${label}: 삭제 버튼 노드가 올바르지 않습니다.`);
    try { button.scrollIntoView({ block: "center", inline: "nearest" }); } catch (_) {}
    await sleep(80);
    const direct = await directMainButtonClick(button);
    if (!direct) {
      // MAIN-world 직접 클릭이 실패할 때만 마지막 수단으로 좌표 클릭을 사용합니다.
      await click(button, 160);
    } else {
      await sleep(160);
    }
  }

  async function clearExistingMedia(ui) {
    let count = readTotalCount();
    if (count == null) throw new Error("미디어 전체 개수를 읽지 못했습니다.");
    if (count === 0) return;
    ui.log(`기존 미디어 ${count}개 발견: 전부 삭제한 뒤 TXT 항목 수만큼 새로 생성합니다.`, "warn");

    while (count > 0) {
      currentStage = `기존 미디어 삭제 · ${count}개 남음`;
      const card = await waitFor(() => {
        const cards = mediaCardRootsAny();
        return cards.length ? cards[cards.length - 1] : null;
      }, 5000, 100);
      if (!card) throw new Error(`기존 미디어가 ${count}개 남았지만 카드 영역을 찾지 못했습니다.`);

      const remove = mediaDeleteButton(card);
      if (!remove) throw new Error(`기존 미디어가 ${count}개 남았지만 휴지통 버튼을 찾지 못했습니다.`);
      await deleteButtonDirectly(remove, `기존 미디어 ${count}`);
      await confirmDeleteIfNeeded();

      const changed = await waitFor(() => {
        const next = readTotalCount();
        return next === count - 1 ? { count: next } : null;
      }, 7000, 120);
      if (!changed) throw new Error(`미디어 삭제를 눌렀지만 전체 개수가 ${count - 1}개로 줄지 않았습니다.`);
      count = changed.count;
      await sleep(280);
      if (count % 5 === 0 || count < 3) ui.log(`기존 미디어 삭제 진행: ${count}개 남음`, "ok");
    }
    ui.log("기존 미디어 삭제 완료 · 새 미디어 생성을 시작합니다.", "ok");
  }

  async function fillMedia(items, startNames, imageSpec, ui) {
    await openTopTab("미디어", "상황 이미지");
    await clearExistingMedia(ui);
    const count = readTotalCount();
    if (count !== 0) throw new Error(`기존 미디어 삭제 후 전체 개수가 0이 아닙니다: ${count}`);

    for (let i = 0; i < items.length; i++) {
      currentStage = `미디어 ${i + 1}/${items.length} 이미지 추가`;
      let card = await uploadOneImage(imageSpec, i + 1);
      currentStage = `미디어 ${i + 1}/${items.length} 내용 입력`;
      card = await editCardTitle(card, items[i].title, "상황");
      let field = nearestFieldForLabel("상황", "textarea,[contenteditable='true']", card, 260);
      if (!field) {
        const formCard = bottomExpandedCard(["상황", "이미지 적용 대상", "이미지 힌트"]);
        field = formCard && nearestFieldForLabel("상황", "textarea,[contenteditable='true']", formCard, 260);
      }
      await setExact(field, items[i].body, `미디어 ${i + 1} 상황`);
      const getCard = () => bottomExpandedCard(["상황", "이미지 적용 대상", "이미지 힌트"]);
      await selectAllTargets(getCard, "이미지 적용 대상", "이미지 힌트", startNames, `미디어 ${i + 1}`);
      const formCard = getCard();
      field = nearestFieldForLabel("상황", "textarea,[contenteditable='true']", formCard || card, 260);
      const titleCard = mediaCardRootsAny().find((candidate) => norm(candidate.textContent).includes(norm(items[i].title))) || (card?.isConnected ? card : null);
      if (!field || readValue(field) !== items[i].body || !titleCard || !norm(titleCard.textContent).includes(norm(items[i].title))) {
        throw new Error(`미디어 ${i + 1}: 제목·상황 최종 검증 실패`);
      }
      await collapseCurrentCard(titleCard, "상황");
      if ((i + 1) % 5 === 0 || i === items.length - 1) ui.log(`미디어 ${i + 1}/${items.length}: 이미지·제목·상황 검증 완료${startNames.length ? " · 적용 대상 검증" : " · 기존 기본 적용 대상 유지"}`, "ok");
    }
  }

  function keywordHandleNodes(root = document) {
    return all([
      ".dnd-item-handle",
      "[aria-roledescription='sortable']",
      "[data-rbd-drag-handle-draggable-id]",
      "[data-rfd-drag-handle-draggable-id]",
    ].join(","), root);
  }

  function renderedWithoutViewport(el) {
    if (!(el instanceof HTMLElement) || !el.isConnected) return false;
    const style = getComputedStyle(el);
    return style.display !== "none"
      && style.visibility !== "hidden"
      && Number(style.opacity || 1) > 0;
  }

  function keywordTitleFromRow(row, handle = null) {
    if (!(row instanceof HTMLElement)) return "";

    // 편집 중에는 p가 input/contenteditable로 교체됩니다. 화면 좌표가 아니라
    // 실제 헤더 행 안의 단일행 편집기 값을 먼저 읽습니다.
    const editor = all("input:not([type='file']):not([type='hidden']),[contenteditable='true']", row)
      .find((field) => {
        if (!(field instanceof HTMLElement) || !field.isConnected) return false;
        if (field.closest("button,[role='button']")) return false;
        if (field === handle || field.matches(".dnd-item-handle,[aria-roledescription='sortable'],.tiptap,.ProseMirror")) return false;
        if (field.getAttribute("aria-hidden") === "true") return false;
        return true;
      });
    if (editor) return norm(readValue(editor));

    const titleLeaf = all("p,span", row).find((node) => {
      if (!node.isConnected || node.closest("button,[role='button']")) return false;
      if (handle && (node === handle || handle.contains(node))) return false;
      const text = norm(node.textContent);
      return Boolean(text) && !/^(삭제|수정|편집|접기|펼치기)$/.test(text);
    });
    return norm(titleLeaf?.textContent || row.textContent)
      .replace(/To pick up a draggable item[\s\S]*?cancel\.?/gi, "")
      .trim();
  }

  function keywordRowEntryFromHandle(handle) {
    if (!(handle instanceof Element) || !handle.isConnected) return null;
    let row = handle.parentElement;
    for (let depth = 0; row && depth < 5; depth++, row = row.parentElement) {
      if (!(row instanceof HTMLElement) || row.closest("#crack-txt-autofill-overlay-v20")) continue;
      if (!renderedWithoutViewport(row)) continue;

      const handles = keywordHandleNodes(row).filter((node) => node === handle || row.contains(node));
      if (handles.length !== 1) continue;

      const iconButtons = all("button", row)
        .filter((button) => button.isConnected && button.querySelector("svg"));
      const pencil = iconButtons.find(isPencilButton);
      const trash = iconButtons.find(isTrashButton);
      const toggle = iconButtons.find((button) => button !== pencil && button !== trash);
      if (!pencil || !trash || !toggle) continue;

      return {
        row,
        handle,
        title: keywordTitleFromRow(row, handle),
        iconButtons,
        pencil,
        trash,
        toggle,
      };
    }
    return null;
  }

  function keywordDeleteRowsExact() {
    const seen = new Set();
    const entries = [];

    // 모니터 크기·브라우저 높이·스크롤 위치를 보지 않는다. 크랙의 실제 구조인
    // DnD 손잡이 + 연필 + 휴지통 + 펼침 버튼이 한 헤더 행에 있는지만 확인한다.
    for (const handle of keywordHandleNodes()) {
      const entry = keywordRowEntryFromHandle(handle);
      if (!entry || seen.has(entry.row)) continue;
      seen.add(entry.row);
      entries.push(entry);
    }

    return entries.sort((a, b) => {
      if (a.row === b.row) return 0;
      const relation = a.row.compareDocumentPosition(b.row);
      if (relation & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (relation & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    });
  }

  function keywordDeleteButtonExact(entry) {
    if (!entry) return null;
    if (entry.trash?.isConnected) return entry.trash;
    const buttons = entry.iconButtons.filter((button) => button.isConnected);
    const named = buttons.find((button) => {
      const label = `${button.getAttribute("aria-label") || ""} ${button.title || ""}`;
      return /삭제|delete|trash/i.test(label);
    });
    if (named) return named;
    const byTrashSvg = buttons.find(isTrashButton);
    if (byTrashSvg) return byTrashSvg;
    return buttons.length >= 3 ? buttons[buttons.length - 2] : null;
  }

  async function clearExistingKeywords(ui) {
    let count = readTotalCount();
    if (count == null) throw new Error("키워드북 전체 개수를 읽지 못했습니다.");
    if (count === 0) return;
    ui.log(`기존 키워드북 ${count}개 발견: 전부 삭제한 뒤 TXT 20개를 새로 생성합니다.`, "warn");

    while (count > 0) {
      currentStage = `기존 키워드북 삭제 · ${count}개 남음`;
      const entry = await waitFor(() => {
        const rows = keywordDeleteRowsExact();
        return rows.length ? rows[rows.length - 1] : null;
      }, 5000, 100);
      if (!entry) throw new Error(`키워드북이 ${count}개 남았지만 실제 키워드 헤더 DOM을 찾지 못했습니다.`);
      const remove = keywordDeleteButtonExact(entry);
      if (!remove) throw new Error(`기존 키워드북 ${count}개 남음: ‘${entry.title || "마지막 노트"}’ 헤더의 휴지통 버튼을 찾지 못했습니다.`);

      ui.log(`키워드북 삭제 대상: ${entry.title || `마지막 노트 ${count}`}`, "warn");
      await deleteButtonDirectly(remove, `기존 키워드북 ${count}`);
      await confirmDeleteIfNeeded();
      const changed = await waitFor(() => {
        const next = readTotalCount();
        return next === count - 1 ? { count: next } : null;
      }, 7000, 120);
      if (!changed) throw new Error(`키워드북 삭제를 눌렀지만 전체 개수가 ${count - 1}개로 줄지 않았습니다.`);
      count = changed.count;
      await sleep(280);
      if (count % 5 === 0 || count < 3) ui.log(`기존 키워드북 삭제 진행: ${count}개 남음`, "ok");
    }
    ui.log("기존 키워드북 삭제 완료 · 새 키워드 노트 생성을 시작합니다.", "ok");
  }

  function keywordHeaderEntries() {
    return keywordDeleteRowsExact().map((entry, index) => ({
      row: entry.row,
      handle: entry.handle,
      title: keywordTitleFromRow(entry.row, entry.handle),
      buttons: entry.iconButtons.filter((button) => button.isConnected),
      pencil: entry.pencil,
      trash: entry.trash,
      toggle: entry.toggle,
      index,
    })).filter((entry) => entry.row && entry.buttons.length >= 3);
  }

  function keywordHeaderEntryByTitle(title) {
    const wanted = norm(title);
    return keywordHeaderEntries().find((entry) => {
      const rowText = norm(entry.row.textContent);
      return norm(entry.title) === wanted || rowText.includes(wanted);
    }) || null;
  }

  function newestKeywordHeaderEntry() {
    const entries = keywordHeaderEntries();
    return entries.length ? entries[entries.length - 1] : null;
  }

  function keywordHeaderEditButton(entry) {
    if (entry?.pencil?.isConnected) return entry.pencil;
    return entry?.buttons?.find(isPencilButton) || entry?.buttons?.[0] || null;
  }

  function keywordHeaderToggleButton(entry) {
    if (!entry) return null;
    if (entry.toggle?.isConnected) return entry.toggle;
    return entry.buttons.find((button) => !isPencilButton(button) && !isTrashButton(button)) || entry.buttons[entry.buttons.length - 1] || null;
  }

  async function directClickButton(button, errorLabel) {
    if (!(button instanceof HTMLButtonElement)) throw new Error(`${errorLabel}: 버튼을 찾지 못했습니다.`);
    let clicked = await directMainButtonClick(button);
    if (!clicked) {
      try {
        button.focus({ preventScroll: true });
        HTMLButtonElement.prototype.click.call(button);
        clicked = true;
      } catch (_) {}
    }
    if (!clicked) throw new Error(`${errorLabel}: 버튼을 직접 클릭하지 못했습니다.`);
  }

  function isKeywordTitleEditor(field, row = null) {
    if (!(field instanceof HTMLElement) || !field.isConnected) return false;
    if (!field.matches("input:not([type='file']):not([type='hidden']),[contenteditable='true']")) return false;
    if (field.getAttribute("aria-hidden") === "true") return false;
    if (field.closest("#crack-txt-autofill-overlay-v20,button,[role='button']")) return false;
    if (field.matches(".dnd-item-handle,[aria-roledescription='sortable'],[data-rbd-drag-handle-draggable-id],[data-rfd-drag-handle-draggable-id],.tiptap,.ProseMirror")) return false;
    if (field.isContentEditable && (!row || !row.contains(field))) return false;
    return renderedWithoutViewport(field);
  }

  function keywordTitleEditorCandidate(entry, targetIndex, beforeEditors, originalTitle) {
    const entries = keywordHeaderEntries();
    const wanted = norm(originalTitle);
    const currentEntry = entries.find((item) => norm(item.title) === wanted)
      || entries[targetIndex]
      || (entry?.row?.isConnected ? entry : null);
    const row = currentEntry?.row?.isConnected ? currentEntry.row : null;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const pool = new Set();

    if (row) {
      for (const field of all("input:not([type='file']):not([type='hidden']),[contenteditable='true']", row)) pool.add(field);
    }

    // React가 헤더 행을 통째로 다시 마운트하는 경우를 위해 새로 생긴 단일행 input도 본다.
    for (const field of all("input:not([type='file']):not([type='hidden']),[contenteditable='true']")) {
      const label = norm(`${field.getAttribute("aria-label") || ""} ${field.getAttribute("placeholder") || ""} ${field.getAttribute("name") || ""}`);
      const current = norm(readValue(field));
      if (!beforeEditors.has(field) && (field instanceof HTMLInputElement || /제목|title|name/i.test(label) || current === wanted)) {
        pool.add(field);
      }
    }
    if (active && (row?.contains(active) || !beforeEditors.has(active))) pool.add(active);

    return [...pool]
      .filter((field) => isKeywordTitleEditor(field, row))
      .map((field) => {
        const current = norm(readValue(field));
        const label = norm(`${field.getAttribute("aria-label") || ""} ${field.getAttribute("placeholder") || ""} ${field.getAttribute("name") || ""}`);
        const inRow = Boolean(row?.contains(field));
        const newlyAppeared = !beforeEditors.has(field);
        let score = 0;
        if (inRow) score += 220;
        if (field instanceof HTMLInputElement) score += 80;
        if (wanted && current === wanted) score += 130;
        if (/제목|title|name/i.test(label)) score += 90;
        if (newlyAppeared) score += field instanceof HTMLInputElement ? 120 : 70;
        if (field === active) score += 30;
        if (!current) score += 5;
        return { field, score };
      })
      .filter(({ score }) => score >= 200)
      .sort((a, b) => b.score - a.score)[0]?.field || null;
  }

  async function editKeywordTitle(entry, title) {
    if (!entry?.row) throw new Error(`${title}: 제목 행을 찾지 못했습니다.`);

    const originalTitle = norm(entry.title || keywordTitleFromRow(entry.row, entry.handle));
    const beforeEntries = keywordHeaderEntries();
    const targetIndex = Math.max(0, beforeEntries.findIndex((item) => item.row === entry.row || norm(item.title) === originalTitle));
    const selector = "input:not([type='file']):not([type='hidden']),[contenteditable='true']";
    const beforeEditors = new Set(all(selector));

    // 추가 직후 React가 행을 교체할 수 있으므로 연필 클릭 직전에 다시 찾는다.
    entry = keywordHeaderEntryByTitle(originalTitle) || keywordHeaderEntries()[targetIndex] || entry;
    const edit = keywordHeaderEditButton(entry);
    await directClickButton(edit, `${title} 제목 연필`);

    const input = await waitFor(() => keywordTitleEditorCandidate(entry, targetIndex, beforeEditors, originalTitle), 5000, 60);
    if (!input) throw new Error(`${title}: 연필을 눌렀지만 해당 헤더 안의 제목 편집 DOM을 찾지 못했습니다.`);

    await setExact(input, title, `${title} 제목`);
    if (input.isConnected) {
      input.focus({ preventScroll: true });
      try {
        await trustedEnter();
      } catch (_) {
        for (const type of ["keydown", "keypress", "keyup"]) {
          input.dispatchEvent(new KeyboardEvent(type, {
            key: "Enter", code: "Enter", keyCode: 13, which: 13,
            bubbles: true, cancelable: true,
          }));
        }
      }
    }

    let saved = await waitFor(() => keywordHeaderEntryByTitle(title), 3500, 100);
    if (!saved && input.isConnected) {
      input.focus({ preventScroll: true });
      try { await trustedEnter(); } catch (_) {}
      input.blur();
      saved = await waitFor(() => keywordHeaderEntryByTitle(title), 2500, 100);
    }
    if (!saved) throw new Error(`${title}: 제목을 입력했지만 헤더에 저장되지 않았습니다.`);
    return saved;
  }

  function keywordExpandedCards() {
    const labelNames = ["정보", "키워드", "키워드북 적용 대상"];
    const roots = [];
    for (const label of exactText("정보")) {
      let node = label.parentElement;
      for (let depth = 0; node && depth < 12; depth++, node = node.parentElement) {
        if (!(node instanceof HTMLElement) || node.closest("#crack-txt-autofill-overlay-v20")) continue;
        if (!labelNames.every((name) => exactText(name, node).length >= 1)) continue;
        const hasEditable = all("textarea,input:not([type='file']):not([type='hidden']),[contenteditable='true']", node)
          .some((field) => !field.closest("button,[role='button']"));
        if (!hasEditable) continue;
        roots.push(node);
        break;
      }
    }
    return [...new Set(roots)]
      .filter((root) => !roots.some((other) => other !== root && root.contains(other)))
      .sort((a, b) => {
        if (a === b) return 0;
        const relation = a.compareDocumentPosition(b);
        if (relation & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
        if (relation & Node.DOCUMENT_POSITION_PRECEDING) return 1;
        return 0;
      });
  }

  function currentKeywordExpandedCard() {
    const cards = keywordExpandedCards();
    return cards.length ? cards[cards.length - 1] : null;
  }

  function keywordFieldForLabel(card, labelName) {
    if (!card) return null;
    const label = exactText(labelName, card)[0];
    if (!label) return null;
    const selector = "textarea,input:not([type='file']):not([type='hidden']),[contenteditable='true']";
    let section = label.parentElement;
    for (let depth = 0; section && section !== card && depth < 7; depth++, section = section.parentElement) {
      const candidates = all(selector, section)
        .filter((field) => !field.closest("button,[role='button']"))
        .filter((field) => field.getClientRects().length > 0);
      const following = candidates.filter((field) => label.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (following.length === 1) return following[0];
      const textarea = following.find((field) => field instanceof HTMLTextAreaElement);
      if (textarea) return textarea;
    }
    const candidates = all(selector, card)
      .filter((field) => !field.closest("button,[role='button']"))
      .filter((field) => label.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING)
      .sort((a, b) => {
        if (a === b) return 0;
        const relation = a.compareDocumentPosition(b);
        return relation & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });
    return candidates.find((field) => field instanceof HTMLTextAreaElement) || candidates[0] || null;
  }

  async function ensureKeywordCardExpanded(entry, title) {
    let card = currentKeywordExpandedCard();
    if (card) return card;

    entry = keywordHeaderEntryByTitle(title) || entry || newestKeywordHeaderEntry();
    const toggle = keywordHeaderToggleButton(entry);
    await directClickButton(toggle, `${title} 펼치기`);
    card = await waitFor(currentKeywordExpandedCard, 5000, 100);
    if (!card) throw new Error(`${title}: 펼치기 버튼을 눌렀지만 키워드 입력 DOM이 열리지 않았습니다.`);
    return card;
  }

  async function collapseKeywordCard(title) {
    const card = currentKeywordExpandedCard();
    if (!card) return;
    const entry = keywordHeaderEntryByTitle(title) || newestKeywordHeaderEntry();
    const toggle = keywordHeaderToggleButton(entry);
    if (!toggle) throw new Error(`${title}: 접기 버튼을 찾지 못했습니다.`);
    await directClickButton(toggle, `${title} 접기`);
    const collapsed = await waitFor(() => currentKeywordExpandedCard() ? null : true, 4000, 80);
    if (!collapsed) throw new Error(`${title}: 접기 버튼을 눌렀지만 카드가 계속 펼쳐져 있습니다.`);
    await sleep(160);
  }

  async function addKeywordCard(expectedCount) {
    const add = findButtonText("키워드 노트 추가");
    if (!add) throw new Error("‘키워드 노트 추가’ 버튼을 찾지 못했습니다.");
    const beforeEntries = keywordHeaderEntries();
    const beforeRows = new Set(beforeEntries.map((entry) => entry.row));
    const beforeHandles = new Set(beforeEntries.map((entry) => entry.handle));

    if (add instanceof HTMLButtonElement) await directClickButton(add, "키워드 노트 추가");
    else {
      try { HTMLElement.prototype.click.call(add); } catch (_) { await click(add, 120); }
    }

    const countUpdated = await waitFor(() => readTotalCount() === expectedCount ? true : null, 6000, 100);
    if (!countUpdated) throw new Error(`키워드 노트를 추가했지만 전체 개수가 ${expectedCount}으로 바뀌지 않았습니다.`);

    const defaultTitle = norm(`키워드 노트 ${expectedCount}`);
    const header = await waitFor(() => {
      const entries = keywordHeaderEntries();
      if (!entries.length) return null;

      // 크랙은 추가 직후 행을 여러 번 재마운트할 수 있다. 같은 Element 객체가
      // 일정 시간 유지되는지 기다리지 않고, 고유한 기본 제목을 가장 먼저 사용한다.
      const byDefaultTitle = entries.find((entry) => norm(entry.title) === defaultTitle || norm(entry.row.textContent).includes(defaultTitle));
      if (byDefaultTitle?.row?.isConnected) return byDefaultTitle;

      const newlyAdded = entries.filter((entry) => !beforeRows.has(entry.row) && !beforeHandles.has(entry.handle));
      if (newlyAdded.length === 1 && newlyAdded[0].row.isConnected) return newlyAdded[0];

      // React가 기존 행까지 전부 교체했다면 표시 개수와 DOM 순서로 마지막 행을 고른다.
      if (entries.length === expectedCount) {
        const last = entries[entries.length - 1];
        return last?.row?.isConnected ? last : null;
      }
      return null;
    }, 7000, 80);
    if (!header) {
      const found = keywordHeaderEntries().map((entry) => entry.title || "(편집 중)").join(" | ");
      throw new Error(`추가된 키워드 노트 ${expectedCount}번째 헤더를 찾지 못했습니다. 현재 감지: ${found || "0개"}`);
    }
    return header;
  }

  async function fillKeyword(items, startNames, ui) {
    await openTopTab("키워드북", "키워드 노트 추가");
    await clearExistingKeywords(ui);
    const count = readTotalCount();
    if (count !== 0) throw new Error(`기존 키워드북 삭제 후 전체 개수가 0이 아닙니다: ${count}`);

    for (let i = 0; i < items.length; i++) {
      currentStage = `키워드북 ${i + 1}/${items.length} 추가·제목 입력`;
      let header = await addKeywordCard(i + 1);

      // 키워드북도 미디어와 동일하게 헤더의 첫 번째 연필 버튼을 직접 누르고 Enter로 저장합니다.
      header = await editKeywordTitle(header, items[i].title);

      currentStage = `키워드북 ${i + 1}/${items.length} 펼치기·내용 입력`;
      let card = await ensureKeywordCardExpanded(header, items[i].title);
      let field = keywordFieldForLabel(card, "정보");
      if (!field) throw new Error(`키워드북 ${i + 1}: 정보 입력칸을 찾지 못했습니다.`);
      await setExact(field, items[i].body, `키워드북 ${i + 1} 정보`);

      const getCard = () => currentKeywordExpandedCard();
      await replaceKeywordChips(getCard, items[i].keywords, `키워드북 ${i + 1}`);

      // 새 노트는 시작 설정 3개가 기본 선택되어 있으므로 이미 전부 있으면 그대로 둡니다.
      // 누락된 이름이 있을 때만 드롭다운을 직접 엽니다.
      await selectAllTargets(getCard, "키워드북 적용 대상", null, startNames, `키워드북 ${i + 1}`, keywordControlAfterLabel);

      card = getCard();
      field = keywordFieldForLabel(card, "정보");
      const titleHeader = keywordHeaderEntryByTitle(items[i].title);
      if (!field || readValue(field) !== items[i].body || !titleHeader) {
        throw new Error(`키워드북 ${i + 1}: 제목·정보 최종 검증 실패`);
      }

      await collapseKeywordCard(items[i].title);
      if ((i + 1) % 5 === 0 || i === items.length - 1) ui.log(`키워드북 ${i + 1}/${items.length}: 제목·정보·키워드 검증 완료${startNames.length ? " · 적용 대상 검증" : " · 기존 기본 적용 대상 유지"}`, "ok");
    }
  }

  function shortcutSectionDeleteButtons() {
    // 단축어의 삭제 버튼에는 사이트가 정확히 aria-label="삭제"를 붙입니다.
    // 이름/설명/본문의 내부 폼 범위를 추측하지 않고 이 실제 버튼만 사용합니다.
    const add = findButtonText("단축어 추가");
    const heading = exactText("단축어 설정")[0] || null;
    let buttons = all('button[aria-label="삭제"]')
      .filter(visible)
      .filter((button) => {
        if (add) {
          const beforeAdd = Boolean(button.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING);
          if (!beforeAdd) return false;
        }
        if (heading) {
          const afterHeading = Boolean(heading.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
          if (!afterHeading) return false;
        }
        return true;
      });

    // 화면 구조가 바뀌어 문서 순서 필터가 비면 aria-label이 정확한 버튼을 그대로 사용합니다.
    if (!buttons.length) buttons = all('button[aria-label="삭제"]').filter(visible);
    return buttons.sort((a, b) => {
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      return ar.top - br.top || ar.left - br.left;
    });
  }

  function shortcutCardFromDeleteButton(button) {
    if (!button) return null;
    let fallback = null;
    let node = button.parentElement;
    for (let depth = 0; node && depth < 14; depth++, node = node.parentElement) {
      const hasName = exactText("단축어 이름", node).length > 0;
      const hasDescription = exactText("설명", node).length > 0;
      const hasBody = exactText("프롬프트 본문", node).length > 0;
      if (hasName && hasDescription && hasBody) return node;

      const inputCount = all("input:not([type='hidden']):not([type='file']),textarea,[contenteditable='true']", node).filter(visible).length;
      if (!fallback && inputCount >= 3 && node.querySelector('button[aria-label="삭제"]')) fallback = node;
    }
    return fallback;
  }

  function shortcutCardRoots() {
    const roots = shortcutSectionDeleteButtons()
      .map(shortcutCardFromDeleteButton)
      .filter(Boolean);
    return [...new Set(roots)].sort((a, b) => {
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      return ar.top - br.top || ar.left - br.left;
    });
  }

  function shortcutCount() {
    // 단축어 1개마다 aria-label="삭제" 버튼이 정확히 하나 있습니다.
    return shortcutSectionDeleteButtons().length;
  }

  function shortcutDeleteButtonFromCard(card) {
    if (!card) return null;
    return all('button[aria-label="삭제"]', card).filter(visible)[0] || null;
  }

  async function clearExistingShortcuts(ui) {
    let count = shortcutCount();
    if (count === 0) return;
    ui.log(`기존 단축어 ${count}개 발견: aria-label=삭제 휴지통을 눌러 0개까지 삭제합니다.`, "warn");

    while (count > 0) {
      currentStage = `기존 단축어 삭제 · ${count}개 남음`;
      const removeButtons = shortcutSectionDeleteButtons();
      const remove = removeButtons[removeButtons.length - 1] || null;
      if (!remove) throw new Error(`단축어가 ${count}개 남았지만 aria-label=삭제 휴지통 버튼을 찾지 못했습니다.`);

      // 사용자가 제공한 실제 DOM의 button[aria-label="삭제"] 노드를 직접 클릭합니다.
      await deleteButtonDirectly(remove, `기존 단축어 ${count}`);
      await confirmDeleteIfNeeded();
      const changed = await waitFor(() => {
        const next = shortcutCount();
        return next === count - 1 ? { count: next } : null;
      }, 7000, 120);
      if (!changed) throw new Error(`단축어 휴지통을 눌렀지만 개수가 ${count} → ${count - 1}로 줄지 않았습니다.`);

      count = changed.count;
      await sleep(220);
      if (count % 5 === 0 || count < 3) ui.log(`기존 단축어 삭제 진행: ${count}개 남음`, "ok");
    }
    ui.log("기존 단축어 삭제 완료 · 새 단축어 생성을 시작합니다.", "ok");
  }

  async function clickShortcutNewItem() {
    // '+ 단축어 추가'는 곧바로 카드를 만들지 않고 3개 메뉴를 엽니다.
    // 반드시 첫 메뉴인 '신규 추가'를 한 번 더 눌러야 실제 입력 카드가 생깁니다.
    const option = await waitFor(() => {
      const candidates = exactText("신규 추가")
        .filter(visible)
        .map((el) => clickable(el))
        .filter(Boolean);
      if (!candidates.length) return null;
      return candidates.sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return (ar.width * ar.height) - (br.width * br.height);
      })[0];
    }, 3500, 70);
    if (!option) throw new Error("‘+ 단축어 추가’를 눌렀지만 펼쳐진 메뉴에서 ‘신규 추가’를 찾지 못했습니다.");

    option.scrollIntoView({ block: "center", inline: "nearest" });
    if (option instanceof HTMLButtonElement) {
      await directClickButton(option, "단축어 신규 추가");
      await sleep(220);
      return;
    }

    // 메뉴 행이 div/li로 구현된 경우에는 해당 행의 실제 화면 중앙을 신뢰 클릭합니다.
    const clicked = await click(option, 220);
    if (!clicked) throw new Error("단축어 메뉴의 ‘신규 추가’를 클릭하지 못했습니다.");
  }

  async function addShortcutCard(expectedCount) {
    const add = findButtonText("단축어 추가");
    if (!add) throw new Error("‘단축어 추가’ 버튼을 찾지 못했습니다.");
    await click(add, 180);
    await clickShortcutNewItem();

    const countUpdated = await waitFor(() => shortcutCount() === expectedCount ? true : null, 7000, 100);
    if (!countUpdated) throw new Error(`‘신규 추가’를 눌렀지만 휴지통 버튼 개수가 ${expectedCount}개로 바뀌지 않았습니다.`);

    const card = await waitFor(() => {
      const deletes = shortcutSectionDeleteButtons();
      return shortcutCardFromDeleteButton(deletes[deletes.length - 1]) || null;
    }, 7000, 100);
    if (!card) throw new Error(`단축어 ${expectedCount}번째 카드의 이름·설명·본문 입력칸을 찾지 못했습니다.`);
    return card;
  }

  function cleanShortcutName(value) {
    // ASCII slash뿐 아니라 비슷하게 생긴 전각/분수 슬래시도 모두 제거합니다.
    return String(value ?? "").trim().replace(/^[\/／∕⁄]+/u, "").trim();
  }

  async function trustedReplaceFocusedText(value) {
    const result = await debuggerCommand("CRACK_TXT_DEBUGGER_REPLACE_TEXT_V40", { text: String(value ?? "") });
    return Boolean(result?.ok);
  }

  async function setShortcutNameWithoutSlash(input, value, label) {
    if (!(input instanceof HTMLInputElement) && !input?.isContentEditable) {
      throw new Error(`${label}: 단축어 이름 입력칸을 찾지 못했습니다.`);
    }
    const desired = cleanShortcutName(value);
    if (!desired) throw new Error(`${label}: 슬래시를 제거한 뒤 이름이 비었습니다.`);

    input.scrollIntoView({ block: "center", inline: "nearest" });

    const selectAllInField = (el) => {
      try {
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
          el.setSelectionRange(0, el.value.length);
        } else if (el?.isContentEditable) {
          const sel = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(el);
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
      } catch (_) {}
    };

    // 새 단축어 이름칸에 기존 '/'가 남아 있더라도 전체 선택 후 이름만 삽입해 통째로 교체합니다.
    // DOM value 대입보다 실제 사용자 입력에 가까워 사이트의 고정 슬래시와 중복되지 않습니다.
    for (let attempt = 0; attempt < 3; attempt++) {
      input.focus({ preventScroll: true });
      selectAllInField(input);
      const typed = await trustedReplaceFocusedText(desired);
      if (!typed) {
        try {
          selectAllInField(input);
          document.execCommand?.("insertText", false, desired);
        } catch (_) {
          nativeSetValue(input, desired);
        }
      }
      await sleep(180);
      if (readValue(input) === desired) break;

      // 혹시 사이트/이전 값에서 '/'가 남으면 현재 전체 값을 다시 선택해 한 번 더 이름만 입력합니다.
      const stripped = cleanShortcutName(readValue(input));
      if (stripped === desired) {
        input.focus({ preventScroll: true });
        selectAllInField(input);
        await trustedReplaceFocusedText(desired);
        await sleep(180);
      }
    }

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", code: "Tab", keyCode: 9, which: 9, bubbles: true }));
    input.blur();
    const ok = await waitFor(() => readValue(input) === desired ? true : null, 1800, 80);
    if (!ok || /^\s*[\/／∕⁄]/u.test(readValue(input))) {
      throw new Error(`${label}: 입력값이 ‘${readValue(input)}’입니다. 이름은 ‘${desired}’만 들어가야 합니다.`);
    }
  }

  async function fillShortcuts(items, ui) {
    await openTopTab("단축어", "단축어 설정");
    await clearExistingShortcuts(ui);
    const count = shortcutCount();
    if (count !== 0) throw new Error(`기존 단축어 삭제 후 개수가 0이 아닙니다: ${count}`);

    for (let i = 0; i < items.length; i++) {
      currentStage = `단축어 ${i + 1}/${items.length} 추가·입력`;
      let card = await addShortcutCard(i + 1);
      const cleanName = cleanShortcutName(items[i].name);
      if (!cleanName) throw new Error(`단축어 ${i + 1}: 슬래시를 제거한 뒤 이름이 비었습니다.`);

      const name = nearestFieldForLabel("단축어 이름", "input:not([type='file']):not([type='hidden']),[contenteditable='true']", card, 180);
      const description = nearestFieldForLabel("설명", "input:not([type='file']):not([type='hidden']),textarea,[contenteditable='true']", card, 180);
      const body = nearestFieldForLabel("프롬프트 본문", "textarea,[contenteditable='true']", card, 320);

      // 단축어 이름은 사이트의 호출용 '/'와 중복되지 않도록 이름 글자만 입력합니다.
      await setShortcutNameWithoutSlash(name, cleanName, `단축어 ${i + 1} 이름`);
      await setExact(description, items[i].description, `단축어 ${i + 1} 설명`);
      await setExact(body, items[i].body, `단축어 ${i + 1} 본문`);

      const deletes = shortcutSectionDeleteButtons();
      card = shortcutCardFromDeleteButton(deletes[i]) || card;
      const verifyName = nearestFieldForLabel("단축어 이름", "input:not([type='file']):not([type='hidden']),[contenteditable='true']", card, 180);
      const verifyDescription = nearestFieldForLabel("설명", "input:not([type='file']):not([type='hidden']),textarea,[contenteditable='true']", card, 180);
      const verifyBody = nearestFieldForLabel("프롬프트 본문", "textarea,[contenteditable='true']", card, 320);
      if (!verifyName || readValue(verifyName) !== cleanName || /^\s*[\/／∕⁄]/u.test(readValue(verifyName))) {
        throw new Error(`단축어 ${i + 1}: 이름에는 ‘${cleanName}’만 있어야 하는데 현재 ‘${readValue(verifyName)}’입니다.`);
      }
      if (!verifyDescription || readValue(verifyDescription) !== items[i].description) throw new Error(`단축어 ${i + 1}: 설명 검증 실패`);
      if (!verifyBody || readValue(verifyBody) !== items[i].body) throw new Error(`단축어 ${i + 1}: 본문 검증 실패`);
      if ((i + 1) % 5 === 0 || i === items.length - 1) ui.log(`단축어 ${i + 1}/${items.length}: 슬래시 없는 이름·설명·본문 검증 완료`, "ok");
    }
  }

  // ------------------------------------------------------- 이벤트 설정 자동 입력 (최대 100개 · 미연결 루트 ≤ 20개)
  const EVENT_REQUIRED_LABELS = ["이벤트 이름", "발생 조건", "힌트", "연출", "이벤트 프롬프트"];
  const SWITCH_SELECTOR = "[role='switch'],[data-slot='switch'],button[aria-checked],[role='checkbox'],input[type='checkbox']";

  function isSwitchElement(el) {
    return el instanceof Element && el.matches(SWITCH_SELECTOR);
  }

  function resolveSwitchControl(node) {
    if (!(node instanceof Element) || !node.isConnected) return null;
    if (node.closest("#crack-txt-autofill-overlay-v20") || isChatPreviewElement(node)) return null;
    if (node instanceof HTMLInputElement && node.type === "checkbox") {
      const clickEl = (visible(node) && node) ||
        (node.closest("label") && visible(node.closest("label")) ? node.closest("label") : null) ||
        (node.parentElement && visible(node.parentElement) ? node.parentElement : null);
      return clickEl ? { stateEl: node, clickEl } : null;
    }
    const innerInput = node.querySelector?.("input[type='checkbox']") || null;
    const clickEl = visible(node)
      ? node
      : (node.closest("label") && visible(node.closest("label")) ? node.closest("label") : null);
    if (!clickEl) return null;
    return { stateEl: innerInput || node, clickEl };
  }

  function isSwitchOn(ctrl) {
    const el = ctrl?.stateEl || ctrl;
    const box = ctrl?.clickEl || el;
    if (!el) return false;
    if (el instanceof HTMLInputElement) return Boolean(el.checked);
    const inner = el.querySelector?.("input[type='checkbox']");
    if (inner instanceof HTMLInputElement) return Boolean(inner.checked);
    if (el.hasAttribute("aria-checked")) return el.getAttribute("aria-checked") === "true";
    if (el.hasAttribute("data-state")) {
      const st = el.getAttribute("data-state");
      if (st === "checked" || st === "on" || st === "active") return true;
      if (st === "unchecked" || st === "off" || st === "inactive") return false;
    }
    if (el.hasAttribute("aria-pressed")) return el.getAttribute("aria-pressed") === "true";
    // 커스텀 트랙+썸 스위치(ARIA 미부여) 기하 폴백: 썸 중심이 트랙 오른쪽 절반이면 ON
    if (box instanceof Element) {
      const r = box.getBoundingClientRect();
      if (r.width >= 22 && r.height >= 12) {
        const thumb = all("span,div", box).find((ch) => {
          if (!visible(ch)) return false;
          const cr = ch.getBoundingClientRect();
          return cr.width > 6 && cr.width < r.width * 0.82 && cr.height >= 6 && cr.height <= r.height + 4;
        });
        if (thumb) {
          const tr = thumb.getBoundingClientRect();
          return (tr.left + tr.width / 2) > (r.left + r.width / 2 + 1);
        }
      }
    }
    return false;
  }

  function eventExpandedCardRoots() {
    const roots = [];
    for (const label of exactText("이벤트 이름")) {
      if (isChatPreviewElement(label)) continue;
      let node = label.parentElement;
      for (let depth = 0; node && depth < 13; depth++, node = node.parentElement) {
        if (!(node instanceof HTMLElement) || node.closest("#crack-txt-autofill-overlay-v20")) continue;
        if (!renderedWithoutViewport(node)) continue;
        if (!EVENT_REQUIRED_LABELS.every((name) => exactText(name, node).length >= 1)) continue;
        roots.push(node);
        break;
      }
    }
    return [...new Set(roots)]
      .filter((r) => !roots.some((o) => o !== r && r.contains(o)))
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }

  function eventPageHeading() {
    const headings = exactText("이벤트 설정").filter((el) =>
      !isBuilderTopChromeOrDraft(el) &&
      !el.closest("a[href],[role='tab'],[role='tablist'],#crack-txt-autofill-overlay-v20") &&
      !isChatPreviewElement(el)
    );
    const inForm = headings.find((el) => el.closest("fieldset,form,main"));
    return inForm ||
      headings[0] ||
      textContaining("오른쪽 토글로 켜고 끌 수 있어요").find((el) => !isBuilderTopChromeOrDraft(el) && !isChatPreviewElement(el)) ||
      null;
  }

  function eventMasterSwitch() {
    const expanded = eventExpandedCardRoots();
    const cardClickEls = new Set();
    const cardStateEls = new Set();
    const markCardSwitch = (ctrl) => {
      if (!ctrl) return;
      cardClickEls.add(ctrl.clickEl);
      cardStateEls.add(ctrl.stateEl);
    };
    for (const c of expanded) {
      for (const node of all(SWITCH_SELECTOR, c)) markCardSwitch(resolveSwitchControl(node));
    }
    for (const labelText of ["가려진 이벤트", "이벤트 재진입 가능"]) {
      for (const lbl of exactText(labelText)) {
        let p = lbl.parentElement;
        for (let d = 0; p && d < 5; d++, p = p.parentElement) {
          const other = labelText === "가려진 이벤트" ? "이벤트 재진입 가능" : "가려진 이벤트";
          if (exactText(other, p).length) break;
          const sws = all(SWITCH_SELECTOR, p).map(resolveSwitchControl).filter(Boolean);
          if (sws.length === 1) markCardSwitch(sws[0]);
        }
      }
    }

    const addBtn = findEventAddButton();
    const firstCard = expanded[0] || null;
    const candidates = [];
    const seenClick = new Set();
    for (const node of all(SWITCH_SELECTOR)) {
      const ctrl = resolveSwitchControl(node);
      if (!ctrl || cardClickEls.has(ctrl.clickEl) || cardStateEls.has(ctrl.stateEl)) continue;
      if (isBuilderTopChromeOrDraft(ctrl.clickEl) || isBuilderTopChromeOrDraft(ctrl.stateEl)) continue;
      if (isChatPreviewElement(ctrl.clickEl)) continue;
      if (ctrl.clickEl.closest("a[href],[role='tab'],[role='tablist']")) continue;
      if (firstCard && (firstCard.contains(ctrl.clickEl) || Boolean(firstCard.compareDocumentPosition(ctrl.clickEl) & Node.DOCUMENT_POSITION_FOLLOWING))) continue;
      if (addBtn && (addBtn === ctrl.clickEl || Boolean(addBtn.compareDocumentPosition(ctrl.clickEl) & Node.DOCUMENT_POSITION_FOLLOWING))) continue;
      if (seenClick.has(ctrl.clickEl)) continue;
      seenClick.add(ctrl.clickEl);
      candidates.push({ ...ctrl, isSemanticSwitch: true });
    }

    const heading = eventPageHeading();
    if (heading) {
      // 1순위: 제목('이벤트 설정')과 같은 헤더 블록 안의 시맨틱 스위치 (스크롤 위치 무관)
      let hBox = heading.parentElement;
      for (let d = 0; hBox && hBox !== document.body && d < 5; d++, hBox = hBox.parentElement) {
        if (firstCard && hBox.contains(firstCard)) break;
        if (addBtn && hBox.contains(addBtn)) break;
        if (isDraftOrTopActionHeader(hBox)) break;
        const inBox = candidates.filter((ctrl) => hBox.contains(ctrl.clickEl));
        if (inBox.length === 1) return inBox[0];
      }

      const hr = heading.getBoundingClientRect();
      const near = candidates
        .map((ctrl) => ({ ctrl, dy: Math.abs(ctrl.clickEl.getBoundingClientRect().top - hr.top) }))
        .filter(({ dy }) => dy <= 150)
        .sort((a, b) => a.dy - b.dy);
      if (near[0]) return near[0].ctrl;

      // 폴백: 제목과 같은 헤더 블록(높이 ≤ 120px) 안에 있는 커스텀 알약 토글만 허용
      // (상단 바의 임시저장 목록 아이콘 버튼이나 드롭다운 트리거[aria-haspopup]는 절대 고르지 않음)
      let rowBox = heading.parentElement;
      let validRowBox = null;
      for (let d = 0; rowBox && rowBox !== document.body && d < 4; d++, rowBox = rowBox.parentElement) {
        if (firstCard && rowBox.contains(firstCard)) break;
        if (addBtn && rowBox.contains(addBtn)) break;
        if (isBuilderTopChromeOrDraft(rowBox)) break;
        if (rowBox.getBoundingClientRect().height > 120) break;
        validRowBox = rowBox;
      }
      if (validRowBox) {
        const pillFallback = all("button,[role='button'],label", validRowBox)
          .filter(visible)
          .filter((el) => !isBuilderTopChromeOrDraft(el) && !isChatPreviewElement(el))
          .filter((el) => !el.hasAttribute("aria-haspopup"))
          .filter((el) => !cardClickEls.has(el) && !norm(el.textContent))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return Math.abs(r.top - hr.top) <= 64 && r.left > hr.right + 12 && r.width >= 28 && r.width <= 96 && r.height >= 14 && r.height <= 44 && r.width >= r.height * 1.15;
          })
          .sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left)[0];
        if (pillFallback) {
          const resolved = resolveSwitchControl(pillFallback);
          return resolved ? { ...resolved, isSemanticSwitch: false } : null;
        }
      }
    }

    const formScope = addBtn?.closest("fieldset,form,main") || document.querySelector("fieldset");
    const scopedCandidates = formScope ? candidates.filter((ctrl) => formScope.contains(ctrl.clickEl)) : candidates;
    return scopedCandidates.sort((a, b) => a.clickEl.getBoundingClientRect().top - b.clickEl.getBoundingClientRect().top)[0] || null;
  }

  function isEventAddButtonDisabled(btn = findEventAddButton()) {
    if (!btn) return false;
    return Boolean(
      btn.disabled ||
      btn.getAttribute("aria-disabled") === "true" ||
      btn.hasAttribute("data-disabled")
    );
  }

  function isEventMasterEnabled() {
    const sw = eventMasterSwitch();
    const addBtn = findEventAddButton();
    const hasExpanded = eventExpandedCardRoots().length > 0;
    if (sw && sw.isSemanticSwitch) {
      if (!isSwitchOn(sw)) return false;
      if (addBtn && isEventAddButtonDisabled(addBtn) && !hasExpanded) return false;
      return true;
    }
    if (hasExpanded) return true;
    if (addBtn && !isEventAddButtonDisabled(addBtn)) return true;
    if (sw) return isSwitchOn(sw);
    return false;
  }

  async function confirmEventToggleDialogIfAny() {
    await sleep(160);
    const dlg = visibleDialogs()[0];
    if (!dlg) return false;
    const btns = all("button", dlg).filter(visible).filter((b) => !b.disabled);
    const positive = btns.find((b) => /^(확인|켜기|적용|계속|활성화|예|동의)$/.test(norm(b.textContent))) ||
      (btns.length === 2 && btns.some((b) => /^(취소|닫기|아니오)$/.test(norm(b.textContent)))
        ? btns.find((b) => !/^(취소|닫기|아니오)$/.test(norm(b.textContent)))
        : null);
    if (!positive) return false;
    if (!(positive instanceof HTMLButtonElement && await directMainButtonClick(positive))) {
      await click(positive, 180);
    } else {
      await sleep(180);
    }
    return true;
  }

  async function ensureEventMasterSwitchOn(ui) {
    await waitFor(() => eventMasterSwitch() || findEventAddButton() || eventExpandedCardRoots()[0] || null, 2500, 80);
    if (isEventMasterEnabled()) {
      ui.log("이벤트 설정: 상단 마스터 토글 ON 상태 확인", "ok");
      return;
    }

    let sw = eventMasterSwitch();
    if (!sw) {
      throw new Error("상단 ‘이벤트 설정’ 오른쪽 마스터 토글을 찾지 못했습니다. 수동으로 토글을 켠 뒤 다시 실행해 주세요.");
    }

    currentStage = "이벤트 설정 토글 켜기";

    // 1차: 실제 마우스 신뢰 클릭 (한 번만 눌러 ON→OFF 재반전을 방지)
    await click(sw.clickEl, 220);
    await confirmEventToggleDialogIfAny();
    let turnedOn = await waitFor(() => (isEventMasterEnabled() ? true : null), 1200, 70);

    // 2차: 아직 꺼져 있을 때만 MAIN world 버튼 직접 클릭 폴백
    if (!turnedOn) {
      sw = eventMasterSwitch() || sw;
      if (sw.clickEl instanceof HTMLButtonElement) {
        await directMainButtonClick(sw.clickEl);
      } else {
        try { HTMLElement.prototype.click.call(sw.clickEl); } catch (_) {}
      }
      await confirmEventToggleDialogIfAny();
      turnedOn = await waitFor(() => (isEventMasterEnabled() ? true : null), 1600, 70);
    }

    // 3차: 숨은 checkbox가 따로 있는 구조일 때 stateEl 직접 클릭 폴백
    if (!turnedOn) {
      sw = eventMasterSwitch() || sw;
      if (sw.stateEl && sw.stateEl !== sw.clickEl) {
        try { HTMLElement.prototype.click.call(sw.stateEl); } catch (_) {}
        await confirmEventToggleDialogIfAny();
        turnedOn = await waitFor(() => (isEventMasterEnabled() ? true : null), 1500, 70);
      }
    }

    if (!turnedOn) {
      throw new Error("상단 ‘이벤트 설정’ 토글을 켜지 못했습니다. 오른쪽 위 토글을 직접 켠 뒤 다시 실행해 주세요.");
    }
    ui.log("이벤트 설정: 상단 마스터 토글 ON 전환 완료", "ok");
    await sleep(280);
  }

  function eventSectionBounds() {
    const heading = eventPageHeading();
    const subtitle = textContaining("오른쪽 토글로 켜고 끌 수 있어요").find((el) => !isBuilderTopChromeOrDraft(el) && !isChatPreviewElement(el)) || null;
    const intro = heading || subtitle || null;
    const addBtn = findEventAddButton();
    const formScope = addBtn?.closest("fieldset,form,main") || intro?.closest("fieldset,form,main") || document.querySelector("fieldset");
    return {
      intro,
      addBtn,
      contains(el) {
        if (!(el instanceof HTMLElement) || !el.isConnected || !renderedWithoutViewport(el)) return false;
        if (isBuilderTopChromeOrDraft(el) || isChatPreviewElement(el)) return false;
        if (el.closest("#crack-txt-autofill-overlay-v20,#crack-dearest-auto-panel,header,nav,[role='tablist']")) return false;
        if (formScope && !formScope.contains(el)) return false;
        if (intro && (el === intro || el.contains(intro) || !(intro.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))) return false;
        if (addBtn && (el === addBtn || el.contains(addBtn) || !(el.compareDocumentPosition(addBtn) & Node.DOCUMENT_POSITION_FOLLOWING))) return false;
        return true;
      },
    };
  }

  function isEventHeaderIconAction(btn) {
    if (!visible(btn) || isBuilderTopChromeOrDraft(btn) || isSwitchElement(btn) || btn.querySelector?.("input[type='checkbox']")) return false;
    const ariaAndTitle = `${btn.getAttribute("aria-label") || ""} ${btn.title || ""}`.trim();
    if (/(?:영상|사운드|오디오|미디어|이미지|파일)\s*(?:재생|일시\s*정지|정지|삭제|제거|미리보기)|임시\s*저장|목록|play|pause|mute|volume/i.test(ariaAndTitle)) return false;
    const r = btn.getBoundingClientRect();
    if (r.width < 14 || r.width > 62 || r.height < 14 || r.height > 62) return false;
    const t = norm(btn.textContent);
    if (t && !/^[⋯…⋮^v∨∧▾▴⌄⌃+-]+$/i.test(t)) return false;
    return Boolean(btn.querySelector("svg")) || !t || /^[⋯…⋮^v∨∧▾▴⌄⌃+-]+$/i.test(t);
  }

  function eventCardEntries() {
    // 0순위 초고속 경로: 실제 크랙 이벤트 카드 헤더의 시맨틱 ARIA 버튼(이벤트 펼치기/접기 · 이벤트 메뉴 · 이벤트 썸네일) 직접 조회
    // 전체 DOM 레이아웃 리플로우(getComputedStyle/getBoundingClientRect) 없이 0.1ms 안에 38~100개 카드를 정확히 반환합니다.
    const ariaToggles = all("button[aria-label='이벤트 펼치기'],button[aria-label='이벤트 접기']").filter((b) =>
      b.isConnected && !b.closest(".react-flow,#crack-txt-autofill-overlay-v20,#crack-dearest-auto-panel,[role='dialog'],[role='alertdialog']")
    );
    if (ariaToggles.length > 0) {
      const fastEntries = [];
      const seenFastCards = new Set();
      for (const toggleBtn of ariaToggles) {
        let row = toggleBtn.parentElement;
        for (let d = 0; row && d < 4; d++, row = row.parentElement) {
          if (row.querySelector("button[aria-label='이벤트 메뉴'],button[aria-label='이벤트 썸네일']")) break;
        }
        if (!row) row = toggleBtn.parentElement || toggleBtn;

        let card = row;
        let p = row.parentElement;
        for (let d = 0; p && p !== document.body && p !== document.documentElement && d < 7; d++, p = p.parentElement) {
          if (p.matches("fieldset,form,main")) break;
          const togglesInside = p.querySelectorAll("button[aria-label='이벤트 펼치기'],button[aria-label='이벤트 접기']");
          if (togglesInside.length > 1) break;
          if ([...p.querySelectorAll("button")].some((b) => /^(?:\+\s*)?이벤트\s*추가$/.test((b.textContent || "").trim()))) break;
          card = p;
        }
        if (seenFastCards.has(card)) continue;
        seenFastCards.add(card);

        const moreBtn = card.querySelector("button[aria-label='이벤트 메뉴']") || row.querySelector("button[aria-label='이벤트 메뉴']") || null;
        const trashBtn = null;
        const isExpanded = toggleBtn.getAttribute("aria-expanded") === "true" || toggleBtn.getAttribute("aria-label") === "이벤트 접기";
        const nameInput = isExpanded ? card.querySelector("input[placeholder*='이벤트 이름']") : null;
        const title = (nameInput && norm(nameInput.value)) || norm(row.textContent);
        const handle = card.querySelector(".dnd-item-handle,[aria-roledescription='sortable']") || null;
        const rightButtons = [moreBtn, toggleBtn].filter(Boolean);
        fastEntries.push({ card, row, handle, title, rightButtons, moreBtn, trashBtn, toggleBtn, isExpanded });
      }
      if (fastEntries.length > 0) return fastEntries;
    }

    const seenCards = new Set();
    const entries = [];
    const bounds = eventSectionBounds();

    const buildFromHeaderRow = (row, handle = null, cardHint = null, allHeaderRows = []) => {
      const rr = row.getBoundingClientRect();
      const rightButtons = all("button,[role='button']", row)
        .filter((b) => b.isConnected && !b.closest("#crack-txt-autofill-overlay-v20"))
        .filter((b) => b !== handle && (!handle || !handle.contains(b)))
        .filter(isEventHeaderIconAction)
        .filter((b) => {
          const br = b.getBoundingClientRect();
          return rr.width > 0 ? br.left >= rr.left + rr.width * 0.48 : true;
        })
        .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      if (!rightButtons.length) return null;

      let card = cardHint;
      if (!card) {
        card = row;
        let p = row.parentElement;
        for (let d = 0; p && d < 7; d++, p = p.parentElement) {
          if (!bounds.contains(p)) break;
          if (allHeaderRows.length > 1 && allHeaderRows.filter((hr) => p.contains(hr)).length > 1) break;
          if (keywordHandleNodes(p).length > 1) break;
          card = p;
          if (EVENT_REQUIRED_LABELS.every((nm) => exactText(nm, p).length >= 1)) break;
        }
      }
      if ([...seenCards].some((c) => c === card || c.contains(card) || card.contains(c))) return null;

      const trashBtn = rightButtons.find(isTrashButton) ||
        rightButtons.find((b) => /삭제|휴지통|delete|trash/i.test(`${b.getAttribute("aria-label") || ""} ${b.title || ""}`)) || null;
      const toggleBtn = rightButtons.length >= 2
        ? rightButtons[rightButtons.length - 1]
        : (rightButtons[0] !== trashBtn ? rightButtons[0] : null);
      const moreBtn = rightButtons.find((b) => b !== toggleBtn && b !== trashBtn) || null;
      const isExpanded = EVENT_REQUIRED_LABELS.every((nm) => exactText(nm, card).length >= 1);
      const nameInput = isExpanded ? eventFieldForLabel(card, "이벤트 이름", "input:not([type='file']):not([type='hidden'])") : null;
      const title = (nameInput && norm(readValue(nameInput))) || keywordTitleFromRow(row, handle);

      seenCards.add(card);
      return { card, row, handle, title, rightButtons, moreBtn, trashBtn, toggleBtn, isExpanded };
    };

    // 1순위: 이벤트 구역(소개 문구 아래 ~ '+ 이벤트 추가' 위) 안의 모든 카드 헤더 행(펼침·접힘 공통, DnD 종류 무관)
    // 주의: 연출 구역 안의 업로드된 영상/사운드 칩(우측에 '영상 재생'·'영상 삭제' 아이콘 2개 배치)을 카드 헤더로 오인하지 않도록 제외!
    const expandedRootsForFilter = eventExpandedCardRoots();
    const rawHeaderRows = all("div,header,section")
      .filter((el) => bounds.contains(el))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 260 || r.height < 26 || r.height > 148) return false;
        const txt = norm(el.textContent);
        if (/\.(?:mp4|webm|mov|mp3|wav|m4a)\b|(?:영상|사운드|비디오|오디오)(?:\s*·)?\s*\d+:\d{2}/i.test(txt)) return false;
        if (exactText("발생 조건", el).length && exactText("이벤트 프롬프트", el).length) return false;
        for (const exp of expandedRootsForFilter) {
          if (!exp.contains(el)) continue;
          const nameLbl = exactText("이벤트 이름", exp)[0];
          if (nameLbl && (nameLbl === el || nameLbl.contains(el) || Boolean(nameLbl.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))) {
            return false;
          }
        }
        const rightIcons = all("button,[role='button']", el)
          .filter(isEventHeaderIconAction)
          .filter((b) => b.getBoundingClientRect().left >= r.left + r.width * 0.52);
        if (rightIcons.length < 2) return false;
        const tops = rightIcons.map((b) => b.getBoundingClientRect().top);
        return Math.max(...tops) - Math.min(...tops) <= 26;
      });
    const headerRows = rawHeaderRows
      .filter((row) => !rawHeaderRows.some((other) => other !== row && row.contains(other)))
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

    for (const row of headerRows) {
      const handle = keywordHandleNodes(row)[0] || null;
      const entry = buildFromHeaderRow(row, handle, null, headerRows);
      if (entry) entries.push(entry);
    }

    // 2순위: 기존 DnD 핸들 기반 보강
    for (const handle of keywordHandleNodes()) {
      if (!handle.isConnected || !bounds.contains(handle)) continue;
      let row = handle.parentElement;
      for (let depth = 0; row && depth < 6; depth++, row = row.parentElement) {
        if (!bounds.contains(row) || keywordHandleNodes(row).length !== 1) continue;
        if (exactText("발생 조건", row).length && exactText("이벤트 프롬프트", row).length) break;
        const iconBtns = all("button,[role='button']", row).filter(isEventHeaderIconAction);
        if (iconBtns.length >= 1) {
          const entry = buildFromHeaderRow(row, handle, null, headerRows);
          if (entry) entries.push(entry);
          break;
        }
      }
    }

    // 3순위 폴백: 펼침 상태인 카드 루트
    for (const expanded of eventExpandedCardRoots()) {
      if ([...seenCards].some((c) => c === expanded || c.contains(expanded) || expanded.contains(c))) continue;
      const nameLabel = exactText("이벤트 이름", expanded)[0];
      const topLimit = nameLabel ? nameLabel.getBoundingClientRect().top : expanded.getBoundingClientRect().top + 110;
      const headerRow = all("div", expanded)
        .filter(visible)
        .filter((d) => {
          const r = d.getBoundingClientRect();
          return r.bottom <= topLimit + 10 && r.height >= 26 && r.height <= 130 && all("button,[role='button']", d).length >= 1;
        })
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] || expanded;
      const entry = buildFromHeaderRow(headerRow, null, expanded, headerRows);
      if (entry) entries.push(entry);
    }

    return entries.sort((a, b) => (a.card.compareDocumentPosition(b.card) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }

  const ALL_EVENT_SECTION_LABELS = [
    "이벤트 이름",
    "가려진 이벤트",
    "이벤트 재진입 가능",
    "발생 조건",
    "이벤트 연결",
    "힌트",
    "연출",
    "미디어 설명 프롬프트",
    "이벤트 프롬프트",
  ];

  const EVENT_FIELD_PLACEHOLDERS = {
    "이벤트 이름": /이벤트 이름을 입력/,
    "발생 조건": /룸메이트와 마주쳤을 때|발생 조건/,
    "힌트": /누가 있는지 확인해보세요|힌트/,
    "연출": /낡은 기숙사 복도 끝 방/,
    "미디어 설명 프롬프트": /\[영상\]:/,
    "이벤트 프롬프트": /룸메이트가 먼저 말을 건다/,
  };

  function eventFieldForLabel(card, labelText, selector) {
    if (!card) return null;
    const candidates = all(selector, card)
      .filter(visible)
      .filter((el) => !el.closest("button,[role='button']") && !isChatPreviewElement(el));
    if (!candidates.length) return null;

    // 1순위: DOM 문서 순서 기반 (라벨 래퍼 깊이가 7단 이상이어도 영향 없음 — '연출'의 미디어 업로드 헤더 구조 대응)
    const label = exactText(labelText, card).find((el) => !isChatPreviewElement(el));
    if (label) {
      const idx = ALL_EVENT_SECTION_LABELS.indexOf(labelText);
      const laterNames = idx >= 0 ? ALL_EVENT_SECTION_LABELS.slice(idx + 1) : [];
      let nextBoundary = null;
      for (const nm of laterNames) {
        const hit = exactText(nm, card).find((el) =>
          !isChatPreviewElement(el) && Boolean(label.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
        if (hit) {
          nextBoundary = hit;
          break;
        }
      }
      const between = candidates.filter((el) => {
        if (!(label.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
        if (nextBoundary && !(el.compareDocumentPosition(nextBoundary) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
        return true;
      });
      if (between[0]) return between[0];
    }

    // 2순위: 실제 크랙 이벤트 입력칸 placeholder 매칭 폴백
    const phRe = EVENT_FIELD_PLACEHOLDERS[labelText];
    if (phRe) {
      const byPh = candidates.find((el) => phRe.test(el.getAttribute("placeholder") || ""));
      if (byPh) return byPh;
    }

    // 3순위: Shadcn [data-slot='field'] 및 근접 거리 폴백
    if (label) {
      const slot = label.closest("[data-slot='field']");
      if (slot && card.contains(slot)) {
        const inSlot = all(selector, slot).filter((el) => !el.closest("button,[role='button']") && !isChatPreviewElement(el));
        if (inSlot[0]) return inSlot[0];
      }
    }
    return nearestFieldForLabel(labelText, selector, card, 360);
  }

  function eventSwitchForLabel(card, labelText) {
    const label = exactText(labelText, card)[0];
    if (!label) return null;
    const otherToggle = labelText === "가려진 이벤트" ? "이벤트 재진입 가능" : "가려진 이벤트";
    let node = label.parentElement;
    for (let depth = 0; node && node !== card && depth < 6; depth++, node = node.parentElement) {
      if (exactText(otherToggle, node).length) break;
      const switches = [];
      const seen = new Set();
      for (const el of all(SWITCH_SELECTOR, node)) {
        const ctrl = resolveSwitchControl(el);
        if (ctrl && !seen.has(ctrl.clickEl)) {
          seen.add(ctrl.clickEl);
          switches.push(ctrl);
        }
      }
      if (switches.length === 1) return switches[0];
      // 폴백: role="switch" 없는 우측 알약 토글 버튼
      const lr = label.getBoundingClientRect();
      const pills = all("button,[role='button'],label", node)
        .filter(visible)
        .filter((el) => !norm(el.textContent))
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.left > lr.right + 20 && r.width >= 22 && r.width <= 96 && r.height >= 14 && r.height <= 48;
        });
      if (pills.length === 1) return resolveSwitchControl(pills[0]);
    }
    return null;
  }

  function isEventSwitchDisabled(sw) {
    if (!sw) return false;
    for (const el of [sw.clickEl, sw.stateEl]) {
      if (!el) continue;
      if (el.disabled) return true;
      if (el.getAttribute?.("aria-disabled") === "true") return true;
      if (el.hasAttribute?.("disabled") || el.hasAttribute?.("data-disabled")) return true;
    }
    return false;
  }

  async function setEventSwitch(card, labelText, desired, itemLabel, { skipIfDisabled = false } = {}) {
    let sw = eventSwitchForLabel(card, labelText);
    if (!sw) throw new Error(`${itemLabel}: ‘${labelText}’ 스위치를 찾지 못했습니다.`);
    if (skipIfDisabled && isEventSwitchDisabled(sw)) return { skippedDisabled: true };
    if (isSwitchOn(sw) === desired) return { ok: true };
    if (isEventSwitchDisabled(sw)) {
      throw new Error(`${itemLabel}: ‘${labelText}’ 스위치가 비활성(disabled) 상태라 ${desired ? "ON" : "OFF"}으로 바꿀 수 없습니다.`);
    }

    // 1차: Radix <button role="switch">는 MAIN world 직접 클릭이 가장 빠르고 정확함 (100개 연속 처리 속도 최적화)
    if (sw.clickEl instanceof HTMLButtonElement) {
      await directMainButtonClick(sw.clickEl);
    }
    let ok = await waitFor(() => {
      const fresh = eventSwitchForLabel(card, labelText) || sw;
      if (skipIfDisabled && isEventSwitchDisabled(fresh)) return true;
      return isSwitchOn(fresh) === desired ? true : null;
    }, 240, 20);

    // 2차: 아직 안 바뀌었을 때만 실제 마우스 신뢰 클릭 폴백
    if (!ok) {
      sw = eventSwitchForLabel(card, labelText) || sw;
      if (skipIfDisabled && isEventSwitchDisabled(sw)) return { skippedDisabled: true };
      await fastClick(sw.clickEl, 30);
      ok = await waitFor(() => {
        const fresh = eventSwitchForLabel(card, labelText) || sw;
        if (skipIfDisabled && isEventSwitchDisabled(fresh)) return true;
        return isSwitchOn(fresh) === desired ? true : null;
      }, 1000, 25);
    }

    if (!ok) {
      sw = eventSwitchForLabel(card, labelText) || sw;
      if (skipIfDisabled && isEventSwitchDisabled(sw)) return { skippedDisabled: true };
      if (sw.stateEl && sw.stateEl !== sw.clickEl) {
        try { HTMLElement.prototype.click.call(sw.stateEl); } catch (_) {}
      }
      ok = await waitFor(() => {
        const fresh = eventSwitchForLabel(card, labelText) || sw;
        if (skipIfDisabled && isEventSwitchDisabled(fresh)) return true;
        return isSwitchOn(fresh) === desired ? true : null;
      }, 1200, 60);
      if (!ok) throw new Error(`${itemLabel}: ‘${labelText}’ 스위치를 ${desired ? "ON" : "OFF"}으로 바꾸지 못했습니다.`);
    }
    return { ok: true };
  }

  function eventLinkSectionBounds(card) {
    if (!card) return { label: null, nextBoundary: null };
    const label = exactText("이벤트 연결", card).find((el) => !isChatPreviewElement(el)) || null;
    if (!label) return { label: null, nextBoundary: null };
    const nextBoundary = exactText("힌트", card).find((el) =>
      !isChatPreviewElement(el) && Boolean(label.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
    ) || null;
    return { label, nextBoundary };
  }

  function isBetweenNodes(el, afterNode, beforeNode) {
    if (!afterNode || el === afterNode || afterNode.contains(el) || el.contains(afterNode)) return false;
    if (!(afterNode.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
    if (beforeNode) {
      if (el === beforeNode || beforeNode.contains(el) || el.contains(beforeNode)) return false;
      if (!(el.compareDocumentPosition(beforeNode) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
    }
    return true;
  }

  function foldEventLinkKey(value) {
    return norm(value)
      .normalize("NFKC")
      .replace(/^\d{1,3}[.)\s]+/, "")
      .replace(/\s+/g, "")
      .toLowerCase();
  }

  function isAllStartsShorthandText(value) {
    const k = foldEventLinkKey(value);
    return /^(?:전체시작설정|모든시작설정|시작설정전체|전시작설정|allstarts?)$/i.test(k);
  }

  function isEventLinkHelpButton(btn) {
    if (!(btn instanceof Element)) return false;
    const label = `${btn.getAttribute("aria-label") || ""} ${btn.getAttribute("title") || ""}`;
    if (/도움말|안내|툴팁|help|info/i.test(label)) return true;
    if (btn.getAttribute("aria-haspopup") === "dialog" && !/이벤트\s*선택/.test(norm(btn.textContent))) {
      const r = btn.getBoundingClientRect();
      if (r.width <= 40 && r.height <= 40) return true;
    }
    return false;
  }

  // 크랙 실제 DOM: 연결된 각 항목은 `<button aria-label="<항목명> 연결 끊기">항목명<svg>×</svg></button>` 형태
  function extractEventLinkSelfChip(btn, trigger = null) {
    if (!(btn instanceof Element) || !visible(btn) || btn === trigger) return null;
    if (isEventLinkHelpButton(btn)) return null;
    if (btn.matches("[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='menu']")) return null;
    const rawTxt = norm(btn.textContent).replace(/[×✕✖]+$/g, "").trim();
    if (/^이벤트\s*선택$/i.test(rawTxt)) return null;

    const aria = norm(`${btn.getAttribute("aria-label") || ""} ${btn.getAttribute("title") || ""}`);
    const mUnlink = aria.match(/^(.+?)\s*(?:연결\s*끊기|연결\s*해제|선택\s*해제)$/);
    if (mUnlink) {
      const chipName = rawTxt || norm(mUnlink[1]);
      if (chipName && !isEventLinkUnsetText(chipName)) {
        return { text: chipName, key: foldEventLinkKey(chipName), removeBtn: btn };
      }
    }

    const r = btn.getBoundingClientRect();
    if (
      rawTxt &&
      !isEventLinkUnsetText(rawTxt) &&
      !/^어느\s*이벤트\s*다음에/.test(rawTxt) &&
      !/^[?？×✕✖xX]$/.test(rawTxt) &&
      r.height >= 18 &&
      r.height <= 44 &&
      !btn.hasAttribute("aria-expanded") &&
      (Boolean(btn.querySelector("svg")) || /삭제|제거|지우기|해제|끊기|remove|clear|close/i.test(aria))
    ) {
      return { text: rawTxt, key: foldEventLinkKey(rawTxt), removeBtn: btn };
    }
    return null;
  }

  function isEventLinkChipRemoveButton(btn) {
    if (!(btn instanceof Element) || !visible(btn)) return false;
    if (isEventLinkHelpButton(btn)) return false;
    if (btn.matches("[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='menu'],[aria-expanded]")) return false;
    if (extractEventLinkSelfChip(btn)) return true;
    const label = `${btn.getAttribute("aria-label") || ""} ${btn.getAttribute("title") || ""}`;
    if (/연결\s*끊기|삭제|제거|지우기|해제|remove|clear|close/i.test(label)) return true;
    const r = btn.getBoundingClientRect();
    const txt = norm(btn.textContent);
    if (r.width <= 38 && r.height <= 38 && (/^[×✕✖xX]$/.test(txt) || (!txt && btn.querySelector("svg")))) {
      return true;
    }
    return false;
  }

  function eventLinkTrigger(card) {
    if (!card) return null;
    const { label, nextBoundary } = eventLinkSectionBounds(card);
    if (label) {
      // 1순위: DOM 문서 순서 기반 ('이벤트 연결' 뒤 ~ '힌트' 앞의 '이벤트 선택' 드롭다운 버튼)
      const between = all("button,[role='button'],[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='menu']", card)
        .filter(visible)
        .filter((b) => !isChatPreviewElement(b) && isBetweenNodes(b, label, nextBoundary))
        .filter((b) => !isEventLinkHelpButton(b) && !isEventLinkChipRemoveButton(b))
        .filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width >= 52 && r.height >= 24;
        });
      if (between.length) {
        const semantic = between.find((b) =>
          b.matches("[role='combobox'],[aria-haspopup='listbox'],[aria-haspopup='menu'],[data-slot*='trigger']") ||
          /^이벤트\s*선택$/.test(norm(b.textContent))
        );
        if (semantic) return semantic;
        return between
          .slice()
          .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
      }
    }

    // 2순위: 카드 내 '이벤트 선택' 문구 컨트롤 직접 매칭 폴백
    const byText = all("button,[role='button'],[role='combobox']", card)
      .filter(visible)
      .filter((b) => !isChatPreviewElement(b) && !isEventLinkHelpButton(b))
      .find((b) => /^이벤트\s*선택/.test(norm(b.textContent)));
    if (byText) return byText;

    // 3순위: 조상 탐색 폴백 (깊이 12단계 허용)
    if (label) {
      let node = label.parentElement;
      for (let depth = 0; node && node !== card && depth < 12; depth++, node = node.parentElement) {
        if (exactText("발생 조건", node).length || exactText("힌트", node).length) break;
        const btns = all("button,[role='button'],[role='combobox'],[aria-haspopup]", node)
          .filter(visible)
          .filter((b) => !isEventLinkHelpButton(b) && !isEventLinkChipRemoveButton(b))
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width >= 52 && r.height >= 24;
          })
          .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width);
        if (btns.length) return btns[0];
      }
    }
    return null;
  }

  function readEventLinkValueText(card) {
    const trigger = eventLinkTrigger(card);
    const parts = [];
    if (trigger) parts.push(norm(trigger.textContent));
    const { label, nextBoundary } = eventLinkSectionBounds(card);
    if (label) {
      const sliceTexts = leafTexts(card)
        .filter((el) => isBetweenNodes(el, label, nextBoundary))
        .map((el) => norm(el.textContent))
        .filter((t) => t && !/^어느 이벤트 다음에 열릴지 골라주세요/.test(t));
      parts.push(...sliceTexts);
    }
    return [...new Set(parts.filter(Boolean))].join(" | ");
  }

  function isEventLinkUnsetText(txt) {
    const t = norm(txt).replace(/\s*\|\s*/g, " ").trim();
    return !t || /^(?:이벤트\s*선택|선택\s*안\s*함|연결\s*안\s*함|없음|선택)$/i.test(t);
  }

  function readEventLinkState(card) {
    const trigger = eventLinkTrigger(card);
    const { label, nextBoundary } = eventLinkSectionBounds(card);
    const chipsWithRemove = [];
    const seenChipNodes = new Set();

    if (label) {
      const candBtns = all("button,[role='button']", card)
        .filter((b) => b !== trigger && isBetweenNodes(b, label, nextBoundary) && !isEventLinkHelpButton(b) && visible(b));

      // 1순위: 크랙 실제 구조 — 칩 자체가 `<button aria-label="<이름> 연결 끊기">이름<svg></svg></button>`
      for (const b of candBtns) {
        const selfChip = extractEventLinkSelfChip(b, trigger);
        if (selfChip && selfChip.key && !seenChipNodes.has(b)) {
          seenChipNodes.add(b);
          chipsWithRemove.push(selfChip);
        }
      }

      // 2순위 폴백: 래퍼 안의 작은 삭제(×) 아이콘 버튼 구조
      const iconRmBtns = candBtns.filter((b) => !seenChipNodes.has(b) && isEventLinkChipRemoveButton(b));
      for (const rm of iconRmBtns) {
        let chipBox = rm.parentElement;
        for (let d = 0; chipBox && chipBox !== card && d < 3; d++, chipBox = chipBox.parentElement) {
          const cr = chipBox.getBoundingClientRect();
          if (cr.height > 54 || cr.width > 380) break;
          const innerRms = iconRmBtns.filter((other) => chipBox.contains(other));
          if (innerRms.length !== 1) break;
          const rawChipText = norm(chipBox.textContent).replace(/[×✕✖]+$/g, "").trim();
          if (rawChipText && !isEventLinkUnsetText(rawChipText) && !/^어느 이벤트 다음에/.test(rawChipText)) {
            if (!seenChipNodes.has(chipBox)) {
              seenChipNodes.add(chipBox);
              chipsWithRemove.push({
                text: rawChipText,
                key: foldEventLinkKey(rawChipText),
                removeBtn: rm,
              });
            }
            break;
          }
        }
      }
    }

    const leafTokens = [];
    if (label) {
      for (const el of leafTexts(card)) {
        if (!isBetweenNodes(el, label, nextBoundary)) continue;
        const t = norm(el.textContent).replace(/[×✕✖]+$/g, "").trim();
        if (!t || /^어느 이벤트 다음에 열릴지 골라주세요/.test(t) || /^[?？×✕✖]$/.test(t)) continue;
        if (isEventLinkUnsetText(t)) continue;
        leafTokens.push(t);
      }
    }
    const triggerText = norm(trigger?.textContent || "").replace(/[×✕✖]+$/g, "").trim();
    if (triggerText && !isEventLinkUnsetText(triggerText) && !leafTokens.includes(triggerText)) {
      leafTokens.push(triggerText);
    }

    const fullText = readEventLinkValueText(card);
    const hasSummaryOverflow = /(?:외\s*\d+\s*개|\+\s*\d+\s*$|\d+\s*개\s*선택)/.test(fullText);

    const tokenKeys = new Set();
    for (const c of chipsWithRemove) if (c.key) tokenKeys.add(c.key);
    if (chipsWithRemove.length === 0) {
      for (const tok of leafTokens) {
        const stripped = tok.replace(/\s*외\s*\d+\s*개.*$/, "").trim();
        for (const piece of stripped.split(/\s*[|,、]\s*/)) {
          const k = foldEventLinkKey(piece);
          if (k && !isEventLinkUnsetText(piece)) tokenKeys.add(k);
        }
      }
    }

    let estimatedCount = 0;
    if (chipsWithRemove.length > 0) {
      estimatedCount = chipsWithRemove.length;
    } else if (!isEventLinkUnsetText(fullText)) {
      const mTotal = fullText.match(/(\d+)\s*개\s*선택/);
      const mExtra = fullText.match(/외\s*(\d+)\s*개/);
      if (mTotal) estimatedCount = Number(mTotal[1]) || 0;
      else if (mExtra) estimatedCount = 1 + (Number(mExtra[1]) || 0);
      else estimatedCount = tokenKeys.size;
    }

    return {
      trigger,
      fullText,
      chipsWithRemove,
      leafTokens,
      tokenKeys,
      hasSummaryOverflow,
      estimatedCount,
      isUnset: estimatedCount === 0 && chipsWithRemove.length === 0 && tokenKeys.size === 0,
    };
  }

  function isParentEventLinked(card, wantedName) {
    const wanted = norm(wantedName);
    const wKey = foldEventLinkKey(wanted);
    if (!wKey) return false;
    const st = readEventLinkState(card);
    return st.tokenKeys.has(wKey);
  }

  function isValidEventPopupBox(el, card = null) {
    if (!(el instanceof HTMLElement) || !visible(el)) return false;
    if (isBuilderTopChromeOrDraft(el)) return false;
    if (el.closest("#crack-txt-autofill-overlay-v20,#crack-dearest-auto-panel,.react-flow,header,nav,[role='tablist']") || isChatPreviewElement(el)) return false;
    if (card && (el === card || el.contains(card))) return false;
    if (exactText("발생 조건", el).length || exactText("이벤트 프롬프트", el).length) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 96 && r.width <= 660 && r.height >= 40 && r.height <= 820;
  }

  function findOpenEventLinkPopup(trigger, card = null, beforeFloating = null) {
    const ctrlId = trigger?.getAttribute?.("aria-controls") || trigger?.getAttribute?.("aria-owns");
    if (ctrlId) {
      for (const id of ctrlId.split(/\s+/).filter(Boolean)) {
        const byId = document.getElementById(id);
        if (byId && visible(byId) && !byId.closest("#crack-txt-autofill-overlay-v20")) return byId;
      }
    }

    const semanticSelector = [
      "[role='listbox']",
      "[role='menu']",
      "[data-radix-popper-content-wrapper]",
      "[data-radix-menu-content]",
      "[data-radix-select-viewport]",
      "[data-floating-ui-portal]",
      "[data-floating-ui-portal] > *",
      "[data-base-ui-portal]",
      "[data-base-ui-portal] > *",
      "[cmdk-list]",
      "[data-slot='select-content']",
      "[data-slot='popover-content']",
      "[data-slot='dropdown-menu-content']",
      "[data-slot='command-list']",
    ].join(",");

    const semanticPopups = all(semanticSelector).filter((el) => isValidEventPopupBox(el, card));
    if (semanticPopups.length) {
      const fresh = beforeFloating ? semanticPopups.filter((el) => !beforeFloating.has(el)) : [];
      if (fresh.length) return fresh[fresh.length - 1];
      const withEventGroup = semanticPopups.filter((el) => {
        const txt = norm(el.textContent);
        return txt.includes("이벤트") || txt.includes("시작 설정");
      });
      if (withEventGroup.length) return withEventGroup[withEventGroup.length - 1];
      return semanticPopups[semanticPopups.length - 1];
    }

    // 트리거 클릭 직후 새로 나타난 플로팅 컨테이너 탐지 (커스텀 포털/절대좌표 div 대응)
    if (beforeFloating) {
      const newlyVisible = all("div,ul,section")
        .filter((el) => !beforeFloating.has(el) && isValidEventPopupBox(el, card))
        .filter((el) => {
          const txt = norm(el.textContent);
          return txt.includes("시작 설정") || txt.includes("이벤트");
        });
      const outerNew = newlyVisible.filter((el) => !newlyVisible.some((other) => other !== el && other.contains(el)));
      if (outerNew.length) return outerNew[outerNew.length - 1];
    }

    // 실제 크랙 '이벤트 선택' 드롭다운('시작 설정' + '이벤트' 두 섹션 헤더가 뜬 팝오버) 전 태그 탐지 폴백
    const evHeaders = all("*")
      .filter(visible)
      .filter((el) => {
        if (isChatPreviewElement(el) || el.closest("a[href],[role='tablist'],.react-flow,#crack-txt-autofill-overlay-v20")) return false;
        if (norm(el.textContent) !== "이벤트") return false;
        return ![...el.children].some((ch) => visible(ch) && norm(ch.textContent) === "이벤트");
      });
    for (const evHdr of evHeaders) {
      let box = evHdr.parentElement;
      for (let d = 0; box && d < 8; d++, box = box.parentElement) {
        if (!isValidEventPopupBox(box, card)) continue;
        if (norm(box.textContent).includes("시작 설정")) return box;
      }
    }

    const dialogs = visibleDialogs().filter((d) => !card || !d.contains(card));
    return dialogs[dialogs.length - 1] || null;
  }

  function deepestExactNodesIn(root, targetText) {
    const wanted = norm(targetText);
    const wKey = foldEventLinkKey(wanted);
    if (!root || !wanted) return [];
    const stripNum = (s) => s.replace(/^\d{1,3}[.)\s]+/, "");
    const matchesTarget = (t) => t === wanted || stripNum(t) === wanted || (wKey && foldEventLinkKey(t) === wKey);
    return all("*", root)
      .filter(visible)
      .filter((el) => {
        const t = norm(el.textContent);
        if (!matchesTarget(t)) return false;
        return ![...el.children].some((ch) => {
          if (!visible(ch)) return false;
          return matchesTarget(norm(ch.textContent));
        });
      });
  }

  function promoteToSingleOptionRow(node, popup, wantedName) {
    if (!node) return null;
    const wanted = norm(wantedName);
    const wKey = foldEventLinkKey(wanted);
    const stripNum = (s) => s.replace(/^\d{1,3}[.)\s]+/, "");
    const matchesTarget = (t) => t === wanted || stripNum(t) === wanted || (wKey && foldEventLinkKey(t) === wKey);
    let best = node;
    let cur = node.parentElement;
    for (let d = 0; cur && cur !== popup && d < 4; d++, cur = cur.parentElement) {
      if (!visible(cur)) break;
      const t = norm(cur.textContent);
      const cr = cur.getBoundingClientRect();
      if (!matchesTarget(t)) break;
      if (cr.height > 72) break;
      best = cur;
      if (cur.matches("[role='option'],[role='menuitem'],[role='menuitemradio'],[role='menuitemcheckbox'],[cmdk-item],[data-radix-collection-item],[data-slot*='item'],button,li,a,label")) {
        return cur;
      }
    }
    return best;
  }

  function isEffectivelyVisibleInside(el, stopAt) {
    if (!(el instanceof Element)) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    let cur = el;
    while (cur && cur !== document.documentElement) {
      const st = getComputedStyle(cur);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity ?? 1) <= 0.05) {
        return false;
      }
      if (cur === stopAt) break;
      cur = cur.parentElement;
    }
    return true;
  }

  function listPopupOptionRows(popup) {
    if (!popup) return [];
    const isGroupHeaderOrEmpty = (el) => {
      if (el.getAttribute?.("role") === "separator") return true;
      const t = norm(el.textContent);
      return !t ||
        t === "시작 설정" ||
        t === "이벤트" ||
        /연결할\s*수\s*있는\s*이벤트가\s*없어요|시작\s*설정이\s*없어요|모두\s*연결했어요/.test(t) ||
        /^(취소|닫기|확인|적용)$/.test(t);
    };
    const rows = all("[role='option'],[role='menuitem'],[role='menuitemradio'],[role='menuitemcheckbox'],[cmdk-item],[data-radix-collection-item],[data-slot*='item'],button,li,label", popup)
      .filter(visible)
      .filter((el) => !isGroupHeaderOrEmpty(el));
    return rows.filter((r) => !rows.some((o) => o !== r && r.contains(o)));
  }

  function isEventPopupOptionChecked(opt, popup = null) {
    if (!(opt instanceof Element)) return false;
    if (opt.getAttribute("aria-checked") === "true") return true;
    if (opt.getAttribute("data-state") === "checked") return true;
    const input = opt.querySelector("input[type='checkbox'],input[type='radio']");
    if (input instanceof HTMLInputElement) return Boolean(input.checked);
    const innerChecked = opt.querySelector("[aria-checked='true'],[data-state='checked']");
    if (innerChecked) return true;

    const visibleSvgs = all("svg", opt).filter((svg) => isEffectivelyVisibleInside(svg, opt));
    if (!visibleSvgs.length) return false;
    for (const svg of visibleSvgs) {
      const cls = `${svg.getAttribute("class") || ""} ${svg.parentElement?.getAttribute("class") || ""} ${svg.parentElement?.getAttribute("data-slot") || ""}`;
      if (/lucide-check|\bcheck\b|indicator/i.test(cls)) return true;
      const html = svg.innerHTML || "";
      if (/20\s+6\s+9\s+17|M20\s*6\s*9\s*17|4\s+12|5\s+13\s+4|5\s+12\s+5\s+5/i.test(html)) return true;
    }
    if (popup) {
      const siblings = listPopupOptionRows(popup);
      if (siblings.length >= 2 && siblings.some((sib) => sib !== opt && all("svg", sib).filter((s) => isEffectivelyVisibleInside(s, sib)).length === 0)) {
        return true;
      }
    }
    return false;
  }

  function listStartOptionNamesInPopup(popup) {
    if (!popup) return [];
    const startHdr = deepestExactNodesIn(popup, "시작 설정")[0] || null;
    const evHdr = deepestExactNodesIn(popup, "이벤트")[0] || null;
    const rows = listPopupOptionRows(popup).filter((el) => {
      if (startHdr && !(startHdr.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
      if (evHdr && !(el.compareDocumentPosition(evHdr) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
      return true;
    });
    const seen = new Set();
    const names = [];
    for (const r of rows) {
      const t = norm(r.textContent).replace(/^\d{1,3}[.)\s]+/, "").trim();
      const k = foldEventLinkKey(t);
      if (!t || !k || seen.has(k)) continue;
      seen.add(k);
      names.push(t);
    }
    return names;
  }

  function findEventOptionInPopup(popup, wantedName, options = false) {
    if (!popup) return null;
    const wantUnlink = typeof options === "boolean" ? options : Boolean(options?.wantUnlink);
    const preferStartSection = typeof options === "object" && Boolean(options?.preferStartSection);
    const wanted = norm(wantedName);
    const wKey = foldEventLinkKey(wanted);
    const stripNum = (s) => s.replace(/^\d{1,3}[.)\s]+/, "");
    const startSectionHdr = deepestExactNodesIn(popup, "시작 설정")[0] || null;
    const evSectionHdr = deepestExactNodesIn(popup, "이벤트")[0] || null;
    const isGroupHeaderOrEmpty = (el) => {
      if (el.getAttribute?.("role") === "separator") return true;
      const t = norm(el.textContent);
      return t === "시작 설정" ||
        t === "이벤트" ||
        /연결할\s*수\s*있는\s*이벤트가\s*없어요|시작\s*설정이\s*없어요|모두\s*연결했어요/.test(t) ||
        /^(취소|닫기)$/.test(t);
    };
    const rawItems = all("[role='option'],[role='menuitem'],[role='menuitemradio'],[role='menuitemcheckbox'],[cmdk-item],[data-radix-collection-item],[data-slot*='item'],button,li,a,label", popup)
      .filter(visible)
      .filter((el) => !isGroupHeaderOrEmpty(el));

    if (wantUnlink) {
      return rawItems.find((el) => /^(?:선택\s*안\s*함|연결\s*안\s*함|없음|연결\s*해제|이벤트\s*선택)$/i.test(norm(el.textContent))) || null;
    }

    const isInStartSection = (el) => {
      const afterStart = !startSectionHdr || Boolean(startSectionHdr.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
      const beforeEvent = !evSectionHdr || Boolean(el.compareDocumentPosition(evSectionHdr) & Node.DOCUMENT_POSITION_FOLLOWING);
      return afterStart && beforeEvent;
    };
    const isAfterEventHdr = (el) => !evSectionHdr || Boolean(evSectionHdr.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);

    const preferredPool = preferStartSection
      ? rawItems.filter(isInStartSection)
      : rawItems.filter(isAfterEventHdr);
    const secondaryPool = preferStartSection
      ? rawItems.filter(isAfterEventHdr)
      : rawItems.filter(isInStartSection);

    const matchExact = (list) =>
      list.find((el) => norm(el.textContent) === wanted) ||
      list.find((el) => stripNum(norm(el.textContent)) === wanted) ||
      list.find((el) => wKey && foldEventLinkKey(el.textContent) === wKey) ||
      null;

    const hitPreferred = matchExact(preferredPool);
    if (hitPreferred) return hitPreferred;

    const leafHits = deepestExactNodesIn(popup, wanted)
      .filter((el) => el !== startSectionHdr && el !== evSectionHdr && !isGroupHeaderOrEmpty(el))
      .sort((a, b) => {
        const aPref = preferStartSection ? (isInStartSection(a) ? 0 : 1) : (isAfterEventHdr(a) ? 0 : 1);
        const bPref = preferStartSection ? (isInStartSection(b) ? 0 : 1) : (isAfterEventHdr(b) ? 0 : 1);
        return aPref - bPref;
      });
    if (leafHits[0]) return promoteToSingleOptionRow(leafHits[0], popup, wanted);

    return matchExact(secondaryPool) ||
      matchExact(rawItems) ||
      preferredPool.find((el) => norm(el.textContent).includes(wanted) && norm(el.textContent).length <= wanted.length + 16) ||
      rawItems.find((el) => norm(el.textContent).includes(wanted) && norm(el.textContent).length <= wanted.length + 16) ||
      null;
  }

  async function scrollOptionIntoPopupView(popup, opt) {
    if (!opt) return;
    let scrolledInside = false;
    let scroller = opt.parentElement;
    while (scroller && scroller !== document.body && scroller !== document.documentElement) {
      const st = getComputedStyle(scroller);
      if ((/auto|scroll|overlay/.test(st.overflowY) || scroller === popup) && scroller.scrollHeight > scroller.clientHeight + 4) {
        const sr = scroller.getBoundingClientRect();
        const or = opt.getBoundingClientRect();
        const delta = (or.top + or.height / 2) - (sr.top + sr.height / 2);
        if (Math.abs(delta) > 4) {
          scroller.scrollTop += delta;
          scrolledInside = true;
        }
        break;
      }
      if (scroller === popup) break;
      scroller = scroller.parentElement;
    }
    const r = opt.getBoundingClientRect();
    const safeTop = Math.max(12, stickyTopChromeBottom() + 12);
    let scrolledViewport = false;
    if (!scrolledInside && (r.top < safeTop || r.bottom > innerHeight - 12)) {
      try { opt.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); }
      catch (_) { opt.scrollIntoView({ block: "center", inline: "nearest" }); }
      scrolledViewport = true;
    }
    if (scrolledInside || scrolledViewport) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await sleep(16);
    }
  }

  async function clickPopupElementAtPoint(el, delay = 35) {
    assertRunning();
    if (!el || isDraftOrTopActionHeader(el)) return false;
    const box = document.getElementById("crack-txt-autofill-overlay-v20");
    const dearestBox = document.getElementById("crack-dearest-auto-panel");
    const prev = box?.style.visibility || "";
    const prevDearest = dearestBox?.style.visibility || "";
    if (box) box.style.visibility = "hidden";
    if (dearestBox) dearestBox.style.visibility = "hidden";
    try {
      let r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      let x = Math.max(2, Math.min(innerWidth - 3, r.left + r.width / 2));
      let y = Math.max(2, Math.min(innerHeight - 3, r.top + r.height / 2));
      let hit = document.elementFromPoint(x, y);
      if (hit && !(el === hit || el.contains(hit) || hit.contains(el)) && isBuilderTopChromeOrDraft(hit)) {
        try { el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); }
        catch (_) { el.scrollIntoView({ block: "center", inline: "nearest" }); }
        await new Promise((resolve) => requestAnimationFrame(resolve));
        await sleep(16);
        r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        x = Math.max(2, Math.min(innerWidth - 3, r.left + r.width / 2));
        y = Math.max(2, Math.min(innerHeight - 3, r.top + r.height / 2));
        hit = document.elementFromPoint(x, y);
      }
      if (hit && !(el === hit || el.contains(hit) || hit.contains(el)) && isBuilderTopChromeOrDraft(hit)) {
        if (!(el instanceof HTMLButtonElement && await directMainButtonClick(el))) {
          nativeTabClick(el);
        }
      } else {
        await trustedPointClick(x, y);
      }
    } finally {
      if (box) box.style.visibility = prev;
      if (dearestBox) dearestBox.style.visibility = prevDearest;
    }
    if (delay > 0) await sleep(delay);
    return true;
  }

  function dispatchRadixPointerOpen(el) {
    if (!(el instanceof Element)) return false;
    try {
      const r = el.getBoundingClientRect();
      const opts = {
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 0,
        buttons: 1,
        clientX: r.left + Math.max(2, r.width / 2),
        clientY: r.top + Math.max(2, r.height / 2),
      };
      el.dispatchEvent(new PointerEvent("pointerdown", { ...opts, pointerType: "mouse", isPrimary: true }));
      el.dispatchEvent(new MouseEvent("mousedown", opts));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function openEventLinkPopupForCard(card, beforeFloating) {
    let trigger = eventLinkTrigger(card);
    if (!trigger) return null;

    const existing = findOpenEventLinkPopup(trigger, card, beforeFloating);
    if (existing) return existing;

    // 0차 초고속: 크랙의 Radix DropdownMenuTrigger(aria-haspopup="menu")는 pointerdown에서 즉시 열림
    dispatchRadixPointerOpen(trigger);
    let popup = await waitFor(() => findOpenEventLinkPopup(eventLinkTrigger(card) || trigger, card, beforeFloating), 110, 15);
    if (popup) return popup;

    // 1차: 화면 안이면 불필요한 스크롤 없이 즉시 실제 마우스 신뢰 클릭 (pointerdown+pointerup+click 모두 발생)
    await fastClick(trigger, 25);
    popup = await waitFor(() => findOpenEventLinkPopup(eventLinkTrigger(card) || trigger, card, beforeFloating), 900, 20);
    if (popup) return popup;

    // 이미 열린 상태(aria-expanded / data-state=open)가 아닐 때만 보조 열기 시도 (열린 메뉴 재클릭 닫힘 방지)
    trigger = eventLinkTrigger(card) || trigger;
    const seemsOpen = trigger.getAttribute("aria-expanded") === "true" || trigger.getAttribute("data-state") === "open";
    if (!seemsOpen) {
      if (trigger instanceof HTMLButtonElement) await directMainButtonClick(trigger);
      else { try { HTMLElement.prototype.click.call(trigger); } catch (_) {} }
      popup = await waitFor(() => findOpenEventLinkPopup(eventLinkTrigger(card) || trigger, card, beforeFloating), 800, 20);
      if (popup) return popup;
    }

    trigger = eventLinkTrigger(card) || trigger;
    trigger.focus?.({ preventScroll: true });
    dispatchKeyDown(trigger, "ArrowDown");
    return await waitFor(() => findOpenEventLinkPopup(eventLinkTrigger(card) || trigger, card, beforeFloating), 700, 20);
  }

  async function closeEventLinkPopupIfOpen(card, beforeFloating) {
    const getOpen = () => findOpenEventLinkPopup(eventLinkTrigger(card), card, beforeFloating);
    if (!getOpen()) return;
    dispatchKeyDown(document.activeElement || document.body, "Escape");
    await sleep(25);
    if (!getOpen()) return;
    const { label } = eventLinkSectionBounds(card);
    if (label && visible(label)) {
      await clickPopupElementAtPoint(label, 35);
    }
    if (getOpen()) {
      dispatchKeyDown(document.body, "Escape");
      await sleep(25);
    }
  }

  async function unlinkOneEventChip(chip, card) {
    const rmBtn = chip?.removeBtn;
    if (!rmBtn || !rmBtn.isConnected) return true;
    const beforeCount = readEventLinkState(card).chipsWithRemove.length;
    if (rmBtn instanceof HTMLButtonElement) {
      await directMainButtonClick(rmBtn);
    }
    let removed = await waitFor(() => {
      if (!rmBtn.isConnected) return true;
      const st = readEventLinkState(card);
      return (!st.tokenKeys.has(chip.key) || st.chipsWithRemove.length < beforeCount) ? true : null;
    }, 450, 40);
    if (!removed && rmBtn.isConnected) {
      await click(rmBtn, 120);
      removed = await waitFor(() => {
        if (!rmBtn.isConnected) return true;
        const st = readEventLinkState(card);
        return (!st.tokenKeys.has(chip.key) || st.chipsWithRemove.length < beforeCount) ? true : null;
      }, 900, 50);
    }
    return Boolean(removed);
  }

  async function setEventParentLinks(card, parentNames, itemLabel, { allEventFoldedKeys = null, knownStartNames = [] } = {}) {
    const rawTargets = Array.isArray(parentNames)
      ? parentNames
      : (parentNames ? [parentNames] : []);
    const cleanTargets = [];
    const seenTargetKeys = new Set();
    for (const raw of rawTargets) {
      const t = norm(raw);
      if (!t || isEventLinkUnsetText(t)) continue;
      const k = foldEventLinkKey(t);
      if (!k || seenTargetKeys.has(k)) continue;
      seenTargetKeys.add(k);
      cleanTargets.push(t);
    }

    const trigger = eventLinkTrigger(card);
    if (!trigger) {
      if (!cleanTargets.length) return;
      throw new Error(`${itemLabel}: ‘이벤트 연결’ 선택 버튼을 찾지 못했습니다.`);
    }

    const hasWildcardAllStarts = cleanTargets.some(isAllStartsShorthandText);
    const initialState = readEventLinkState(card);

    // 0) 목표가 비어 있을 때: 카드의 연결 끊기(×) 칩을 직접 제거하면 드롭다운을 열 필요 없이 즉시 완료
    if (!cleanTargets.length) {
      if (initialState.isUnset) return;
      for (let guard = 0; guard < 24; guard++) {
        const curState = readEventLinkState(card);
        const firstChip = curState.chipsWithRemove[0];
        if (!firstChip) break;
        const ok = await unlinkOneEventChip(firstChip, card);
        if (!ok) break;
      }
      if (readEventLinkState(card).isUnset) return;
    }

    // 0-b) 카드 화면에 표시된 칩만으로 이미 목표 목록과 정확히 일치하면 드롭다운을 열지 않고 즉시 통과
    if (
      cleanTargets.length > 0 &&
      !hasWildcardAllStarts &&
      !initialState.hasSummaryOverflow &&
      initialState.estimatedCount === cleanTargets.length &&
      cleanTargets.every((t) => isParentEventLinked(card, t)) &&
      initialState.chipsWithRemove.every((c) => seenTargetKeys.has(c.key))
    ) {
      return;
    }

    // 1) 카드 바깥에 연결 끊기(×) 칩 중 목표 목록에 없는 항목부터 제거
    if (!hasWildcardAllStarts && initialState.chipsWithRemove.length > 0) {
      for (let guard = 0; guard < 24; guard++) {
        const curState = readEventLinkState(card);
        const unwantedChip = curState.chipsWithRemove.find((c) => !seenTargetKeys.has(c.key));
        if (!unwantedChip) break;
        const ok = await unlinkOneEventChip(unwantedChip, card);
        if (!ok) break;
      }
      const afterUnlink = readEventLinkState(card);
      if (
        cleanTargets.length > 0 &&
        !afterUnlink.hasSummaryOverflow &&
        afterUnlink.estimatedCount === cleanTargets.length &&
        cleanTargets.every((t) => isParentEventLinked(card, t)) &&
        afterUnlink.chipsWithRemove.every((c) => seenTargetKeys.has(c.key))
      ) {
        return;
      }
    }

    const snapshotFloating = () => new Set(all("div,ul,section,[role='menu'],[role='listbox']").filter(visible));
    let beforeFloating = snapshotFloating();
    let popup = null;

    const ensureOpenPopup = async () => {
      const cur = findOpenEventLinkPopup(eventLinkTrigger(card) || trigger, card, beforeFloating);
      if (cur) return cur;
      beforeFloating = snapshotFloating();
      const reopened = await openEventLinkPopupForCard(card, beforeFloating);
      if (!reopened) throw new Error(`${itemLabel}: ‘이벤트 연결’ 드롭다운 목록이 열리지 않았습니다.`);
      return reopened;
    };

    if (!cleanTargets.length) {
      popup = await openEventLinkPopupForCard(card, beforeFloating);
      if (popup) {
        const noneOpt = findEventOptionInPopup(popup, "", { wantUnlink: true });
        if (noneOpt) {
          await scrollOptionIntoPopupView(popup, noneOpt);
          await clickPopupElementAtPoint(noneOpt, 140);
        } else {
          for (const row of listPopupOptionRows(popup)) {
            if (isEventPopupOptionChecked(row, popup)) {
              await scrollOptionIntoPopupView(popup, row);
              await clickPopupElementAtPoint(row, 130);
            }
          }
        }
        await closeEventLinkPopupIfOpen(card, beforeFloating);
      }
      return;
    }

    // '전체 시작설정' 약어가 있으면 (파싱된 시작 설정 이름 ∪ 이미 연결된 비-이벤트 칩 ∪ 팝업 '시작 설정' 구역) 합집합으로 확장
    // (크랙은 이미 연결된 시작 설정을 팝업 목록에서 제외하므로, 기존 칩까지 합쳐야 누락·역해제가 생기지 않음)
    let resolvedTargets = cleanTargets;
    if (hasWildcardAllStarts) {
      popup = await ensureOpenPopup();
      const popupStartOptions = listStartOptionNamesInPopup(popup);
      const existingStartChips = readEventLinkState(card).chipsWithRemove
        .filter((c) => c.key && (!allEventFoldedKeys || !allEventFoldedKeys.has(c.key)))
        .map((c) => c.text);
      const allStartPool = [];
      const seenStartKeys = new Set();
      for (const nm of [...(knownStartNames || []), ...existingStartChips, ...popupStartOptions]) {
        const cleanNm = norm(nm);
        const k = foldEventLinkKey(cleanNm);
        if (!cleanNm || !k || seenStartKeys.has(k)) continue;
        seenStartKeys.add(k);
        allStartPool.push(cleanNm);
      }
      const merged = [];
      const mergedKeys = new Set();
      for (const t of cleanTargets) {
        const list = isAllStartsShorthandText(t) ? allStartPool : [t];
        for (const sub of list) {
          const k = foldEventLinkKey(sub);
          if (k && !mergedKeys.has(k)) {
            mergedKeys.add(k);
            merged.push(sub);
          }
        }
      }
      resolvedTargets = merged;
      const desiredWildcardKeys = new Set(resolvedTargets.map(foldEventLinkKey));
      if (readEventLinkState(card).chipsWithRemove.some((c) => !desiredWildcardKeys.has(c.key))) {
        await closeEventLinkPopupIfOpen(card, beforeFloating);
        for (let guard = 0; guard < 24; guard++) {
          const curState = readEventLinkState(card);
          const unwantedChip = curState.chipsWithRemove.find((c) => !desiredWildcardKeys.has(c.key));
          if (!unwantedChip) break;
          const ok = await unlinkOneEventChip(unwantedChip, card);
          if (!ok) break;
        }
      }
    }
    const desiredKeys = new Set(resolvedTargets.map(foldEventLinkKey));

    const findPopupSearchInput = (popEl) =>
      all("input:not([type='hidden']):not([type='file']):not([type='checkbox']):not([type='radio'])", popEl).find(visible) || null;

    // 2-b) 만약 체크박스형 팝업 UI에서 목표 목록에 없는 체크 항목이 남아 있으면 해제
    if (popup && findOpenEventLinkPopup(eventLinkTrigger(card) || trigger, card, beforeFloating)) {
      const searchInputInitial = findPopupSearchInput(popup);
      if (searchInputInitial && readValue(searchInputInitial)) {
        nativeSetValue(searchInputInitial, "");
        await sleep(80);
      }
      for (const row of listPopupOptionRows(popup)) {
        const rowKey = foldEventLinkKey(row.textContent);
        if (!rowKey || desiredKeys.has(rowKey)) continue;
        if (isEventPopupOptionChecked(row, popup)) {
          await scrollOptionIntoPopupView(popup, row);
          await clickPopupElementAtPoint(row, 140);
          popup = findOpenEventLinkPopup(eventLinkTrigger(card) || trigger, card, beforeFloating) || popup;
        }
      }
    }

    // 3) 목표 항목들을 순서대로 선택
    //    주의: 크랙의 Radix DropdownMenu는 이미 연결된 항목을 드롭다운 목록에서 아예 제외하며,
    //    항목 1개를 클릭할 때마다 칩이 추가되고 팝업이 즉시 닫히므로 루프 맨 앞에서 이미 연결 여부를 먼저 확인해야 합니다.
    for (const wanted of resolvedTargets) {
      if (isParentEventLinked(card, wanted)) continue;

      const wKey = foldEventLinkKey(wanted);
      const preferStartSection = !allEventFoldedKeys || !allEventFoldedKeys.has(wKey);

      popup = await ensureOpenPopup();
      const searchInput = findPopupSearchInput(popup);
      if (searchInput) {
        nativeSetValue(searchInput, wanted);
        await sleep(110);
      }

      let opt = await waitFor(
        () => findEventOptionInPopup(
          findOpenEventLinkPopup(eventLinkTrigger(card) || trigger, card, beforeFloating) || popup,
          wanted,
          { preferStartSection }
        ),
        1800,
        25
      );
      if (!opt) {
        if (isParentEventLinked(card, wanted)) continue;
        const sample = norm(popup.textContent).slice(0, 160);
        await closeEventLinkPopupIfOpen(card, beforeFloating);
        throw new Error(`${itemLabel}: 이벤트 연결 목록에서 ‘${wanted}’을(를) 찾지 못했습니다. (감지된 목록: ${sample || "비어 있음"})`);
      }

      if (isEventPopupOptionChecked(opt, popup) || isParentEventLinked(card, wanted)) {
        continue;
      }

      const beforeLinkState = readEventLinkState(card);
      await scrollOptionIntoPopupView(popup, opt);
      await clickPopupElementAtPoint(opt, 30);

      const openDlg = visibleDialogs().find((d) => !card.contains(d) && !d.contains(card));
      if (openDlg && openDlg.contains(opt)) {
        const applyBtn = all("button", openDlg).filter(visible).find((b) => !b.disabled && /^(확인|선택|적용|완료)$/.test(norm(b.textContent)));
        if (applyBtn) await clickPopupElementAtPoint(applyBtn, 35);
      }

      const didSelectReflect = () => {
        if (isParentEventLinked(card, wanted)) return true;
        const curState = readEventLinkState(card);
        if (curState.estimatedCount > beforeLinkState.estimatedCount) return true;
        if (curState.hasSummaryOverflow && curState.fullText !== beforeLinkState.fullText) return true;
        const livePopup = findOpenEventLinkPopup(eventLinkTrigger(card) || trigger, card, beforeFloating);
        if (livePopup) {
          const liveOpt = findEventOptionInPopup(livePopup, wanted, { preferStartSection });
          if (liveOpt && isEventPopupOptionChecked(liveOpt, livePopup)) return true;
        }
        return null;
      };

      let linked = await waitFor(didSelectReflect, 1000, 20);

      if (!linked) {
        popup = await ensureOpenPopup();
        const opt2 = findEventOptionInPopup(popup, wanted, { preferStartSection });
        if (!opt2 && isParentEventLinked(card, wanted)) {
          linked = true;
        } else if (opt2 && !isEventPopupOptionChecked(opt2, popup)) {
          await scrollOptionIntoPopupView(popup, opt2);
          try { opt2.focus?.({ preventScroll: true }); } catch (_) {}
          dispatchKeyDown(opt2, "Enter");
          try { await trustedEnter(); } catch (_) {}
          linked = await waitFor(didSelectReflect, 1100, 60);
        } else if (opt2 && isEventPopupOptionChecked(opt2, popup)) {
          linked = true;
        }
      }

      if (!linked) {
        popup = await ensureOpenPopup();
        const opt3 = findEventOptionInPopup(popup, wanted, { preferStartSection });
        if (!opt3 && isParentEventLinked(card, wanted)) {
          linked = true;
        } else if (opt3 && !isEventPopupOptionChecked(opt3, popup)) {
          await scrollOptionIntoPopupView(popup, opt3);
          nativeTabClick(opt3);
          linked = await waitFor(didSelectReflect, 1200, 60);
        } else if (opt3 && isEventPopupOptionChecked(opt3, popup)) {
          linked = true;
        }
      }

      if (!linked) {
        const nowText = readEventLinkValueText(card);
        await closeEventLinkPopupIfOpen(card, beforeFloating);
        throw new Error(`${itemLabel}: 이벤트 연결 대상 ‘${wanted}’ 선택이 화면에 반영되지 않았습니다. (현재 표시: ${nowText || "없음"})`);
      }
    }

    await closeEventLinkPopupIfOpen(card, beforeFloating);
  }

  async function setEventParentLink(card, parentName, itemLabel) {
    return setEventParentLinks(card, parentName ? [parentName] : [], itemLabel);
  }

  async function deleteOneEventEntry(entry, label) {
    const beforeCount = eventCardEntries().length;
    const waitDeletedOrConfirm = async () => {
      const immediateOrDialog = await waitFor(() => {
        if (eventCardEntries().length < beforeCount) return "deleted";
        const dlg = visibleDialogs()[0];
        if (dlg) {
          const btn = all("button", dlg).filter(visible).find((b) => /^(삭제|확인|삭제하기)$/.test(norm(b.textContent)));
          if (btn) return btn;
        }
        return null;
      }, 750, 20);

      if (immediateOrDialog && immediateOrDialog !== "deleted") {
        if (!(immediateOrDialog instanceof HTMLButtonElement && await directMainButtonClick(immediateOrDialog))) {
          await fastClick(immediateOrDialog, 35);
        } else {
          await sleep(30);
        }
      }
      return immediateOrDialog;
    };

    if (entry.trashBtn?.isConnected) {
      if (!(entry.trashBtn instanceof HTMLButtonElement && await directMainButtonClick(entry.trashBtn))) {
        await fastClick(entry.trashBtn, 25);
      }
      await waitDeletedOrConfirm();
      return true;
    }
    if (!entry.moreBtn?.isConnected) return false;

    const beforeFloating = new Set(all("[role='menu'],[role='listbox'],[data-radix-popper-content-wrapper],[data-floating-ui-portal]").filter(visible));
    const findDeleteItem = () => {
      // 1순위 초고속: Radix [role="menu"] 안의 [role="menuitem"] '삭제' 직접 조회 (0.02ms)
      const directMenus = all("[role='menu'],[data-radix-menu-content],[data-slot='dropdown-menu-content']").filter(visible);
      for (const m of directMenus) {
        const items = all("[role='menuitem'],[data-radix-collection-item],button,div", m).filter(visible);
        const del = items.find((el) => /^(?:이벤트\s*)?삭제(?:하기)?$/.test(norm(el.textContent)) &&
          ![...el.children].some((ch) => visible(ch) && /^(?:이벤트\s*)?삭제(?:하기)?$/.test(norm(ch.textContent))));
        if (del) return clickable(del);
      }
      const menus = [
        ...all("[role='listbox'],[data-radix-popper-content-wrapper],[data-floating-ui-portal],[data-floating-ui-portal] > *,[data-slot='menu-content'],[data-slot='popover-content']").filter(visible),
      ].filter((el) => !beforeFloating.has(el) && !isBuilderTopChromeOrDraft(el));
      for (const m of menus) {
        if (entry.card?.contains(m) && exactText("발생 조건", m).length) continue;
        const hits = all("[role='menuitem'],[role='option'],[data-slot*='item'],button,li,a,div,span", m)
          .filter(visible)
          .filter((el) => {
            const t = norm(el.textContent);
            if (!/^(?:이벤트\s*)?삭제(?:하기)?$/.test(t)) return false;
            return ![...el.children].some((ch) => visible(ch) && /^(?:이벤트\s*)?삭제(?:하기)?$/.test(norm(ch.textContent)));
          });
        if (hits[0]) return promoteToSingleOptionRow(hits[0], m, norm(hits[0].textContent)) || clickable(hits[0]);
      }
      return null;
    };

    // 0차 초고속: Radix DropdownMenuTrigger(이벤트 메뉴 ⋯)는 pointerdown에서 즉시 열림
    dispatchRadixPointerOpen(entry.moreBtn);
    let delItem = await waitFor(findDeleteItem, 110, 15);
    if (!delItem) {
      await fastClick(entry.moreBtn, 20);
      delItem = await waitFor(findDeleteItem, 700, 20);
    }
    if (!delItem && entry.moreBtn instanceof HTMLButtonElement) {
      await directMainButtonClick(entry.moreBtn);
      delItem = await waitFor(findDeleteItem, 500, 20);
    }

    if (!delItem) {
      dispatchKeyDown(document.activeElement || document.body, "Escape");
      return false;
    }

    // 메뉴 항목도 합성 클릭을 먼저 시도해 CDP 왕복 대기를 줄이고, 미반영 시에만 좌표 클릭 폴백
    nativeTabClick(delItem);
    let immediateOrDialog = await waitFor(() => {
      if (eventCardEntries().length < beforeCount) return "deleted";
      const dlg = visibleDialogs()[0];
      if (dlg) {
        const btn = all("button", dlg).filter(visible).find((b) => /^(삭제|확인|삭제하기)$/.test(norm(b.textContent)));
        if (btn) return btn;
      }
      return null;
    }, 140, 15);

    if (immediateOrDialog && immediateOrDialog !== "deleted") {
      if (!(immediateOrDialog instanceof HTMLButtonElement && await directMainButtonClick(immediateOrDialog))) {
        await fastClick(immediateOrDialog, 25);
      }
    } else if (!immediateOrDialog) {
      if (visible(delItem)) await clickPopupElementAtPoint(delItem, 20);
      await waitDeletedOrConfirm();
    }
    return true;
  }

  async function clearAllExistingEvents(ui) {
    let entries = eventCardEntries();
    if (entries.length === 0) return 0;
    ui.log(`기존 이벤트 ${entries.length}개 발견: 전부 삭제하고 미디어까지 통째로 새로 입력합니다.`, "warn");

    while (entries.length > 1) {
      const before = entries.length;
      currentStage = `기존 이벤트 삭제 · ${before}개 남음`;
      ui?.status?.(`기존 이벤트 삭제 중… (${before}개 남음)`);
      const last = entries[before - 1];
      const tried = await deleteOneEventEntry(last, `기존 이벤트 ${before}`);
      if (!tried) throw new Error(`기존 이벤트 ${before}번째 카드의 삭제 메뉴(⋯ → 삭제)를 찾지 못했습니다.`);
      const reduced = await waitFor(() => {
        const cur = eventCardEntries();
        return cur.length < before ? cur : null;
      }, 5000, 20);
      if (!reduced) throw new Error(`기존 이벤트 삭제를 눌렀지만 카드 수가 ${before}개에서 줄지 않았습니다.`);
      entries = reduced;
      if (entries.length % 10 === 0 || entries.length <= 2) ui.log(`기존 이벤트 삭제 진행: ${entries.length}개 남음`, "ok");
    }

    // 마지막 1개도 0개까지 삭제 시도하고, 만약 크랙이 최소 1개 카드를 강제하면
    // 새 빈 카드를 1개 먼저 추가한 뒤 기존 1번 카드를 지워 이전 썸네일·영상·사운드가 절대 남지 않게 합니다.
    if (entries.length === 1) {
      currentStage = "기존 이벤트 삭제 · 마지막 1개 정리";
      const deletedLast = await deleteOneEventEntry(entries[0], "기존 이벤트 1").catch(() => false);
      if (deletedLast) {
        const zeroed = await waitFor(() => eventCardEntries().length === 0 ? true : null, 900, 20);
        if (zeroed) {
          ui?.status?.("");
          return 0;
        }
      }
      if (eventCardEntries().length === 1) {
        await addNewEventCard(2);
        const firstOld = eventCardEntries()[0];
        if (firstOld) {
          const removedOld = await deleteOneEventEntry(firstOld, "기존 이벤트 1").catch(() => false);
          if (removedOld) {
            await waitFor(() => eventCardEntries().length === 1 ? true : null, 3000, 25);
          }
        }
      }
    }
    ui?.status?.("");
    return eventCardEntries().length;
  }

  async function ensureEventEntryExpanded(index) {
    let entries = eventCardEntries();
    let entry = entries[index];
    if (!entry) throw new Error(`이벤트 ${index + 1}번째 카드를 찾지 못했습니다.`);
    if (entry.isExpanded) return entry.card;

    if (!entry.toggleBtn) throw new Error(`이벤트 ${index + 1}번째 카드의 펼치기 버튼을 찾지 못했습니다.`);
    if (!(entry.toggleBtn instanceof HTMLButtonElement && await directMainButtonClick(entry.toggleBtn))) {
      await fastClick(entry.toggleBtn, 30);
    }
    const card = await waitFor(() => {
      const cur = eventCardEntries()[index];
      return cur?.isExpanded ? cur.card : null;
    }, 3500, 20);
    if (!card) throw new Error(`이벤트 ${index + 1}번째 카드를 펼치지 못했습니다.`);
    return card;
  }

  async function collapseEventEntry(index) {
    const entry = eventCardEntries()[index];
    if (!entry || !entry.isExpanded || !entry.toggleBtn) return;
    if (!(entry.toggleBtn instanceof HTMLButtonElement && await directMainButtonClick(entry.toggleBtn))) {
      await fastClick(entry.toggleBtn, 25);
    }
    await waitFor(() => {
      const cur = eventCardEntries()[index];
      return cur && !cur.isExpanded ? true : null;
    }, 2000, 20);
  }

  function findEventAddButton() {
    const buttons = all("button,[role='button']").filter(visible).filter((b) => !isBuilderTopChromeOrDraft(b) && !isChatPreviewElement(b));
    return buttons.find((b) => /^(?:\+\s*)?이벤트\s*추가$/.test(norm(b.textContent))) ||
      buttons.find((b) => /이벤트\s*추가/.test(norm(b.textContent))) ||
      null;
  }

  async function addNewEventCard(expectedCount) {
    const addBtn = findEventAddButton();
    if (!addBtn) throw new Error(`이벤트 ${expectedCount}번째 추가를 위한 ‘이벤트 추가’ 버튼을 찾지 못했습니다.`);
    if (isEventAddButtonDisabled(addBtn)) {
      throw new Error("‘이벤트 추가’ 버튼이 비활성 상태입니다. 오른쪽 위 ‘이벤트 설정’ 토글이 켜져 있는지 확인해 주세요.");
    }

    const checkAddedOrMenu = () => {
      const cur = eventCardEntries();
      if (cur.length >= expectedCount) return cur;
      const newMenu = exactText("신규 추가").filter(visible).map(clickable)[0];
      if (newMenu) return "menu";
      return null;
    };

    // 1차: 빠른 직접 클릭 → 600ms 내 반응 없으면 신뢰 포인터 클릭(Radix onPointerDown 대응)
    if (addBtn instanceof HTMLButtonElement) await directClickButton(addBtn, "이벤트 추가");
    else await fastClick(addBtn, 30);

    let added = await waitFor(checkAddedOrMenu, 600, 20);
    if (!added) {
      const freshBtn = findEventAddButton() || addBtn;
      await fastClick(freshBtn, 35);
      added = await waitFor(checkAddedOrMenu, 3500, 25);
    }

    if (added === "menu") {
      const newMenu = exactText("신규 추가").filter(visible).map(clickable)[0];
      if (newMenu instanceof HTMLButtonElement) await directClickButton(newMenu, "이벤트 신규 추가");
      else await fastClick(newMenu, 35);
      added = await waitFor(() => {
        const cur = eventCardEntries();
        return cur.length >= expectedCount ? cur : null;
      }, 4000, 25);
    }

    if (!added || !Array.isArray(added)) {
      throw new Error(`‘이벤트 추가’를 눌렀지만 이벤트 개수가 ${expectedCount}개로 늘지 않았습니다.`);
    }
    return ensureEventEntryExpanded(expectedCount - 1);
  }

  // ---------- 이벤트 썸네일 · 연출 미디어(이미지/MP4 영상/사운드) 자동 업로드 ----------
  function foldEventAssetKey(value) {
    return String(value ?? "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s_.\-·・()（）\[\]【】!！?？'"`+]+/g, "");
  }

  function matchEventAssetFile(fileList, index1Based, eventName, allItems = []) {
    if (!Array.isArray(fileList) || !fileList.length) return null;
    const targetFold = foldEventAssetKey(eventName);
    const parsed = fileList.map((f) => {
      const stemRaw = String(f.name || "").replace(/\.[^.]+$/, "").trim();
      const cleanStem = stemRaw.replace(/^\[(?:웹툰|webtoon|영상|사운드|이미지)\]\s*/i, "").trim();
      const numMatch = cleanStem.match(/^0*(\d{1,3})(?:[\s_.\-·)]+(.*))?$/);
      const leadNum = numMatch ? Number(numMatch[1]) : null;
      const restText = numMatch ? (numMatch[2] || "").trim() : "";
      const isPureNum = /^0*\d{1,3}$/.test(cleanStem);
      return {
        file: f,
        cleanStem,
        stemFold: foldEventAssetKey(cleanStem),
        leadNum,
        restFold: foldEventAssetKey(restText),
        isPureNum,
      };
    });

    // 1순위: 이벤트 이름 정확 일치 (번호 없거나 번호+이름 일치)
    if (targetFold) {
      const exactTitle = parsed.find((p) =>
        p.stemFold === targetFold || (p.leadNum === index1Based && p.restFold === targetFold)
      );
      if (exactTitle) return exactTitle.file;

      // 2순위: 번호가 바뀌었어도 이름 본문이 정확히 일치
      const renamedIdx = parsed.find((p) => p.restFold && p.restFold === targetFold);
      if (renamedIdx) return renamedIdx.file;
    }

    // 3순위: 순수 번호 파일 (01.webp, 6.mp4 등)
    const pureIdx = parsed.find((p) => p.isPureNum && p.leadNum === index1Based);
    if (pureIdx) return pureIdx.file;

    // 4순위: 번호 접두사 일치 (06_카일.mp4 등)
    const prefixIdx = parsed.find((p) => p.leadNum === index1Based);
    if (prefixIdx) return prefixIdx.file;

    // 5순위: 번호 없는 고유 키워드 파일명 (예: 카일.mp4 → '카일의 생일 독점권' 1개만 매칭될 때)
    for (const p of parsed) {
      if (p.leadNum !== null || p.stemFold.length < 2) continue;
      if (!targetFold.includes(p.stemFold)) continue;
      const matchingEvents = (allItems || []).filter((ev) => foldEventAssetKey(ev?.name).includes(p.stemFold));
      if (matchingEvents.length === 1) return p.file;
    }
    return null;
  }

  async function fetchEventMediaCatalog(payload, ui) {
    const empty = { foundDir: false, baseLabel: "", thumbnails: [], media: [] };
    if (!globalThis.chrome?.runtime?.sendMessage) return empty;
    try {
      let meta = { name: "", isAdult: null };
      if (!payload?.dearestEntry) meta = await readStoryMeta();
      const res = await chrome.runtime.sendMessage({
        type: "DEAREST_LIST_EVENT_MEDIA",
        entry: payload?.dearestEntry || null,
        name: meta.name || "",
        isAdult: meta.isAdult,
      });
      if (!res?.ok) return empty;
      if (res.foundDir) {
        ui.log(
          `이벤트 미디어 폴더(${res.baseLabel}): thumbnail ${res.thumbnails?.length || 0}개 · media ${res.media?.length || 0}개 인식`,
          (res.thumbnails?.length || res.media?.length) ? "ok" : ""
        );
      }
      return {
        foundDir: Boolean(res.foundDir),
        baseLabel: res.baseLabel || "",
        thumbnails: Array.isArray(res.thumbnails) ? res.thumbnails : [],
        media: Array.isArray(res.media) ? res.media : [],
      };
    } catch (_) {
      return empty;
    }
  }

  async function decodeBase64ToBytes(base64, mime = "application/octet-stream") {
    if (!base64) return new Uint8Array(0);
    try {
      const res = await fetch(`data:${mime};base64,${base64}`);
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
    } catch (_) {}
    const bin = atob(base64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  async function loadDearestFileObject(fileMeta, ui = null, itemLabel = "") {
    const CHUNK_BYTES = 8 * 1024 * 1024;
    const total = Number(fileMeta?.size || 0);
    const parts = [];
    let offset = 0;
    let mime = fileMeta?.type || "application/octet-stream";
    const isLarge = total >= 16 * 1024 * 1024;
    if (isLarge && ui) {
      ui.log(`${itemLabel}: 대용량 미디어 읽는 중 (${fileMeta.name} · ${(total / (1024 * 1024)).toFixed(1)}MB)…`);
    }

    while (offset < total || (total === 0 && offset === 0)) {
      assertRunning();
      const res = await chrome.runtime.sendMessage({
        type: "DEAREST_READ_BINARY_CHUNK",
        pathParts: fileMeta.pathParts,
        offset,
        length: CHUNK_BYTES,
      });
      if (!res?.ok) {
        throw new Error(`${itemLabel}: 파일 읽기 실패 (${fileMeta.name}) — ${res?.error || "알 수 없는 오류"}`);
      }
      if (res.mime) mime = res.mime;
      parts.push(await decodeBase64ToBytes(res.base64 || "", mime));
      if (!res.byteLength || total === 0) break;
      offset += res.byteLength;
    }
    return new File(parts, fileMeta.name, { type: mime, lastModified: Date.now() });
  }

  function assignFileObject(input, fileObj) {
    try {
      if (input.value) input.value = "";
    } catch (_) {}
    const transfer = new DataTransfer();
    transfer.items.add(fileObj);
    try {
      input.files = transfer.files;
    } catch (_) {
      Object.defineProperty(input, "files", { value: transfer.files, configurable: true });
    }
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  }

  function cleanupTempFileInputs(keepCaptured = false) {
    try {
      window.postMessage({ type: "CRACK_TXT_CLEANUP_TEMP_INPUTS_V31", keepCaptured: Boolean(keepCaptured) }, "*");
    } catch (_) {}
    for (const el of all("input[type='file'][data-crack-txt-temp-attached='1']")) {
      if (keepCaptured && el.dataset.crackTxtCapturedFileInput === "1") continue;
      try { el.value = ""; } catch (_) {}
      try { el.remove(); } catch (_) {}
    }
  }

  function readBridgeUploadSnapshot() {
    const raw = document.documentElement.dataset.crackTxtUploadState;
    if (!raw) {
      return {
        supported: false,
        seq: 0,
        active: 0,
        doneSeq: 0,
        errSeq: 0,
        lastStartAt: 0,
        lastDoneAt: 0,
        lastErrAt: 0,
        lastErrStatus: 0,
        lastErrMsg: "",
      };
    }
    try {
      const parsed = JSON.parse(raw);
      return {
        supported: true,
        seq: Number(parsed.seq) || 0,
        active: Number(parsed.active) || 0,
        doneSeq: Number(parsed.doneSeq) || 0,
        errSeq: Number(parsed.errSeq) || 0,
        lastStartAt: Number(parsed.lastStartAt) || 0,
        lastDoneAt: Number(parsed.lastDoneAt) || 0,
        lastErrAt: Number(parsed.lastErrAt) || 0,
        lastErrStatus: Number(parsed.lastErrStatus) || 0,
        lastErrMsg: String(parsed.lastErrMsg || ""),
      };
    } catch (_) {
      return {
        supported: false,
        seq: 0,
        active: 0,
        doneSeq: 0,
        errSeq: 0,
        lastStartAt: 0,
        lastDoneAt: 0,
        lastErrAt: 0,
        lastErrStatus: 0,
        lastErrMsg: "",
      };
    }
  }

  function collectVisibleToastTexts() {
    const nodes = all("[data-sonner-toast],[role='alert'],[role='status'],.Toastify__toast,[data-radix-toast-announce-exclude]")
      .filter(visible)
      .filter((el) =>
        !el.closest("#crack-txt-autofill-overlay-v20,#crack-dearest-auto-panel,fieldset,form") &&
        !isBuilderTopChromeOrDraft(el)
      );
    const out = [];
    for (const el of nodes) {
      const t = norm(el.textContent);
      if (t && t.length <= 220) out.push(t);
    }
    return out;
  }

  function detectCrackErrorToast(beforeToasts = null) {
    const errRe = /(?:실패|오류|에러|초과|제한|한도|너무\s*많|지원하지\s*않|불가|못했|찾을\s*수\s*없|다시\s*시도|만료|네트워크|용량|error|failed|too\s*many|limit|exceed)/i;
    for (const t of collectVisibleToastTexts()) {
      if (beforeToasts && beforeToasts.has(t)) continue;
      if (errRe.test(t)) return t;
    }
    return "";
  }

  function isHardMediaRejectionError(status, message) {
    const msg = String(message || "");
    if (status === 413 || status === 415) return true;
    if ((status === 400 || status === 422) && /(?:지원하지\s*않|형식|확장자|용량|크기|최대\s*\d+\s*(?:개|MB|분|초)|초과|한도)/i.test(msg)) {
      return true;
    }
    if (!status && /(?:지원하지\s*않는\s*파일|용량.*초과|최대\s*\d+\s*개까지)/i.test(msg)) {
      return true;
    }
    return false;
  }

  function isFileInputCompatibleWithKind(input, expectedKind = "") {
    if (!(input instanceof HTMLInputElement) || input.type !== "file" || input.disabled) return false;
    if (!expectedKind) return true;
    const accept = String(input.getAttribute("accept") || "").toLowerCase().trim();
    if (!accept || accept === "*" || accept.includes("*/*")) return true;
    if (expectedKind === "audio") return /audio|\.mp3|\.wav|\.m4a|\.aac|\.ogg|\.flac/.test(accept);
    if (expectedKind === "video") return /video|\.mp4|\.webm|\.mov/.test(accept);
    if (expectedKind === "image" || expectedKind === "webtoon" || expectedKind === "thumbnail") {
      return /image|\.png|\.jpe?g|\.webp|\.gif/.test(accept);
    }
    return true;
  }

  async function captureFileInputFromTrigger(triggerEl, scopeRoot = null, expectedKind = "") {
    if (!triggerEl) return null;
    if (triggerEl instanceof HTMLLabelElement) {
      const associated = triggerEl.control || (triggerEl.htmlFor ? document.getElementById(triggerEl.htmlFor) : null);
      if (isFileInputCompatibleWithKind(associated, expectedKind)) return associated;
    }
    const nested = all("input[type='file']:not(:disabled)", triggerEl).find((el) => isFileInputCompatibleWithKind(el, expectedKind));
    if (nested instanceof HTMLInputElement) return nested;

    cleanupTempFileInputs(false);
    const before = new Set(all("input[type='file']"));
    for (const el of before) delete el.dataset.crackTxtCapturedFileInput;

    const pickCapturedOrFresh = () => {
      const cap = all("input[type='file']").find((el) => el.dataset.crackTxtCapturedFileInput === "1" && isFileInputCompatibleWithKind(el, expectedKind)) ||
        all("input[type='file']").find((el) => el.dataset.crackTxtCapturedFileInput === "1");
      if (cap) return cap;
      const fresh = all("input[type='file']").find((el) => !before.has(el) && isFileInputCompatibleWithKind(el, expectedKind));
      return fresh || null;
    };

    // 1차: OS 파일 탐색기 창이 뜨지 않도록 MAIN world 파일 포착 무장 후 MAIN world 직접 클릭
    await armFileCapture();
    const clickedMain = await directMainElementClick(triggerEl);
    if (!clickedMain) {
      try { HTMLElement.prototype.click.call(triggerEl); } catch (_) {}
    }
    let input = await waitFor(pickCapturedOrFresh, 750, 20);
    if (input) return input;

    // 2차: 합성 포인터+클릭 시퀀스 (비신뢰 이벤트라 OS 파일 창을 띄우지 않고 React 핸들러만 실행)
    await armFileCapture();
    nativeTabClick(triggerEl);
    input = await waitFor(pickCapturedOrFresh, 650, 20);
    if (input) return input;

    // 3차: 신뢰 클릭 폴백 (page-bridge의 HTMLInputElement.prototype.click 가로채기가 여전히 무장된 상태)
    await armFileCapture();
    await clickPopupElementAtPoint(triggerEl, 35);
    input = await waitFor(() => {
      const hit = pickCapturedOrFresh();
      if (hit) return hit;
      const insideTrigger = all("input[type='file']", triggerEl).find((el) => isFileInputCompatibleWithKind(el, expectedKind));
      if (insideTrigger) return insideTrigger;
      if (scopeRoot) {
        const scopedInputs = all("input[type='file']", scopeRoot).filter((el) => isFileInputCompatibleWithKind(el, expectedKind));
        if (scopedInputs.length === 1) return scopedInputs[0];
        if (expectedKind) {
          const explicitMatch = scopedInputs.find((el) => Boolean(String(el.getAttribute("accept") || "").trim()));
          if (explicitMatch) return explicitMatch;
        } else if (scopedInputs[0]) {
          return scopedInputs[0];
        }
      }
      return null;
    }, 1000, 25);
    return input;
  }

  function eventThumbnailTrigger(card) {
    if (!card) return null;
    const directAria = card.querySelector("button[aria-label='이벤트 썸네일']");
    if (directAria && visible(directAria)) return directAria;
    const cr = card.getBoundingClientRect();
    const nameLabel = exactText("이벤트 이름", card)[0];
    const topLimit = nameLabel ? nameLabel.getBoundingClientRect().top + 12 : cr.top + 120;
    const handles = new Set(keywordHandleNodes(card));
    const isHandleRelated = (el) => [...handles].some((h) => h === el || h.contains(el) || el.contains(h));

    const candidates = all("button,[role='button'],label,div", card)
      .filter(visible)
      .filter((el) => !isHandleRelated(el))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.bottom > topLimit || r.left > cr.left + cr.width * 0.36) return false;
        if (r.width < 26 || r.width > 96 || r.height < 26 || r.height > 96) return false;
        if (Math.abs(r.width - r.height) > 24) return false;
        return Boolean(el.querySelector("img,svg"));
      })
      .sort((a, b) => {
        const aSem = a.matches("button,[role='button'],label") ? 0 : 1;
        const bSem = b.matches("button,[role='button'],label") ? 0 : 1;
        if (aSem !== bSem) return aSem - bSem;
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return (br.width * br.height) - (ar.width * ar.height);
      });

    const raw = candidates[0] || null;
    if (!raw) return null;
    const promoted = clickable(raw);
    if (promoted && visible(promoted) && promoted.getBoundingClientRect().width <= 130) return promoted;
    return raw;
  }

  function findOpenThumbnailPopover(card, beforeFloating) {
    const portals = all("[role='dialog'],[data-radix-popper-content-wrapper],[data-floating-ui-portal],[data-slot='popover-content'],[data-slot='dialog-content']")
      .filter(visible)
      .filter((el) => !el.closest("#crack-txt-autofill-overlay-v20,.react-flow") && (!card || !el.contains(card)));
    const hitPortal = portals.find((el) => {
      const t = norm(el.textContent);
      return t.includes("이벤트 썸네일") || t.includes("이미지 올리기") || t.includes("이미지 바꾸기");
    });
    if (hitPortal) return hitPortal;

    if (beforeFloating) {
      const freshPortal = portals.find((el) => !beforeFloating.has(el) && all("button", el).length >= 1);
      if (freshPortal) return freshPortal;
    }
    return null;
  }

  function findThumbnailCropModal(card) {
    const dlgs = visibleDialogs().filter((d) => (!card || (!card.contains(d) && !d.contains(card))) && !d.closest("#crack-txt-autofill-overlay-v20"));
    const cropDlg = dlgs.find((d) => {
      const t = norm(d.textContent);
      return t.includes("자르기") || t.includes("이미지 편집") || t.includes("크롭") || t.includes("적용");
    });
    if (cropDlg) return cropDlg;
    if (dlgs.length) {
      const nonThumbPop = dlgs.find((d) => !norm(d.textContent).includes("이미지 올리기"));
      if (nonThumbPop) return nonThumbPop;
    }
    return null;
  }

  async function uploadEventThumbnail(cardIndex, thumbMeta, itemLabel, ui, preloadedPromise = null) {
    if (!thumbMeta) return false;
    if (thumbMeta.size > 5 * 1024 * 1024) {
      ui.log(`${itemLabel}: 썸네일 ‘${thumbMeta.name}’이(가) 5MB를 넘어 건너뜁니다.`, "warn");
      return false;
    }
    currentStage = `${itemLabel} 썸네일 업로드`;
    const fileObj = (preloadedPromise && await preloadedPromise) || await loadDearestFileObject(thumbMeta, ui, itemLabel);
    const MAX_ATTEMPTS = 3;

    const collectThumbVisualKeys = (rootCard) => {
      const keys = new Set();
      if (!rootCard) return keys;
      for (const im of all("img", rootCard).filter(visible)) {
        const src = im.currentSrc || im.src || "";
        if (src) keys.add(`img:${src}`);
      }
      const trigger = eventThumbnailTrigger(rootCard);
      const scope = trigger ? [trigger, ...all("*", trigger)] : [];
      for (const el of scope) {
        const bg = getComputedStyle(el).backgroundImage || "";
        if (bg && bg !== "none" && bg.includes("url(")) keys.add(`bg:${bg}`);
      }
      return keys;
    };

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      assertRunning();
      ui?.status?.(`${itemLabel} · 썸네일 업로드 중… (${thumbMeta.name})${attempt > 1 ? ` [재시도 ${attempt}/${MAX_ATTEMPTS}]` : ""}`);

      let card = await ensureEventEntryExpanded(cardIndex);
      const thumbBtn = eventThumbnailTrigger(card);
      if (!thumbBtn) {
        ui.log(`${itemLabel}: 썸네일 버튼을 찾지 못해 건너뜁니다.`, "warn");
        return false;
      }

      const beforeVisuals = collectThumbVisualKeys(card);
      const beforeFloating = new Set(all("[role='dialog'],[data-radix-popper-content-wrapper],[data-floating-ui-portal]").filter(visible));
      const beforeToasts = new Set(collectVisibleToastTexts());
      const beforeSnap = readBridgeUploadSnapshot();

      await fastClick(thumbBtn, 30);
      const pop = await waitFor(() => findOpenThumbnailPopover(card, beforeFloating), 1800, 20);
      const uploadBtn = pop
        ? (findButtonText("이미지 올리기", pop) || findButtonText("이미지 바꾸기", pop) || findButtonText("이미지 변경", pop) || findButtonText("변경", pop) || findButtonText("업로드", pop) || all("button", pop).filter(visible)[0])
        : thumbBtn;

      const fileInput = await captureFileInputFromTrigger(uploadBtn, pop || card, "thumbnail");
      if (!fileInput) {
        dispatchKeyDown(document.activeElement || document.body, "Escape");
        await sleep(60);
        if (attempt < MAX_ATTEMPTS) {
          ui.log(`${itemLabel}: 썸네일 파일 입력칸 포착 재시도 (${attempt}/${MAX_ATTEMPTS})…`, "warn");
          await sleep(600 * attempt);
          continue;
        }
        throw new Error(`${itemLabel}: ‘이벤트 썸네일 → 이미지 올리기’ 파일 입력칸을 포착하지 못했습니다.`);
      }

      assignFileObject(fileInput, fileObj);

      const startedAt = Date.now();
      let clickedCropAt = 0;
      let sawCropModal = false;
      let uploaded = false;
      let failReason = "";
      let failStatus = 0;

      while (Date.now() - startedAt < 24000) {
        assertRunning();
        await sleep(35);
        const curCard = eventCardEntries()[cardIndex]?.card || card;
        const cropModal = findThumbnailCropModal(curCard);
        if (cropModal) {
          sawCropModal = true;
          if (Date.now() - clickedCropAt > 320) {
            const okBtn = all("button,[role='button']", cropModal)
              .filter(visible)
              .find((b) => !b.disabled && b.getAttribute("aria-disabled") !== "true" && /^(적용|적용하기|자르기|자르기\s*완료|확인|저장|저장하기|완료|등록)$/.test(norm(b.textContent)));
            if (okBtn) {
              clickedCropAt = Date.now();
              if (!(okBtn instanceof HTMLButtonElement && await directMainButtonClick(okBtn))) {
                await clickPopupElementAtPoint(okBtn, 35);
              }
            }
          }
          continue;
        }

        const curVisuals = collectThumbVisualKeys(curCard);
        const hasNewVisual = [...curVisuals].some((k) => !beforeVisuals.has(k));
        if (hasNewVisual) {
          uploaded = true;
          break;
        }

        const snap = readBridgeUploadSnapshot();
        if (snap.errSeq > beforeSnap.errSeq && snap.active === 0) {
          await sleep(120);
          const toast = detectCrackErrorToast(beforeToasts);
          failStatus = snap.lastErrStatus;
          failReason = toast || snap.lastErrMsg || (failStatus ? `HTTP ${failStatus}` : "업로드 요청 실패");
          break;
        }

        const errToast = snap.active === 0 ? detectCrackErrorToast(beforeToasts) : "";
        if (errToast) {
          failReason = errToast;
          break;
        }

        if (sawCropModal && clickedCropAt > 0 && Date.now() - clickedCropAt > 260 && snap.active === 0 && snap.doneSeq > beforeSnap.doneSeq && snap.errSeq === beforeSnap.errSeq) {
          uploaded = true;
          break;
        }

        const popOpen = Boolean(pop && pop.isConnected && visible(pop));
        if (!sawCropModal && !popOpen && snap.active === 0) {
          if (snap.doneSeq > beforeSnap.doneSeq && Date.now() - (snap.lastDoneAt || startedAt) > 220) {
            uploaded = true;
            break;
          }
          if (snap.seq === beforeSnap.seq && Date.now() - startedAt > 6500) {
            failReason = "썸네일 업로드 요청이 시작되지 않았습니다.";
            break;
          }
        }
      }

      const checkCard = eventCardEntries()[cardIndex]?.card || card;
      if (findThumbnailCropModal(checkCard) || findOpenThumbnailPopover(checkCard, beforeFloating)) {
        dispatchKeyDown(document.activeElement || document.body, "Escape");
        await sleep(60);
      }
      cleanupTempFileInputs(false);

      if (uploaded) {
        return true;
      }

      if (isHardMediaRejectionError(failStatus, failReason)) {
        ui.log(`${itemLabel}: 썸네일 업로드 거부됨 (${failReason})`, "warn");
        return false;
      }

      if (attempt < MAX_ATTEMPTS) {
        const waitMs = failStatus === 429 ? 4000 * attempt : 1800 * attempt;
        ui.log(`${itemLabel}: 썸네일 업로드 응답 지연/실패${failReason ? ` (${failReason})` : ""} → ${(waitMs / 1000).toFixed(1)}초 후 재시도 (${attempt}/${MAX_ATTEMPTS})…`, "warn");
        await sleep(waitMs);
      } else {
        ui.log(`${itemLabel}: 썸네일 ‘${thumbMeta.name}’ 반영을 확인하지 못했습니다${failReason ? ` (${failReason})` : ""}.`, "warn");
      }
    }
    return false;
  }

  function classifyEventMediaKind(fileMeta) {
    const name = String(fileMeta?.name || "").toLowerCase();
    const mime = String(fileMeta?.type || "").toLowerCase();
    if (/\.(mp4|webm|mov)$/i.test(name) || mime.startsWith("video/")) return "video";
    if (/\.(mp3|wav|m4a)$/i.test(name) || mime.startsWith("audio/")) return "audio";
    if (/^(?:\[웹툰\]|웹툰_)/i.test(fileMeta?.name || "")) return "webtoon";
    return "image";
  }

  function findEventSceneMediaUploadButton(card) {
    if (!card) return null;
    const sceneLabel = exactText("연출", card).find((el) => !isChatPreviewElement(el));
    const nextLabel = exactText("미디어 설명 프롬프트", card).find((el) => !isChatPreviewElement(el));
    if (sceneLabel) {
      const between = all("button,[role='button']", card)
        .filter(visible)
        .filter((b) => isBetweenNodes(b, sceneLabel, nextLabel))
        .find((b) => /미디어\s*업로드/.test(norm(b.textContent)));
      if (between) return between;
    }
    return all("button,[role='button']", card)
      .filter(visible)
      .filter((b) => !isChatPreviewElement(b))
      .find((b) => /미디어\s*(?:업로드|추가)/.test(norm(b.textContent))) || null;
  }

  function findEventMediaUploadModal(excludeCard = null) {
    const isExcluded = (el) => Boolean(excludeCard && el && (excludeCard.contains(el) || el.contains(excludeCard)));
    // 1순위 초고속: role="dialog" 모달 직접 확인 (전체 DOM '*' 스캔 제거)
    const dlgHit = visibleDialogs().find((d) => {
      if (isExcluded(d)) return false;
      const txt = norm(d.textContent);
      return txt.includes("미디어 업로드") && txt.includes("이미지") && txt.includes("영상");
    });
    if (dlgHit) return dlgHit;

    // 2순위: Radix/Floating 포털 컨테이너만 제한 조회
    const portals = all("[data-radix-popper-content-wrapper],[data-floating-ui-portal],[data-slot='dialog-content']")
      .filter((el) => visible(el) && !isExcluded(el) && !el.closest("#crack-txt-autofill-overlay-v20,.react-flow"));
    return portals.find((el) => {
      const txt = norm(el.textContent);
      return txt.includes("미디어 업로드") && txt.includes("이미지") && txt.includes("영상");
    }) || null;
  }

  function findMediaTypeCardInModal(modal, kind) {
    if (!modal) return null;
    const labelMap = { webtoon: "웹툰", image: "이미지", video: "영상", audio: "사운드" };
    const wantedLabel = labelMap[kind] || "이미지";
    const otherLabels = Object.values(labelMap).filter((lbl) => lbl !== wantedLabel);
    const leaves = deepestExactNodesIn(modal, wantedLabel);
    for (const leaf of leaves) {
      let cur = leaf;
      let best = leaf;
      for (let d = 0; cur && cur !== modal && d < 7; d++, cur = cur.parentElement) {
        if (!visible(cur)) break;
        // 다른 미디어 종류 카드와 묶인 공통 부모 컨테이너로는 올라가지 않도록 차단 (모달 폭·해상도 무관)
        if (otherLabels.some((other) => deepestExactNodesIn(cur, other).length > 0)) break;
        best = cur;
        if (cur.matches("button,[role='button'],label")) return cur;
      }
      if (best) return best;
    }
    return null;
  }

  function hasEventMediaActionButton(card, kind) {
    if (!card) return false;
    const re = kind === "audio"
      ? /(?:사운드|오디오|음원)\s*(?:재생|일시\s*정지|정지|삭제|제거)/i
      : /(?:영상|비디오)\s*(?:재생|일시\s*정지|정지|삭제|제거)/i;
    return all("button,[role='button']", card)
      .filter(visible)
      .some((b) => re.test(`${b.getAttribute("aria-label") || ""} ${b.title || ""} ${norm(b.textContent)}`));
  }

  function countActiveUploadIndicators(card) {
    if (!card) return 0;
    return all("[role='progressbar'],progress,.animate-spin,[class*='spinner']", card).filter(visible).length;
  }

  async function closeAnyEventMediaUploadModal(card) {
    const modal = findEventMediaUploadModal(card);
    if (!modal) return;
    const cancelBtn = findButtonText("취소", modal) || findButtonText("닫기", modal);
    if (cancelBtn) {
      if (!(cancelBtn instanceof HTMLButtonElement && await directMainButtonClick(cancelBtn))) {
        await clickPopupElementAtPoint(cancelBtn, 120);
      }
    } else {
      dispatchKeyDown(document.activeElement || document.body, "Escape");
    }
    await waitFor(() => !findEventMediaUploadModal(card), 1500, 60);
  }

  async function uploadEventSceneMedia(cardIndex, mediaMeta, item, itemLabel, ui, preloadedPromise = null) {
    if (!mediaMeta) return null;
    const kind = classifyEventMediaKind(mediaMeta);
    const kindLabel = kind === "video" ? "영상" : kind === "audio" ? "사운드" : "이미지";
    if (kind === "image" && mediaMeta.size > 5 * 1024 * 1024) {
      ui.log(`${itemLabel}: 연출 이미지 ‘${mediaMeta.name}’이(가) 5MB를 넘어 건너뜁니다.`, "warn");
      return null;
    }
    if (kind === "video" && mediaMeta.size > 500 * 1024 * 1024) {
      ui.log(`${itemLabel}: 연출 영상 ‘${mediaMeta.name}’이(가) 500MB를 넘어 건너뜁니다.`, "warn");
      return null;
    }

    currentStage = `${itemLabel} 연출 미디어(${kindLabel}) 업로드`;
    const fileObj = (preloadedPromise && await preloadedPromise) || await loadDearestFileObject(mediaMeta, ui, itemLabel);
    const MAX_ATTEMPTS = 3;
    const sizeMb = Math.max(0.5, Number(mediaMeta.size || 0) / (1024 * 1024));
    const perAttemptTimeoutMs = kind === "video"
      ? Math.min(180000, Math.max(45000, Math.ceil(sizeMb * 3500)))
      : kind === "audio"
        ? 40000
        : 32000;

    let card = await ensureEventEntryExpanded(cardIndex);
    let sceneField = eventFieldForLabel(card, "연출", "textarea,[contenteditable='true']");
    const initialScene = sceneField ? readValue(sceneField) : "";
    const initialMdSet = new Set(initialScene.match(/!\[[^\]]*\]\([^)]+\)/g) || []);
    const initialAudioVideoCount = all("video,audio", card).length;
    const initialHadRequiredPrompt = all("label,span,div,p", card).some((el) =>
      visible(el) && /^미디어\s*설명\s*프롬프트\s*\*$/.test(norm(el.textContent))
    );
    const expectedKindRe = kind === "audio"
      ? /(?:사운드|오디오|음원)(?:\s*·)?\s*\d+:\d{2}/
      : /(?:영상|비디오)(?:\s*·)?\s*\d+:\d{2}/;
    const initialCardTextNfc = norm(card.textContent).normalize("NFC");
    const targetNameNfc = norm(mediaMeta.name).normalize("NFC");
    const initialHadSameKindMeta = expectedKindRe.test(initialCardTextNfc);
    const initialHadSameKindBtns = hasEventMediaActionButton(card, kind);

    const checkCompletedOnCard = (curCard, elapsedMs = 3000) => {
      const sf = eventFieldForLabel(curCard, "연출", "textarea,[contenteditable='true']");
      const curVal = sf ? readValue(sf) : "";
      const mdMatches = curVal.match(/!\[[^\]]*\]\(https?:\/\/[^)\s]+\)/g) || curVal.match(/!\[[^\]]*\]\([^)]+\)/g) || [];
      const newMd = mdMatches.find((m) => !initialMdSet.has(m)) || "";
      if (newMd && (kind === "image" || kind === "webtoon")) {
        return { done: true, insertedMarkdown: newMd };
      }
      if ((kind === "video" || kind === "audio") && !findEventMediaUploadModal(curCard)) {
        const cardText = norm(curCard.textContent).normalize("NFC");
        const hasUploadingWord = textContaining("업로드 중", curCard).length > 0 || /(?:업로드|처리|변환)\s*중/.test(cardText);
        if (!hasUploadingWord) {
          const hasFileChip = Boolean(targetNameNfc && cardText.includes(targetNameNfc));
          const hasKindMetaNow = expectedKindRe.test(cardText);
          const hasDurationMeta = hasKindMetaNow || /(?:영상|사운드|비디오|오디오)(?:\s*·)?\s*\d+:\d{2}/.test(cardText);
          const nowRequiredPrompt = all("label,span,div,p", curCard).some((el) =>
            visible(el) && /^미디어\s*설명\s*프롬프트\s*\*$/.test(norm(el.textContent))
          );
          const newlyRequiredPrompt = !initialHadRequiredPrompt && nowRequiredPrompt;
          const newlyAddedKindMeta = !initialHadSameKindMeta && hasKindMetaNow;
          const newlyAddedKindBtns = !initialHadSameKindBtns && hasEventMediaActionButton(curCard, kind);
          const hasMediaAttachment =
            Boolean(newMd) ||
            (hasFileChip && (hasDurationMeta || newlyRequiredPrompt || elapsedMs > 900)) ||
            all("video,audio", curCard).length > initialAudioVideoCount ||
            newlyAddedKindMeta ||
            newlyAddedKindBtns;
          if (hasMediaAttachment) {
            return { done: true, insertedMarkdown: newMd };
          }
        }
      }
      return { done: false, insertedMarkdown: newMd };
    };

    let lastFailureReason = "";
    let lastFailureStatus = 0;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      assertRunning();
      await closeAnyEventMediaUploadModal(card);
      cleanupTempFileInputs(false);

      card = await ensureEventEntryExpanded(cardIndex);
      if (attempt > 1) {
        const lateHit = checkCompletedOnCard(card, 3000);
        if (lateHit.done) {
          return { kind, insertedMarkdown: lateHit.insertedMarkdown, fileName: mediaMeta.name };
        }
      }

      ui?.status?.(`${itemLabel} · 연출 ${kindLabel} 업로드 중… (${mediaMeta.name})${attempt > 1 ? ` [재시도 ${attempt}/${MAX_ATTEMPTS}]` : ""}`);

      const beforeSpinnerCount = countActiveUploadIndicators(card);
      const beforeToasts = new Set(collectVisibleToastTexts());
      const beforeSnap = readBridgeUploadSnapshot();

      const uploadBtn = findEventSceneMediaUploadButton(card);
      if (!uploadBtn) throw new Error(`${itemLabel}: ‘연출 → 미디어 업로드’ 버튼을 찾지 못했습니다.`);

      await fastClick(uploadBtn, 35);
      let modal = await waitFor(() => findEventMediaUploadModal(card), 1800, 20);
      if (!modal) {
        if (uploadBtn instanceof HTMLButtonElement) await directMainButtonClick(uploadBtn);
        else await directMainElementClick(uploadBtn);
        modal = await waitFor(() => findEventMediaUploadModal(card), 2000, 25);
      }
      if (!modal) {
        lastFailureReason = "‘미디어 업로드’ 선택 창이 열리지 않았습니다.";
        if (attempt < MAX_ATTEMPTS) {
          ui.log(`${itemLabel}: ${lastFailureReason} → 재시도 (${attempt}/${MAX_ATTEMPTS})…`, "warn");
          await sleep(1500 * attempt);
          continue;
        }
        throw new Error(`${itemLabel}: ${lastFailureReason}`);
      }

      const typeCard = findMediaTypeCardInModal(modal, kind);
      if (!typeCard) {
        await closeAnyEventMediaUploadModal(card);
        throw new Error(`${itemLabel}: 미디어 업로드 창에서 ‘${kindLabel}’ 카드를 찾지 못했습니다.`);
      }

      const fileInput = await captureFileInputFromTrigger(typeCard, modal, kind);
      if (!fileInput) {
        await closeAnyEventMediaUploadModal(card);
        lastFailureReason = "미디어 파일 입력칸(input[type=file])을 포착하지 못했습니다.";
        if (attempt < MAX_ATTEMPTS) {
          ui.log(`${itemLabel}: ${lastFailureReason} → 재시도 (${attempt}/${MAX_ATTEMPTS})…`, "warn");
          await sleep(1500 * attempt);
          continue;
        }
        throw new Error(`${itemLabel}: ${lastFailureReason}`);
      }

      assignFileObject(fileInput, fileObj);

      const startedAt = Date.now();
      let clickedActionAt = 0;
      let lastStatusUiAt = 0;
      let lastDomActivityAt = startedAt;
      let insertedMarkdown = "";
      let completed = false;
      lastFailureReason = "";
      lastFailureStatus = 0;

      while (Date.now() - startedAt < perAttemptTimeoutMs) {
        assertRunning();
        await sleep(40);

        const now = Date.now();
        const elapsed = now - startedAt;
        card = eventCardEntries()[cardIndex]?.card || card;

        const snap = readBridgeUploadSnapshot();
        if (now - lastStatusUiAt >= 750) {
          lastStatusUiAt = now;
          const netTag = snap.active > 0 ? " · 서버 전송 중" : "";
          const retryTag = attempt > 1 ? ` [재시도 ${attempt}/${MAX_ATTEMPTS}]` : "";
          ui?.status?.(`${itemLabel} · 연출 ${kindLabel} 업로드 중… (${Math.max(1, Math.floor(elapsed / 1000))}초${netTag})${retryTag}`);
        }

        const check = checkCompletedOnCard(card, elapsed);
        if (check.insertedMarkdown) insertedMarkdown = check.insertedMarkdown;
        if (check.done) {
          completed = true;
          break;
        }

        // 1) 열린 모달/다이얼로그 안에 [삽입]/[확인]/[적용]/[완료] 버튼이 활성화됐으면 클릭
        const selectionModal = findEventMediaUploadModal(card);
        const otherDialog = visibleDialogs().find((d) => !card.contains(d) && !d.contains(card) && d !== selectionModal) || null;
        const openModal = otherDialog || selectionModal;
        if (openModal && now - clickedActionAt > 300) {
          const altInput = all("input:not([type='file']):not([type='hidden']),textarea", openModal)
            .filter(visible)
            .find((f) => !readValue(f).trim());
          if (altInput) {
            nativeSetValue(altInput, item.name);
            lastDomActivityAt = Date.now();
            await sleep(25);
          }
          const posBtn = all("button,[role='button']", openModal)
            .filter(visible)
            .find((b) => !b.disabled && b.getAttribute("aria-disabled") !== "true" && /^(삽입|본문\s*삽입|추가|등록|확인|완료|적용)$/.test(norm(b.textContent)));
          if (posBtn) {
            clickedActionAt = Date.now();
            lastDomActivityAt = clickedActionAt;
            if (posBtn instanceof HTMLButtonElement) {
              const ok = await directMainButtonClick(posBtn);
              if (!ok) await clickPopupElementAtPoint(posBtn, 35);
            } else {
              await clickPopupElementAtPoint(posBtn, 35);
            }
            continue;
          }
        }

        // 2) 연출 구역 안 업로드된 미디어 칩/카드의 [삽입] 버튼 클릭
        const sceneLabel = exactText("연출", card).find((el) => !isChatPreviewElement(el));
        const nextLabel = exactText("미디어 설명 프롬프트", card).find((el) => !isChatPreviewElement(el));
        const sectionBtns = sceneLabel
          ? all("button,[role='button']", card).filter(visible).filter((b) => isBetweenNodes(b, sceneLabel, nextLabel))
          : [];
        const insertBtn = sectionBtns.find((b) => !b.disabled && /^(삽입|본문\s*삽입)$/.test(norm(b.textContent)));
        if (insertBtn && now - clickedActionAt > 300) {
          clickedActionAt = Date.now();
          lastDomActivityAt = clickedActionAt;
          if (!(insertBtn instanceof HTMLButtonElement && await directMainButtonClick(insertBtn))) {
            await clickPopupElementAtPoint(insertBtn, 35);
          }
          continue;
        }

        // 3) 업로드 실패·무응답 즉시 감지 (기존 240초 무한 대기 방지)
        const cardText = norm(card.textContent);
        const isUploadingInDom =
          textContaining("업로드 중", card).length > 0 ||
          /(?:업로드|처리|변환)\s*중/.test(cardText) ||
          countActiveUploadIndicators(card) > beforeSpinnerCount ||
          Boolean(otherDialog);
        if (isUploadingInDom || snap.active > 0) {
          lastDomActivityAt = now;
        }

        // 3-a) 네트워크 업로드 요청이 4xx/5xx/네트워크 오류로 실패 종료된 경우 즉시 탈출
        if (snap.errSeq > beforeSnap.errSeq && snap.active === 0) {
          await sleep(320);
          const recheck = checkCompletedOnCard(eventCardEntries()[cardIndex]?.card || card, Date.now() - startedAt);
          if (recheck.done) {
            if (recheck.insertedMarkdown) insertedMarkdown = recheck.insertedMarkdown;
            completed = true;
            break;
          }
          const toast = detectCrackErrorToast(beforeToasts);
          lastFailureStatus = snap.lastErrStatus;
          lastFailureReason = toast || snap.lastErrMsg || (lastFailureStatus ? `HTTP ${lastFailureStatus}` : "서버 업로드 요청 실패");
          break;
        }

        // 3-b) 크랙 에러 토스트가 뜬 경우 즉시 탈출
        if (snap.active === 0 && !isUploadingInDom) {
          const toast = detectCrackErrorToast(beforeToasts);
          if (toast) {
            lastFailureReason = toast;
            break;
          }
        }

        // 3-c) 4종류 미디어 선택 모달이 닫히지 않고 업로드 요청도 시작되지 않은 경우 (4.5초)
        if (selectionModal && !otherDialog && snap.active === 0 && snap.seq === beforeSnap.seq && elapsed > 4500) {
          lastFailureReason = "파일 전달 후에도 미디어 업로드 창이 반응하지 않았습니다.";
          break;
        }

        // 3-d) 모달도 닫혔고 스피너/전송 중인 요청도 없는데 카드에 아무것도 안 붙는 무응답 상태 조기 탈출
        if (!openModal && !isUploadingInDom && snap.active === 0) {
          if (snap.supported && snap.seq === beforeSnap.seq && elapsed > 10000) {
            lastFailureReason = "모달이 닫혔으나 서버 업로드 요청이 시작되지 않았습니다.";
            break;
          }
          if (snap.supported && snap.seq > beforeSnap.seq && now - Math.max(startedAt, snap.lastDoneAt || startedAt) > 8500) {
            lastFailureReason = "업로드 응답 후 카드에 미디어가 반영되지 않았습니다.";
            break;
          }
          if (!snap.supported && now - lastDomActivityAt > 12000) {
            lastFailureReason = "업로드 진행 표시 없이 응답이 멈췄습니다.";
            break;
          }
        }
      }

      cleanupTempFileInputs(false);

      if (completed || insertedMarkdown) {
        return { kind, insertedMarkdown, fileName: mediaMeta.name };
      }

      await closeAnyEventMediaUploadModal(eventCardEntries()[cardIndex]?.card || card);

      if (isHardMediaRejectionError(lastFailureStatus, lastFailureReason)) {
        throw new Error(`${itemLabel}: 연출 ${kindLabel}(${mediaMeta.name}) 업로드가 거부되었습니다 — ${lastFailureReason}`);
      }

      if (attempt < MAX_ATTEMPTS) {
        const waitMs = lastFailureStatus === 429 ? 4500 * attempt : 2200 * attempt;
        ui.log(
          `${itemLabel}: 연출 ${kindLabel}(${mediaMeta.name}) 업로드 재시도 (${attempt}/${MAX_ATTEMPTS})${lastFailureReason ? ` — ${lastFailureReason}` : ""} · ${(waitMs / 1000).toFixed(1)}초 대기…`,
          "warn"
        );
        await sleep(waitMs);
      }
    }

    throw new Error(
      `${itemLabel}: 연출 ${kindLabel}(${mediaMeta.name}) 업로드·삽입 결과를 확인하지 못했습니다.${lastFailureReason ? ` (${lastFailureReason})` : ""}`
    );
  }

  function injectImageAboveDialogue(sceneText, markdownTag) {
    const base = String(sceneText ?? "").trim();
    const md = String(markdownTag ?? "").trim();
    if (!md) return base;
    if (base.includes(md)) return base;

    const lines = base.split("\n");
    const speakerIdx = lines.findIndex((ln) => /^[ \t]*— \*\*[^*\n]+\*\*[ \t]*$/.test(ln));
    if (speakerIdx >= 0) {
      const before = lines.slice(0, speakerIdx).join("\n").replace(/\s+$/, "");
      const after = lines.slice(speakerIdx).join("\n").replace(/^\s+/, "");
      return before ? `${before}\n\n${md}\n\n${after}` : `${md}\n\n${after}`;
    }
    return base ? `${base}\n\n${md}` : md;
  }

  function formatEventMediaPrompt(rawPrompt, visualUploadRes, eventName, audioUploadRes = null) {
    const text = String(rawPrompt ?? "").trim();
    if (!text) return "";
    const primaryRes = visualUploadRes || audioUploadRes;
    if (!primaryRes) {
      return /^(?:!\[|\[영상\]|\[사운드\])/.test(text) ? text : "";
    }
    if (visualUploadRes && (visualUploadRes.kind === "image" || visualUploadRes.kind === "webtoon")) {
      const altMatch = String(visualUploadRes.insertedMarkdown || "").match(/^!\[([^\]]*)\]/);
      const caption = (altMatch && altMatch[1].trim()) || eventName || "이벤트 삽화";
      if (/^\[영상\]\s*:\s*/.test(text)) {
        return text.replace(/^\[영상\]\s*:\s*/, `![${caption}]: `);
      }
      if (/^(?:!\[|\[사운드\])/.test(text)) return text;
      return `![${caption}]: ${text}`;
    }
    if (/^(?:!\[|\[영상\]|\[사운드\])/.test(text)) return text;
    if (primaryRes.kind === "video") return `[영상]: ${text}`;
    if (primaryRes.kind === "audio") return `[사운드]: ${text}`;
    return text;
  }

  async function fillEvents(items, ui, payload = {}, knownStartNames = []) {
    await openTopTab("이벤트 설정", () => Boolean(
      currentBuilderStep() === "event" && (
        document.querySelector("button[aria-label='이벤트 펼치기'],button[aria-label='이벤트 접기']") ||
        findEventAddButton() ||
        eventPageHeading()
      )
    ));
    await ensureEventMasterSwitchOn(ui);

    const [mediaCatalog, remaining] = await Promise.all([
      fetchEventMediaCatalog(payload, ui),
      clearAllExistingEvents(ui),
    ]);
    const visualMediaPool = (mediaCatalog.media || []).filter((f) => classifyEventMediaKind(f) !== "audio");
    const audioMediaPool = (mediaCatalog.media || []).filter((f) => classifyEventMediaKind(f) === "audio");

    const assetPlan = items.map((it, idx) => {
      const thumbFile = matchEventAssetFile(mediaCatalog.thumbnails, idx + 1, it.name, items);
      const visualFile = matchEventAssetFile(visualMediaPool, idx + 1, it.name, items);
      const visualKind = visualFile ? classifyEventMediaKind(visualFile) : "";
      const audioFile = (!visualFile || visualKind !== "video")
        ? matchEventAssetFile(audioMediaPool, idx + 1, it.name, items)
        : null;
      return { thumbFile, visualFile, visualKind, audioFile };
    });

    const prefetched = new Map();
    const ensurePrefetch = (idx) => {
      if (idx < 0 || idx >= items.length || prefetched.has(idx)) return;
      const plan = assetPlan[idx];
      const lbl = `이벤트 ${idx + 1}/${items.length}(${items[idx].name})`;
      const loadSafe = (meta) => meta ? loadDearestFileObject(meta, null, lbl).catch(() => null) : Promise.resolve(null);
      prefetched.set(idx, {
        thumbPromise: loadSafe(plan.thumbFile),
        audioPromise: loadSafe(plan.audioFile),
        visualPromise: loadSafe(plan.visualFile),
      });
    };
    ensurePrefetch(0);

    const allEventFoldedKeys = new Set(items.map((it) => foldEventLinkKey(it.name)).filter(Boolean));
    const availableEventKeys = new Set();
    const deferredLinks = [];
    let uploadedThumbCount = 0;
    let uploadedMediaCount = 0;
    let uploadedAudioCount = 0;

    for (let i = 0; i < items.length; i++) {
      ensurePrefetch(i);
      ensurePrefetch(i + 1);
      const item = items[i];
      const plan = assetPlan[i];
      const pre = prefetched.get(i) || {};
      const itemLabel = `이벤트 ${i + 1}/${items.length}(${item.name})`;
      currentStage = `${itemLabel} 입력`;
      ui?.status?.(`${itemLabel} · 카드 생성·입력 중…`);

      // 이전 펼쳐진 카드는 접어 DOM을 가볍게 유지
      if (i > 0) await collapseEventEntry(i - 1);

      let card;
      if (i < remaining) {
        card = await ensureEventEntryExpanded(i);
      } else {
        card = await addNewEventCard(i + 1);
      }

      let nameField = await waitFor(() => eventFieldForLabel(card, "이벤트 이름", "input:not([type='file']):not([type='hidden']),[contenteditable='true']"), 3000, 20);
      await setEventFieldExact(nameField, item.name, `${itemLabel} 이벤트 이름`);
      await setEventSwitch(card, "가려진 이벤트", Boolean(item.hidden), itemLabel);

      // 1) 이벤트 썸네일 업로드 (항상 최신 파일로 통째 업로드)
      let didThumbUploadHere = false;
      if (plan.thumbFile) {
        const thumbOk = await uploadEventThumbnail(i, plan.thumbFile, itemLabel, ui, pre.thumbPromise);
        if (thumbOk) {
          uploadedThumbCount += 1;
          didThumbUploadHere = true;
        }
        card = await ensureEventEntryExpanded(i);
      }

      ui?.status?.(`${itemLabel} · 조건·이벤트 연결 입력 중…`);
      let condField = eventFieldForLabel(card, "발생 조건", "textarea,[contenteditable='true']");
      await setEventFieldExact(condField, item.condition, `${itemLabel} 발생 조건`);

      const desiredParents = Array.isArray(item.parents) && item.parents.length
        ? item.parents
        : (item.parent ? [item.parent] : []);
      const readyParents = [];
      const laterParents = [];
      for (const p of desiredParents) {
        const pKey = foldEventLinkKey(p);
        if (!allEventFoldedKeys.has(pKey) || availableEventKeys.has(pKey)) {
          readyParents.push(p);
        } else {
          laterParents.push(p);
        }
      }
      await setEventParentLinks(card, readyParents, itemLabel, { allEventFoldedKeys, knownStartNames });
      if (laterParents.length) {
        deferredLinks.push({ index: i, name: item.name, parents: desiredParents });
      }
      await setEventSwitch(card, "이벤트 재진입 가능", Boolean(item.reenter), itemLabel, { skipIfDisabled: true });

      let hintField = eventFieldForLabel(card, "힌트", "input:not([type='file']):not([type='hidden']),textarea,[contenteditable='true']");
      await setEventFieldExact(hintField, item.hint, `${itemLabel} 힌트`);

      // 2) 연출 미디어(사운드 + 루프 이미지/영상) 항상 최신 파일로 통째 업로드
      let audioUploadRes = null;
      let visualUploadRes = null;

      if (plan.audioFile) {
        audioUploadRes = await uploadEventSceneMedia(i, plan.audioFile, item, itemLabel, ui, pre.audioPromise);
        if (audioUploadRes) uploadedAudioCount += 1;
        card = await ensureEventEntryExpanded(i);
        await waitFor(() => !findEventMediaUploadModal(card), 1500, 25);
      }

      if (plan.visualFile) {
        visualUploadRes = await uploadEventSceneMedia(i, plan.visualFile, item, itemLabel, ui, pre.visualPromise);
        if (visualUploadRes) uploadedMediaCount += 1;
        card = await ensureEventEntryExpanded(i);
        await waitFor(() => !findEventMediaUploadModal(card), 1500, 25);
      }

      prefetched.delete(i);

      ui?.status?.(`${itemLabel} · 연출·프롬프트 검증 중…`);
      const expectedScene = visualUploadRes?.insertedMarkdown
        ? injectImageAboveDialogue(item.scene, visualUploadRes.insertedMarkdown)
        : item.scene;
      if (expectedScene.length > 1000) {
        throw new Error(`${itemLabel}: 연출 텍스트+이미지 주소 길이가 1000자를 넘습니다. (${expectedScene.length}자)`);
      }

      let sceneField = eventFieldForLabel(card, "연출", "textarea,[contenteditable='true']");
      let mediaPromptField = eventFieldForLabel(card, "미디어 설명 프롬프트", "textarea,[contenteditable='true']");
      let promptField = eventFieldForLabel(card, "이벤트 프롬프트", "textarea,[contenteditable='true']");

      await setEventFieldExact(sceneField, expectedScene, `${itemLabel} 연출`);

      const desiredMediaPrompt = (visualUploadRes || audioUploadRes)
        ? formatEventMediaPrompt(item.mediaPrompt, visualUploadRes, item.name, audioUploadRes)
        : (/^(?:!\[|\[영상\]|\[사운드\])/.test(String(item.mediaPrompt || "").trim()) ? item.mediaPrompt : "");
      if (mediaPromptField && (desiredMediaPrompt || readValue(mediaPromptField))) {
        await setEventFieldExact(mediaPromptField, desiredMediaPrompt, `${itemLabel} 미디어 설명 프롬프트`);
      }

      await setEventFieldExact(promptField, item.prompt, `${itemLabel} 이벤트 프롬프트`);

      // 입력값 검증
      nameField = eventFieldForLabel(card, "이벤트 이름", "input:not([type='file']):not([type='hidden']),[contenteditable='true']") || nameField;
      condField = eventFieldForLabel(card, "발생 조건", "textarea,[contenteditable='true']") || condField;
      hintField = eventFieldForLabel(card, "힌트", "input:not([type='file']):not([type='hidden']),textarea,[contenteditable='true']") || hintField;
      sceneField = eventFieldForLabel(card, "연출", "textarea,[contenteditable='true']") || sceneField;
      promptField = eventFieldForLabel(card, "이벤트 프롬프트", "textarea,[contenteditable='true']") || promptField;
      if (
        readValue(nameField) !== item.name ||
        readValue(condField) !== item.condition ||
        readValue(hintField) !== item.hint ||
        readValue(sceneField) !== expectedScene ||
        readValue(promptField) !== item.prompt
      ) {
        throw new Error(`${itemLabel}: 입력 후 필드 값 검증에 실패했습니다.`);
      }

      cleanupTempFileInputs(false);
      availableEventKeys.add(foldEventLinkKey(item.name));
      const didUploadNow = didThumbUploadHere || Boolean(visualUploadRes) || Boolean(audioUploadRes);
      if ((i + 1) % 5 === 0 || i === items.length - 1 || didUploadNow) {
        const linkNote = readyParents.length ? `연결(${readyParents.join(", ")})` : "연결 없음";
        const mediaNote = [
          didThumbUploadHere ? "썸네일 업로드" : "",
          visualUploadRes ? `연출 ${visualUploadRes.kind === "video" ? "영상" : "이미지"} 업로드` : "",
          audioUploadRes ? "사운드 업로드" : "",
        ].filter(Boolean).join(" · ");
        ui.log(`이벤트 ${i + 1}/${items.length}: ‘${item.name}’ 완료 · ${linkNote}${mediaNote ? ` · ${mediaNote}` : ""}`, "ok");
      }
    }

    ui?.status?.("");
    if (items.length > 0) await collapseEventEntry(items.length - 1);

    // 만약 목록 뒤쪽에 선언된 이벤트를 참조한 항목이 있으면 2차 패스로 연결 확정
    for (const def of deferredLinks) {
      const itemLabel = `이벤트 ${def.index + 1}(${def.name}) 후행 연결`;
      currentStage = itemLabel;
      const card = await ensureEventEntryExpanded(def.index);
      await setEventParentLinks(card, def.parents, itemLabel, { allEventFoldedKeys, knownStartNames });
      await collapseEventEntry(def.index);
    }
    if (deferredLinks.length) {
      ui.log(`이벤트 후행 연결 ${deferredLinks.length}건 추가 반영 완료`, "ok");
    }
    if (uploadedThumbCount || uploadedMediaCount || uploadedAudioCount) {
      ui.log(
        `이벤트 미디어 통째 업로드 완료: 썸네일 ${uploadedThumbCount}개 · 연출 비주얼 ${uploadedMediaCount}개 · 사운드 ${uploadedAudioCount}개`,
        "ok"
      );
    }
  }

  async function preflight(ui) {
    currentStage = "프로젝트 사전 점검";
    // 수정 화면 진입 시 '자동저장된 내용을 불러올까요?' 모달이 떠 있으면 Dearest 최신 원본 기준으로 덮어쓰도록 닫고 진행합니다.
    const autosaveDlg = visibleDialogs().find((d) => /자동\s*저장된\s*내용을\s*불러올까요/.test(norm(d.textContent)));
    if (autosaveDlg) {
      const cancelBtn = all("button", autosaveDlg).filter(visible).find((b) => /^(취소|아니오|불러오지\s*않기|닫기)$/.test(norm(b.textContent)));
      if (cancelBtn) {
        ui.log("자동저장 복구 확인 창 감지: 등록된 원본 상태에서 최신 폴더 내용을 새로 덮어쓰기 위해 닫습니다.", "warn");
        if (!(cancelBtn instanceof HTMLButtonElement && await directMainButtonClick(cancelBtn))) {
          await fastClick(cancelBtn, 60);
        }
        await waitFor(() => !visible(autosaveDlg), 3000, 50);
      }
    }
    ui.log("사전 점검 완료: 선택한 항목만 정해진 순서로 처리하며, 선택하지 않은 영역은 열거나 삭제하지 않습니다.", "ok");
  }

  // ------------------------------------------------------- 수정 확정 · 패치노트 입력
  function parseRawStoryMeta(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = String(raw.name || "");
    let isAdult = null;
    if (typeof raw.isAdult === "boolean") isAdult = raw.isAdult;
    else if (typeof raw.adult === "boolean") isAdult = raw.adult;
    else if (typeof raw.isSafety === "boolean") isAdult = !raw.isSafety;
    else if (typeof raw.isSafe === "boolean") isAdult = !raw.isSafe;
    else if (/\s*ˢᵃᶠᵉᵗʸ\s*$/u.test(name) || /\bsafety\s*$/i.test(name.normalize("NFKC"))) isAdult = false;
    return { name, isAdult, id: String(raw._id || raw.storyId || raw.sourceId || "") };
  }

  async function readStoryMeta() {
    const storyId = new URLSearchParams(location.search).get("storyId") || "";
    if (storyId && globalThis.chrome?.runtime?.sendMessage) {
      try {
        const res = await chrome.runtime.sendMessage({ type: "CRACK_FETCH_STORY_META", storyId });
        if (res?.ok && res.story?.name) {
          return { name: res.story.name, isAdult: res.story.isAdult, id: res.story.id || storyId };
        }
      } catch (_) {}
    }
    try {
      const nextScript = document.getElementById("__NEXT_DATA__");
      if (nextScript?.textContent) {
        const raw = JSON.parse(nextScript.textContent)?.props?.pageProps?.initialSavedRawDataInEditMode;
        const meta = parseRawStoryMeta(raw);
        if (meta && (!storyId || !meta.id || meta.id === storyId)) return meta;
      }
    } catch (_) {}
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      const res = await fetch(location.pathname + location.search, { credentials: "include", cache: "no-store", signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const html = await res.text();
        const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
        if (m) {
          const raw = JSON.parse(m[1])?.props?.pageProps?.initialSavedRawDataInEditMode;
          const meta = parseRawStoryMeta(raw);
          if (meta) return meta;
        }
      }
    } catch (_) {}
    return { name: "", isAdult: null, id: storyId };
  }

  function exactVisibleButton(root, text) {
    return all("button", root).find((b) => visible(b) && !b.disabled && norm(b.textContent) === text) || null;
  }

  function findTopSaveButton() {
    const draft = exactVisibleButton(document, "임시저장");
    let p = draft?.parentElement;
    for (let i = 0; p && i < 5; i++, p = p.parentElement) {
      const b = exactVisibleButton(p, "수정");
      if (b) return b;
    }
    const nearTop = all("button", document)
      .filter((b) => visible(b) && !b.disabled && norm(b.textContent) === "수정" && b.getBoundingClientRect().top < 160);
    return nearTop[0] || exactVisibleButton(document, "수정") || null;
  }

  function visibleDialogs() {
    return all("[role='dialog'],[role='alertdialog']", document).filter(visible);
  }

  async function resolvePatchContext(parsedPatch, fileSources = {}) {
    const otherSources = Object.entries(fileSources || {})
      .filter(([kind]) => kind !== "patchnote")
      .map(([, src]) => src);
    const fileHint = P.inferHintFromNames(otherSources);
    const meta = await readStoryMeta();
    const pageRating = meta.isAdult === true ? "US" : meta.isAdult === false ? "S" : null;
    const rating = pageRating || fileHint.rating || null;
    const pick = P.pickPatchNote(parsedPatch, {
      rating,
      audience: fileHint.audience,
      storyName: meta.name,
    });
    const warns = [];
    if (pageRating && fileHint.rating && pageRating !== fileHint.rating) {
      warns.push(`파일명(${fileHint.rating})과 현재 작품(${pageRating === "US" ? "언세이프티" : "세이프티"})이 달라요. 구역을 확인해 주세요.`);
    } else if (pick.ambiguous) {
      warns.push("해당하는 구역이 여러 개예요. 위 버튼에서 맞는 구역을 고른 뒤 수정 확정을 눌러 주세요.");
    } else if (!rating && (parsedPatch?.entries?.length || 0) > 1) {
      warns.push("세이프티/언세이프티를 자동으로 판별하지 못했어요. 위 버튼에서 구역을 확인해 주세요.");
    }
    return { pick, meta, rating, fileHint, warningText: warns.join(" ") };
  }

  async function applyConfirmWithPatchNote(rawNoteText, label, ui, { allowEmpty = false } = {}) {
    abortRequested = false;
    currentStage = "수정 확정 · 패치노트 입력";
    let noteText = String(rawNoteText ?? "").trim();
    if (!noteText && !allowEmpty) throw new Error("입력할 패치노트 내용이 비어 있습니다.");
    if (noteText.length > 300) {
      ui.log(`패치노트가 300자를 넘어 앞 300자만 입력합니다. (${noteText.length}자 → 300자)`, "warn");
      noteText = noteText.slice(0, 300);
    }

    const alreadyUpdateDialog = visibleDialogs().find((d) => (d.textContent || "").includes("업데이트 확인"));
    if (!alreadyUpdateDialog) {
      const saveBtn = await waitFor(findTopSaveButton, 6000, 150);
      if (!saveBtn) throw new Error("상단 ‘수정’ 버튼을 찾지 못했습니다. 스토리 수정 화면인지 확인해 주세요.");
      ui.log(`상단 ‘수정’ 버튼 클릭${label ? ` (${label})` : ""}…`);
      saveBtn.click();
    }

    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const dialog = visibleDialogs()[0];
      if (dialog) {
        const text = dialog.textContent || "";
        if (text.includes("업데이트 확인")) {
          if (!noteText) {
            ui.log("‘업데이트 확인’ 창을 열었습니다. 내용을 확인한 뒤 [등록]을 직접 눌러 주세요.", "ok");
            return true;
          }
          const noteBox = await waitFor(() => dialog.querySelector("textarea"), 3000, 100);
          if (!noteBox) throw new Error("‘업데이트 확인’ 창에서 패치노트 입력칸을 찾지 못했습니다.");
          noteBox.focus();
          nativeSetValue(noteBox, noteText);
          await sleep(150);
          if (readValue(noteBox) !== noteText) {
            noteBox.focus();
            nativeSetValue(noteBox, noteText);
            await sleep(150);
          }
          if (readValue(noteBox) !== noteText) {
            throw new Error(`패치노트 입력에 실패했습니다. (현재 ${readValue(noteBox).length}자 / 목표 ${noteText.length}자)`);
          }
          ui.log(`패치노트를 입력했습니다 (${noteText.length}자). 내용을 확인한 뒤 [등록]을 직접 눌러 주세요.`, "ok");
          return true;
        }
        if (text.includes("공개 방식 설정")) {
          const okBtn = exactVisibleButton(dialog, "확인");
          if (!okBtn) throw new Error("‘공개 방식 설정’ 창의 [확인] 버튼을 찾지 못했습니다.");
          ui.log("‘공개 방식 설정’ 창에서 [확인]을 눌렀습니다.");
          okBtn.click();
          await waitFor(() => !visible(dialog), 5000, 100);
          continue;
        }
        const headText = norm(text).slice(0, 60);
        throw new Error(`직접 확인이 필요한 창이 떴습니다: “${headText}”`);
      }
      await sleep(200);
    }
    throw new Error("‘업데이트 확인’ 창이 열리지 않았습니다. 필수 입력 항목이 비어 있거나 변경 사항이 없는지 확인해 주세요.");
  }

  async function runConfirmPatchOnly(payload) {
    abortRequested = false;
    lastError = "";
    const ui = overlay();
    ui.box.querySelector("h3").textContent = "크랙 툴박스 · 수정 확정";
    try {
      const parsedPatch = P.parsePatchNoteDetailed(payload.patchNoteText || "");
      if (!parsedPatch.entries.length) throw new Error(parsedPatch.notes[0] || "패치노트 내용을 인식하지 못했습니다.");
      const ctx = await resolvePatchContext(parsedPatch, payload.fileSources || {});
      ui.done(
        ctx.warningText
          ? "구역을 확인한 뒤 [수정 확정]을 눌러 주세요."
          : `감지된 구역: ${ctx.pick.entry?.label || "전체"}`,
        ctx.warningText ? "warn" : "ok"
      );
      const mounted = ui.mountPatchNote(parsedPatch, ctx.pick, ctx.warningText, async (text, label) => {
        try {
          await applyConfirmWithPatchNote(text, label, ui);
        } catch (err) {
          ui.log(`오류: ${err.message}`, "err");
        }
      });
      if (mounted && !ctx.warningText) {
        try {
          await applyConfirmWithPatchNote(mounted.getText(), mounted.getLabel(), ui);
        } catch (err) {
          ui.log(`오류: ${err.message}`, "err");
        }
      }
    } catch (error) {
      lastError = String(error?.message || error);
      ui.log(`오류: ${error.message}`, "err");
      ui.done("수정 확정을 진행하지 못했습니다.", "warn", true);
    }
  }

  async function run(payload) {
    abortRequested = false;
    lastError = "";
    injectBridge();
    const ui = overlay();
    try {
      currentStage = "브라우저 신뢰 클릭 연결";
      await startTrustedInput();
      ui.log("브라우저 신뢰 클릭 연결 완료", "ok");
      const { parsed, selected, errors, warnings, reports } = P.validate(payload.files);
      if (errors.length) throw new Error(errors.join("\n"));
      (warnings || []).forEach((line) => ui.log(line, "warn"));
      const fillSelected = selected.filter((kind) => kind !== "patchnote");
      if (!fillSelected.length) throw new Error("자동 입력할 TXT 항목이 없습니다.");
      if (parsed.media && (!payload.image?.dataUrl || !payload.image?.name)) {
        throw new Error("media TXT를 처리하려면 미디어용 플레이스홀더 이미지를 선택해야 합니다.");
      }

      const countText = fillSelected.map((kind) => {
        if (kind === "main") return "main 1";
        return `${kind} ${parsed[kind].length}/${reports?.[kind]?.expected ?? "?"}`;
      }).join(" · ");
      ui.log(`선택한 TXT 확인: ${countText}${parsed.patchnote ? " (+ 패치노트)" : ""}`, "ok");
      if (parsed.media) ui.log(`미디어 이미지: ${payload.image.name} · ${parsed.media.length}개에 재사용`, "ok");
      await preflight(ui);

      if (parsed.main !== null) await fillStoryMain(parsed.main, ui);
      let startNames = [];
      if (parsed.start !== null) startNames = await fillStart(parsed.start, ui);
      else if (parsed.guide !== null || parsed.recs !== null) await fillStartExtras(parsed.guide, parsed.recs, ui);
      const knownStartNames = startNames.length
        ? startNames
        : [
            ...(parsed.start || []).map((s) => s.name),
            ...(parsed.guide || []).map((g) => g.name),
            ...(parsed.recs || []).map((r) => r.name),
          ].filter(Boolean);
      if (parsed.event !== null) await fillEvents(parsed.event, ui, payload, [...new Set(knownStartNames)]);
      if (parsed.media !== null) await fillMedia(parsed.media, startNames, payload.image, ui);
      if (parsed.keyword !== null) await fillKeyword(parsed.keyword, startNames, ui);
      if (parsed.shortcut !== null) await fillShortcuts(parsed.shortcut, ui);

      currentStage = "완료";
      await stopTrustedInput();
      ui.done(
        parsed.patchnote
          ? `선택한 항목(${fillSelected.join(", ")})의 입력과 검증이 끝났습니다. 아래 패치노트를 확인한 뒤 [수정 확정]을 누르면 [수정]을 누르고 패치노트를 붙여넣어요.`
          : `선택한 항목(${fillSelected.join(", ")})의 입력과 화면 값 검증이 끝났습니다. 선택하지 않은 영역은 건드리지 않았습니다. 상단 ‘수정’은 자동으로 누르지 않았습니다.`,
        "ok"
      );
      let patched = false;
      if (parsed.patchnote) {
        const ctx = await resolvePatchContext(parsed.patchnote, payload.fileSources || {});
        const mounted = ui.mountPatchNote(parsed.patchnote, ctx.pick, ctx.warningText, async (text, label) => {
          try {
            await applyConfirmWithPatchNote(text, label, ui);
          } catch (err) {
            ui.log(`오류: ${err.message}`, "err");
          }
        });
        if (payload.autoConfirmPatch && mounted && !ctx.warningText) {
          try {
            await applyConfirmWithPatchNote(mounted.getText(), mounted.getLabel(), ui);
            patched = true;
          } catch (err) {
            ui.log(`수정 확정 중 오류: ${err.message}`, "err");
          }
        }
      } else if (payload.autoConfirmPatch) {
        try {
          await applyConfirmWithPatchNote("", "", ui, { allowEmpty: true });
        } catch (err) {
          ui.log(`수정 창 열기 오류: ${err.message}`, "err");
        }
      }
      return { ok: true, patched };
    } catch (error) {
      lastError = String(error?.message || error);
      console.error("[크랙 툴박스 · TXT 자동 입력]", currentStage, error);
      ui.log(`중단 위치: ${currentStage}`, "err");
      ui.log(`오류: ${error.message}`, "err");
      ui.done("여기까지 입력된 내용은 저장되지 않았습니다. 원상복구하려면 상단 ‘수정’을 누르지 말고 페이지를 새로고침하세요.", "warn", true);
      return { ok: false, error: error.message || String(error) };
    } finally {
      await stopTrustedInput();
    }
  }

  if (globalThis.chrome?.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (window.__CRACK_TXT_AUTOFILL_LOADED_TAG__ !== LOAD_TAG) return;
      if (message?.expectedVersion && message.expectedVersion !== EXT_VER) return;
      if (message?.type === "CRACK_TXT_AUTOFILL_RUN_V51") {
        sendResponse({ ok: true, version: EXT_VER });
        run(message.payload);
        return true;
      }
      if (message?.type === "CRACK_TXT_CONFIRM_PATCH_V1") {
        sendResponse({ ok: true, version: EXT_VER });
        runConfirmPatchOnly(message.payload);
        return true;
      }
    });
  }

  globalThis.__CRACK_TXT_AUTOFILL_API__ = { version: EXT_VER, run, runConfirmPatchOnly };
  globalThis.__CRACK_TXT_AUTOFILL_V51_TEST__ = {
    version: EXT_VER,
    run,
    runConfirmPatchOnly,
    helpers: { recommendationFields, recommendationAddButton, ensureAdvancedOpen, fillRecommendations, fillStartExtras, readTotalCount, startPageVerticalBounds, exactNativeStartPillButtons, exactStartPillRows, startRowButtons, startPills, startPillLabel, startPillPanelMatches, activeStartPillIndex, openStartPill, ensureThreeStartTabs, currentStartFields, shortcutCardRoots, shortcutCount, shortcutDeleteButtonFromCard, clearExistingShortcuts, cardRootsByLabels, promptTemplateControl, interactiveOptionForText, selectCustomPromptTemplate, storyMainField, fillStoryMain, fillStart, findTopSaveButton, applyConfirmWithPatchNote, resolvePatchContext, eventLinkTrigger, readEventLinkState, isParentEventLinked, setEventParentLinks, setEventSwitch },
  };
})();
