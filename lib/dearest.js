// Dearest 폴더 자동 인식 · 최신 폴더(YYMMDD-HHMM) 탐색 · S/US·남성향 매칭
// background.js(importScripts), popup.html, folder.html에서 함께 사용합니다.
(function (root) {
  'use strict';

  const DB_NAME = 'toolbox-dearest';
  const STORE_NAME = 'kv';
  const HANDLE_KEY = 'rootDir';
  const CACHE_KEY = 'toolbox.dearestIndex';
  const ALL_KINDS = ['main', 'start', 'guide', 'recs', 'event', 'keyword', 'shortcut', 'patchnote'];
  const MONTH_RE = /^\d{4}_\d{2}$/;
  const STAMP_RE = /^\d{6}-\d{4}$/;
  const IGNORE_RE = /한글대역|변경이력|설계기록|문장점검|원본대조표|읽기용|상세페이지/;

  // ---------- IndexedDB (FileSystemDirectoryHandle 보관) ----------
  const idb = (() => {
    const open = () => new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE_NAME)) r.result.createObjectStore(STORE_NAME); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction(STORE_NAME, mode);
        const q = fn(t.objectStore(STORE_NAME));
        t.oncomplete = () => res(q && q.result);
        t.onerror = () => rej(t.error);
      });
    };
    return {
      get: (k) => tx('readonly', (s) => s.get(k)),
      set: (k, v) => tx('readwrite', (s) => s.put(v, k)),
      del: (k) => tx('readwrite', (s) => s.delete(k)),
    };
  })();

  async function getRootHandle() {
    try { return (await idb.get(HANDLE_KEY)) || null; } catch (_) { return null; }
  }
  async function setRootHandle(handle) {
    await idb.set(HANDLE_KEY, handle);
  }
  async function clearRootHandle() {
    try { await idb.del(HANDLE_KEY); } catch (_) {}
  }

  async function queryReadPermission(handle) {
    if (!handle || typeof handle.queryPermission !== 'function') return 'denied';
    try { return await handle.queryPermission({ mode: 'read' }); } catch (_) { return 'prompt'; }
  }

  // ---------- 문자열 정규화 · 파일 분류 ----------
  function stripSafetySuffix(s) {
    return String(s ?? '')
      .replace(/\s*ˢᵃᶠᵉᵗʸ\s*$/u, '')
      .normalize('NFKC')
      .replace(/\s*(?:safety|\(\s*u?s\s*\)|\[\s*u?s\s*\])\s*$/i, '')
      .trim();
  }

  // 제목 끝의 향 표시: "… (남성향 버전)", "… [여성향]", "… 남성향 ver" 등
  const AUDIENCE_TAG_RE = /\s*[(\[（【]?\s*(남|여)성향(?:\s*(?:버전|ver\.?|version))?\s*[)\]）】]?\s*$/iu;

  function stripAudienceTag(s) {
    return stripSafetySuffix(stripSafetySuffix(s).replace(AUDIENCE_TAG_RE, ''));
  }

  function normTitle(s) {
    return stripAudienceTag(s)
      .toLowerCase()
      .replace(/[!！?？.,·・~〜\-–—_\s()（）\[\]【】]+/g, '');
  }

  function stripDatePrefix(dirName) {
    return String(dirName ?? '').replace(/^\d{6}_/, '').trim();
  }

  function detectPromptKind(filename) {
    const lower = String(filename ?? '').normalize('NFKC').toLowerCase();
    if (!/\.(txt|md)$/i.test(lower)) return null;
    if (IGNORE_RE.test(lower)) return null;
    if (/패치\s*노트|patch[\s_-]*notes?|release[\s_-]*notes?|업데이트\s*노트/.test(lower)) return 'patchnote';
    if (/댓글\s*세트|comment[\s_-]*set/.test(lower)) return 'commentset';
    if (/플레이\s*가이드|play[\s_-]*guide/.test(lower)) return 'guide';
    if (/추천\s*답변|recommend|[_\- ]recs?[._(]/.test(lower)) return 'recs';
    if (/(?:^|[\s_\-])(?:events?|이벤트)(?:\.(?:txt|md)|$)/.test(lower)) return 'event';
    for (const kind of ['main', 'start', 'keyword', 'shortcut']) {
      if (new RegExp(`(?:^|[\\s_\\-])${kind}(?:\\.(?:txt|md)|$)`).test(lower)) return kind;
    }
    return null;
  }

  // "S_여성향_주인님은 나를 사람으로 안 봐_keyword.txt" → { rating:'S', audience:'female', title:'주인님은 나를 사람으로 안 봐', kind:'keyword' }
  function parsePromptFilename(filename, defaultTitle, defaultAudience) {
    const kind = detectPromptKind(filename);
    if (!kind || kind === 'patchnote') return null;
    const raw = String(filename ?? '').normalize('NFKC').trim();
    const m = raw.match(/^(US|S)[_\-\s]+(.+?)\.(?:txt|md)$/i);
    if (!m) return null;
    const rating = m[1].toUpperCase();
    let mid = m[2];
    // 뒤쪽 kind 꼬리표 제거
    mid = mid
      .replace(/[_\-\s]+(?:댓글\s*세트|comment[\s_-]*set|플레이\s*가이드|play[\s_-]*guide|추천\s*답변|recommend|recs?|이벤트|events?|main|start|keyword|shortcut)$/i, '')
      .trim();
    let audience = defaultAudience || 'any';
    if (/^여성향[_\-\s]+/.test(mid)) { audience = 'female'; mid = mid.replace(/^여성향[_\-\s]+/, '').trim(); }
    else if (/^남성향[_\-\s]+/.test(mid)) { audience = 'male'; mid = mid.replace(/^남성향[_\-\s]+/, '').trim(); }
    const title = mid || defaultTitle || '';
    if (!title) return null;
    return { rating, audience, title, kind };
  }

  // ---------- 디렉터리 탐색 ----------
  async function listEntries(dirHandle) {
    const dirs = [];
    const files = [];
    for await (const [name, handle] of dirHandle.entries()) {
      if (name.startsWith('.')) continue;
      if (handle.kind === 'directory') dirs.push({ name, handle });
      else if (handle.kind === 'file') files.push({ name, handle });
    }
    return { dirs, files };
  }

  async function collectVariantDir(dirHandle, basePath, defaultTitle, defaultAudience, sharedPatchPath, sharedPatchName) {
    const { files } = await listEntries(dirHandle);
    let patchPath = sharedPatchPath || null;
    let patchName = sharedPatchName || null;

    // 현재 폴더에 패치노트가 있으면 최신 이름 우선 선택
    const patchFiles = files
      .filter((f) => detectPromptKind(f.name) === 'patchnote')
      .sort((a, b) => b.name.localeCompare(a.name));
    if (patchFiles.length) {
      patchPath = [...basePath, patchFiles[0].name];
      patchName = patchFiles[0].name;
    }

    // (rating + audience + normTitle) 별로 파일 묶기
    const groups = new Map();
    for (const f of files) {
      const info = parsePromptFilename(f.name, defaultTitle, defaultAudience);
      if (!info) continue;
      const gKey = `${info.rating}|${info.audience}|${normTitle(info.title)}`;
      if (!groups.has(gKey)) {
        groups.set(gKey, {
          rating: info.rating,
          audience: info.audience,
          title: info.title,
          files: {},
          fileNames: {},
          commentFile: null,
          commentFileName: '',
        });
      }
      const g = groups.get(gKey);
      if (info.kind === 'commentset') {
        if (!g.commentFile) {
          g.commentFile = [...basePath, f.name];
          g.commentFileName = f.name;
        }
      } else if (!g.files[info.kind]) {
        g.files[info.kind] = [...basePath, f.name];
        g.fileNames[info.kind] = f.name;
      }
    }

    const out = [];
    for (const g of groups.values()) {
      if (patchPath) {
        g.files.patchnote = patchPath;
        g.fileNames.patchnote = patchName;
      }
      out.push(g);
    }
    return { entries: out, patchPath, patchName };
  }

  async function scanWorkDir(workHandle, workPath, monthDir, workDirName) {
    const { dirs } = await listEntries(workHandle);
    const stamps = dirs.filter((d) => STAMP_RE.test(d.name)).sort((a, b) => b.name.localeCompare(a.name));
    if (!stamps.length) return [];
    const latest = stamps[0];
    const latestPath = [...workPath, latest.name];
    const latestList = await listEntries(latest.handle);
    const maleDir = latestList.dirs.find((d) => d.name === '남성향');
    const defaultTitle = stripDatePrefix(workDirName);
    const rootAudience = maleDir ? 'female' : 'any';

    const rootRes = await collectVariantDir(latest.handle, latestPath, defaultTitle, rootAudience, null, null);
    const results = rootRes.entries.map((g) => ({
      ...g,
      monthDir,
      workDir: workDirName,
      latestDir: latest.name,
      subDir: '',
      pathLabel: `${monthDir ? monthDir + ' / ' : ''}${workDirName} / ${latest.name}`,
      key: `${g.rating}|${g.audience}|${normTitle(g.title)}|${latest.name}`,
    }));

    if (maleDir) {
      const malePath = [...latestPath, maleDir.name];
      const maleRes = await collectVariantDir(maleDir.handle, malePath, defaultTitle, 'male', rootRes.patchPath, rootRes.patchName);
      for (const g of maleRes.entries) {
        results.push({
          ...g,
          monthDir,
          workDir: workDirName,
          latestDir: latest.name,
          subDir: maleDir.name,
          pathLabel: `${monthDir ? monthDir + ' / ' : ''}${workDirName} / ${latest.name} / ${maleDir.name}`,
          key: `${g.rating}|${g.audience}|${normTitle(g.title)}|${latest.name}|male`,
        });
      }
    }
    return results;
  }

  async function scanDearest(rootHandle) {
    const { dirs } = await listEntries(rootHandle);
    const entries = [];
    const monthDirs = dirs.filter((d) => MONTH_RE.test(d.name)).sort((a, b) => b.name.localeCompare(a.name));

    if (monthDirs.length) {
      for (const md of monthDirs) {
        const sub = await listEntries(md.handle);
        for (const wd of sub.dirs) {
          const found = await scanWorkDir(wd.handle, [md.name, wd.name], md.name, wd.name);
          entries.push(...found);
        }
      }
    } else {
      // 사용자가 월 폴더(예: 2026_11)나 작품 폴더 하나를 직접 고른 경우도 지원
      const hasStamps = dirs.some((d) => STAMP_RE.test(d.name));
      if (hasStamps) {
        entries.push(...(await scanWorkDir(rootHandle, [], '', rootHandle.name)));
      } else {
        for (const wd of dirs) {
          const found = await scanWorkDir(wd.handle, [wd.name], rootHandle.name, wd.name);
          entries.push(...found);
        }
      }
    }

    // 같은 (rating + audience + normTitle)이 여러 월 폴더에 있으면 최신 latestDir 우선
    const dedup = new Map();
    for (const e of entries) {
      const id = `${e.rating}|${e.audience}|${normTitle(e.title)}`;
      const prev = dedup.get(id);
      if (!prev || e.latestDir.localeCompare(prev.latestDir) > 0) dedup.set(id, e);
    }

    const list = [...dedup.values()].sort((a, b) =>
      b.latestDir.localeCompare(a.latestDir) || a.title.localeCompare(b.title, 'ko') || a.rating.localeCompare(b.rating)
    );
    return {
      rootName: rootHandle.name || 'Dearest',
      scannedAt: Date.now(),
      entries: list,
    };
  }

  // ---------- 작품 매칭 ----------
  function inferAudienceFromCrackName(name) {
    const raw = stripSafetySuffix(name);
    const tag = raw.match(AUDIENCE_TAG_RE);
    if (tag) return tag[1] === '남' ? 'male' : 'female';
    if (/[?？]$/.test(raw) || /남성향/.test(raw)) return 'male';
    if (/[!！]$/.test(raw) || /여성향/.test(raw)) return 'female';
    return null;
  }

  // 정규화한 두 제목이 한쪽이 다른 쪽을 품을 때만(예: 파일 「털 비치는 캠퍼스」 ↔ 작품 「털 비치는 캠퍼스 라이프」)
  // 짧은 쪽 길이 비율을 점수로 준다. 글자가 바뀐 제목(털 날리는 ↔ 털 비치는)은 0점이라 다른 버전과 섞이지 않는다.
  const FUZZY_MIN_LEN = 4;
  const FUZZY_MIN_RATIO = 0.6;
  function containScore(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const [s, l] = a.length <= b.length ? [a, b] : [b, a];
    if (s.length < FUZZY_MIN_LEN || !l.includes(s)) return 0;
    const r = s.length / l.length;
    return r >= FUZZY_MIN_RATIO ? r : 0;
  }

  function pickByAudience(pool, name) {
    if (pool.length <= 1) return pool[0] || null;
    // 주인님은 나를 사람으로 안 봐！ vs ？ 처럼 정규화 이름이 같은 여성향/남성향 구분
    const aud = inferAudienceFromCrackName(name);
    if (aud) {
      const byAud = pool.filter((e) => e.audience === aud);
      if (byAud.length) return byAud[0];
    }
    return pool[0];
  }

  // otherNames: 같은 계정의 다른 작품 이름들(있으면). 비슷한 이름으로 찾을 때 그 작품 자기 폴더를 가로채지 않게 막는다.
  function matchStory(index, { name, isAdult }, { otherNames = null } = {}) {
    const entries = index?.entries || [];
    if (!entries.length || !name) return null;
    const rating = isAdult === true ? 'US' : isAdult === false ? 'S' : null;
    const targetNorm = normTitle(name);
    if (!targetNorm) return null;

    const byRating = rating ? entries.filter((e) => e.rating === rating) : entries;
    if (!byRating.length) return null; // S/US가 맞지 않으면 엉뚱한 버전 입력 방지!

    // 1) 이름이 정확히 같은 폴더
    const exact = byRating.filter((e) => normTitle(e.title) === targetNorm);
    if (exact.length) return pickByAudience(exact, name);
    if (rating && entries.some((e) => normTitle(e.title) === targetNorm)) return null; // 이름은 같은데 S/US만 없음

    // 2) 파일 이름이 작품 이름보다 짧거나 긴 경우(한쪽이 다른 쪽을 품음)
    const taken = new Set((otherNames || []).map(normTitle).filter((n) => n && n !== targetNorm));
    let best = 0;
    let pool = [];
    for (const e of byRating) {
      const n = normTitle(e.title);
      if (taken.has(n)) continue;
      const sc = containScore(n, targetNorm);
      if (!sc) continue;
      if (sc > best) { best = sc; pool = [e]; }
      else if (sc === best) pool.push(e);
    }
    if (!pool.length) return null;
    const aud = inferAudienceFromCrackName(name);
    if (aud && pool.some((e) => e.audience === aud)) pool = pool.filter((e) => e.audience === aud);
    // 서로 다른 제목이 똑같이 비슷하면 고르지 않는다
    if (new Set(pool.map((e) => normTitle(e.title))).size > 1) return null;
    return { ...pickByAudience(pool, name), fuzzy: true };
  }

  // ---------- 파일 내용 읽기 ----------
  async function readTextAtPath(rootHandle, parts) {
    let dir = rootHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: false });
    }
    const fh = await dir.getFileHandle(parts[parts.length - 1], { create: false });
    const file = await fh.getFile();
    return file.text();
  }

  async function readEntryFiles(rootHandle, entry, allowedKinds = ALL_KINDS) {
    const allow = new Set(allowedKinds || ALL_KINDS);
    const files = {};
    const fileSources = {};
    for (const kind of ALL_KINDS) {
      if (!allow.has(kind)) continue;
      const pathParts = entry?.files?.[kind];
      if (!pathParts || !pathParts.length) continue;
      files[kind] = await readTextAtPath(rootHandle, pathParts);
      fileSources[kind] = entry.fileNames?.[kind] || pathParts[pathParts.length - 1];
    }
    return { files, fileSources };
  }

  async function readCommentFile(rootHandle, entry) {
    const pathParts = entry?.commentFile;
    if (!pathParts || !pathParts.length) return null;
    const text = await readTextAtPath(rootHandle, pathParts);
    return { text, name: entry.commentFileName || pathParts[pathParts.length - 1] };
  }

  // ---------- 이벤트 썸네일 · 연출 미디어 (이미지/영상/사운드) 탐색 & 청크 읽기 ----------
  function guessMimeByExt(filename) {
    const ext = String(filename ?? '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '';
    const map = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      mp4: 'video/mp4',
      webm: 'video/webm',
      mov: 'video/quicktime',
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      m4a: 'audio/mp4',
    };
    return map[ext] || 'application/octet-stream';
  }

  async function getChildDirCI(parentHandle, candidateNames) {
    if (!parentHandle) return null;
    const { dirs } = await listEntries(parentHandle);
    for (const wanted of candidateNames) {
      const w = String(wanted).toLowerCase();
      const hit = dirs.find((d) => d.name.toLowerCase() === w);
      if (hit) return hit;
    }
    return null;
  }

  function resolveWorkRootParts(entry) {
    if (!entry) return [];
    const anyFile = Object.values(entry.files || {})[0] || entry.commentFile || null;
    if (Array.isArray(anyFile) && entry.latestDir) {
      const idx = anyFile.indexOf(entry.latestDir);
      if (idx >= 0) return anyFile.slice(0, idx);
    }
    return [entry.monthDir, entry.workDir].filter(Boolean);
  }

  async function collectMediaFilesInDir(dirHandle, pathParts, extRe) {
    if (!dirHandle) return [];
    const { files } = await listEntries(dirHandle);
    const out = [];
    for (const f of files) {
      if (!extRe.test(f.name)) continue;
      try {
        const file = await f.handle.getFile();
        out.push({
          name: f.name,
          size: file.size,
          type: file.type || guessMimeByExt(f.name),
          pathParts: [...pathParts, f.name],
        });
      } catch (_) {}
    }
    out.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
    return out;
  }

  async function listEventMedia(rootHandle, entry) {
    const empty = { foundDir: false, baseLabel: '', thumbnails: [], media: [] };
    if (!rootHandle || !entry) return empty;

    const workParts = resolveWorkRootParts(entry);
    let workDir = rootHandle;
    try {
      for (const part of workParts) {
        workDir = await workDir.getDirectoryHandle(part, { create: false });
      }
    } catch (_) {
      return empty;
    }

    const imgDir = await getChildDirCI(workDir, ['이미지', 'images', 'image']);
    if (!imgDir) return empty;
    const evDir = await getChildDirCI(imgDir.handle, ['이벤트', 'events', 'event']);
    if (!evDir) return empty;

    const evParts = [...workParts, imgDir.name, evDir.name];
    const ratingCandidates = entry.rating === 'US'
      ? ['us', '언세이프티', 'unsafe', 'unsafety']
      : ['s', '세이프티', 'safety', 'safe'];
    const thumbNames = ['thumbnail', 'thumbnails', 'thumb', '썸네일'];
    const mediaNames = ['media', 'medias', '연출', 'scene'];
    const thumbExt = /\.(png|jpe?g|webp)$/i;
    const mediaExt = /\.(png|jpe?g|webp|gif|mp4|webm|mov|mp3|wav|m4a)$/i;

    // 1순위: 이미지/이벤트/(남성향/){S|US}/{thumbnail|media}
    let scopeHandle = evDir.handle;
    let scopeParts = evParts;
    if (entry.subDir === '남성향') {
      const maleEv = await getChildDirCI(evDir.handle, ['남성향', 'male']);
      if (maleEv) {
        scopeHandle = maleEv.handle;
        scopeParts = [...evParts, maleEv.name];
      }
    }

    let ratingDir = await getChildDirCI(scopeHandle, ratingCandidates);
    if (!ratingDir && scopeHandle !== evDir.handle) {
      scopeHandle = evDir.handle;
      scopeParts = evParts;
      ratingDir = await getChildDirCI(scopeHandle, ratingCandidates);
    }

    if (ratingDir) {
      const rParts = [...scopeParts, ratingDir.name];
      const tDir = await getChildDirCI(ratingDir.handle, thumbNames);
      const mDir = await getChildDirCI(ratingDir.handle, mediaNames);
      const thumbnails = tDir ? await collectMediaFilesInDir(tDir.handle, [...rParts, tDir.name], thumbExt) : [];
      const media = mDir ? await collectMediaFilesInDir(mDir.handle, [...rParts, mDir.name], mediaExt) : [];
      return {
        foundDir: Boolean(tDir || mDir),
        baseLabel: rParts.join(' / '),
        thumbnails,
        media,
      };
    }

    // 2순위 폴백: 이미지/이벤트/{thumbnail|media}/{S|US}
    const tOuter = await getChildDirCI(scopeHandle, thumbNames);
    const mOuter = await getChildDirCI(scopeHandle, mediaNames);
    const tRated = tOuter ? await getChildDirCI(tOuter.handle, ratingCandidates) : null;
    const mRated = mOuter ? await getChildDirCI(mOuter.handle, ratingCandidates) : null;
    if (tRated || mRated) {
      const thumbnails = tRated
        ? await collectMediaFilesInDir(tRated.handle, [...scopeParts, tOuter.name, tRated.name], thumbExt)
        : [];
      const media = mRated
        ? await collectMediaFilesInDir(mRated.handle, [...scopeParts, mOuter.name, mRated.name], mediaExt)
        : [];
      return {
        foundDir: true,
        baseLabel: [...scopeParts, `(${entry.rating})`].join(' / '),
        thumbnails,
        media,
      };
    }

    return empty;
  }

  function uint8ToBase64(bytes) {
    const CHUNK = 0x8000;
    const chunks = [];
    for (let i = 0; i < bytes.length; i += CHUNK) {
      chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
    }
    return btoa(chunks.join(''));
  }

  async function readBinaryChunkAtPath(rootHandle, parts, offset = 0, length = 3 * 1024 * 1024) {
    if (!rootHandle || !Array.isArray(parts) || !parts.length) {
      return { ok: false, error: '유효하지 않은 파일 경로예요.' };
    }
    let dir = rootHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: false });
    }
    const fh = await dir.getFileHandle(parts[parts.length - 1], { create: false });
    const file = await fh.getFile();
    const start = Math.max(0, Number(offset) || 0);
    const end = Math.min(file.size, start + Math.max(65536, Number(length) || 3 * 1024 * 1024));
    const buf = await file.slice(start, end).arrayBuffer();
    const base64 = uint8ToBase64(new Uint8Array(buf));
    return {
      ok: true,
      base64,
      offset: start,
      byteLength: buf.byteLength,
      totalSize: file.size,
      mime: file.type || guessMimeByExt(file.name),
      name: file.name,
    };
  }

  root.ToolboxDearest = {
    ALL_KINDS,
    CACHE_KEY,
    getRootHandle,
    setRootHandle,
    clearRootHandle,
    queryReadPermission,
    stripSafetySuffix,
    stripAudienceTag,
    normTitle,
    detectPromptKind,
    parsePromptFilename,
    scanDearest,
    matchStory,
    readEntryFiles,
    readCommentFile,
    listEventMedia,
    readBinaryChunkAtPath,
  };
})(typeof self !== 'undefined' ? self : this);
