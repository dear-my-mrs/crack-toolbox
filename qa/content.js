(() => {
  "use strict";
  if (window.__CRACK_QA__) return;
  window.__CRACK_QA__ = true;

  // ============================================================
  //  Crack QA 러너 — 작품 무관 범용
  //  작품별인 것(HUD 칸 이름·감시 단어·추출 패턴)은 전부 시나리오 파일이 들고 있다.
  //  이 파일에는 특정 작품에 대한 지식이 없다.
  // ============================================================

  const PANEL_ID = "crack-qa-panel";
  const SEL = {
    editor: '.__chat_input_textarea[contenteditable="true"]',
    group: "[data-message-group-id]",
    markdown: ".wrtn-markdown",
    rerollPath: "M3.8 12a8.2",
    sendPath: ["18.77", "11.13"]
  };
  const API_BASE = "https://crack-api.wrtn.ai/crack-gen/v3";
  const STORE_KEY = "crack_qa_scenarios";

  const DEFAULTS = () => ({
    gap: 3, timeout: 240, settle: 4, status: 0,
    gapMax: null,   // @gap 1-5 처럼 범위를 주면 그 사이 무작위
    read: 0,        // @read N : 응답 1000자당 N초를 간격에 더함
    pool: [],       // @pool : [랜덤] 턴이 고를 문장들 (비면 기본 풀)
    cont: null,     // @continue : [이어서] 버튼이 없을 때 대신 보낼 문구 (null = @blank, off = 실패 처리)
    blank: "*아무런 말도 하지 않았다.*",
    name: "이름없음", model: "", scenario: "",
    hud: [],        // 주석 칸 이름 (@hud)
    watch: [],      // 등장 감시 단어 (@watch)
    grab: [],       // [{name, re}] (@grab)
    header: 3,      // 응답 앞 N줄을 헤더로 기록 (@header off = 0)
    event: null     // @event skip|accept (null = 패널 설정 따름)
  });

  let cfg = DEFAULTS();
  let turns = [], idx = 0, state = "idle", log = [], fails = 0, abort = false;
  let apiOn = false, chatroomId = null, saved = {}, eventPolicy = "skip";

  // 크롬은 안 보는 탭의 setTimeout 을 늦춘다(몇 분 지나면 1분에 한 번까지).
  // 워커 안의 타이머는 그 제한을 받지 않으므로 대기는 워커로 잰다.
  // 페이지 정책 때문에 워커가 막히면 평소 setTimeout 이 대신 끝내 준다(둘 중 먼저 오는 쪽).
  const Timer = (() => {
    let w = null, seq = 0; const cbs = new Map();
    try {
      const src = "onmessage=e=>{const[i,ms]=e.data;setTimeout(()=>postMessage(i),ms)}";
      w = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
      w.onmessage = e => { const f = cbs.get(e.data); cbs.delete(e.data); if (f) f(); };
      w.onerror = () => { w = null; cbs.clear(); };
    } catch (_) { w = null; }
    return {
      sleep(ms) {
        return new Promise(res => {
          let done = false; const fin = () => { if (!done) { done = true; res(); } };
          setTimeout(fin, ms);
          if (w) { const id = ++seq; cbs.set(id, fin); try { w.postMessage([id, ms]); } catch (_) {} }
        });
      },
      get ok() { return !!w; }
    };
  })();
  const sleep = ms => Timer.sleep(ms);
  const pad2 = n => String(n).padStart(2, "0");
  const nowStr = () => new Date().toLocaleTimeString("ko-KR", { hour12: false });
  const norm = s => (s || "").replace(/\s+/g, " ").trim();
  // 크랙은 *별표*를 <em>으로 렌더해서 화면 텍스트에는 별표가 없다.
  // 보낸 문자열과 화면 텍스트를 비교하려면 양쪽에서 마크다운 기호를 떼야 한다.
  const stripMd = s => (s || "").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim();
  let sentHist = [];                      // 최근 보낸 것(마크다운 제거본)
  const isEcho = t => { const x = stripMd(t); return !x || sentHist.includes(x); };

  // ===================== 저장소 =====================
  const Store = {
    async all() {
      try {
        const r = await chrome.storage.local.get(STORE_KEY);
        return r?.[STORE_KEY] || {};
      } catch (_) { return {}; }
    },
    async put(name, text) {
      const a = await this.all(); a[name] = text;
      try { await chrome.storage.local.set({ [STORE_KEY]: a }); } catch (_) {}
      return a;
    },
    async del(name) {
      const a = await this.all(); delete a[name];
      try { await chrome.storage.local.set({ [STORE_KEY]: a }); } catch (_) {}
      return a;
    }
  };

  // ===================== 원문 읽기 =====================
  // 화면에 렌더된 본문에는 마크다운 주석이 없다. 렌더러가 지운다.
  // 원문은 API 응답의 content 필드에 있다. 읽기만 하고 쓰지 않는다.
  const msgId = m => (m && (m._id || m.id || m.messageId)) || "";
  const msgTs = m => {
    const raw = m && (m.createdAt || m.created_at || m.updatedAt);
    if (raw) { const t = Date.parse(raw); if (!isNaN(t)) return t; }
    const id = String(msgId(m));
    if (/^[0-9a-f]{24}$/i.test(id)) return parseInt(id.slice(0, 8), 16) * 1000;
    return 0;
  };
  // API가 최신순으로 주든 과거순으로 주든, 대화가 아무리 길어져도 항상 '배열 끝 = 최신'으로 맞춘다.
  function normalizeMessages(list) {
    if (!Array.isArray(list) || !list.length) return [];
    const seen = new Set(), out = [];
    for (const m of list) {
      if (!m || typeof m !== "object") continue;
      const id = msgId(m);
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      out.push(m);
    }
    if (out.length <= 1) return out;
    const first = out[0], last = out[out.length - 1];
    let newestFirst = null;
    if (!last?.parentTurnId && first?.parentTurnId) newestFirst = true;
    else if (!first?.parentTurnId && last?.parentTurnId) newestFirst = false;
    if (newestFirst === null) {
      const t0 = msgTs(first), t1 = msgTs(last);
      if (t0 && t1 && t0 !== t1) newestFirst = t0 > t1;
    }
    if (newestFirst === null) {
      for (let i = 0; i < out.length - 1; i++) {
        const a = out[i], b = out[i + 1];
        const aTurn = a?.turnId || msgId(a), bTurn = b?.turnId || msgId(b);
        if (a?.parentTurnId && bTurn && a.parentTurnId === bTurn) { newestFirst = true; break; }
        if (b?.parentTurnId && aTurn && b.parentTurnId === aTurn) { newestFirst = false; break; }
      }
    }
    if (newestFirst) out.reverse();
    return out;
  }

  const Api = {
    lastError: "",
    cookieToken() {
      const parts = ("; " + document.cookie).split("; access_token=");
      if (parts.length < 2) return null;
      for (let i = parts.length - 1; i >= 1; i--) {
        const raw = parts[i].split(";")[0]?.trim();
        if (raw) { try { return decodeURIComponent(raw); } catch (_) { return raw; } }
      }
      return null;
    },
    async bgToken() {
      try {
        const res = await chrome.runtime.sendMessage({ type: "CRACK_QA_TOKEN" });
        return res?.token || null;
      } catch (_) { return null; }
    },
    async token(forceBg = false) {
      if (!forceBg) {
        const ck = this.cookieToken();
        if (ck) return ck;
      }
      return (await this.bgToken()) || this.cookieToken();
    },
    async get(path, tries = 3) {
      let tk = await this.token(false);
      if (!tk) { this.lastError = "access_token 쿠키 없음"; throw new Error(this.lastError); }
      let last;
      for (let i = 0; i < tries; i++) {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 20000);
        try {
          const r = await fetch(API_BASE + path, {
            headers: { Authorization: "Bearer " + tk, platform: "web", Accept: "application/json" },
            signal: ac.signal,
            cache: "no-store"
          });
          clearTimeout(timer);
          if (r.ok) { this.lastError = ""; return await r.json(); }
          if (r.status === 401 || r.status === 403) {
            const fresh = await this.token(true);
            if (fresh && fresh !== tk) { tk = fresh; continue; }
            last = new Error(`인증 오류(${r.status})`);
          } else if (r.status === 429) {
            last = new Error("요청 제한(429)");
            await sleep(2500 * (i + 1));
            continue;
          } else {
            last = new Error("HTTP " + r.status);
          }
        } catch (e) {
          clearTimeout(timer);
          last = e?.name === "AbortError" ? new Error("API 응답 지연") : e;
        }
        await sleep(800 * (i + 1));
      }
      this.lastError = String(last?.message || last || "API 오류");
      throw last;
    },
    urlRoomId() {
      const p = location.pathname;
      const m = p.match(/\/stories\/[^/?#]+\/episodes\/([A-Za-z0-9_-]+)/)
             || p.match(/\/(?:episodes|chats|chat)\/([A-Za-z0-9_-]+)/);
      if (m) return m[1];
      try {
        const q = new URLSearchParams(location.search);
        return q.get("episodeId") || q.get("chatroomId") || q.get("chatId") || null;
      } catch (_) { return null; }
    },
    async resolveRoom() {
      const fromUrl = this.urlRoomId();
      if (fromUrl) return fromUrl;
      const s = location.pathname.match(/\/stories\/([^/?#]+)/);
      const sid = s ? s[1] : null;
      const list = await this.get("/chats?limit=40");
      const chats = list?.data?.chats || [];
      const hit = (sid && chats.find(c => (c.story?._id || c.storyId || c.character?._id || c.story?.id) === sid)) || chats[0];
      return hit?._id || hit?.id || null;
    },
    // 진행 중 폴링용: 전체 대화 대신 최신 N개만 가볍게 읽어 429 차단을 막는다.
    async recentMessages(limit = 30) {
      const urlId = this.urlRoomId();
      if (urlId && urlId !== chatroomId) chatroomId = urlId;
      if (!chatroomId) return [];
      const d = await this.get(`/chats/${chatroomId}/messages?limit=${limit}`);
      const arr = d?.data?.messages || d?.data?.list || [];
      return normalizeMessages(arr);
    },
    // 전체 회수용: 서버가 페이지당 개수를 작게 끊어 줘도 nextCursor가 있는 동안 끝까지 따라간다.
    async allMessages(per = 100, maxPages = 30) {
      const urlId = this.urlRoomId();
      if (urlId && urlId !== chatroomId) chatroomId = urlId;
      if (!chatroomId) return [];
      let out = [], cursor = null;
      const seenCursors = new Set();
      for (let i = 0; i < maxPages; i++) {
        const q = `/chats/${chatroomId}/messages?limit=${per}` +
                  (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
        const d = await this.get(q);
        const arr = d?.data?.messages || d?.data?.list || [];
        if (!arr.length) break;
        out = out.concat(arr);
        const nc = d?.data?.nextCursor || d?.data?.next_cursor || d?.data?.cursor || null;
        if (!nc || seenCursors.has(nc)) break;
        seenCursors.add(nc);
        cursor = nc;
      }
      return normalizeMessages(out);
    },
    async latest(n = 1) { return (await this.recentMessages(Math.max(10, n))).slice(-n); }
  };

  // 마크다운 주석 한 줄을 찾아 | 로 자른다. 칸 이름은 시나리오가 정한다.
  function parseHud(raw) {
    const m = (raw || "").match(/\[\/\/\]:\s*#\s*["'(]([\s\S]*?)["')]\s*(?:\n|$)/);
    if (!m) return { 있음: "X", 칸수: 0, cells: [] };
    const cells = m[1].split("|").map(s => s.trim());
    return { 있음: "O", 칸수: cells.length, cells, raw: m[1].slice(0, 200) };
  }
  // 칸에 숫자가 있으면 숫자만, 없으면 원문 그대로. "호감3" → 3 / "단서 -" → "단서 -"
  const digit = v => (String(v ?? "").match(/(\d+)/) || [])[1] || "";

  // ===================== 시나리오 파서 =====================
  function parseScenario(src) {
    const out = { cfg: DEFAULTS(), turns: [], errors: [] };
    const lines = src.replace(/\r\n?/g, "\n").split("\n");
    let i = 0;
    const push = t => out.turns.push({ text: t });
    const readBlock = stop => {
      const b = [];
      while (i < lines.length && lines[i].trim().toLowerCase() !== stop) {
        const t = lines[i].trim();
        if (t && !t.startsWith("#")) {
          if (t === "<<<") {
            const buf = []; i++;
            while (i < lines.length && lines[i].trim() !== ">>>") { buf.push(lines[i]); i++; }
            b.push(buf.join("\n").trim());
          } else b.push(t);
        }
        i++;
      }
      i++; return b;
    };

    while (i < lines.length) {
      const t = lines[i].trim();
      if (!t || t.startsWith("#")) { i++; continue; }

      if (t.startsWith("@")) {
        const m = t.match(/^@(\w+)\s*([\s\S]*)$/);
        const k = (m?.[1] || "").toLowerCase(), v = (m?.[2] || "").trim();

        if (k === "meta") {
          for (const p of v.split("|")) {
            const [a, b] = p.split("=").map(x => (x || "").trim());
            if (a === "이름" || a === "name") out.cfg.name = b;
            else if (a === "모델" || a === "model") out.cfg.model = b;
            else if (a === "시나리오" || a === "scenario") out.cfg.scenario = b;
          }
          i++; continue;
        }
        if (k === "gap") {
          const r = v.match(/^([\d.]+)\s*[-~]\s*([\d.]+)$/);
          if (r) {
            const a = parseFloat(r[1]), b = parseFloat(r[2]);
            out.cfg.gap = Math.min(a, b); out.cfg.gapMax = Math.max(a, b);
          } else {
            const n = parseFloat(v);
            if (!isNaN(n)) { out.cfg.gap = n; out.cfg.gapMax = null; }
            else out.errors.push(`${i + 1}행: @gap 값 오류`);
          }
          i++; continue;
        }
        if (["timeout", "settle", "status", "read"].includes(k)) {
          const n = parseFloat(v);
          if (!isNaN(n)) out.cfg[k] = n; else out.errors.push(`${i + 1}행: @${k} 값 오류`);
          i++; continue;
        }
        if (k === "blank") { out.cfg.blank = v; i++; continue; }
        if (k === "continue") { out.cfg.cont = /^off$/i.test(v) ? "off" : (v || null); i++; continue; }
        if (k === "pool") {
          if (v) { out.cfg.pool = v.split("|").map(s => s.trim()).filter(Boolean); i++; continue; }
          i++;
          out.cfg.pool = readBlock("@end");
          if (!out.cfg.pool.length) out.errors.push("@pool 블록 비어 있음");
          continue;
        }
        if (k === "hud")   { out.cfg.hud = v.split("|").map(s => s.trim()).filter(Boolean); i++; continue; }
        if (k === "watch") { out.cfg.watch = v.split("|").map(s => s.trim()).filter(Boolean); i++; continue; }
        if (k === "header") {
          out.cfg.header = /^(off|0|no)$/i.test(v) ? 0 : (parseInt(v, 10) || 3);
          i++; continue;
        }
        if (k === "event") {
          if (/^(skip|건너뛰기|스킵|off)$/i.test(v)) out.cfg.event = "skip";
          else if (/^(accept|enter|수락|들어가기|진입|on)$/i.test(v)) out.cfg.event = "accept";
          else out.errors.push(`${i + 1}행: @event 값은 skip(건너뛰기) 또는 accept(수락)`);
          i++; continue;
        }
        if (k === "grab") {
          const eq = v.indexOf("=");
          if (eq < 1) out.errors.push(`${i + 1}행: @grab 은 이름=정규식 형식`);
          else {
            const nm = v.slice(0, eq).trim(), pat = v.slice(eq + 1).trim();
            try { out.cfg.grab.push({ name: nm, re: new RegExp(pat) }); }
            catch (e) { out.errors.push(`${i + 1}행: @grab ${nm} 정규식 오류`); }
          }
          i++; continue;
        }
        if (k === "repeat") {
          const n = parseInt(v, 10);
          if (isNaN(n) || n < 1) { out.errors.push(`${i + 1}행: @repeat 값 오류`); i++; continue; }
          i++;
          const b = readBlock("@end");
          if (!b.length) { out.errors.push("@repeat 블록 비어 있음"); continue; }
          for (let x = 0; x < n; x++) push(b[x % b.length]);
          continue;
        }
        out.errors.push(`${i + 1}행: 모르는 지시어 @${k}`); i++; continue;
      }

      if (t === "<<<") {
        const buf = []; i++;
        while (i < lines.length && lines[i].trim() !== ">>>") { buf.push(lines[i]); i++; }
        i++; push(buf.join("\n").trim()); continue;
      }
      push(t); i++;
    }

    if (out.cfg.status > 0) {
      const w = [];
      out.turns.forEach((t, n) => { w.push(t); if ((n + 1) % out.cfg.status === 0) w.push({ text: "/상태", isStatus: true }); });
      out.turns = w;
    }
    return out;
  }
  const resolveText = t => (t === "[빈칸]" ? cfg.blank : t);

  // ===================== 열 구성 (시나리오가 정한다) =====================
  const headCols = () => Array.from({ length: cfg.header }, (_, n) => "헤더" + (n + 1));
  const hudCols  = () => cfg.hud.length ? cfg.hud : [];
  const cols = () => [
    "turn", "구분", "sent", ...(turns.some(t => t && isSpecial(t.text)) ? ["입력방식"] : []), "sentAt", "seconds", "출처", "본문일치", "HUD", "칸수",
    ...hudCols(), ...cfg.grab.map(g => g.name), ...headCols(), ...cfg.watch,
    "장면전환", "이미지", "길이", "완료판정", "오류"
  ];

  // ===================== DOM =====================
  const visible = el => !!(el && el.isConnected && el.getClientRects().length > 0);
  const getEditor = () =>
    document.querySelector(SEL.editor) ||
    document.querySelector('[contenteditable="true"].__chat_input_textarea, div[role="textbox"][contenteditable="true"], textarea.__chat_input_textarea');
  const cleanText = el => {
    const raw = (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) ? el.value : el?.textContent;
    return (raw || "").replace(/\u200B/g, "").replace(/\u00A0/g, " ").trim();
  };
  const isEmpty = ed => cleanText(ed).length === 0;
  const groupIds = () => new Set([...document.querySelectorAll(SEL.group)].map(e => e.getAttribute("data-message-group-id")));
  const bodyOf = el => (el?.querySelector('.wrtn-markdown, [class*="wrtn-markdown"], [class*="markdown-body"]')?.innerText || "").trim();
  const isDone = el => !!(el && [...el.querySelectorAll("svg path")].some(p => (p.getAttribute("d") || "").startsWith(SEL.rerollPath)));

  function isGenerating() {
    for (const b of document.querySelectorAll("button")) {
      if (b.closest("#" + PANEL_ID) || !visible(b) || b.disabled) continue;
      const lab = (b.getAttribute("aria-label") || b.getAttribute("title") || "").trim(), t = cleanText(b);
      if (/^(생성\s*(중단|중지)|답변\s*(중단|중지)|중단|중지|stop(\s*generating)?)$/i.test(lab) ||
          /^(생성\s*(중단|중지)|답변\s*(중단|중지))$/.test(t)) return true;
    }
    return false;
  }

  const NON_SEND_LABEL = /추천|첨부|파일|이미지|모델|음성|마이크|중단|중지|취소|메뉴|더보기|옵션|단축어|슬래시|이모지|설정|닫기/i;
  function getSendButton(editor) {
    if (!editor) return null;
    // 1) 전송 아이콘 SVG 경로 또는 명시적인 전송 라벨/submit 버튼을 먼저 찾는다 (추천답변 등 다른 버튼 오클릭 방지).
    let p = editor.parentElement;
    const scopeBtns = [];
    for (let n = 0; n < 6 && p; n++, p = p.parentElement) {
      for (const b of [...p.querySelectorAll("button")].reverse()) {
        if (b.closest("#" + PANEL_ID) || b.closest(SEL.group)) continue;
        if (!scopeBtns.includes(b)) scopeBtns.push(b);
        const d = [...b.querySelectorAll("svg path")].map(x => x.getAttribute("d") || "").join(" ");
        if (d && SEL.sendPath.every(s => d.includes(s))) return b;
        const lab = (b.getAttribute("aria-label") || b.getAttribute("title") || "").trim();
        const txt = cleanText(b);
        if (/전송|보내기|^send$/i.test(lab) || /^(전송|보내기)$/.test(txt)) return b;
      }
    }
    const submit = scopeBtns.find(b => b.type === "submit" && !NON_SEND_LABEL.test(b.getAttribute("aria-label") || ""));
    if (submit) return submit;
    // 2) 폴백: 입력칸 옆 컨테이너의 오른쪽 끝 버튼 (비전송 툴바 버튼 제외)
    const box = editor.parentElement?.parentElement;
    if (box) {
      const cand = [...box.querySelectorAll("button")].filter(b => {
        if (b.closest("#" + PANEL_ID) || b.closest("[data-crack-ui-bottom-model-group]")) return false;
        const lab = (b.getAttribute("aria-label") || b.getAttribute("title") || "").trim();
        const txt = cleanText(b);
        if (NON_SEND_LABEL.test(lab) || NON_SEND_LABEL.test(txt)) return false;
        return visible(b);
      });
      if (cand.length) return cand[cand.length - 1];
    }
    return null;
  }

  function clearEditor(editor) {
    if (!editor || isEmpty(editor)) return;
    if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
      const proto = editor instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (setter) setter.call(editor, ""); else editor.value = "";
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
      return;
    }
    try { editor.focus({ preventScroll: true }); } catch (_) {}
    try {
      const s = window.getSelection(), r = document.createRange();
      r.selectNodeContents(editor); s.removeAllRanges(); s.addRange(r);
      document.execCommand("selectAll", false, null);
      document.execCommand("delete", false, null);
    } catch (_) {}
    if (!isEmpty(editor)) {
      try {
        const s = window.getSelection(), r = document.createRange();
        r.selectNodeContents(editor); s.removeAllRanges(); s.addRange(r);
        editor.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "deleteContentBackward" }));
      } catch (_) {}
    }
    if (!isEmpty(editor)) {
      editor.innerHTML = "";
      try { editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" })); }
      catch (_) { editor.dispatchEvent(new Event("input", { bubbles: true })); }
    }
  }

  function insertText(editor, text) {
    if (!editor) return false;
    const target = String(text ?? "");
    if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
      const proto = editor instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      try { editor.focus({ preventScroll: true }); } catch (_) {}
      if (setter) setter.call(editor, target); else editor.value = target;
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: target }));
      editor.dispatchEvent(new Event("change", { bubbles: true }));
      return !isEmpty(editor);
    }
    try { editor.focus({ preventScroll: true }); } catch (_) {}
    try {
      const s = window.getSelection(), r = document.createRange();
      r.selectNodeContents(editor); r.collapse(false); s.removeAllRanges(); s.addRange(r);
    } catch (_) {}
    let ok = false;
    try { ok = document.execCommand("insertText", false, target); } catch (_) {}
    // 창에 포커스가 없을 때 execCommand가 실패해도 paste 이벤트로 에디터 내부 상태(Lexical 등)를 갱신한다.
    if (!ok || cleanText(editor) !== target.trim()) {
      if (!isEmpty(editor) && cleanText(editor) !== target.trim()) clearEditor(editor);
      if (isEmpty(editor)) {
        try {
          const dt = new DataTransfer();
          dt.setData("text/plain", target);
          editor.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
        } catch (_) {}
      }
    }
    if (isEmpty(editor)) {
      try {
        const dt = new DataTransfer();
        dt.setData("text/plain", target);
        editor.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertFromPaste", data: target, dataTransfer: dt }));
      } catch (_) {}
    }
    if (isEmpty(editor)) {
      try { editor.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText", data: target })); } catch (_) {}
    }
    if (isEmpty(editor)) {
      editor.innerHTML = "";
      for (const ln of target.split("\n")) { const p = document.createElement("p"); p.textContent = ln; editor.appendChild(p); }
      try { editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: target })); }
      catch (_) { editor.dispatchEvent(new Event("input", { bubbles: true })); }
    }
    return !isEmpty(editor);
  }

  // ===================== 이벤트 배너 · 건너뛰기 확인 팝업 자동 처리 =====================
  // 크랙에서 이벤트가 열리면 2단계 UI가 뜬다:
  //   1) 채팅 하단 인라인 배너(<section>): "새 이벤트에 들어가시겠습니까?" [건너뛰기] [수락]
  //   2) 배너에서 건너뛰기를 누르거나 배너가 떠 있는 채 메시지·추천답변을 보낼 때 뜨는 모달([role="dialog"]):
  //      "이벤트를 건너뛸까요?" ("나중에 이벤트 목록에서 들어갈 수 있어요") [취소] [건너뛰기]
  // QA 러너가 실제 실행 중(state === "running" && !abort)일 때만 동작하며, 수동 플레이나 '다시 보지 않기' 저장값은 건드리지 않는다.
  const EVENT_BANNER_RE = /새\s*이벤트에\s*들어가(?:시겠습니까|시겠어요)\??/;
  const EVENT_SKIP_DIALOG_RE = /이벤트.{0,12}건너(?:뛸까요|뛰시겠)/;
  const EVENT_ENTER_DIALOG_RE = /이벤트에\s*들어가(?:시겠습니까|시겠어요|실래요)\??/;
  const effectiveEventPolicy = override => override || cfg.event || eventPolicy || "skip";

  function openDialogs() {
    return [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')]
      .filter(d => !d.closest("#" + PANEL_ID) && d.getAttribute("data-state") !== "closed" && visible(d));
  }
  function dialogTextMatch(d, re) {
    return [...d.querySelectorAll("h1,h2,h3,h4,p,div,span")].some(e => {
      if (e.children.length > 3) return false;
      const t = cleanText(e);
      return t && t.length <= 80 && re.test(t);
    });
  }
  function hasOpenEventDialog() {
    return openDialogs().some(d => dialogTextMatch(d, EVENT_SKIP_DIALOG_RE) || dialogTextMatch(d, EVENT_ENTER_DIALOG_RE));
  }
  function dismissEventDialogs(overridePolicy) {
    if (abort || state !== "running") return false;
    const policy = effectiveEventPolicy(overridePolicy);
    const now = Date.now();
    let acted = false;
    for (const d of openDialogs()) {
      if (now - (d.__qaEventActedAt || 0) < 450) continue;
      const isSkipModal = dialogTextMatch(d, EVENT_SKIP_DIALOG_RE);
      const isEnterModal = !isSkipModal && dialogTextMatch(d, EVENT_ENTER_DIALOG_RE);
      if (!isSkipModal && !isEnterModal) continue;

      const btns = [...d.querySelectorAll("button")].filter(b => visible(b) && !b.disabled);
      let targetBtn = null;
      if (isSkipModal) {
        targetBtn = policy === "accept"
          ? btns.find(b => /^(취소|닫기)$/.test(cleanText(b)))
          : (btns.find(b => /^(건너뛰기|스킵)$/.test(cleanText(b))) || btns.find(b => /^확인$/.test(cleanText(b))));
      } else if (isEnterModal) {
        targetBtn = policy === "accept"
          ? btns.find(b => /^(수락|들어가기|확인)$/.test(cleanText(b)))
          : (btns.find(b => /^(건너뛰기|스킵)$/.test(cleanText(b))) || btns.find(b => /^(취소|닫기)$/.test(cleanText(b))));
      }
      if (targetBtn) {
        d.__qaEventActedAt = now;
        press(targetBtn);
        acted = true;
      }
    }
    return acted;
  }
  function findInlineEventBanner() {
    for (const el of document.querySelectorAll("section p,section h2,section h3,section span,div p,div h2,div h3,div span")) {
      if (el.children.length > 2) continue;
      const raw = el.textContent;
      if (!raw || raw.length > 80 || !EVENT_BANNER_RE.test(raw)) continue;
      if (el.closest("#" + PANEL_ID) || el.closest('[role="dialog"],[role="alertdialog"]') || el.closest(SEL.group)) continue;
      if (!visible(el)) continue;
      let box = el.closest("section") || el.parentElement;
      for (let hop = 0; hop < 6 && box && box !== document.body; hop++, box = box.parentElement) {
        if (box.querySelector(SEL.group)) break;
        const btns = [...box.querySelectorAll("button")].filter(b => visible(b) && !b.closest("#" + PANEL_ID));
        const skipBtn = btns.find(b => /^(건너뛰기|스킵)$/.test(cleanText(b))) || null;
        const acceptBtn = btns.find(b => /^(수락|들어가기|진입)$/.test(cleanText(b))) || null;
        if (skipBtn || acceptBtn) return { box, skipBtn, acceptBtn };
      }
    }
    return null;
  }
  async function handleInlineEventChoice(n, overridePolicy) {
    if (abort || state !== "running") return "";
    const policy = effectiveEventPolicy(overridePolicy);
    const labelTurn = typeof n === "number" ? `${n + 1}턴 · ` : "";
    let handled = "";

    if (dismissEventDialogs(policy)) {
      handled = policy;
      await sleep(250);
    }
    const found = findInlineEventBanner();
    if (!found) return handled;

    if (policy === "accept") {
      setStatus(`${labelTurn}새 이벤트 수락하는 중`, "#fbbf24");
      const t0 = Date.now();
      let btn = found.acceptBtn;
      while (Date.now() - t0 < 4000 && !abort && state === "running") {
        const cur = findInlineEventBanner();
        if (!cur) return "accept";
        btn = cur.acceptBtn;
        if (btn && !btn.disabled) break;
        await sleep(150);
      }
      if (btn && !btn.disabled && !abort && state === "running") {
        const beforeAccept = groupIds();
        press(btn);
        handled = "accept";
        const w0 = Date.now();
        while (Date.now() - w0 < 4500 && !abort && state === "running") {
          dismissEventDialogs("accept");
          await sleep(150);
          if (!findInlineEventBanner() && !hasOpenEventDialog()) break;
        }
        let streamSeen = false;
        const s0 = Date.now();
        while (Date.now() - s0 < 3000 && !abort && state === "running") {
          if (isGenerating() || [...document.querySelectorAll(SEL.group)].some(g => !beforeAccept.has(g.getAttribute("data-message-group-id")))) {
            streamSeen = true;
            break;
          }
          await sleep(200);
        }
        if (streamSeen) {
          setStatus(`${labelTurn}이벤트 연출·응답 마무리 기다리는 중`, "#c4b5fd");
          const settleMs = Math.max(3, cfg.settle) * 1000;
          let lastSnap = "", lastChange = Date.now();
          const e0 = Date.now();
          while (Date.now() - e0 < cfg.timeout * 1000 && !abort && state === "running") {
            const la = latestAnswer();
            const snap = `${groupIds().size}:${la ? bodyOf(la).length : 0}`;
            if (snap !== lastSnap) { lastSnap = snap; lastChange = Date.now(); }
            if (!isGenerating() && Date.now() - lastChange >= settleMs) break;
            await sleep(300);
          }
        }
        await sleep(200);
      }
      return handled;
    }

    setStatus(`${labelTurn}이벤트 배너 건너뛰는 중`, "#fbbf24");
    const t0 = Date.now();
    let btn = found.skipBtn;
    while (Date.now() - t0 < 4000 && !abort && state === "running") {
      const cur = findInlineEventBanner();
      if (!cur) return "skip";
      btn = cur.skipBtn;
      if (btn && !btn.disabled) break;
      await sleep(150);
    }
    if (btn && !btn.disabled && !abort && state === "running") {
      press(btn);
      handled = "skip";
      const w0 = Date.now();
      let retriedBanner = false;
      while (Date.now() - w0 < 4500 && !abort && state === "running") {
        dismissEventDialogs("skip");
        await sleep(150);
        const stillBanner = findInlineEventBanner();
        const stillDialog = hasOpenEventDialog();
        if (!stillBanner && !stillDialog) break;
        if (!retriedBanner && Date.now() - w0 >= 1600 && stillBanner && !stillDialog && stillBanner.skipBtn && !stillBanner.skipBtn.disabled) {
          retriedBanner = true;
          press(stillBanner.skipBtn);
        }
      }
      await sleep(200);
    }
    return handled;
  }

  // 전송 버튼을 누른 뒤 실제로 나갔는지 본다: 새 메시지 묶음·생성 시작·입력칸 비워짐으로 확인하고 안 나갔으면 재시도.
  async function confirmSent(editor, before, sentText = "") {
    const hasNewGroup = () => [...document.querySelectorAll(SEL.group)].some(g => !before.has(g.getAttribute("data-message-group-id")));
    for (let k = 0; k < 3; k++) {
      let dismissedPopup = false;
      for (let i = 0; i < 20; i++) {          // 약 5초
        if (dismissEventDialogs()) dismissedPopup = true;
        await sleep(250);
        if (hasNewGroup() || isGenerating()) return true;
        if (isEmpty(editor)) {
          await sleep(350);
          if (hasNewGroup() || isGenerating() || isEmpty(editor)) return true;
        }
        if (dismissedPopup && i >= 6 && !hasNewGroup() && !isGenerating() && !hasOpenEventDialog()) break;
      }
      if (findInlineEventBanner() || hasOpenEventDialog()) await handleInlineEventChoice();
      if (hasNewGroup() || isGenerating()) return true;
      if (isEmpty(editor) && sentText) insertText(editor, sentText);
      await sleep(120);
      const b = await waitForSendButton(editor, 1500);
      if (b && !b.disabled) press(b);
      else {
        const evOpt = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true };
        editor.dispatchEvent(new KeyboardEvent("keydown", evOpt));
        editor.dispatchEvent(new KeyboardEvent("keyup", evOpt));
      }
    }
    return hasNewGroup() || isGenerating() || isEmpty(editor);
  }

  async function waitForSendButton(editor, ms = 10000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const b = getSendButton(editor); if (b && !b.disabled) return b; await sleep(100); }
    return getSendButton(editor);
  }

  // ===================== 단축어 (/이름 인자) =====================
  // 크랙은 "/" 를 치면 메뉴가 뜨고 항목을 골라야 한다. 글자로 보내면 안 먹는다.
  // 항목 텍스트가 "/이름" 으로 시작하므로 텍스트로 찾아 클릭한다. 셀렉터 의존 없음.
  const isShortcut = t => /^\/\S/.test(t) && !t.startsWith("//");
  function splitShortcut(t) {
    const m = t.match(/^\/(\S+)\s*([\s\S]*)$/);
    return { name: m[1], arg: (m[2] || "").trim() };
  }
  // 실제 구조 (2026-09 확인):
  //   <li><div class="… cursor-pointer …">            ← 클릭은 여기
  //     <div><div><span>/검열</span><span>제작자</span></div><span>설명</span></div>
  //     <div data-slash-command-row-actions>…</div>   ← "…" 버튼, 피함
  function findMenuItem(name, editor) {
    const needle = "/" + name;
    const exact = [], prefix = [];
    for (const el of document.body.querySelectorAll("span,div,li,button,p,a")) {
      if (el.children.length > 4) continue;
      if (el.closest("#" + PANEL_ID)) continue;
      if (editor && (el === editor || editor.contains(el))) continue;
      if (el.closest("[data-slash-command-row-actions]")) continue;
      const t = (el.textContent || "").replace(/\u200B/g, "").trim();
      if (t === needle) { exact.push(el); continue; }
      if (t.startsWith(needle) && t.length < needle.length + 80) {
        const nx = t.charAt(needle.length);
        if (!/[가-힣A-Za-z0-9_]/.test(nx)) prefix.push(el);   // /사건 ≠ /사건일지
      }
    }
    // 메뉴가 둘 이상 마운트돼 있을 수 있음 → 화면에 그려진 것 중 마지막(최신)
    const pickVisible = arr => { const v = arr.filter(visible); return (v.length ? v : arr).slice(-1)[0] || null; };
    if (exact.length) return pickVisible(exact);
    prefix.sort((a, b) => a.textContent.length - b.textContent.length);
    return pickVisible(prefix.slice(0, 3));
  }
  function rowOf(el) {
    let n = el;
    for (let i = 0; i < 6 && n; i++, n = n.parentElement)
      if (n.classList && n.classList.contains("cursor-pointer")) return n;
    return el.closest('[role="option"],[role="menuitem"],button') || el.parentElement || el;
  }
  function clickRow(el) {
    const row = rowOf(el);
    const r = row.getBoundingClientRect();
    const opt = { bubbles: true, cancelable: true, view: window,
                  clientX: r.left + Math.min(40, r.width / 2), clientY: r.top + r.height / 2 };
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      try { row.dispatchEvent(new MouseEvent(type, opt)); } catch (_) {}
    }
  }
  async function sendShortcut(editor, name, arg) {
    // 1) "/" 만 쳐서 메뉴를 띄운다
    if (!insertText(editor, "/")) return { ok: false, error: "/ 입력 실패" };
    let item = null;
    for (let i = 0; i < 12 && !item; i++) { await sleep(150); item = findMenuItem(name, editor); }
    // 2) 안 보이면 이름을 이어 쳐서 목록을 거른다 (가상화 목록 대비)
    if (!item) {
      insertText(editor, name);
      for (let i = 0; i < 12 && !item; i++) { await sleep(150); item = findMenuItem(name, editor); }
    }
    if (item) { clickRow(item); await sleep(350); }
    else {
      // 3) 마지막 수단: 강조된 항목을 Enter 로 선택
      editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
      await sleep(350);
    }
    // 4) 선택 결과 확인
    const now = cleanText(editor);
    if (!now) return { ok: true, autoSent: true, argAttached: false, found: !!item };   // 고르자마자 전송된 경우
    if (!now.includes("/" + name)) return { ok: false, error: `메뉴에서 /${name} 못 고름`, found: !!item };
    // 5) 인자 붙이고 전송
    if (arg) {
      if (!insertText(editor, (now.endsWith(" ") ? "" : " ") + arg)) return { ok: false, error: "인자 입력 실패" };
      await sleep(150);
    }
    const btn = await waitForSendButton(editor);
    if (!btn || btn.disabled) return { ok: false, error: "전송 버튼 없음/비활성" };
    press(btn);
    return { ok: true, autoSent: false, argAttached: !!arg, found: !!item };
  }

  // ===================== 추천답변 ([추천] 턴) =====================
  // 입력칸 아래 툴바의 <button aria-label="추천답변"> (2026-10 확인).
  // 누른 뒤 무엇이 뜨는지는 아직 실물로 못 봤다. 세 경우를 모두 받는다:
  //   A) 입력칸에 바로 문장이 채워진다 → 채움이 멈출 때까지 기다렸다 전송
  //   B) 선택지 목록이 뜬다 → 그 묶음에서 무작위로 하나 클릭 → A 로 이어지거나 C
  //   C) 고르자마자 전송된다 → 새 메시지 묶음이 생긴 걸로 판단
  // 특수 턴 세 가지. 시나리오 한 줄에 그대로 쓴다.
  const MODES = { "[추천]": "추천", "[랜덤]": "랜덤", "[이어서]": "이어서", "[재생성]": "재생성", "[섞기]": "섞기" };
  // [섞기] 가 매 턴 이 중 하나를 고른다. 재생성은 이야기가 안 나아가고 비용만 들어서 절반 비율.
  const MIX = ["추천", "추천", "랜덤", "랜덤", "이어서", "이어서", "재생성"];
  const modeOf = t => MODES[t] || "";
  const isSpecial = t => !!modeOf(t);
  const CLICKABLE = 'button,[role="option"],[role="menuitem"],[role="radio"],li,[class*="cursor-pointer"]';
  const NOT_A_CHOICE = /^(취소|닫기|확인|충전하기|충전|다시|다시 생성|재생성|새로고침|×|x|X|\.\.\.|…)$/;

  function getSuggestButton() {
    const outside = b => !b.closest("#" + PANEL_ID);
    const byLabel = [...document.querySelectorAll('button[aria-label="추천답변"]')].filter(outside);
    const v = byLabel.filter(visible);
    if (v.length || byLabel.length) return (v.length ? v : byLabel).slice(-1)[0];
    return [...document.querySelectorAll("button")].filter(outside)
      .find(b => cleanText(b) === "추천답변") || null;
  }

  function press(el) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const opt = { bubbles: true, cancelable: true, view: window, button: 0,
                  clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    try { el.dispatchEvent(new PointerEvent("pointerdown", { ...opt, pointerType: "mouse", isPrimary: true, buttons: 1 })); } catch (_) {}
    try { el.dispatchEvent(new MouseEvent("mousedown", { ...opt, buttons: 1 })); } catch (_) {}
    try { el.dispatchEvent(new PointerEvent("pointerup", { ...opt, pointerType: "mouse", isPrimary: true, buttons: 0 })); } catch (_) {}
    try { el.dispatchEvent(new MouseEvent("mouseup", { ...opt, buttons: 0 })); } catch (_) {}
    el.click();
  }

  // 누른 뒤 새로 붙은 노드들 안에서 '선택지 묶음'을 찾는다.
  // 같은 부모 아래 나란히 있는 클릭 가능한 글 덩어리 = 선택지. 가장 큰 묶음을 고른다.
  function pickChoice(added, editor) {
    const items = new Set();
    for (const root of added) {
      if (!root.isConnected) continue;
      const pool = root.matches?.(CLICKABLE) ? [root, ...root.querySelectorAll(CLICKABLE)] : [...root.querySelectorAll(CLICKABLE)];
      for (const el of pool) {
        if (el.closest("#" + PANEL_ID) || el.closest(SEL.group)) continue;
        if (el.closest("[data-crack-ui-bottom-model-group]")) continue;   // 입력칸 툴바 자체
        if (el === editor || editor.contains(el) || el.contains(editor)) continue;
        if (el.getAttribute("aria-label") === "추천답변") continue;
        if (!visible(el)) continue;
        const t = cleanText(el);
        if (t.length < 2 || t.length > 600 || NOT_A_CHOICE.test(t)) continue;
        items.add(el);
      }
    }
    // 다른 후보 안에 들어 있는 것은 빼고 바깥 것만 (li 안의 button 등 중복 방지)
    const arr = [...items].filter(el => ![...items].some(o => o !== el && o.contains(el)));
    if (!arr.length) return null;
    const groups = new Map();
    for (const el of arr) {
      const k = el.parentElement;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(el);
    }
    const best = [...groups.values()].sort((a, b) => b.length - a.length)[0];
    const el = best[Math.floor(Math.random() * best.length)];
    return { el, text: cleanText(el), of: best.length };
  }

  // 실제 구조 (2026-10-28 실물 확인):
  //   응답이 끝나면(자동 추천이 켜진 방) 메시지 목록 끝에 추천 말풍선 3개가 뜬다.
  //   각 말풍선 = <button class="hover:bg-state_hover"> + 옆에 <button aria-label="답변 수정">.
  //   말풍선을 누르면 바로 전송된다. 자동 추천이 꺼진 방은 입력칸 아래 '추천답변' 버튼을 눌러야 뜬다.
  function suggestionBubbles() {
    return [...document.querySelectorAll('button[aria-label="답변 수정"]')]
      .map(e => [...(e.parentElement?.children || [])].find(c => c.tagName === "BUTTON" && !c.hasAttribute("aria-label")))
      .filter(b => b && visible(b) && !b.disabled && cleanText(b).length > 0 && !b.closest(SEL.group));
  }
  async function clickBubble(n, how) {
    if (findInlineEventBanner() || hasOpenEventDialog()) await handleInlineEventChoice(n);
    let list = suggestionBubbles();
    if (!list.length) return null;
    let b = list[Math.floor(Math.random() * list.length)];
    const text = cleanText(b);
    await typeDelay(text, n);                       // 사람처럼: 고르고 누르기 전 잠깐
    if (abort || state !== "running") return { ok: false, error: "정지됨" };
    if (findInlineEventBanner() || hasOpenEventDialog()) {
      await handleInlineEventChoice(n);
      list = suggestionBubbles();
      b = list.find(x => cleanText(x) === text) || list[0] || null;
      if (!b) return { ok: true, autoSent: false, needInsert: true, text, how: `${how} (이벤트 처리 후 입력)` };
    }
    const before = groupIds();
    setStatus(`${n + 1}턴 · 추천 ${list.length}개 중 하나 고름`, "#c4b5fd");
    press(b);
    let popupDismissedAt = 0, retriedClick = false;
    for (let i = 0; i < 45; i++) {                  // 보통 바로 전송된다
      if (dismissEventDialogs() && !popupDismissedAt) popupDismissedAt = Date.now();
      await sleep(150);
      if ([...document.querySelectorAll(SEL.group)].some(g => !before.has(g.getAttribute("data-message-group-id"))) || isGenerating())
        return { ok: true, autoSent: true, text, how: `${how} ${list.length}개 중 1` };
      if (cleanText(getEditor())) return { ok: true, autoSent: false, text: cleanText(getEditor()), how: `${how} ${list.length}개 중 1 (입력칸)` };
      if (popupDismissedAt && !retriedClick && Date.now() - popupDismissedAt >= 750 && !hasOpenEventDialog()) {
        retriedClick = true;
        if (findInlineEventBanner()) await handleInlineEventChoice(n);
        const again = suggestionBubbles();
        const same = again.find(x => cleanText(x) === text) || (b.isConnected && visible(b) && !b.disabled ? b : again[0]);
        if (same) press(same);
        else return { ok: true, autoSent: false, needInsert: true, text, how: `${how} ${list.length}개 중 1 (이벤트 건너뛰기 후 입력)` };
      }
    }
    if (popupDismissedAt) {
      return { ok: true, autoSent: false, needInsert: true, text, how: `${how} ${list.length}개 중 1 (이벤트 건너뛰기 후 입력)` };
    }
    return { ok: false, error: "추천 말풍선을 눌렀는데 전송이 안 됨" };
  }

  // 원문 경로: 마지막 응답 메시지의 dynamicChipList 가 바로 추천 3개다 (2026-10-28 확인).
  // 화면을 안 그리는 숨김 탭에서도 읽힌다.
  async function chipsFromApi() {
    if (!apiOn) return [];
    try {
      const msgs = await Api.recentMessages(10);
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i];
        if (!m || m.role === "user") continue;
        return (Array.isArray(m.dynamicChipList) ? m.dynamicChipList : []).map(x => String(x || "").trim()).filter(Boolean);
      }
    } catch (_) {}
    return [];
  }
  const pickOne = a => a[Math.floor(Math.random() * a.length)];

  async function useSuggestion(editor, n, limit = 60000) {
    if (findInlineEventBanner() || hasOpenEventDialog()) await handleInlineEventChoice(n);
    setStatus(`${n + 1}턴 · 추천답변 기다리는 중`, "#c4b5fd");
    const t0 = Date.now();
    // 1) 자동 추천: 응답이 끝나고 몇 초 안에 원문(또는 화면 말풍선)에 생긴다
    let chips = await chipsFromApi();
    while (!abort && state === "running" && !chips.length && !suggestionBubbles().length && Date.now() - t0 < 6000) {
      if (findInlineEventBanner() || hasOpenEventDialog()) await handleInlineEventChoice(n);
      await sleep(1200); chips = await chipsFromApi();
    }
    if (chips.length) return { ok: true, autoSent: false, needInsert: true, text: pickOne(chips), how: `자동 추천 ${chips.length}개 중 1` };
    if (suggestionBubbles().length) { const r = await clickBubble(n, "자동 추천"); if (r) return r; }

    // 2) 자동 추천이 없으면 추천답변 버튼 → 원문 또는 말풍선에 뜨길 기다린다
    if (findInlineEventBanner() || hasOpenEventDialog()) await handleInlineEventChoice(n);
    let sb = getSuggestButton();
    if (sb && !sb.disabled) { setStatus(`${n + 1}턴 · 추천답변 받는 중`, "#c4b5fd"); press(sb); }
    let lastApi = 0, lastTxt = "", lastChange = Date.now();
    while (!abort && state === "running" && Date.now() - t0 < limit) {
      await sleep(250);
      if (findInlineEventBanner() || hasOpenEventDialog()) {
        await handleInlineEventChoice(n);
        sb = getSuggestButton();
        if (sb && !sb.disabled && !suggestionBubbles().length) press(sb);
      }
      if (Date.now() - lastApi > 2000) {
        lastApi = Date.now(); chips = await chipsFromApi();
        if (chips.length) return { ok: true, autoSent: false, needInsert: true, text: pickOne(chips), how: `추천답변 버튼 → ${chips.length}개 중 1` };
      }
      if (suggestionBubbles().length) { const r = await clickBubble(n, "추천답변 버튼 →"); if (r) return r; }
      // 옛 방식: 입력칸에 바로 채워지는 경우
      const txt = cleanText(editor);
      if (txt !== lastTxt) { lastTxt = txt; lastChange = Date.now(); }
      if (txt && Date.now() - lastChange >= 1200) return { ok: true, autoSent: false, text: txt, how: "추천답변 버튼 → 입력칸" };
    }
    if (abort || state !== "running") return { ok: false, error: "정지됨" };
    return { ok: false, error: `추천답변이 ${Math.round(limit / 1000)}초 안에 안 나옴` + (document.hidden ? " (탭이 숨겨져 있었음)" : "") };
  }

  // ===================== 랜덤답변 ([랜덤] 턴) =====================
  // 장르를 타지 않는 유저 행동들. 말/행동(별표)/침묵을 섞어 둔다.
  const FALLBACK_POOL = [
    "...", "*가만히 지켜본다.*", "응.", "아니.", "왜?", "그래서 어떻게 됐어?",
    "*자리를 뜬다.*", "*주변을 둘러본다.*", "잠깐만.", "좋아, 그렇게 하자.", "싫어.",
    "*하품을 한다.*", "다른 얘기 하자.", "*고개를 끄덕인다.*", "누구야?", "*창밖을 본다.*",
    "그건 나중에.", "*아무 말 없이 따라간다.*", "흥미롭네.", "*잠이 든다.*"
  ];
  const DEFAULT_POOL = Array.isArray(globalThis.CRACK_QA_POOL) && globalThis.CRACK_QA_POOL.length
    ? globalThis.CRACK_QA_POOL : FALLBACK_POOL;
  let lastRandom = "";
  function pickRandom() {
    const pool = cfg.pool.length ? cfg.pool : DEFAULT_POOL;
    let t = pool[Math.floor(Math.random() * pool.length)];
    for (let k = 0; k < 5 && pool.length > 1 && t === lastRandom; k++) t = pool[Math.floor(Math.random() * pool.length)];
    lastRandom = t;
    return { text: t, how: `${cfg.pool.length ? "@pool" : "기본 풀"} ${pool.length}개 중` };
  }

  // ===================== 이어서 생성 ([이어서] 턴) =====================
  // 유저 입력 없이 모델이 이어 쓰게 한다:
  //   1) 채팅 영역에 실제 '이어서 생성/계속 생성' 버튼이 있을 때만 누르고, 실제 생성 시작 여부까지 확인한다.
  //   2) 버튼이 없거나 눌러도 생성이 시작되지 않으면 @continue 문구(기본 @blank)를 보내 멈추지 않게 한다.
  const CONT_RE = /^(이어서|계속)\s*(생성|쓰기|작성|답변)(하기)?$/;
  function findContinueControl() {
    const els = [...document.querySelectorAll('button,[role="button"],[role="menuitem"],[role="option"]')]
      .filter(el => {
        if (el.closest("#" + PANEL_ID) || !visible(el) || el.disabled) return false;
        if (el.closest('nav,aside,header,a[href],[role="navigation"],[role="dialog"]')) return false;
        return true;
      });
    const hit = els.filter(el => {
      const lab = (el.getAttribute("aria-label") || "").trim(), t = cleanText(el);
      return CONT_RE.test(lab) || CONT_RE.test(t);
    });
    return hit.slice(-1)[0] || null;
  }
  // 목록이 역순이라 DOM 첫 번째가 최신. 재생성 버튼이 달린 것 = 마지막 응답.
  const latestAnswer = () => {
    const gs = [...document.querySelectorAll(SEL.group)];
    return gs.find(isDone) || gs[0] || null;
  };
  // 우리 Esc 단축키는 사람이 누른 것(isTrusted)만 받는다. 메뉴 닫기용 가짜 Esc 로 정지되지 않게.
  const closeMenus = () => {
    const t = document.activeElement || document.body;
    t.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
  };
  async function useContinue(n, before) {
    setStatus(`${n + 1}턴 · 이어서 생성 찾는 중`, "#c4b5fd");
    await waitVisible();
    if (abort || state !== "running") return { ok: false, aborted: true };
    const c = findContinueControl();
    if (!c) return { ok: false };
    const la = latestAnswer();
    const prevLen = la ? bodyOf(la).length : 0;
    press(c);
    for (let i = 0; i < 14; i++) {
      await sleep(250);
      if (isGenerating()) return { ok: true, how: "이어서 버튼" };
      if (!c.isConnected || c.disabled || !visible(c)) return { ok: true, how: "이어서 버튼" };
      if ([...document.querySelectorAll(SEL.group)].some(g => !before.has(g.getAttribute("data-message-group-id"))))
        return { ok: true, how: "이어서 버튼" };
      const cur = latestAnswer();
      if (cur && bodyOf(cur).length > prevLen + 2) return { ok: true, how: "이어서 버튼" };
    }
    return { ok: false };
  }

  // ===================== 재생성 ([재생성] 턴) =====================
  // 마지막 응답의 ↻ 버튼(경로 M3.8 12a8.2…). 확인 창이 뜨면 확인을 누른다.
  async function useReroll(n) {
    setStatus(`${n + 1}턴 · 재생성 누르는 중`, "#c4b5fd");
    const la = latestAnswer();
    const b = la && [...la.querySelectorAll("button")].find(x =>
      [...x.querySelectorAll("svg path")].some(p => (p.getAttribute("d") || "").startsWith(SEL.rerollPath)));
    if (!b || b.disabled) return { ok: false, error: "재생성 버튼 못 찾음" };
    press(b);
    const CONFIRM = /^(답변\s*재생성|재생성(하기)?|다시\s*생성(하기)?|확인|네|예)(\s*[\d,]+.*)?$/;
    const CANCEL = /취소|닫기/;
    let dialogSeen = false;
    for (let i = 0; i < 25; i++) {
      await sleep(200);
      if (document.querySelector('[role="dialog"][data-state="open"]')) dialogSeen = true;
      const ok = [...document.querySelectorAll("button")].find(x => {
        if (!visible(x) || x.disabled || x.closest("#" + PANEL_ID) || x.closest(SEL.group) || x === b) return false;
        const t = cleanText(x);
        return !CANCEL.test(t) && (CONFIRM.test(t) || (x.closest('[role="dialog"]') && /재생성|다시\s*생성/.test(t)));
      });
      if (ok) { press(ok); return { ok: true, how: "재생성 버튼 → 답변 재생성" }; }
    }
    if (dialogSeen) { closeMenus(); return { ok: false, error: "재생성 확인 버튼 못 찾음" }; }
    return { ok: true, how: "재생성 버튼 (확인 창 없음)" };
  }

  function findChatRetryButton() {
    for (const b of document.querySelectorAll("button")) {
      if (b.closest("#" + PANEL_ID) || !visible(b) || b.disabled) continue;
      if (b.closest('nav,aside,header,[role="dialog"],[data-crack-ui-bottom-model-group]')) continue;
      const t = cleanText(b), lab = (b.getAttribute("aria-label") || "").trim();
      if (/^(다시\s*시도|재시도|다시\s*요청)$/.test(t) || /^(다시\s*시도|재시도)$/.test(lab)) return b;
    }
    return null;
  }

  // 화면 본문의 한 조각으로 원문 메시지를 특정한다.
  // 배열 순서 가정에 의존하지 않고, 내용이 실제로 맞는 것만 채택한다.
  const squash = t => stripMd(t).replace(/\s+/g, "");
  function pickRaw(msgs, domText) {
    const clean = squash(domText);
    const probes = [clean.slice(40, 110), clean.slice(0, 60)].filter(p => p.length >= 16);
    for (const probe of probes) {
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i], c = m && m.content;
        if (m && m.role !== "user" && c && squash(c).includes(probe)) return { msg: m, matched: true };
      }
    }
    return { msg: null, matched: false };
  }

  // ===================== 실행 =====================
  async function runTurn(n) {
    const raw = turns[n].text, isStatus = !!turns[n].isStatus;
    let mode = modeOf(raw);
    const mixed = mode === "섞기";
    if (mixed) mode = MIX[Math.floor(Math.random() * MIX.length)];
    let text = mode ? "" : resolveText(raw);

    // 이전 턴 스트리밍 마무리가 덜 끝났으면 잠깐 기다린다.
    const preWait = Date.now();
    while (isGenerating() && Date.now() - preWait < 8000 && !abort && state === "running") await sleep(250);
    await waitVisible();
    if (abort || state !== "running") return { ok: false, aborted: true, error: "정지됨" };
    const preEvent = await handleInlineEventChoice(n, mode === "재생성" ? "skip" : null);

    const editor = getEditor();
    if (!editor) return { ok: false, error: "입력칸 못 찾음" };

    if (!apiOn) { try { await connectRoom(); } catch (_) {} }

    const before = groupIds(), t0 = Date.now();
    const remember = t => { if (!t) return; sentHist.unshift(stripMd(t)); sentHist = sentHist.slice(0, 6); };

    if (!mode) remember(text);

    // 보내기 전 최근 메시지 id 를 기억한다 (전체 대화 대신 최신 40개만 가볍게 조회).
    const trackedRoomId = chatroomId;
    const priorIds = new Set(), priorLen = new Map(), priorText = new Map();
    let priorOk = false;
    if (apiOn) {
      try {
        for (const m of await Api.recentMessages(40)) {
          const id = msgId(m);
          if (!id) continue;
          priorIds.add(id);
          priorLen.set(id, (m.content || "").length);
          priorText.set(id, m.content || "");
        }
        priorOk = true;
      } catch (_) {}
    }
    let grow = null;
    if (mode === "이어서" || mode === "재생성") {
      const la = latestAnswer();
      if (la) grow = { el: la, id: la.getAttribute("data-message-group-id"), from: bodyOf(la).length, text: bodyOf(la), changed: mode === "재생성", hit: false };
    }

    if (!isEmpty(editor)) {
      clearEditor(editor);
      await sleep(120);
    }
    await waitVisible();
    if (abort || state !== "running") return { ok: false, aborted: true, error: "정지됨" };

    let note = "", how = "", plainSend = !mode;
    if (mode === "추천") {
      const r = await useSuggestion(editor, n, mixed ? 25000 : 60000);
      if (!r.ok && mixed && !abort && state === "running") {
        // 섞기에서는 추천답변이 안 되면 그 턴을 랜덤답변으로 넘긴다
        if (!isEmpty(editor)) clearEditor(editor);
        const q = pickRandom();
        mode = "랜덤"; text = q.text; how = `추천 실패(${r.error}) → ${q.how}`; remember(text); plainSend = true;
      } else if (!r.ok) return { ok: false, aborted: abort || state !== "running", error: r.error };
      else {
        text = r.text;
        remember(text);
        how = r.how;
        if (!r.autoSent) {
          await typeDelay(text, n);
          await waitVisible();
          if (abort || state !== "running") return { ok: false, aborted: true, error: "정지됨" };
          if (findInlineEventBanner() || hasOpenEventDialog()) await handleInlineEventChoice(n);
          if (r.needInsert) {
            setStatus(`${n + 1}턴 · 보내는 중`, "#7dd3fc");
            if (!isEmpty(editor)) clearEditor(editor);
            if (!insertText(editor, text)) return { ok: false, error: "입력 실패 (추천)" };
          }
          await sleep(200);
          const btn = await waitForSendButton(editor);
          if (!btn || btn.disabled) return { ok: false, error: "전송 버튼 없음/비활성 (추천 후)" };
          press(btn);
          if (!(await confirmSent(editor, before, text))) return { ok: false, error: "보내기를 눌렀는데 안 나감 (추천)" };
        }
      }
    } else if (mode === "랜덤") {
      const r = pickRandom();
      text = r.text; how = r.how; remember(text); plainSend = true;
    } else if (mode === "재생성") {
      if (human.type) await pause(rnd(1, 3), `${n + 1}턴 · 재생성 누르는 중`, "#7dd3fc");
      await waitVisible();
      if (abort || state !== "running") return { ok: false, aborted: true, error: "정지됨" };
      const r = await useReroll(n);
      if (!r.ok) return { ok: false, error: r.error };
      text = "(재생성)"; how = r.how;
    } else if (mode === "이어서") {
      if (human.type) await pause(rnd(1, 3), `${n + 1}턴 · 이어서 생성 누르는 중`, "#7dd3fc");
      if (abort || state !== "running") return { ok: false, aborted: true, error: "정지됨" };
      const r = await useContinue(n, before);
      if (r.aborted) return { ok: false, aborted: true, error: "정지됨" };
      if (r.ok) { text = "(이어서 생성)"; how = r.how; }
      else {
        const fb = cfg.cont === "off" ? null : (cfg.cont || cfg.blank);
        if (!fb) return { ok: false, error: "이어서 생성 버튼 못 찾음 (@continue off)" };
        text = fb; how = "버튼 없음 → 침묵 입력"; remember(text); plainSend = true; grow = null;
      }
    }

    if (!plainSend) { /* 이미 전송됨 */ }
    else if (isShortcut(text)) {
      if (findInlineEventBanner() || hasOpenEventDialog()) await handleInlineEventChoice(n);
      const { name, arg } = splitShortcut(text);
      setStatus(`${n + 1}턴 · 단축어 /${name}`, "#c4b5fd");
      const r = await sendShortcut(editor, name, arg);
      if (!r.ok) return { ok: false, error: r.error };
      if (!r.autoSent && !(await confirmSent(editor, before, ""))) return { ok: false, error: `단축어 /${name} 전송 안 됨` };
      if (arg && !r.argAttached) note = "인자 미부착(고르자마자 전송됨)";
      if (!r.found) note = (note ? note + " · " : "") + "메뉴 항목 못 찾아 Enter 로 선택";
    } else {
      setStatus(`${n + 1}턴 · 보내는 중`, "#7dd3fc");
      await typeDelay(text, n);
      await waitVisible();
      if (abort || state !== "running") return { ok: false, aborted: true, error: "정지됨" };
      if (findInlineEventBanner() || hasOpenEventDialog()) await handleInlineEventChoice(n);
      if (!insertText(editor, text)) return { ok: false, error: "입력 실패" };
      await sleep(200);
      const btn = await waitForSendButton(editor);
      if (!btn || btn.disabled) return { ok: false, error: "전송 버튼 없음/비활성" };
      press(btn);
      if (!(await confirmSent(editor, before, text))) return { ok: false, error: "보내기를 눌렀는데 안 나감" };
    }

    // ===================== 응답 대기 (화면 + 원문 통합) =====================
    setStatus(`${n + 1}턴 · 응답 기다리는 중`, "#c4b5fd");
    const waitStart = Date.now();
    const NEED_STABLE = Math.max(3, cfg.settle) * 1000;
    let target = null, domLastLen = -1, domLastGrow = Date.now(), domDone = false, domDoneBy = "", domDoneAt = 0;
    let apiCand = null, apiLastLen = -1, apiLastGrow = Date.now(), lastApiPoll = 0, apiDone = false, apiBy = "";
    let retriedInChat = false, reconnectedOnce = false;

    const findApiCandidate = (msgs) => {
      if (!msgs.length) return null;
      // 새 대화 첫 턴에서 방 ID가 바뀐 경우, 마지막 user 메시지 이전(첫 인사말 등)은 제외한다.
      let lastUserIdx = -1;
      for (let i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i]?.role === "user") { lastUserIdx = i; break; }
      }
      if ((chatroomId !== trackedRoomId || !priorOk) && lastUserIdx >= 0) {
        for (let i = 0; i <= lastUserIdx; i++) {
          const id = msgId(msgs[i]);
          if (id) priorIds.add(id);
        }
      }
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i], id = msgId(m);
        if (!m || m.role === "user") continue;
        if (priorIds.has(id)) continue;
        if (!priorOk && lastUserIdx < 0 && msgTs(m) && msgTs(m) < t0 - 5000) continue;
        if (!m.parentTurnId && lastUserIdx >= 0 && i < lastUserIdx) continue;
        if ((m.content || "").length < 1) continue;
        return m;
      }
      if (mode === "재생성") {
        for (let i = msgs.length - 1; i >= 0; i--) {
          const m = msgs[i], id = msgId(m);
          if (!m || m.role === "user" || !priorText.has(id)) continue;
          if ((m.content || "").length >= 20 && m.content !== priorText.get(id)) return m;
        }
      }
      if (mode === "이어서") {
        for (let i = msgs.length - 1; i >= 0; i--) {
          const m = msgs[i], id = msgId(m);
          if (!m || m.role === "user" || !priorLen.has(id)) continue;
          if ((m.content || "").length > priorLen.get(id) + 5) return m;
        }
      }
      return null;
    };

    while (!abort && state === "running") {
      const now = Date.now();
      const el = (now - waitStart) / 1000;

      // 1) 화면(DOM) 응답 추적 — 모델 첫 토큰이 8초 넘게 걸려도 절대 포기하지 않고 끝까지 본다.
      if (!target) {
        for (const g of document.querySelectorAll(SEL.group)) {
          if (before.has(g.getAttribute("data-message-group-id"))) continue;
          if (isEcho(bodyOf(g))) continue;
          target = g; break;
        }
      }
      if (!target && grow) {
        const ge = (grow.id && document.querySelector(`[data-message-group-id="${CSS.escape(grow.id)}"]`)) || (grow.el.isConnected ? grow.el : null);
        const b = ge ? bodyOf(ge) : "";
        if (ge && (grow.changed ? (b.length >= 20 && b !== grow.text) : b.length > grow.from + 5)) { target = ge; grow.hit = true; }
      }
      if (target && !grow?.hit && isEcho(bodyOf(target))) { target = null; domLastLen = -1; }

      let domLen = 0;
      if (target) {
        domLen = bodyOf(target).length;
        if (domLen !== domLastLen) { domLastLen = domLen; domLastGrow = now; }
      }
      const domQuiet = target ? (now - domLastGrow) / 1000 : 0;
      const genActive = isGenerating();

      if (!domDone) {
        if (target && domLen > 0 && !grow?.hit && isDone(target) && !genActive) {
          domDone = true; domDoneBy = "reroll"; domDoneAt = now;
        } else if (target && domLen >= 20 && domQuiet >= cfg.settle && !genActive) {
          domDone = true; domDoneBy = "settle"; domDoneAt = now;
        }
      }

      // 2) 크랙 채팅창 안에 '다시 시도' 오류 버튼이 떴다면 한 번 눌러 자동 복구한다.
      if (!retriedInChat && el >= 6 && !target && !apiCand && !genActive && !document.hidden) {
        const rb = findChatRetryButton();
        if (rb) {
          retriedInChat = true;
          setStatus(`${n + 1}턴 · 크랙 생성 오류 재시도 중`, "#fbbf24");
          press(rb);
        }
      }

      // 3) 원문(API) 조회 — 화면이 끝났을 때, 탭이 가려졌을 때, 또는 12초 이상 화면 반응이 없을 때만 2~3초 간격으로 가볍게 확인한다.
      const needApiPoll = apiOn && (
        (domDone && now - lastApiPoll >= 1800) ||
        (document.hidden && el >= 2 && now - lastApiPoll >= 2500) ||
        (!target && el >= 12 && now - lastApiPoll >= 3000) ||
        (apiCand && now - lastApiPoll >= 2000)
      );
      if (needApiPoll) {
        lastApiPoll = now;
        let msgs = [];
        try {
          msgs = await Api.recentMessages(30);
        } catch (_) {
          if (!reconnectedOnce && (domDone || el >= 20)) {
            reconnectedOnce = true;
            try { await connectRoom(); msgs = await Api.recentMessages(30); } catch (_) {}
          }
        }
        if (msgs.length) {
          let cand = findApiCandidate(msgs);
          if (!cand && domDone && target && domLen >= 20) {
            const picked = pickRaw(msgs, bodyOf(target));
            if (picked.matched && picked.msg && (!priorIds.has(msgId(picked.msg)) || mode === "재생성" || mode === "이어서")) {
              cand = picked.msg;
            }
          }
          if (cand) {
            apiCand = cand;
            const L = (cand.content || "").length;
            if (L !== apiLastLen) { apiLastLen = L; apiLastGrow = Date.now(); }
          }
        }
      }

      // 4) 경과 시간·정적 시간·글자 수를 매 틱 실시간으로 갱신한다 (카운터 멈춤 현상 방지).
      const apiLen = apiCand ? (apiCand.content || "").length : 0;
      const shownLen = Math.max(domLen, apiLen);
      const quietSec = target
        ? domQuiet
        : (apiCand ? (Date.now() - apiLastGrow) / 1000 : 0);
      elapsedEl.textContent = Math.round(el);
      quietEl.textContent = quietSec.toFixed(1);
      lenEl.textContent = shownLen;

      // 5) 완료 판정
      if (apiOn) {
        const apiStableMs = apiCand ? (Date.now() - apiLastGrow) : 0;
        if (apiCand && domDone && !genActive && apiLen >= Math.max(1, Math.floor(domLen * 0.8))) {
          apiDone = true; apiBy = domDoneBy; break;
        }
        if (apiCand && !genActive && apiStableMs >= NEED_STABLE) {
          apiDone = true; apiBy = document.hidden ? "hidden→원문" : (domDoneBy || "API안정"); break;
        }
        if (apiCand && document.hidden && apiStableMs >= Math.max(4000, NEED_STABLE)) {
          apiDone = true; apiBy = "hidden→원문"; break;
        }
        // 화면에는 새 응답이 분명히 완성됐는데 API만 15초 넘게 못 읽는 경우 → 멈추지 않고 화면 본문으로 기록하고 계속 진행!
        if (domDone && !apiCand && Date.now() - domDoneAt >= 15000) {
          break;
        }
      } else if (domDone) {
        break;
      }

      // 생성 중도 아니고 새 응답 흔적도 전혀 없이 90초가 지났다면 4분 끝까지 멍하니 기다리지 않고 바로 재시도로 넘긴다.
      if (!target && !apiCand && !genActive && !document.hidden && el >= Math.min(cfg.timeout, 90)) {
        return { ok: false, error: Api.lastError ? `응답 미수신 (${Api.lastError})` : "새 응답이 생성되지 않았어요" };
      }
      if (el >= cfg.timeout) break;
      await sleep(300);
    }

    if (abort || state !== "running") return { ok: false, aborted: true, error: "정지됨" };

    if (grow?.hit) how += mode === "재생성" ? " · 같은 자리에서 바뀜" : " · 기존 응답에 이어 붙음";
    if (mixed) how = "섞기 · " + how;
    if (preEvent) how = (preEvent === "accept" ? "이벤트 수락" : "이벤트 건너뛰기") + (how ? " · " + how : "");

    const rendered = target ? bodyOf(target) : "";
    let source = "DOM", content = rendered, matched = "", note2 = "", doneBy = domDoneBy || apiBy || "timeout";

    if (apiCand && (apiCand.content || "").length > 0) {
      content = apiCand.content;
      source = "API";
      matched = "O";
      doneBy = apiBy || domDoneBy || (apiDone ? "API안정" : "timeout");
    } else if (target && rendered.length > 0) {
      // target은 before에 없던 새 메시지(또는 실제 길이가 늘어난 grow)이므로 이전 턴 오염 없이 안전하게 기록 가능
      content = rendered;
      source = apiOn ? "DOM(원문지연)" : "DOM";
      matched = apiOn ? "DOM" : "";
      if (apiOn) note2 = Api.lastError ? `원문 조회 실패(${Api.lastError})→화면 기록` : "원문 미검출→화면 기록";
      doneBy = domDoneBy || "timeout";
    } else {
      // 화면에도 API에도 새 응답이 없다 → 기록 오염 방지를 위해 빈 줄을 기록하지 않고 해당 턴 자동 재시도로 넘긴다.
      return {
        ok: false,
        error: Api.lastError ? `새 응답 미수신 (${Api.lastError})` : "새 응답이 오지 않았어요"
      };
    }

    const hud = parseHud(content);
    const rec = {
      ok: true, turn: n + 1, 구분: isStatus ? "상태" : (mode || "본턴"),
      sent: text, sentAt: nowStr(),
      seconds: Math.round((Date.now() - t0) / 10) / 100,
      출처: source, 본문일치: matched, HUD: hud.있음, 칸수: hud.칸수,
      장면전환: /(^|\n)\s*---\s*(\n|$)/.test(content) ? "O" : "",
      이미지: (target?.querySelectorAll("img").length || (content.match(/\{\{img::/g) || []).length || 0),
      길이: content.length, 완료판정: doneBy, 오류: [note, note2].filter(Boolean).join(" · "),
      응답: content, hudRaw: hud.raw || "", 입력방식: how
    };

    // HUD 칸 → 시나리오가 정한 이름으로
    hudCols().forEach((name, k) => {
      const cell = hud.cells[k] ?? "";
      const d = digit(cell);
      rec[name] = d !== "" ? d : cell;
    });
    // 사용자 정규식
    for (const g of cfg.grab) {
      const m = content.match(g.re);
      rec[g.name] = m ? (m[1] ?? m[0]).slice(0, 60) : "";
    }
    // 응답 앞 N줄
    const hl = (rendered || content).split("\n").map(s => s.trim()).filter(s => s && !s.startsWith("[//]:"));
    headCols().forEach((name, k) => { rec[name] = (hl[k] || "").slice(0, 50); });
    // 감시 단어
    for (const w of cfg.watch) rec[w] = content.includes(w) ? "O" : "";

    return rec;
  }

  // ===================== 사람처럼 속도 조절 =====================
  // 탐지를 속이는 장치가 아니라, 사람이 할 법한 리듬(읽고, 쓰고, 딴짓하고, 쉬는)으로 간격을 잡는다.
  let human = { read: true, type: true, idle: true, rest: true, visible: false };
  let sinceRest = 0, nextRest = 20;
  const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const leftText = s => s >= 90 ? `${Math.ceil(s / 60)}분` : `${Math.ceil(s)}초`;
  async function pause(sec, label, tone) {
    const until = Date.now() + sec * 1000;
    while (Date.now() < until && state === "running" && !abort) {
      const left = (until - Date.now()) / 1000;
      elapsedEl.textContent = Math.ceil(left);
      if (label) setStatus(`${label} · ${leftText(left)} 남았어요`, tone || "#94a3b8");
      await sleep(250);
    }
  }
  async function typeDelay(t, n) {
    if (!human.type || !t) return;
    const sec = Math.min(25, rnd(0.8, 2) + t.length * rnd(0.12, 0.25));   // 생각 + 입력
    await pause(sec, `${n + 1}턴 · 입력하는 중`, "#7dd3fc");
  }
  // 크랙은 탭이 가려지면 이전 응답 처리를 끝내지 않아 보내기 버튼이 먹지 않는다 (2026-10-28 실측).
  // 그래서 보내기·재생성처럼 화면을 건드리는 단계 전에는 탭이 보일 때까지 기다린다. 실패로 세지 않는다.
  async function waitVisible() {
    if (!document.hidden) return;
    while (document.hidden && state === "running" && !abort) {
      setStatus("크랙 탭이 가려져서 기다리는 중이에요 · 탭을 보이게 하면 이어서 해요", "#fbbf24");
      await sleep(500);
    }
    if (state === "running") await sleep(1500);   // 보이자마자 크랙이 밀린 화면을 그릴 시간
  }

  // ===================== 멈추는 기준 =====================
  // 턴 · 금액 은 턴 수가 정해지고, 시간 · 무제한 은 턴을 하나씩 늘려 가며 돈다.
  let openEnded = false, limitMs = 0, runStartAt = 0, pausedAt = 0, runSeq = 0;

  async function loop() {
    const mySeq = ++runSeq;
    const active = () => state === "running" && !abort && mySeq === runSeq;
    try {
      while (active() && (idx < turns.length || openEnded)) {
        if (openEnded) {
          if (limitMs && Date.now() - runStartAt >= limitMs) break;      // 시간 다 됨
          if (idx >= turns.length) turns.push({ text: turns[0]?.text || freeMode });
        }
        await waitVisible();
        if (!active()) break;
        const tStart = Date.now(); curTurnStart = tStart;
        let r;
        try {
          r = await runTurn(idx);
        } catch (err) {
          r = { ok: false, error: String(err?.message || err || "실행 오류").slice(0, 60) };
        }
        if (!active() || r?.aborted) break;

        if (!r.ok) {
          fails++;
          if (fails >= 3) {
            pausedAt = Date.now();
            log.push({ turn: idx + 1, sent: resolveText(turns[idx]?.text || ""), sentAt: nowStr(), 오류: r.error, 응답: "" });
            state = "error";
            setStatus(`${idx + 1}턴 3회 연속 실패 (${r.error}) · 「이어서 하기」로 계속할 수 있어요`, "#f87171");
            renderTabs(); renderProgress(); renderControls();
            return;
          }
          // 같은 턴을 방 재확인 후 자동 재시도한다 (새로고침이나 수동 재시작 불필요).
          const retrySec = 3 * fails;
          await pause(retrySec, `${idx + 1}턴 실패(${r.error}) · ${fails}/3 자동 재시도`, "#fbbf24");
          if (!active()) break;
          try { await connectRoom(); } catch (_) {}
          continue;
        }

        fails = 0; log.push(r); idx++; renderProgress();

        const axes = hudCols().map(c => r[c]).filter(v => v !== "" && v != null).slice(0, 5).join("·");
        const hits = cfg.watch.filter(w => r[w]).join(" ");
        const flags = [
          cfg.hud.length && r.HUD === "X" && "HUD없음",
          cfg.hud.length && r.칸수 && r.칸수 !== cfg.hud.length && `칸${r.칸수}`,
          r.장면전환 && "---", r.완료판정 === "timeout" && "TIMEOUT"
        ].filter(Boolean).join(" ");
        setStatus(`${r.turn}턴 끝 ${axes} ${hits} ${flags}`.replace(/\s+/g, " ").trim(),
          ((cfg.hud.length && r.HUD === "X") || r.완료판정 === "timeout") ? "#fbbf24" : "#86efac");

        if (!openEnded && idx >= turns.length) { durs.push(Date.now() - tStart); break; }
        if (openEnded && limitMs && Date.now() - runStartAt >= limitMs) { durs.push(Date.now() - tStart); break; }

        // 다음 턴까지: 기본 간격 + 읽는 시간 (+ 가끔 딴짓)
        let wait = cfg.gapMax != null ? rnd(cfg.gap, cfg.gapMax) : cfg.gap;
        wait += (r.길이 || 0) / 1000 * (human.read ? rnd(10, 20) : (cfg.read || 0));
        let label = "";
        if (human.idle && Math.random() < 0.1) { wait += rnd(30, 120); label = "잠깐 딴짓하는 중"; }
        await pause(wait, label);
        // 중간중간 쉬기
        if (human.rest && active() && ++sinceRest >= nextRest) {
          await pause(rnd(180, 480), "쉬는 중", "#fbbf24");
          sinceRest = 0; nextRest = randInt(15, 25);
        }
        if (active()) durs.push(Date.now() - tStart);
        renderEta();
      }
      if (active()) {
        state = "done";
        setStatus(openEnded && limitMs ? `정한 시간이 돼서 멈췄어요 · ${idx}턴` : `${idx}턴을 모두 끝냈어요`, "#86efac");
        renderTabs(); renderControls(); renderProgress();
      }
    } catch (fatal) {
      if (mySeq !== runSeq) return;
      pausedAt = Date.now();
      state = "error";
      setStatus(`오류로 잠시 멈췄어요 (${String(fatal?.message || fatal).slice(0, 40)}) · 「이어서 하기」를 눌러 주세요`, "#f87171");
      renderTabs(); renderControls(); renderProgress();
    }
  }

  // ===================== 기존 대화 회수 =====================
  // 이미 진행된 방의 대화를 그대로 읽어 로그로 만든다. 전송하지 않으므로 비용 0.
  async function harvestRoom() {
    if (!apiOn) { setStatus("원문 경로가 없어 회수 불가", "#f87171"); return; }
    setStatus("대화 불러오는 중…", "#7dd3fc");
    let msgs = [];
    try { msgs = await Api.allMessages(); }
    catch (e) { setStatus("불러오기 실패: " + String(e.message).slice(0, 30), "#f87171"); return; }
    if (!msgs.length) { setStatus("메시지가 없습니다", "#f87171"); return; }

    log = []; turns = []; openEnded = false; limitMs = 0;
    let lastUser = "", n = 0;
    for (const m of msgs) {
      const c = m && m.content ? m.content : "";
      if (!c) continue;
      if (m.role === "user") { lastUser = c; continue; }

      n++;
      const hud = parseHud(c);
      const rec = {
        turn: n, 구분: "회수", sent: lastUser, sentAt: (m.createdAt || m.created_at || "").toString().slice(0, 19),
        seconds: "", 출처: "API", 본문일치: "O", HUD: hud.있음, 칸수: hud.칸수,
        장면전환: /(^|\n)\s*---\s*(\n|$)/.test(c) ? "O" : "",
        이미지: (c.match(/\{\{img::/g) || []).length,
        길이: c.length, 완료판정: "회수", 오류: "", 응답: c, hudRaw: hud.raw || ""
      };
      hudCols().forEach((name, k) => {
        const cell = hud.cells[k] ?? ""; const d = digit(cell);
        rec[name] = d !== "" ? d : cell;
      });
      for (const g of cfg.grab) { const mm = c.match(g.re); rec[g.name] = mm ? (mm[1] ?? mm[0]).slice(0, 60) : ""; }
      const hl = c.split("\n").map(x => x.trim()).filter(x => x && !x.startsWith("[//]:"));
      headCols().forEach((name, k) => { rec[name] = (hl[k] || "").slice(0, 50); });
      for (const w of cfg.watch) rec[w] = c.includes(w) ? "O" : "";

      log.push(rec); lastUser = "";
    }
    turns = new Array(log.length);
    idx = log.length; state = "done"; renderProgress(); renderControls();
    const okHud = log.filter(r => r.HUD === "O").length;
    const uniq = new Set(log.map(r => r.길이)).size;
    setStatus(`응답 ${log.length}건 회수 · HUD ${okHud} · 고유 ${uniq}`,
      uniq > 1 ? "#86efac" : "#fbbf24");
  }

  // ===================== 내보내기 =====================
  const esc = v => { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const buildCsv = () => { const C = cols(); return "\uFEFF" + [C.join(","), ...log.map(r => C.map(c => esc(r[c])).join(","))].join("\n"); };

  function buildMd() {
    const show = ["turn", "sent", "HUD", "칸수", ...hudCols(), ...cfg.watch, "장면전환", "길이"];
    const L = [`# ${cfg.name}`, "", `- 모델: ${cfg.model || "-"}`, `- 시나리오: ${cfg.scenario || "-"}`,
      `- 턴: ${log.length} / ${turns.length}`,
      `- 원문 출처: ${apiOn ? "API (주석 포함)" : "DOM (주석 없음)"}`, "",
      "| " + show.join(" | ") + " |", "|" + show.map(() => "---").join("|") + "|"];
    for (const r of log)
      L.push("| " + show.map(c => String(r[c] ?? "").replace(/\|/g, "\\|").slice(0, 22)).join(" | ") + " |");
    L.push("", "---", "", "## 전문 (원문)", "");
    for (const r of log) {
      L.push(`### t${r.turn} ${r.구분 || ""} ${r.sentAt || ""}${r.완료판정 === "timeout" ? "  ⚠TIMEOUT" : ""}`, "",
        "**보낸 것**", "", "```", String(r.sent || ""), "```", "");
      if (r.오류) L.push(`**오류**: ${r.오류}`, "");
      L.push("**응답 원문**", "", "```markdown", String(r.응답 || "(없음)"), "```", "", "---", "");
    }
    return L.join("\n");
  }

  function download(fn, c, mime) {
    const url = URL.createObjectURL(new Blob([c], { type: mime + ";charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = fn;
    document.documentElement.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const safeName = () => { const d = new Date();
    if (!cfg.name || cfg.name === "이름없음") cfg.name = "회수_" + String(chatroomId || "").slice(-6);
    return `${cfg.name}_${d.getMonth() + 1}${String(d.getDate()).padStart(2, "0")}_${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`.replace(/[^\w가-힣.\-]/g, "_"); };

  // ===================== UI =====================
  // 오토세이버와 같은 맥 스타일: 유리 패널, Apple 색, 세그먼트 컨트롤, 해요체.
  // Shadow DOM 안에 그려서 크랙 페이지나 다른 확장의 CSS 가 섞이지 않게 한다.
  document.querySelector("#" + PANEL_ID)?.remove();
  const panel = document.createElement("div");
  panel.id = PANEL_ID;
  panel.style.cssText = "all:initial;";
  const shadow = panel.attachShadow({ mode: "open" });

  const ICON = {
    auto:  '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6.5"/><path d="M10 3.5v13a6.5 6.5 0 0 0 0-13z" fill="currentColor" stroke="none"/></svg>',
    light: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="3.6"/><path d="M10 2.2v2M10 15.8v2M2.2 10h2M15.8 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M4.5 15.5l1.4-1.4M14.1 5.9l1.4-1.4"/></svg>',
    dark:  '<svg viewBox="0 0 20 20"><path d="M15.8 12.6A6.6 6.6 0 0 1 7.4 4.2a6.6 6.6 0 1 0 8.4 8.4z"/></svg>',
    fold:  '<svg viewBox="0 0 20 20"><path d="M5 10h10"/></svg>',
    unfold:'<svg viewBox="0 0 20 20"><path d="M5.5 8l4.5 4.5L14.5 8"/></svg>',
    close: '<svg viewBox="0 0 20 20"><path d="M6 6l8 8M14 6l-8 8"/></svg>',
    trash: '<svg viewBox="0 0 20 20"><path d="M4.5 6h11M8 6V4.5h4V6M6 6l.7 9.5h6.6L14 6"/></svg>',
    plus:  '<svg viewBox="0 0 20 20"><path d="M10 5v10M5 10h10"/></svg>'
  };

  shadow.innerHTML = `
  <style>
    :host { all: initial; }
    .win {
      --accent:#007AFF; --accent-soft:rgba(0,122,255,.12); --text:#1D1D1F; --text2:#6E6E73; --text3:rgba(60,60,67,.36);
      --sep:rgba(60,60,67,.14); --fill:rgba(120,120,128,.12); --fill2:rgba(120,120,128,.2); --card:rgba(255,255,255,.88);
      --glass:rgba(242,242,247,.9); --glass-border:rgba(255,255,255,.65); --ring:rgba(0,0,0,.1);
      --seg-on:#FFFFFF; --ok:#34C759; --warn:#FF9500; --danger:#FF3B30; --shadow:0 22px 60px rgba(0,0,0,.22);
      color-scheme: light;
    }
    .win[data-theme="dark"] {
      --accent:#0A84FF; --accent-soft:rgba(10,132,255,.2); --text:#F5F5F7; --text2:#A1A1A6; --text3:rgba(235,235,245,.32);
      --sep:rgba(84,84,88,.55); --fill:rgba(120,120,128,.24); --fill2:rgba(120,120,128,.34); --card:rgba(44,44,46,.66);
      --glass:rgba(30,30,32,.76); --glass-border:rgba(255,255,255,.1); --ring:rgba(0,0,0,.5);
      --seg-on:#636366; --ok:#30D158; --warn:#FF9F0A; --danger:#FF453A; --shadow:0 22px 60px rgba(0,0,0,.55);
      color-scheme: dark;
    }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .win {
      position: fixed; right: 18px; bottom: 18px; z-index: 2147483647; width: 320px; max-height: calc(100vh - 24px);
      display: flex; flex-direction: column; color: var(--text);
      font: 13px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Apple SD Gothic Neo", "Pretendard", "Malgun Gothic", system-ui, sans-serif;
      letter-spacing: -0.01em; word-break: keep-all; -webkit-font-smoothing: antialiased;
      background: var(--glass); border: 0.5px solid var(--glass-border); border-radius: 16px;
      -webkit-backdrop-filter: blur(30px) saturate(180%); backdrop-filter: blur(30px) saturate(180%);
      box-shadow: 0 0 0 0.5px var(--ring), var(--shadow);
    }
    button, input, select { font: inherit; color: inherit; letter-spacing: inherit; }
    svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }

    /* 제목줄 */
    .head { display: flex; align-items: center; gap: 8px; padding: 12px 12px 10px 16px; cursor: grab; user-select: none; }
    .head:active { cursor: grabbing; }
    .titles { flex: 1; min-width: 0; }
    .title { font-size: 15px; font-weight: 700; }
    .sub { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text2); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--text3); flex: none; }
    .dot[data-tone="ok"] { background: var(--ok); } .dot[data-tone="warn"] { background: var(--warn); }
    .icon { width: 26px; height: 26px; border: none; border-radius: 13px; background: var(--fill); color: var(--text2);
      display: inline-flex; align-items: center; justify-content: center; padding: 0; cursor: pointer; flex: none; }
    .icon:hover { background: var(--fill2); color: var(--text); }
    .icon.danger:hover { color: var(--danger); }

    .body { padding: 2px 12px 12px; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 10px;
      flex: 1 1 auto; min-height: 0; scrollbar-width: thin; }
    .body > * { flex: none; }

    /* 세그먼트 컨트롤 */
    .seg { display: flex; padding: 2px; border-radius: 9px; background: var(--fill); gap: 2px; }
    .seg button { flex: 1; min-width: 0; border: none; background: transparent; border-radius: 7px; padding: 5px 4px;
      font-size: 12.5px; font-weight: 500; cursor: pointer; white-space: nowrap; color: var(--text); }
    .seg button[aria-pressed="true"] { background: var(--seg-on); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,.12), 0 0 0 .5px rgba(0,0,0,.04); }
    .seg button:disabled { opacity: .45; cursor: default; }

    .seg.mini button { font-size: 12px; padding: 3px 2px; }
    .row .k small { display: block; font-size: 11px; color: var(--text2); line-height: 1.35; margin-top: 1px; }
    .switch { position: relative; width: 38px; height: 23px; flex: none; }
    .switch input { opacity: 0; width: 0; height: 0; position: absolute; }
    .switch .slider { position: absolute; inset: 0; cursor: pointer; background: var(--fill2); border-radius: 999px; transition: background .2s; }
    .switch .slider::before { content: ""; position: absolute; width: 19px; height: 19px; left: 2px; top: 2px; background: #fff; border-radius: 50%;
      box-shadow: 0 2px 5px rgba(0,0,0,.18), 0 1px 1px rgba(0,0,0,.12); transition: transform .22s cubic-bezier(.3,.7,.4,1); }
    .switch input:checked + .slider { background: var(--ok); }
    .switch input:checked + .slider::before { transform: translateX(15px); }
    .switch input:disabled + .slider { opacity: .5; cursor: default; }
    .label { font-size: 11.5px; font-weight: 600; color: var(--text2); margin: 0 4px 5px; }
    .help { font-size: 12px; color: var(--text2); margin: 6px 4px 0; line-height: 1.45; }

    /* iOS 설정식 묶음 목록 */
    .list { border-radius: 10px; background: var(--card); overflow: hidden; }
    .row { display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 4px 10px 4px 12px; position: relative; }
    .row + .row::before { content: ""; position: absolute; top: 0; left: 12px; right: 0; border-top: 0.5px solid var(--sep); }
    .row > .k { flex: 1; font-size: 13px; }
    .row input[type="number"] { width: 52px; text-align: right; border: none; border-radius: 6px; background: var(--fill); padding: 3px 7px; outline: none; }
    .row input[type="number"]:focus, .row select:focus { box-shadow: 0 0 0 3px var(--accent-soft); }
    .row .pair { display: inline-flex; align-items: center; gap: 4px; color: var(--text2); font-size: 12.5px; }
    .row .pair input { width: 40px; }
    .row .pair input#price { width: 60px; }
    .row select { max-width: 170px; border: none; border-radius: 6px; background: var(--fill); padding: 4px 6px; outline: none; cursor: pointer; }
    .row select.grow { flex: 1; max-width: none; }
    .row.link { color: var(--accent); cursor: pointer; gap: 6px; }
    .row.link:hover { background: var(--fill); }
    .meta { font-size: 12px; color: var(--text2); margin: 6px 4px 0; line-height: 1.5; }
    .meta b { color: var(--text); font-weight: 600; }
    .meta .bad { color: var(--danger); }

    /* 진행 카드 */
    .card { border-radius: 12px; background: var(--card); padding: 12px 12px 10px; }
    .prog-top { display: flex; align-items: baseline; gap: 4px; }
    .big { font-size: 28px; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; line-height: 1; }
    .of { font-size: 13px; color: var(--text2); }
    .eta { margin-left: auto; text-align: right; font-size: 12px; color: var(--text2); line-height: 1.35; font-variant-numeric: tabular-nums; }
    .eta b { color: var(--text); font-weight: 600; }
    .bar { height: 4px; border-radius: 2px; background: var(--fill); overflow: hidden; margin: 10px 0 8px; }
    .bar i { display: block; height: 100%; width: 0; background: var(--accent); border-radius: 2px; transition: width .3s ease; }
    .status { font-size: 12.5px; font-weight: 600; color: var(--text2); }
    .status[data-tone="ok"] { color: var(--ok); } .status[data-tone="warn"] { color: var(--warn); }
    .status[data-tone="danger"] { color: var(--danger); } .status[data-tone="info"] { color: var(--accent); }
    .cost { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text2); margin-top: 8px; padding-top: 8px; border-top: 0.5px solid var(--sep); font-variant-numeric: tabular-nums; }
    .cost b { color: var(--text); font-weight: 600; }
    .cost:empty { display: none; }
    .stats { font-size: 11.5px; color: var(--text3); margin-top: 2px; font-variant-numeric: tabular-nums; }

    /* 버튼 */
    .actions, .secondary { display: flex; gap: 6px; flex-wrap: wrap; }
    .btn { flex: 1; min-width: 0; height: 32px; border: none; border-radius: 8px; padding: 0 10px; font-size: 13px; font-weight: 600; cursor: pointer;
      background: var(--fill); color: var(--text); white-space: nowrap; }
    .btn:hover { background: var(--fill2); }
    .btn:active { opacity: .75; }
    .btn.primary { background: var(--accent); color: #fff; }
    .btn.primary:hover { filter: brightness(1.08); }
    .btn.danger { color: var(--danger); }
    .secondary .btn { height: 28px; font-size: 12px; font-weight: 500; }
    .foot { font-size: 11px; color: var(--text3); text-align: center; margin: 0; }

    .win[data-folded="true"] .body { display: none; }
  </style>

  <div class="win" id="root" hidden>
    <div class="head" id="head">
      <div class="titles">
        <div class="title">크랙 자동 진행</div>
        <div class="sub"><span class="dot" id="dot"></span><span id="sub">연결 확인 중이에요</span></div>
      </div>
      <button class="icon" id="theme" title="테마"></button>
      <button class="icon" id="fold" title="접기"></button>
      <button class="icon" id="close" title="닫기 (툴박스 팝업의 QA 러너 「열기」로 다시 열어요)">${ICON.close}</button>
    </div>

    <div class="body" id="body">
      <div class="seg" id="tabs">
        <button data-tab="free" aria-pressed="true">자유 진행</button>
        <button data-tab="scn" aria-pressed="false">시나리오</button>
      </div>

      <section id="tab-free">
        <div class="label">넘기는 방식</div>
        <div class="seg" id="mode">
          <button data-mode="[추천]" aria-pressed="true" title="추천답변">추천</button>
          <button data-mode="[랜덤]" aria-pressed="false" title="랜덤답변">랜덤</button>
          <button data-mode="[이어서]" aria-pressed="false" title="이어서 생성">이어서</button>
          <button data-mode="[재생성]" aria-pressed="false" title="마지막 응답 다시 뽑기">재생성</button>
          <button data-mode="[섞기]" aria-pressed="false" title="매 턴 무작위로">섞기</button>
        </div>
        <p class="help" id="mode-help"></p>
        <div class="list" style="margin-top:10px">
          <div class="row"><span class="k">멈추는 기준</span>
            <div class="seg mini" id="limit" style="width:178px">
              <button data-limit="턴" aria-pressed="true">턴</button><button data-limit="금액" aria-pressed="false">금액</button>
              <button data-limit="시간" aria-pressed="false">시간</button><button data-limit="무제한" aria-pressed="false">무제한</button></div></div>
          <div class="row" id="limit-row"><span class="k" id="limit-k">턴 수</span>
            <span class="pair"><input id="n" type="number" min="1" max="100000" value="30" style="width:64px"><span id="limit-unit">턴</span></span></div>
          <div class="row"><span class="k">다음 턴까지</span>
            <span class="pair"><input id="gmin" type="number" min="0" max="600" step="0.5" value="1">~<input id="gmax" type="number" min="0" max="600" step="0.5" value="5">초</span></div>
          <div class="row"><span class="k">작품 설정</span><select id="borrow" title="고른 시나리오의 @hud·@watch·@pool·@read 를 빌려 써요"><option value="">없음</option></select></div>
        </div>
        <p class="meta" id="free-meta"></p>
      </section>

      <section id="tab-scn" hidden>
        <div class="list">
          <div class="row"><select id="pick" class="grow"><option value="">시나리오를 골라 주세요</option></select>
            <button class="icon danger" id="del" title="목록에서 지우기">${ICON.trash}</button></div>
          <label class="row link" for="file">${ICON.plus}<span>시나리오 txt 추가하기</span></label>
        </div>
        <input id="file" type="file" accept=".txt,.md" multiple hidden>
        <p class="meta" id="meta">시나리오를 고르면 여기에 내용이 보여요.</p>
      </section>

      <div class="list">
        <div class="row"><span class="k">이벤트가 뜨면<small>새 이벤트 배너·건너뛰기 확인 창 자동 처리</small></span>
          <div class="seg mini" id="event-policy" style="width:124px">
            <button data-event="skip" aria-pressed="true" title="새 이벤트 배너와 '이벤트를 건너뛸까요?' 확인 창을 자동으로 건너뛰어요">건너뛰기</button>
            <button data-event="accept" aria-pressed="false" title="새 이벤트가 뜨면 '수락'을 눌러 이벤트에 들어가요">수락</button>
          </div></div>
      </div>

      <div>
        <div class="label">사람처럼</div>
        <div class="list">
          <div class="row"><span class="k">읽는 시간<small>응답 1000자당 10~20초 더 기다려요</small></span>
            <label class="switch"><input type="checkbox" data-human="read"><span class="slider"></span></label></div>
          <div class="row"><span class="k">쓰는 시간<small>보내기 전 글자 수만큼 잠깐 기다려요</small></span>
            <label class="switch"><input type="checkbox" data-human="type"><span class="slider"></span></label></div>
          <div class="row"><span class="k">가끔 딴짓<small>10번에 1번쯤 30초~2분 멈춰요</small></span>
            <label class="switch"><input type="checkbox" data-human="idle"><span class="slider"></span></label></div>
          <div class="row"><span class="k">중간중간 쉬기<small>15~25턴마다 3~8분 쉬어요</small></span>
            <label class="switch"><input type="checkbox" data-human="rest"><span class="slider"></span></label></div>

        </div>
      </div>

      <div class="list">
        <div class="row"><span class="k">작은 창으로 떼기<small>크랙은 탭이 가려지면 멈춰요. 따로 창으로 떼서 화면 구석에 보이게 두면 다른 일 하면서도 돌아가요.</small></span>
          <button class="btn" id="detach" style="flex:none;height:28px;font-size:12px">떼기</button></div>
      </div>

      <div class="list">
        <div class="row"><span class="k">턴당 비용</span>
          <span class="pair" title="파워챗 기본 출력량 기준 25원. 모델·출력량에 맞게 바꿔 주세요"><input id="price" type="number" min="0" max="100000" step="1" value="25">원</span></div>
      </div>

      <div class="card">
        <div class="prog-top">
          <span class="big" id="progress">0</span><span class="of" id="of">/ 0턴</span>
          <span class="eta" id="eta"></span>
        </div>
        <div class="bar"><i id="bar"></i></div>
        <div class="status" id="status">대기 중이에요</div>
        <div class="stats"><span id="elapsed">0</span>초 · 정적 <span id="quiet">0.0</span>초 · <span id="len">0</span>자</div>
        <div class="cost" id="cost"></div>
      </div>

      <div class="actions" id="controls"></div>
      <div class="secondary" id="controls2"></div>
      <p class="foot">Esc를 누르면 바로 멈춰요 · 창을 닫아도 진행은 계속돼요</p>
    </div>
  </div>`;
  document.documentElement.appendChild(panel);

  const $ = s => shadow.querySelector(s);
  const statusEl = $("#status"), elapsedEl = $("#elapsed"), quietEl = $("#quiet"), lenEl = $("#len"),
        progressEl = $("#progress"), ofEl = $("#of"), barEl = $("#bar"), etaEl = $("#eta"), metaEl = $("#meta"),
        freeMetaEl = $("#free-meta"), controlsEl = $("#controls"), controls2El = $("#controls2"),
        pickEl = $("#pick"), borrowEl = $("#borrow"), subEl = $("#sub"), dotEl = $("#dot"),
        rootEl = $("#root"), headEl = $("#head");

  // 기존 코드가 넘기는 색 코드를 의미로 바꾼다
  const TONE = { "#f87171": "danger", "#fca5a5": "danger", "#fbbf24": "warn", "#86efac": "ok",
                 "#7dd3fc": "info", "#c4b5fd": "info", "#94a3b8": "" };
  // 진행 기록: 상태가 바뀔 때마다 이 페이지의 localStorage 에 남긴다 (최근 300줄).
  // 멈췄을 때 어디서 멈췄는지 보려고. 키: crack_qa_debug
  const DBG_KEY = "crack_qa_debug";
  let dbg = []; try { dbg = JSON.parse(localStorage.getItem(DBG_KEY) || "[]"); } catch (_) {}
  let dbgLast = "", dbgTimer = 0;
  function debugLog(t) {
    const line = t.replace(/ · \d+(초|분) 남았어요$/, "");
    if (line === dbgLast) return; dbgLast = line;
    const d = new Date();
    dbg.push(`${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} ${document.hidden ? "[숨김] " : ""}${state} ${idx}/${openEnded ? "∞" : turns.length} ${line}`);
    if (dbg.length > 300) dbg = dbg.slice(-300);
    clearTimeout(dbgTimer);
    dbgTimer = setTimeout(() => { try { localStorage.setItem(DBG_KEY, JSON.stringify(dbg)); } catch (_) {} }, 500);
  }
  function setStatus(t, c) { statusEl.textContent = t; statusEl.dataset.tone = TONE[c] ?? ""; try { debugLog(t); } catch (_) {} }

  // ---------- 탭 · 방식 ----------
  let tab = "free", freeMode = "[추천]";
  const MODE_HELP = {
    "[추천]": "응답 아래 뜨는 추천 3개 중 하나를 골라 보내요. 안 뜨는 방이면 추천답변 버튼을 먼저 눌러요.",
    "[랜덤]": "정해 둔 문장 중 하나를 무작위로 보내요. 작품 설정에 @pool 이 있으면 그걸 써요.",
    "[이어서]": "유저가 아무것도 안 하는 턴이에요. 응답이 잘려 '이어서 생성'이 보이면 그걸 누르고, 아니면 침묵 문구를 보내요.",
    "[재생성]": "마지막 응답의 ↻ 버튼을 눌러 같은 입력에서 다시 뽑아요. 이야기는 앞으로 안 나가요.",
    "[섞기]": "매 턴 추천 · 랜덤 · 이어서 · 재생성 중 하나를 무작위로 골라요. 재생성은 다른 것의 절반만 나와요. 추천이 안 되는 턴은 랜덤으로 넘겨요."
  };
  const busy = () => state === "running" || state === "paused";
  function pressSeg(box, attr, val) {
    for (const b of box.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset[attr] === val));
  }
  function renderTabs() {
    pressSeg($("#tabs"), "tab", tab);
    pressSeg($("#mode"), "mode", freeMode);
    $("#tab-free").hidden = tab !== "free";
    $("#tab-scn").hidden = tab !== "scn";
    $("#mode-help").textContent = MODE_HELP[freeMode];
    for (const b of shadow.querySelectorAll("#tabs button, #mode button")) b.disabled = busy();
    for (const el of shadow.querySelectorAll("#n, #gmin, #gmax, #borrow, #pick, #del, #limit button")) el.disabled = busy();
  }
  $("#tabs").onclick = e => {
    const b = e.target.closest("button[data-tab]"); if (!b || busy()) return;
    tab = b.dataset.tab;
    if (tab === "scn") { if (pickEl.value && saved[pickEl.value]) loadScenario(saved[pickEl.value]); else { turns = []; idx = 0; log = []; state = "idle"; } }
    else prepareFree();
    renderTabs(); renderProgress(); renderControls();
  };
  $("#mode").onclick = e => {
    const b = e.target.closest("button[data-mode]"); if (!b || busy()) return;
    freeMode = b.dataset.mode; renderTabs(); prepareFree(); renderControls(); saveUi();
  };
  // 버튼은 다시 그리지 않는다: 숫자를 고치고 바로 '시작'을 누르면, 입력칸이 포커스를 잃으며
  // change 가 먼저 터지고 그때 버튼을 새로 만들면 누른 클릭이 허공에 떨어진다.
  for (const id of ["#n", "#gmin", "#gmax"]) $(id).addEventListener("change", () => { if (!busy()) prepareFree(); });
  borrowEl.onchange = () => {
    if (busy()) return;
    const c = borrowEl.value && saved[borrowEl.value] ? parseScenario(saved[borrowEl.value]).cfg : null;
    if (c) { $("#gmin").value = c.gap; $("#gmax").value = c.gapMax != null ? c.gapMax : c.gap; }
    prepareFree(); renderControls();
  };

  // 멈추는 기준
  let limitKind = "턴";
  const limitVals = { "턴": 30, "금액": 1000, "시간": 30 };
  const LIMIT_UI = { "턴": ["턴 수", "턴"], "금액": ["쓸 금액", "원"], "시간": ["진행 시간", "분"] };
  function renderLimit() {
    pressSeg($("#limit"), "limit", limitKind);
    $("#limit-row").hidden = limitKind === "무제한";
    if (LIMIT_UI[limitKind]) {
      $("#limit-k").textContent = LIMIT_UI[limitKind][0]; $("#limit-unit").textContent = LIMIT_UI[limitKind][1];
      $("#n").value = limitVals[limitKind];
    }
  }
  $("#limit").onclick = e => {
    const b = e.target.closest("button[data-limit]"); if (!b || busy()) return;
    limitKind = b.dataset.limit; renderLimit(); prepareFree(); saveUi();
  };
  $("#n").addEventListener("input", () => { const v = parseFloat($("#n").value); if (v > 0 && LIMIT_UI[limitKind]) limitVals[limitKind] = v; });

  // 이벤트 자동 처리 방식 (기본: 건너뛰기)
  const renderEventPolicy = () => pressSeg($("#event-policy"), "event", eventPolicy);
  $("#event-policy").onclick = e => {
    const b = e.target.closest("button[data-event]"); if (!b) return;
    eventPolicy = b.dataset.event; renderEventPolicy(); saveUi();
  };

  // 사람처럼 스위치
  for (const cb of shadow.querySelectorAll("input[data-human]")) {
    cb.addEventListener("change", () => { human[cb.dataset.human] = cb.checked; saveUi(); });
  }
  const renderHuman = () => { for (const cb of shadow.querySelectorAll("input[data-human]")) cb.checked = !!human[cb.dataset.human]; };

  $("#detach").onclick = () => {
    try { chrome.runtime.sendMessage({ type: "CRACK_QA_DETACH" }); } catch (_) {}
  };
  const UI_KEY = "crack_qa_ui";
  function saveUi() { try { chrome.storage.local.set({ [UI_KEY]: { human, limitKind, limitVals, freeMode, eventPolicy } }); } catch (_) {} }

  // 자유 진행: 방식·멈추는 기준·간격으로 턴 목록을 만든다. 작품 설정은 고른 시나리오에서 빌린다.
  function prepareFree() {
    if (busy()) return;
    const base = borrowEl.value && saved[borrowEl.value] ? parseScenario(saved[borrowEl.value]).cfg : DEFAULTS();
    cfg = base;
    let a = parseFloat($("#gmin").value), b = parseFloat($("#gmax").value);
    if (isNaN(a)) a = 1; if (isNaN(b)) b = a;
    cfg.gap = Math.max(0, Math.min(a, b)); cfg.gapMax = Math.max(a, b) > cfg.gap ? Math.max(a, b) : null;
    const v = Math.max(1, parseFloat($("#n").value) || limitVals[limitKind] || 30);
    if (LIMIT_UI[limitKind]) limitVals[limitKind] = v;
    openEnded = limitKind === "시간" || limitKind === "무제한";
    limitMs = limitKind === "시간" ? v * 60000 : 0;
    const nT = openEnded ? 0
      : limitKind === "금액" ? Math.max(1, Math.floor(v / (price || 1)))
      : Math.max(1, Math.min(100000, Math.round(v)));
    if (!borrowEl.value || !cfg.name || cfg.name === "이름없음") cfg.name = "자유진행_" + modeOf(freeMode);
    else cfg.name = cfg.name + "_자유진행_" + modeOf(freeMode);
    turns = Array.from({ length: nT }, () => ({ text: freeMode }));
    idx = 0; log = []; state = "idle"; fails = 0; durs = []; sinceRest = 0; nextRest = randInt(15, 25);
    const bits = [
      cfg.hud.length && `HUD ${cfg.hud.length}칸`, cfg.watch.length && `감시 단어 ${cfg.watch.length}개`,
      (freeMode === "[랜덤]" || freeMode === "[섞기]") && (cfg.pool.length ? `랜덤 문장 ${cfg.pool.length}개(@pool)` : `랜덤 문장 ${DEFAULT_POOL.length.toLocaleString()}개`),
      cfg.read && `1000자당 +${cfg.read}초`
    ].filter(Boolean);
    freeMetaEl.innerHTML = borrowEl.value
      ? `<b>${escHtml(borrowEl.value)}</b> 설정을 빌려 써요${bits.length ? " · " + bits.join(" · ") : ""}`
      : (bits.length ? bits.join(" · ") : "작품 설정 없이 진행해요. HUD 칸은 비워 둬요.");
    renderProgress();
    setStatus("시작을 누르면 진행해요");
  }
  const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------- 진행 · 예상 시간 ----------
  let durs = [], curTurnStart = 0;   // 턴 하나(전송~다음 턴 직전)에 걸린 시간 ms

  function fmtLeft(ms) {
    const m = Math.round(ms / 60000);
    if (ms < 60000) return "1분 안";
    if (m < 60) return `약 ${m}분`;
    return `약 ${Math.floor(m / 60)}시간 ${m % 60 ? (m % 60) + "분" : ""}`.trim();
  }
  const avgDur = () => {
    const arr = human.rest ? durs : durs.slice(-6);           // 쉬는 시간이 섞이면 전체 평균이 더 맞다
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  };
  function renderEta() {
    if (openEnded) {
      const el = Date.now() - runStartAt;
      if (state === "paused") { etaEl.innerHTML = "일시정지 중이에요"; return; }
      if (state === "running" && limitMs) {
        const ms = Math.max(0, limitMs - el), end = new Date(runStartAt + limitMs);
        etaEl.innerHTML = `<b>${fmtLeft(ms)}</b> 남았어요<br>${pad2(end.getHours())}:${pad2(end.getMinutes())}에 멈춰요`;
      } else if (state === "running") {
        etaEl.innerHTML = (el < 60000 ? "방금 시작했어요" : `진행 <b>${fmtLeft(el).replace(/^약 /, "")}</b>째`) + "<br>멈출 때까지 계속해요";
      } else if (state === "done" || state === "idle" && durs.length) {
        etaEl.innerHTML = durs.length ? `${fmtLeft(durs.reduce((a, b) => a + b, 0)).replace(/^약 /, "")} 동안 했어요` : "";
      } else etaEl.innerHTML = limitMs ? `${Math.round(limitMs / 60000)}분 동안 진행해요` : "직접 멈출 때까지 진행해요";
      return;
    }
    const left = turns.length - idx;
    if (state === "paused") { etaEl.innerHTML = "일시정지 중이에요"; return; }
    if (state !== "running" || left <= 0) {
      const tot = durs.reduce((a, b) => a + b, 0);
      etaEl.innerHTML = state === "done" && durs.length
        ? (tot < 60000 ? "1분 안에 끝났어요" : `${fmtLeft(tot).replace(/^약 /, "")} 걸렸어요`) : "";
      return;
    }
    if (!durs.length) { etaEl.innerHTML = "남은 시간 계산 중…<br>첫 턴이 끝나면 보여요"; return; }
    const avg = avgDur();
    const ms = Math.max(0, left * avg - (Date.now() - curTurnStart));
    const end = new Date(Date.now() + ms);
    etaEl.innerHTML = `<b>${fmtLeft(ms)}</b> 남았어요<br>${pad2(end.getHours())}:${pad2(end.getMinutes())}쯤 끝나요`;
  }
  const uiTimer = setInterval(() => {
    if (!panel.isConnected || !chrome.runtime?.id) { clearInterval(uiTimer); return; }
    renderEta(); renderSub(); keepAwake();
  }, 1000);
  // 진행 중일 때만 탭을 '안 재움'으로 잠근다 (배경 스크립트가 처리)
  let awake = false;
  function keepAwake() {
    const want = busy();
    if (want === awake) return;
    awake = want;
    try { chrome.runtime.sendMessage({ type: "CRACK_QA_KEEPALIVE", on: want }); } catch (_) {}
  }

  // ---------- 예상 비용 ----------
  const PRICE_KEY = "crack_qa_price";
  let price = 25;
  const won = n => Math.round(n).toLocaleString("ko-KR") + "원";
  function renderCost() {
    const el = $("#cost");
    const sentTurns = log.filter(r => r.구분 !== "회수" && r.sent != null).length;
    if (log.some(r => r.구분 === "회수")) { el.innerHTML = ""; return; }
    if (openEnded) {
      const spent = won(sentTurns * price);
      const perHour = durs.length ? won(3600000 / avgDur() * price) : null;
      if (limitMs && durs.length) {
        const remainTurns = Math.max(0, (limitMs - (Date.now() - runStartAt)) / avgDur());
        el.innerHTML = `<span>예상 약 <b>${won((sentTurns + (state === "running" ? remainTurns : 0)) * price)}</b></span><span>지금까지 <b>${spent}</b></span>`;
      } else
        el.innerHTML = `<span>지금까지 <b>${spent}</b></span><span>${perHour ? `시간당 약 ${perHour}` : limitMs ? "첫 턴 뒤에 예상해요" : "멈출 때까지 쌓여요"}</span>`;
      return;
    }
    if (!turns.length) { el.innerHTML = ""; return; }
    const total = turns.length * price;
    el.innerHTML = busy() || state === "done" || state === "error"
      ? `<span>예상 <b>${won(total)}</b></span><span>지금까지 <b>${won(sentTurns * price)}</b> · 남은 ${won(Math.max(0, turns.length - idx) * price)}</span>`
      : `<span>예상 <b>${won(total)}</b></span><span>${turns.length}턴 × ${won(price)}</span>`;
  }
  $("#price").addEventListener("input", () => {
    const v = parseFloat($("#price").value);
    if (!isNaN(v) && v >= 0) {
      price = v; if (tab === "free" && limitKind === "금액" && !busy()) prepareFree();
      renderCost(); try { chrome.storage.local.set({ [PRICE_KEY]: price }); } catch (_) {}
    }
  });
  try { chrome.storage.local.get(PRICE_KEY).then(r => { if (typeof r?.[PRICE_KEY] === "number") { price = r[PRICE_KEY]; $("#price").value = price; renderCost(); } }); } catch (_) {}

  function renderProgress() {
    renderCost();
    progressEl.textContent = idx;
    const el = runStartAt && (busy() || state === "done") ? Date.now() - runStartAt : 0;
    if (openEnded) {
      ofEl.textContent = limitMs ? `턴 · ${Math.round(limitMs / 60000)}분 동안` : "턴 · 무제한";
      barEl.style.width = limitMs ? Math.min(100, el / limitMs * 100) + "%" : "0%";
    } else {
      ofEl.textContent = `/ ${turns.length}턴`;
      barEl.style.width = turns.length ? (idx / turns.length * 100) + "%" : "0%";
    }
    renderEta(); renderSub();
  }

  // ---------- 버튼 ----------
  function btn(label, kind, f, title) {
    const b = document.createElement("button"); b.className = "btn" + (kind ? " " + kind : ""); b.textContent = label;
    if (title) b.title = title; b.onclick = f; return b;
  }
  async function startRun() {
    if (tab === "free") prepareFree();
    else { idx = 0; log = []; durs = []; sinceRest = 0; nextRest = randInt(15, 25); }
    if (!turns.length && !openEnded) return;
    setStatus("방을 확인하고 있어요", "#94a3b8");
    await connectRoom();
    runStartAt = Date.now(); pausedAt = 0; fails = 0;
    state = "running"; abort = false; renderTabs(); renderProgress(); renderControls(); setStatus("진행 중이에요", "#86efac"); loop();
  }
  async function resumeRun() {
    if (pausedAt && runStartAt) { runStartAt += Date.now() - pausedAt; pausedAt = 0; }
    fails = 0; abort = false;
    setStatus("방을 다시 확인하고 이어서 진행해요", "#94a3b8");
    await connectRoom();
    // 직전 턴이 실패로 빈 줄 기록만 남기고 멈췄던 경우, 빈 실패 줄은 정리하고 그 턴부터 다시 돈다.
    if (log.length && !log[log.length - 1]?.응답 && log[log.length - 1]?.turn === idx + 1) log.pop();
    state = "running"; renderTabs(); renderProgress(); renderControls(); setStatus("진행 중이에요", "#86efac"); loop();
  }
  function resetRun() {
    runSeq++; pausedAt = 0;
    idx = 0; log = []; state = "idle"; fails = 0; durs = [];
    if (tab === "free") prepareFree();
    renderTabs(); renderProgress(); renderControls(); setStatus("대기 중이에요");
  }
  function renderControls() {
    controlsEl.innerHTML = ""; controls2El.innerHTML = "";
    const canResume = (idx > 0 || log.length > 0) && (idx < turns.length || openEnded);
    if (state === "idle" && (turns.length || (tab === "free" && openEnded))) {
      if (canResume) {
        controlsEl.appendChild(btn("이어서 하기", "primary", resumeRun, `${idx + 1}턴부터 이어서 진행해요`));
        controlsEl.appendChild(btn("처음부터", "", startRun, "기록을 비우고 1턴부터 새로 시작해요"));
      } else {
        controlsEl.appendChild(btn("시작", "primary", startRun));
      }
    } else if (state === "running") {
      controlsEl.appendChild(btn("일시정지", "", () => {
        runSeq++; pausedAt = Date.now(); state = "paused";
        renderTabs(); renderControls(); setStatus("일시정지했어요", "#fbbf24"); renderEta();
      }));
      controlsEl.appendChild(btn("정지", "danger", stopAll));
    } else if (state === "paused") {
      controlsEl.appendChild(btn("이어서 하기", "primary", resumeRun));
      controlsEl.appendChild(btn("정지", "danger", stopAll));
    } else if (state === "error" && (turns.length || openEnded)) {
      if (idx < turns.length || openEnded) {
        controlsEl.appendChild(btn("이어서 하기", "primary", resumeRun, "새로고침 없이 멈춘 턴부터 바로 이어서 진행해요"));
      }
      controlsEl.appendChild(btn("처음부터", idx < turns.length || openEnded ? "" : "primary", resetRun));
    } else if (state === "done" && (turns.length || openEnded)) {
      controlsEl.appendChild(btn("처음부터", "primary", resetRun));
    }
    if (log.length) {
      controls2El.appendChild(btn("CSV 저장", "", () => download(safeName() + ".csv", buildCsv(), "text/csv")));
      controls2El.appendChild(btn("전문 저장", "", () => download(safeName() + ".md", buildMd(), "text/markdown"), "보낸 것과 응답 원문 전체 (.md)"));
    }
    if (!busy())
      controls2El.appendChild(btn("이 방 대화 회수", "", harvestRoom, "이미 진행한 대화를 보내지 않고 기록으로만 뽑아요 (비용 없음)"));
  }
  function stopAll() { runSeq++; pausedAt = Date.now(); state = "idle"; abort = true; renderTabs(); renderControls(); setStatus(`멈췄어요 · ${idx}턴 기록됨`, "#fca5a5"); renderEta(); }

  // ---------- 테마 (자동 = 크랙 화면을 따라감) ----------
  const THEME_KEY = "crack_qa_theme", FOLD_KEY = "crack_qa_fold";
  let themePref = "auto";
  const pageDark = () => {
    const h = document.documentElement;
    const t = (h.getAttribute("data-theme") || "").toLowerCase();
    if (t === "dark" || h.classList.contains("dark")) return true;
    if (t === "light" || h.classList.contains("light")) return false;
    return matchMedia("(prefers-color-scheme: dark)").matches;
  };
  function applyTheme() {
    rootEl.dataset.theme = themePref === "auto" ? (pageDark() ? "dark" : "light") : themePref;
    const b = $("#theme");
    b.innerHTML = ICON[themePref];
    b.title = { auto: "테마: 자동 (크랙 화면을 따라가요)", light: "테마: 라이트", dark: "테마: 다크" }[themePref];
  }
  $("#theme").onclick = () => {
    themePref = { auto: "light", light: "dark", dark: "auto" }[themePref];
    applyTheme(); try { chrome.storage.local.set({ [THEME_KEY]: themePref }); } catch (_) {}
  };
  new MutationObserver(() => { if (themePref === "auto") applyTheme(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
  try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (themePref === "auto") applyTheme(); }); } catch (_) {}

  // ---------- 접기 ----------
  let folded = false;
  function applyFold() {
    rootEl.dataset.folded = String(folded);
    $("#fold").innerHTML = folded ? ICON.unfold : ICON.fold;
    $("#fold").title = folded ? "펼치기" : "접기";
    renderSub();
  }
  $("#fold").onclick = () => { folded = !folded; applyFold(); try { chrome.storage.local.set({ [FOLD_KEY]: folded }); } catch (_) {} };

  // 제목줄 아랫줄: 평소엔 연결 상태, 접혀 있으면 진행 상황
  let connText = "연결 확인 중이에요", connTone = "";
  function renderSub() {
    if (folded && (turns.length || openEnded) && (busy() || state === "done")) {
      const left = etaEl.textContent.match(/(약 [^남]+|1분 안) 남았어요/) || (openEnded && !limitMs && state === "running" ? [0, "무제한"] : null);
      subEl.textContent = (openEnded ? `${idx}턴` : `${idx}/${turns.length}턴`) + (state === "paused" ? " · 일시정지"
        : left ? ` · ${left[1]}${left[1] === "무제한" ? "" : " 남음"}` : state === "done" ? " · 끝났어요" : "");
      dotEl.dataset.tone = state === "running" ? "ok" : "warn";
    } else { subEl.textContent = connText; dotEl.dataset.tone = connTone; }
  }
  function setConn(ok, detail) {
    const why = ok ? "" :
      /fetch|network/i.test(detail) ? "네트워크 오류" :
      /401|403|쿠키/.test(detail) ? "로그인이 풀린 것 같아요" :
      /429/.test(detail) ? "요청이 너무 많대요" :
      /채팅방/.test(detail) ? "채팅방을 못 찾았어요" : detail;
    connText = ok ? `원문 연결됨 · ${detail}` : "화면 기준으로만 기록해요";
    connTone = ok ? "ok" : "warn";
    subEl.parentElement.title = ok ? "응답 원문(숨은 상태 주석 포함)을 읽어요"
      : `원문을 못 읽어서 HUD 칸이 비어요 (${why}). 채팅방에서 새로고침해 보세요.`;
    renderSub();
  }

  // ---------- 열고 닫기: 툴바 아이콘 ----------
  const POS_KEY = "crack_qa_pos";
  async function restorePos() {
    try {
      const r = await chrome.storage.local.get([POS_KEY, THEME_KEY, FOLD_KEY]);
      if (r?.[THEME_KEY]) { themePref = r[THEME_KEY]; applyTheme(); }
      if (typeof r?.[FOLD_KEY] === "boolean") { folded = r[FOLD_KEY]; applyFold(); }
      const p = r?.[POS_KEY];
      if (p && typeof p.left === "number") {
        const L = Math.max(0, Math.min(innerWidth - 320, p.left));
        const T = Math.max(0, Math.min(innerHeight - 80, p.top));
        rootEl.style.left = L + "px"; rootEl.style.top = T + "px";
        rootEl.style.right = "auto"; rootEl.style.bottom = "auto";
      }
    } catch (_) {}
    fitHeight();
  }
  const savePos = () => {
    try { chrome.storage.local.set({ [POS_KEY]: { left: rootEl.offsetLeft, top: rootEl.offsetTop } }); } catch (_) {}
  };
  // 창이 화면 아래로 넘치지 않게: 지금 위치에서 화면 끝까지를 최대 높이로
  function fitHeight() {
    const top = rootEl.style.top ? parseFloat(rootEl.style.top) : null;
    rootEl.style.maxHeight = top != null ? Math.max(160, innerHeight - top - 12) + "px" : "calc(100vh - 24px)";
  }
  window.addEventListener("resize", fitHeight);
  // 크랙(또는 다른 확장)이 휠을 가로채 페이지를 굴리지 못하게, 패널 안 휠은 여기서 끝낸다
  rootEl.addEventListener("wheel", e => e.stopPropagation(), { passive: true });
  const isOpen = () => !rootEl.hidden;
  function setOpen(v) { rootEl.hidden = !v; if (v) restorePos(); }
  $("#close").onclick = () => setOpen(false);
  try {
    chrome.runtime.onMessage.addListener(msg => { if (msg?.type === "CRACK_QA_TOGGLE") setOpen(!isOpen()); });
  } catch (_) {}

  // ---------- 제목줄 끌어 옮기기 ----------
  let drag = null;
  headEl.addEventListener("mousedown", e => {
    if (e.target.closest("button")) return;
    const r = rootEl.getBoundingClientRect();
    rootEl.style.left = r.left + "px"; rootEl.style.top = r.top + "px";
    rootEl.style.right = "auto"; rootEl.style.bottom = "auto";
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    e.preventDefault();
  });
  window.addEventListener("mousemove", e => {
    if (!drag) return;
    rootEl.style.left = Math.max(0, Math.min(innerWidth - rootEl.offsetWidth, e.clientX - drag.dx)) + "px";
    rootEl.style.top  = Math.max(0, Math.min(innerHeight - 120, e.clientY - drag.dy)) + "px";
    fitHeight();
  });
  window.addEventListener("mouseup", () => { if (drag) { drag = null; savePos(); } });

  // ---------- 시나리오 ----------
  const gapLabel = () => `간격 ${cfg.gapMax != null ? cfg.gap + "~" + cfg.gapMax : cfg.gap}초` + (cfg.read ? ` · 1000자당 +${cfg.read}초` : "");

  function loadScenario(text) {
    const p = parseScenario(text);
    cfg = p.cfg; turns = p.turns; idx = 0; log = []; state = "idle"; fails = 0; durs = []; openEnded = false; limitMs = 0;
    const kinds = ["추천", "랜덤", "이어서", "재생성", "섞기"].map(k => [k, turns.filter(t => modeOf(t.text) === k).length]).filter(x => x[1]);
    const bits = [
      `${turns.length}턴`,
      cfg.hud.length ? `HUD ${cfg.hud.length}칸` : "HUD 이름 없음",
      cfg.watch.length ? `감시 단어 ${cfg.watch.length}개` : null,
      cfg.event ? `이벤트 ${cfg.event === "accept" ? "수락" : "건너뛰기"}(@event)` : null,
      gapLabel()
    ].filter(Boolean).join(" · ");
    metaEl.innerHTML = `<b>${escHtml(cfg.name)}</b> · ${escHtml(cfg.model || "모델 미지정")}<br>${bits}` +
      (kinds.length ? `<br>${kinds.map(([k, n]) => `${k} ${n}턴`).join(" · ")}` : "") +
      (p.errors.length ? `<br><span class="bad">확인 필요 ${p.errors.length}개: ${escHtml(p.errors[0])}</span>` : "");
    renderProgress(); renderControls();
    setStatus(turns.length ? "시작을 누르면 진행해요" : "턴이 없어요", turns.length ? "#86efac" : "#f87171");
  }

  function fillPicker(all, select) {
    saved = all;
    const names = Object.keys(all).sort();
    const keepBorrow = borrowEl.value;
    pickEl.innerHTML = '<option value="">시나리오를 골라 주세요</option>';
    borrowEl.innerHTML = '<option value="">없음</option>';
    for (const k of names) {
      const o = document.createElement("option"); o.value = k; o.textContent = k; pickEl.appendChild(o);
      borrowEl.appendChild(o.cloneNode(true));
    }
    if (keepBorrow && all[keepBorrow]) borrowEl.value = keepBorrow;
    if (select && all[select]) {
      pickEl.value = select;
      if (tab === "scn") loadScenario(all[select]);
    }
  }

  pickEl.onchange = () => {
    if (pickEl.value && saved[pickEl.value]) loadScenario(saved[pickEl.value]);
    else { turns = []; metaEl.textContent = "시나리오를 고르면 여기에 내용이 보여요."; renderProgress(); renderControls(); }
  };
  $("#del").onclick = async () => {
    if (!pickEl.value) return;
    if (!confirm(`"${pickEl.value}" 시나리오를 목록에서 지울까요?`)) return;
    fillPicker(await Store.del(pickEl.value));
    metaEl.textContent = "시나리오를 고르면 여기에 내용이 보여요."; turns = []; renderProgress(); renderControls();
  };
  $("#file").onchange = async e => {
    const files = [...(e.target.files || [])]; if (!files.length) return;
    let all = saved, last = null;
    for (const f of files) {
      const nm = f.name.replace(/\.(txt|md)$/i, "");
      all = await Store.put(nm, await f.text()); last = nm;
    }
    tab = "scn"; renderTabs();
    fillPicker(all, last);
    e.target.value = "";
  };

  document.addEventListener("keydown", ev => { if (ev.key === "Escape" && ev.isTrusted && busy()) stopAll(); });
  applyTheme(); applyFold(); renderTabs(); renderLimit(); renderHuman(); renderEventPolicy(); prepareFree(); renderControls();
  try {
    chrome.storage.local.get(UI_KEY).then(r => {
      const u = r?.[UI_KEY]; if (!u || busy()) return;
      if (u.human) human = { ...human, ...u.human };
      if (u.limitVals) Object.assign(limitVals, u.limitVals);
      if (u.limitKind) limitKind = u.limitKind;
      if (u.freeMode && MODES[u.freeMode]) freeMode = u.freeMode;
      if (u.eventPolicy === "skip" || u.eventPolicy === "accept") eventPolicy = u.eventPolicy;
      renderTabs(); renderLimit(); renderHuman(); renderEventPolicy(); if (tab === "free") { prepareFree(); renderControls(); }
    });
  } catch (_) {}
  Store.all().then(a => { fillPicker(a); if (tab === "free") { prepareFree(); renderControls(); } });

  // 방 ID 는 페이지 로드 때 한 번이 아니라 '시작' 누를 때마다 다시 잡는다.
  // 크랙은 SPA 라 새 대화로 옮겨도 페이지가 안 바뀌어서, 안 그러면 이전 방을 읽는다.
  async function connectRoom() {
    try {
      const prev = chatroomId;
      chatroomId = await Api.resolveRoom();
      if (!chatroomId) throw new Error("채팅방 ID 못 찾음");
      const recent = await Api.recentMessages(30);
      apiOn = true;
      const moved = prev && prev !== chatroomId ? " · 방 바뀜" : "";
      setConn(true, `방 …${String(chatroomId).slice(-6)} · 최근 ${recent.length}개 확인${moved}`);
      return true;
    } catch (e) {
      apiOn = false;
      setConn(false, String(e.message).slice(0, 40));
      return false;
    }
  }
  connectRoom();
  // URL 이 바뀌면 (새 대화로 이동) 자동으로 다시 잡는다
  let lastHref = location.href;
  const hrefTimer = setInterval(() => {
    if (!panel.isConnected || !chrome.runtime?.id) { clearInterval(hrefTimer); return; }
    if (location.href !== lastHref) { lastHref = location.href; connectRoom(); }
  }, 1000);

  let lastCancel = 0;
  function autoCancel() {
    if (!panel.isConnected) return;
    if (state === "running" && !abort) dismissEventDialogs();
    const now = Date.now(); if (now - lastCancel < 500) return;
    for (const d of document.querySelectorAll('[role="dialog"][data-state="open"]')) {
      if (![...d.querySelectorAll("h1,h2,h3,p,div")].some(e => (e.textContent || "").trim() === "생성을 중단하시겠어요?")) continue;
      const c = [...d.querySelectorAll("button")].find(b => (b.textContent || "").trim() === "취소");
      if (c && !c.disabled) { lastCancel = now; c.click(); return; }
    }
  }
  const cancelObs = new MutationObserver(() => {
    if (!panel.isConnected) { cancelObs.disconnect(); return; }
    autoCancel();
  });
  cancelObs.observe(document.documentElement,
    { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state", "role"] });
  const cancelTimer = setInterval(() => {
    if (!panel.isConnected || !chrome.runtime?.id) { clearInterval(cancelTimer); cancelObs.disconnect(); return; }
    autoCancel();
  }, 400);
})();
