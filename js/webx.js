window.MR = window.MR || {};

/* v1.17-1227 Web 端新增：
   1) 用 Cookie 保存阅读进度等用户数据（解决部分浏览器/清理站点数据后 Cookie 保存失效、进度丢失）
   2) 「保存离线网页」：拉取当前入口页的全部静态资源（HTML/CSS/JS/字体/图标），
      然后由用户使用浏览器自带的「网页另存为 / 保存网页」完成离线保存 */
MR.webx = (function () {
  const COOKIE = "moread_prog";
  let installed = false;

  /* ---------------- Cookie 进度 ---------------- */
  function setCookie(name, val, days) {
    try {
      const d = new Date(Date.now() + (days || 365) * 86400000).toUTCString();
      document.cookie = name + "=" + encodeURIComponent(val) + "; expires=" + d + "; path=/; SameSite=Lax";
    } catch (e) {}
  }
  function getCookie(name) {
    try {
      const m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
      return m ? decodeURIComponent(m[1]) : "";
    } catch (e) { return ""; }
  }
  function packProgress() {
    try {
      const lib = (MR.store && MR.store.state && MR.store.state.library) || [];
      const arr = lib.filter((b) => b && b.progress && b.progress.updatedAt)
        .sort((a, b) => (b.progress.updatedAt || 0) - (a.progress.updatedAt || 0))
        .slice(0, 24)
        .map((b) => [b.id, b.progress.chapterIndex || 0, b.progress.page || 0, b.progress.percent || 0, b.progress.scroll || 0, b.progress.side || "", b.progress.updatedAt || 0]);
      // 控制在 Cookie 4KB 以内，放不下时逐步删减旧记录
      let s = JSON.stringify(arr);
      while (s.length > 3600 && arr.length > 1) { arr.pop(); s = JSON.stringify(arr); }
      setCookie(COOKIE, s, 365);
      // 另存最近阅读信息，供书架"继续阅读"恢复
      const lastRead = getLastRead();
      setCookie(COOKIE + "_info", JSON.stringify(lastRead).slice(0, 1500), 365);
    } catch (e) {}
  }
  function getLastRead() {
    const lib = (MR.store && MR.store.state && MR.store.state.library) || [];
    const c = lib.filter((b) => b && b.lastReadAt).sort((a, b) => b.lastReadAt - a.lastReadAt)[0];
    if (!c) return null;
    return { id: c.id, title: c.title || "", author: c.author || "", format: c.format || "", at: c.lastReadAt || 0 };
  }
  function unpackProgress() {
    try {
      const raw = getCookie(COOKIE);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr) || !MR.store || !MR.store.state) return;
      const lib = MR.store.state.library || [];
      let dirty = false;
      arr.forEach((r) => {
        if (!Array.isArray(r) || !r[0]) return;
        const b = lib.find((x) => x && x.id === r[0]);
        if (!b) return;
        const cur = b.progress || {};
        if ((Number(r[6]) || 0) > (Number(cur.updatedAt) || 0)) {
          const p = Object.assign({}, cur, { chapterIndex: r[1] || 0, page: r[2] || 0, percent: Number(r[3]) || 0, scroll: r[4] || 0, updatedAt: r[6] || 0 });
          if (r[5]) p.side = r[5];
          b.progress = p;
          dirty = true;
          try { MR.store.persistBook(b); } catch (e) {}
        }
      });
      // 恢复"继续阅读"所需的最近阅读时间（若 IndexedDB 丢失书架记录则仅提示，不强行伪造书籍）
      const infoRaw = getCookie(COOKIE + "_info");
      if (infoRaw) {
        const info = JSON.parse(infoRaw);
        const b = info && lib.find((x) => x && x.id === info.id);
        if (b && !b.lastReadAt && info.at) { b.lastReadAt = info.at; dirty = true; try { MR.store.persistBook(b); } catch (e) {} }
      }
      return dirty;
    } catch (e) {}
  }

  function install() {
    if (installed) return;
    installed = true;
    unpackProgress();
    setInterval(packProgress, 8000);
    document.addEventListener("visibilitychange", () => { if (document.hidden) packProgress(); });
    window.addEventListener("pagehide", packProgress);
    window.addEventListener("beforeunload", packProgress);
    try { if (MR.reader && MR.reader.onProgress) {} } catch (e) {}
    setInterval(() => { try { if (MR.store && MR.store.state && MR.store.state.library) packProgress(); } catch (e) {} }, 4000);
  }

  /* ---------------- 保存离线网页：仅预加载全部静态资源，保存交给浏览器自带功能 ---------------- */
  function sameOriginUrl(raw, base) {
    const s = String(raw || "").trim();
    if (!s || /^(?:data:|blob:|javascript:|mailto:|tel:|#)/i.test(s)) return null;
    try {
      const u = new URL(s, base || location.href);
      if (u.origin !== location.origin) return null;
      u.hash = "";
      return u.href;
    } catch (e) { return null; }
  }
  function cssRefs(cssText, baseUrl) {
    const out = [];
    const urlRe = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
    let m;
    while ((m = urlRe.exec(cssText))) {
      const u = sameOriginUrl(m[2], baseUrl);
      if (u) out.push(u);
    }
    const impRe = /@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1\s*\)?/gi;
    while ((m = impRe.exec(cssText))) {
      const u = sameOriginUrl(m[2], baseUrl);
      if (u) out.push(u);
    }
    return out;
  }
  function collectHtmlAssets(html, pageUrl, urls, cssUrls) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("link[href]").forEach((el) => {
      const rel = (el.getAttribute("rel") || "").toLowerCase();
      if (rel.includes("preconnect") || rel.includes("dns-prefetch")) return;
      const u = sameOriginUrl(el.getAttribute("href"), pageUrl);
      if (!u) return;
      urls.add(u);
      if (rel.includes("stylesheet") || /\.css(?:[?#]|$)/i.test(u)) cssUrls.add(u);
    });
    doc.querySelectorAll("script[src],img[src],source[src],video[src],video[poster],audio[src],track[src]").forEach((el) => {
      const raw = el.getAttribute("src") || el.getAttribute("poster");
      const u = sameOriginUrl(raw, pageUrl);
      if (u) urls.add(u);
    });
    // 部分页面通过内联 style 或 style 属性引用图片
    const inlineCss = Array.from(doc.querySelectorAll("style")).map((s) => s.textContent || "").join("\n");
    doc.querySelectorAll("[style]").forEach((el) => { inlineCss += "\n" + (el.getAttribute("style") || ""); });
    cssRefs(inlineCss, pageUrl).forEach((u) => urls.add(u));
  }
  async function fetchBytes(url) {
    const res = await fetch(url, { cache: "force-cache", credentials: "same-origin" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const buf = await res.arrayBuffer();
    return buf;
  }
  async function saveOffline() {
    const entry = location.pathname.split("/").pop() || "index.html";
    const pageUrl = new URL(location.pathname, location.origin).href;
    const urls = new Set([pageUrl]);
    const cssUrls = new Set();
    const sizes = new Map();
    const done = new Set();

    // 1) 入口页本身
    let html = "";
    try {
      const buf = await fetchBytes(pageUrl);
      sizes.set(pageUrl, buf.byteLength); done.add(pageUrl);
      html = new TextDecoder("utf-8").decode(buf);
    } catch (e) {
      // 读不到入口 HTML 时仍继续用当前已加载的 DOM 资源清单
    }
    if (html) collectHtmlAssets(html, pageUrl, urls, cssUrls);

    // 2) 当前 DOM 与性能条目里已经出现过的资源，补齐页面动态引用
    document.querySelectorAll("link[href]").forEach((el) => {
      const rel = (el.getAttribute("rel") || "").toLowerCase();
      if (rel.includes("preconnect") || rel.includes("dns-prefetch")) return;
      const u = sameOriginUrl(el.getAttribute("href"));
      if (!u) return;
      urls.add(u);
      if (rel.includes("stylesheet") || /\.css(?:[?#]|$)/i.test(u)) cssUrls.add(u);
    });
    document.querySelectorAll("script[src],img[src],source[src],video[src],video[poster],audio[src]").forEach((el) => {
      const u = sameOriginUrl(el.getAttribute("src") || el.getAttribute("poster"));
      if (u) urls.add(u);
    });
    try {
      performance.getEntriesByType("resource").forEach((r) => {
        const u = sameOriginUrl(r.name);
        if (u) urls.add(u);
      });
    } catch (e) {}

    // 3) 逐层解析 CSS，收集 @font-face / background-image 等引用的字体与图片
    cssUrls.add(sameOriginUrl("./css/app.css"));
    cssUrls.add(sameOriginUrl("./css/desktop.css"));
    cssUrls.add(sameOriginUrl("./css/web.css"));
    cssUrls.delete(null);
    let guard = 0;
    while (cssUrls.size && guard++ < 40) {
      const u = cssUrls.values().next().value;
      cssUrls.delete(u);
      urls.add(u);
      if (done.has(u)) continue;
      try {
        const buf = await fetchBytes(u);
        sizes.set(u, buf.byteLength); done.add(u);
        const css = new TextDecoder("utf-8").decode(buf);
        cssRefs(css, u).forEach((ref) => {
          urls.add(ref);
          if (/\.css(?:[?#]|$)/i.test(ref)) cssUrls.add(ref);
        });
      } catch (e) { /* 单文件失败不阻塞其他资源 */ }
    }

    // 4) 拉取剩余静态资源（并发 5，避免移动端连接被打满）
    const rest = Array.from(urls).filter((u) => !done.has(u));
    let failed = 0, cursor = 0;
    async function worker() {
      while (cursor < rest.length) {
        const u = rest[cursor++];
        try {
          const buf = await fetchBytes(u);
          sizes.set(u, buf.byteLength); done.add(u);
        } catch (e) { failed++; }
      }
    }
    await Promise.all(Array.from({ length: Math.min(5, Math.max(1, rest.length)) }, worker));

    let bytes = 0;
    sizes.forEach((n) => { bytes += n; });
    return { files: done.size, bytes, failed, total: urls.size };
  }

  return { install, packProgress, unpackProgress, saveOffline };
})();