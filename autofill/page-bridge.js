(() => {
  const syncBridgeReady = () => {
    document.documentElement.dataset.crackTxtBridgeReady = "1";
    document.documentElement.dataset.crackTxtBridgeVersion = "31";
  };

  function cleanupTempFileInputs(keepCaptured = false) {
    for (const el of document.querySelectorAll("input[type='file'][data-crack-txt-temp-attached='1']")) {
      if (keepCaptured && el.dataset.crackTxtCapturedFileInput === "1") continue;
      try { el.value = ""; } catch (_) {}
      try { el.remove(); } catch (_) {}
    }
  }

  if (!window.__CRACK_TXT_FILE_BRIDGE_V30__) {
    window.__CRACK_TXT_FILE_BRIDGE_V30__ = true;
    syncBridgeReady();

    const originalClick = HTMLInputElement.prototype.click;
    let armedUntil = 0;

    window.addEventListener("message", (event) => {
      if (event.source !== window) return;
      if (event.data?.type === "CRACK_TXT_ARM_FILE_CAPTURE_V2") {
        const requestId = event.data.requestId;
        cleanupTempFileInputs(false);
        armedUntil = Date.now() + 5000;
        window.postMessage({ type: "CRACK_TXT_FILE_CAPTURE_ARMED_V2", requestId }, "*");
      }
    });

    HTMLInputElement.prototype.click = function (...args) {
      if (this.type === "file" && Date.now() < armedUntil) {
        armedUntil = 0;
        if (!this.isConnected && document.body) {
          this.style.display = "none";
          this.dataset.crackTxtTempAttached = "1";
          document.body.appendChild(this);
        }
        this.dataset.crackTxtCapturedFileInput = "1";
        window.postMessage({ type: "CRACK_TXT_FILE_INPUT_CAPTURED_V2" }, "*");
        return;
      }
      return originalClick.apply(this, args);
    };
  }


  function visible(el) {
    if (!(el instanceof Element)) return false;
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  }

  function findStartPills() {
    const buttons = [...document.querySelectorAll("[aria-roledescription='slide'][role='group'] > button")].filter(visible);
    const groups = new Map();
    for (const button of buttons) {
      const row = button.parentElement?.parentElement;
      if (!row) continue;
      if (!groups.has(row)) groups.set(row, []);
      groups.get(row).push(button);
    }
    return [...groups.values()]
      .map((items) => items.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left))
      .filter((items) => items.length >= 1 && items.length <= 3)
      .sort((a, b) => {
        const as = a.some((button) => /설정/.test((button.textContent || "").trim())) ? 1 : 0;
        const bs = b.some((button) => /설정/.test((button.textContent || "").trim())) ? 1 : 0;
        return bs - as || a[0].getBoundingClientRect().top - b[0].getBoundingClientRect().top;
      })[0] || [];
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.type !== "CRACK_TXT_START_PILL_CLICK_V2") return;
    const { requestId, index } = event.data;
    const pills = findStartPills();
    const button = pills[index];
    if (!button) {
      window.postMessage({ type: "CRACK_TXT_START_PILL_CLICK_RESULT_V2", requestId, ok: false, count: pills.length }, "*");
      return;
    }
    try {
      button.scrollIntoView({ block: "center", inline: "center" });
      button.focus({ preventScroll: true });
      const r = button.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
      button.dispatchEvent(new PointerEvent("pointerdown", { ...opts, pointerType: "mouse", isPrimary: true, buttons: 1 }));
      button.dispatchEvent(new MouseEvent("mousedown", { ...opts, buttons: 1 }));
      button.dispatchEvent(new PointerEvent("pointerup", { ...opts, pointerType: "mouse", isPrimary: true, buttons: 0 }));
      button.dispatchEvent(new MouseEvent("mouseup", { ...opts, buttons: 0 }));
      HTMLElement.prototype.click.call(button);
      setTimeout(() => {
        window.postMessage({
          type: "CRACK_TXT_START_PILL_CLICK_RESULT_V2",
          requestId,
          ok: true,
          text: (button.textContent || "").trim(),
          className: String(button.className || ""),
        }, "*");
      }, 120);
    } catch (error) {
      window.postMessage({ type: "CRACK_TXT_START_PILL_CLICK_RESULT_V2", requestId, ok: false, reason: String(error?.message || error) }, "*");
    }
  });


  function normalizeTopTabText(value) {
    return String(value || "").replace(/\s+/g, " ").trim().replace(/\*+$/, "").trim();
  }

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

  function hrefStep(el) {
    const href = el?.getAttribute?.("href");
    if (!href) return "";
    try { return new URL(href, location.origin).searchParams.get("step") || ""; } catch (_) { return ""; }
  }

  // 상단 스텝 메뉴가 button → a[href*="step="]로 바뀌어도 동작하도록,
  // href의 step 값을 먼저 보고 없으면 텍스트로 찾습니다.
  function findTopTabButton(name) {
    const wanted = normalizeTopTabText(name);
    const step = TOP_TAB_STEPS[wanted] || "";
    const nodes = [...document.querySelectorAll(TOP_TAB_SELECTOR)];

    if (step) {
      const byStep = nodes
        .filter((el) => hrefStep(el) === step)
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      if (byStep.length) return byStep[0];
    }

    const byText = nodes.filter((el) => normalizeTopTabText(el.textContent) === wanted);
    const nearTop = byText.filter((el) => el.getBoundingClientRect().top < 220);
    return nearTop[0] || byText[0] || null;
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.type !== "CRACK_TXT_TOP_TAB_CLICK_V1") return;
    const { requestId, name } = event.data;
    const button = findTopTabButton(name);
    if (!button) {
      window.postMessage({ type: "CRACK_TXT_TOP_TAB_CLICK_RESULT_V1", requestId, ok: false, reason: "button-not-found" }, "*");
      return;
    }
    try {
      button.focus?.({ preventScroll: true });
      const r = button.getBoundingClientRect();
      const opts = {
        bubbles: true, cancelable: true, composed: true, button: 0,
        clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
      };
      button.dispatchEvent(new PointerEvent("pointerdown", { ...opts, pointerType: "mouse", isPrimary: true, buttons: 1 }));
      button.dispatchEvent(new MouseEvent("mousedown", { ...opts, buttons: 1 }));
      button.dispatchEvent(new PointerEvent("pointerup", { ...opts, pointerType: "mouse", isPrimary: true, buttons: 0 }));
      button.dispatchEvent(new MouseEvent("mouseup", { ...opts, buttons: 0 }));
      HTMLElement.prototype.click.call(button);
      setTimeout(() => {
        window.postMessage({
          type: "CRACK_TXT_TOP_TAB_CLICK_RESULT_V1",
          requestId,
          ok: true,
          tag: button.tagName,
          text: normalizeTopTabText(button.textContent),
          className: String(button.className || ""),
        }, "*");
      }, 80);
    } catch (error) {
      window.postMessage({ type: "CRACK_TXT_TOP_TAB_CLICK_RESULT_V1", requestId, ok: false, reason: String(error?.message || error) }, "*");
    }
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.type !== "CRACK_TXT_DIRECT_BUTTON_CLICK_V30") return;
    const { requestId, token } = event.data;
    const selectorToken = CSS.escape(String(token || ""));
    const button = document.querySelector(`button[data-crack-txt-direct-click-token="${selectorToken}"]`);
    if (!(button instanceof HTMLButtonElement)) {
      window.postMessage({ type: "CRACK_TXT_DIRECT_BUTTON_CLICK_RESULT_V30", requestId, ok: false, reason: "button-not-found" }, "*");
      return;
    }
    try {
      button.focus({ preventScroll: true });
      HTMLButtonElement.prototype.click.call(button);
      window.postMessage({ type: "CRACK_TXT_DIRECT_BUTTON_CLICK_RESULT_V30", requestId, ok: true }, "*");
    } catch (error) {
      window.postMessage({ type: "CRACK_TXT_DIRECT_BUTTON_CLICK_RESULT_V30", requestId, ok: false, reason: String(error?.message || error) }, "*");
    }
  });

  if (!window.__CRACK_TXT_FILE_BRIDGE_V31__) {
    window.__CRACK_TXT_FILE_BRIDGE_V31__ = true;
    syncBridgeReady();

    window.addEventListener("message", (event) => {
      if (event.source !== window) return;
      if (event.data?.type === "CRACK_TXT_CLEANUP_TEMP_INPUTS_V31") {
        cleanupTempFileInputs(Boolean(event.data.keepCaptured));
        return;
      }
      if (event.data?.type === "CRACK_TXT_ARM_FILE_CAPTURE_V2") {
        cleanupTempFileInputs(false);
        return;
      }
      if (event.data?.type === "CRACK_TXT_DIRECT_ELEMENT_CLICK_V31") {
        const { requestId, token } = event.data;
        const selectorToken = CSS.escape(String(token || ""));
        const el = document.querySelector(`[data-crack-txt-direct-el-token="${selectorToken}"]`);
        if (!(el instanceof HTMLElement)) {
          window.postMessage({ type: "CRACK_TXT_DIRECT_ELEMENT_CLICK_RESULT_V31", requestId, ok: false, reason: "element-not-found" }, "*");
          return;
        }
        try {
          el.focus?.({ preventScroll: true });
          HTMLElement.prototype.click.call(el);
          window.postMessage({ type: "CRACK_TXT_DIRECT_ELEMENT_CLICK_RESULT_V31", requestId, ok: true }, "*");
        } catch (error) {
          window.postMessage({ type: "CRACK_TXT_DIRECT_ELEMENT_CLICK_RESULT_V31", requestId, ok: false, reason: String(error?.message || error) }, "*");
        }
      }
    });

    const uploadState = {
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

    const syncUploadState = () => {
      try {
        document.documentElement.dataset.crackTxtUploadState = JSON.stringify(uploadState);
      } catch (_) {}
    };
    syncUploadState();

    const extractUploadErrMsg = (rawText, status) => {
      const raw = String(rawText || "").trim();
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          const msg = parsed?.message || parsed?.error?.message || parsed?.error || parsed?.detail || "";
          const flat = Array.isArray(msg) ? msg.join(", ") : String(msg || "");
          if (flat.trim()) return flat.replace(/\s+/g, " ").trim().slice(0, 140);
        } catch (_) {}
        if (!/^<!doctype|^<html/i.test(raw)) {
          return raw.replace(/\s+/g, " ").slice(0, 140);
        }
      }
      return status ? `HTTP ${status}` : "네트워크 오류";
    };

    const isLikelyMediaUploadRequest = (method, url, body) => {
      const m = String(method || "GET").toUpperCase();
      if (m !== "POST" && m !== "PUT") return false;
      const isBinary =
        (typeof FormData !== "undefined" && body instanceof FormData) ||
        (typeof Blob !== "undefined" && body instanceof Blob) ||
        (typeof ArrayBuffer !== "undefined" && (body instanceof ArrayBuffer || ArrayBuffer.isView(body)));
      if (isBinary) return true;
      const u = String(url || "");
      if (!u) return false;
      if (/\/stories\/(?:me\/)?[0-9a-f]{16,}(?:\?|$)/i.test(u) && !/upload|media|file|image|video|audio|sound|presign/i.test(u)) {
        return false;
      }
      return /(?:\/|[._-])(upload|uploads|media|medias|files?|assets?|presign\w*|signed[\w-]*url|images?|videos?|audios?|sounds?|s3|r2\.cloudflarestorage|amazonaws\.com|storage\.googleapis\.com)(?:\/|[.?_-]|$)/i.test(u);
    };

    if (typeof window.fetch === "function") {
      const origFetch = window.fetch;
      window.fetch = function (...args) {
        let method = "GET";
        let url = "";
        let body = null;
        try {
          const [input, init] = args;
          if (typeof Request !== "undefined" && input instanceof Request) {
            method = init?.method || input.method || "GET";
            url = input.url || "";
            body = init?.body ?? null;
          } else {
            method = init?.method || "GET";
            url = String(input || "");
            body = init?.body ?? null;
          }
        } catch (_) {}

        const tracked = isLikelyMediaUploadRequest(method, url, body);
        const promise = origFetch.apply(this, args);
        if (!tracked) return promise;

        uploadState.seq += 1;
        uploadState.active += 1;
        uploadState.lastStartAt = Date.now();
        syncUploadState();

        promise.then(
          (res) => {
            uploadState.active = Math.max(0, uploadState.active - 1);
            if (res && !res.ok) {
              uploadState.errSeq += 1;
              uploadState.lastErrStatus = Number(res.status) || 0;
              uploadState.lastErrAt = Date.now();
              uploadState.lastErrMsg = `HTTP ${res.status}`;
              syncUploadState();
              try {
                res.clone().text().then((txt) => {
                  uploadState.lastErrMsg = extractUploadErrMsg(txt, res.status);
                  syncUploadState();
                }).catch(() => {});
              } catch (_) {}
            } else {
              uploadState.doneSeq += 1;
              uploadState.lastDoneAt = Date.now();
              syncUploadState();
            }
          },
          (err) => {
            uploadState.active = Math.max(0, uploadState.active - 1);
            uploadState.errSeq += 1;
            uploadState.lastErrStatus = 0;
            uploadState.lastErrAt = Date.now();
            uploadState.lastErrMsg = String(err?.message || err || "네트워크 전송 실패").slice(0, 140);
            syncUploadState();
          }
        );
        return promise;
      };
    }

    if (typeof XMLHttpRequest !== "undefined") {
      const origOpen = XMLHttpRequest.prototype.open;
      const origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        try {
          this.__crackUploadMethod = method;
          this.__crackUploadUrl = String(url || "");
        } catch (_) {}
        return origOpen.call(this, method, url, ...rest);
      };
      XMLHttpRequest.prototype.send = function (body) {
        const tracked = isLikelyMediaUploadRequest(this.__crackUploadMethod, this.__crackUploadUrl, body);
        if (tracked) {
          uploadState.seq += 1;
          uploadState.active += 1;
          uploadState.lastStartAt = Date.now();
          syncUploadState();
          this.addEventListener("loadend", () => {
            uploadState.active = Math.max(0, uploadState.active - 1);
            const st = Number(this.status) || 0;
            if (st >= 200 && st < 400) {
              uploadState.doneSeq += 1;
              uploadState.lastDoneAt = Date.now();
            } else {
              uploadState.errSeq += 1;
              uploadState.lastErrStatus = st;
              uploadState.lastErrAt = Date.now();
              let rawText = "";
              try {
                if (!this.responseType || this.responseType === "text") rawText = this.responseText || "";
                else if (this.responseType === "json" && this.response) rawText = JSON.stringify(this.response);
              } catch (_) {}
              uploadState.lastErrMsg = extractUploadErrMsg(rawText, st);
            }
            syncUploadState();
          }, { once: true });
        }
        return origSend.call(this, body);
      };
    }
  }
})();
