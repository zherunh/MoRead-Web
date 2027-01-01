/* =========================================================================
   墨悦 · 书源引擎核心（兼容「开源阅读 / Legado」3.x 书源 JSON）
   支持：默认 CSS 规则（class./id./tag. 前缀、@text/@html/@href 等提取、
   :eq/:gt/:lt/:contains 后处理、|| 回退、&& 拼接）、JSONPath（$.…）、
   GET/POST 搜索、目录分页、正文分页与替换净化。
   不支持：@js: / <js> / XPath 规则（导入时保留，搜索时跳过并提示）。
   UMD：浏览器挂 window.MRBookSource；Node 可 require 用于测试。
   ========================================================================= */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.MRBookSource = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------------- 工具 ---------------- */
  function absUrl(rel, base) {
    if (!rel) return "";
    rel = String(rel).trim();
    if (/^https?:\/\//i.test(rel)) return rel;
    if (/^\/\//.test(rel)) return "https:" + rel;
    try { return new URL(rel, base).href; } catch (e) { return rel; }
  }
  function hostOf(url) {
    try { return new URL(url).host; } catch (e) { return ""; }
  }
  function stripTags(html) {
    return String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
      .replace(/<ins[\s\S]*?<\/ins>/gi, "")
      .replace(/<!--[\s\S]*?-->/g, "");
  }
  function textOfNode(el) {
    if (!el) return "";
    return (el.textContent || "").replace(/\s+\n/g, "\n").trim();
  }
  function htmlToParas(text) {
    const lines = String(text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
    return lines.map((l) => "<p>" + escHtml(l) + "</p>").join("");
  }
  function escHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  /* ---------------- 书源解析 ---------------- */
  function hasJsRule(src) {
    const blob = JSON.stringify(src || {});
    return /@js:|<js>|\{\{[\s\S]*?\}\}/.test(blob.replace(/\{\{key\}\}|\{\{searchKey\}\}/g, ""));
  }
  function parseSources(input) {
    let data = typeof input === "string" ? JSON.parse(input) : input;
    if (!Array.isArray(data)) data = [data];
    const out = [];
    for (const raw of data) {
      if (!raw || typeof raw !== "object") continue;
      const url = String(raw.bookSourceUrl || "").trim();
      if (!url || !/^https?:\/\//i.test(url)) continue;
      out.push({
        bookSourceUrl: url,
        bookSourceName: String(raw.bookSourceName || hostOf(url) || "未命名书源"),
        bookSourceGroup: String(raw.bookSourceGroup || ""),
        bookSourceType: raw.bookSourceType || 0,
        enabled: raw.enabled !== false,
        enabledExplore: raw.enabledExplore !== false,
        header: raw.header || "",
        searchUrl: raw.searchUrl || "",
        ruleSearch: raw.ruleSearch || {},
        ruleBookInfo: raw.ruleBookInfo || {},
        ruleToc: raw.ruleToc || {},
        ruleContent: raw.ruleContent || {},
        customOrder: raw.customOrder || 0,
        weight: raw.weight || 0,
      });
    }
    return out;
  }

  /* ---------------- 规则求值 ---------------- */
  function isJsonRule(rule) { return /^\s*\$[.[\]]/.test(String(rule || "")); }
  function isXPath(rule) { return /^\s*\/\//.test(String(rule || "")) || /^\s*@xpath:/i.test(String(rule || "")); }
  function isJs(rule) { return /@js:|<js>/.test(String(rule || "")); }

  /* JSONPath 轻量实现：$.a.b[0].c[*].d */
  function jsonPath(data, path) {
    let cur = [data];
    const tokens = String(path).replace(/^\s*\$\.?/, "").match(/[^.[\]]+|\[\d+\]|\[\*\]/g) || [];
    for (const t of tokens) {
      const next = [];
      if (t === "[*]") {
        cur.forEach((c) => { if (Array.isArray(c)) next.push(...c); else if (c && typeof c === "object") next.push(...Object.values(c)); });
      } else if (/^\[\d+\]$/.test(t)) {
        const i = Number(t.slice(1, -1));
        cur.forEach((c) => { if (Array.isArray(c) && c[i] != null) next.push(c[i]); });
      } else {
        cur.forEach((c) => { if (c && typeof c === "object" && c[t] != null) next.push(c[t]); });
      }
      cur = next;
      if (!cur.length) break;
    }
    return cur;
  }

  /* Legado 默认 CSS 选择器 → 标准 CSS + 后处理 */
  function compileCss(sel) {
    sel = String(sel || "").trim().replace(/^@css:/i, "");
    const posts = [];
    // 提取 :eq / :gt / :lt / :contains / :not-contains 等 jsoup 风格伪类
    sel = sel.replace(/:(eq|gt|lt|contains|containsOwn)\(([^)]*)\)/g, (m, op, arg) => {
      posts.push({ op, arg: arg.replace(/^['"]|['"]$/g, "") });
      return "";
    });
    // class.x / id.x / tag.x / text.x 前缀（可链式）
    sel = sel.replace(/\b(class|id|tag|text)\.([A-Za-z0-9_-]+)/g, (m, kind, name) => {
      if (kind === "class") return "." + name;
      if (kind === "id") return "#" + name;
      if (kind === "tag") return name;
      posts.push({ op: "contains", arg: name });
      return "*";
    });
    sel = sel.replace(/\s+/g, " ").trim();
    if (!sel) sel = "*";
    return { sel, posts };
  }
  function applyPosts(list, posts) {
    let arr = Array.from(list);
    for (const p of posts) {
      if (p.op === "eq") arr = arr[Number(p.arg)] ? [arr[Number(p.arg)]] : [];
      else if (p.op === "gt") arr = arr.slice(Number(p.arg) + 1);
      else if (p.op === "lt") arr = arr.slice(0, Number(p.arg));
      else if (p.op === "contains" || p.op === "containsOwn") arr = arr.filter((el) => textOfNode(el).includes(p.arg));
    }
    return arr;
  }
  function selectNodes(ctx, rule) {
    // ctx: {doc, json, base}
    if (isJsonRule(rule)) {
      if (ctx.json == null) return [];
      return jsonPath(ctx.json, rule);
    }
    if (!ctx.doc) return [];
    const { sel, posts } = compileCss(rule);
    let nodes = [];
    try { nodes = Array.from(ctx.doc.querySelectorAll(sel)); } catch (e) { nodes = []; }
    return applyPosts(nodes, posts);
  }
  function extract(el, how, base) {
    if (el == null) return "";
    if (typeof el !== "object") return String(el);
    how = String(how || "text").trim();
    if (how === "text" || how === "textNodes") return textOfNode(el);
    if (how === "html") return stripTags(el.innerHTML || "");
    if (how === "outerHtml" || how === "outerhtml") return stripTags(el.outerHTML || "");
    if (how === "href" || how === "src") return absUrl(el.getAttribute(how) || "", base);
    if (how === "content" || how === "alt" || how === "title" || how === "value" || how === "data-src" || how === "data-original") {
      const v = el.getAttribute(how) || "";
      return how === "src" || /url|cover|img/i.test(how) ? absUrl(v, base) : v;
    }
    if (how === "all") return textOfNode(el);
    const attr = el.getAttribute(how);
    if (attr != null) return attr;
    return textOfNode(el);
  }
  /* 单条规则（无 || && %%）求值 → 字符串 */
  function evalSingle(ctx, rule) {
    rule = String(rule || "").trim();
    if (!rule) return "";
    if (isJs(rule) || isXPath(rule)) throw new Error("暂不支持 JS / XPath 规则");
    if (isJsonRule(rule)) {
      const vals = jsonPath(ctx.json, rule);
      return vals.map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).join("\n");
    }
    // selector@extract（extract 可含 @ 属性链，取最后一段）
    const at = rule.lastIndexOf("@");
    let selPart = rule, how = "text";
    if (at > 0) { selPart = rule.slice(0, at); how = rule.slice(at + 1); }
    else if (at === 0) { selPart = "*"; how = rule.slice(1); }
    const nodes = selectNodes(ctx, selPart);
    if (!nodes.length) return "";
    return extract(nodes[0], how, ctx.base);
  }
  /* 完整规则：|| 回退、&& 拼接、%% 交替 */
  function evalRule(ctx, rule) {
    rule = String(rule || "").trim();
    if (!rule) return "";
    if (rule.includes("%%")) {
      const parts = rule.split("%%");
      for (const p of parts) { const v = evalRule(ctx, p); if (v) return v; }
      return "";
    }
    if (rule.includes("||")) {
      const parts = rule.split("||");
      for (const p of parts) { const v = evalRule(ctx, p); if (v) return v; }
      return "";
    }
    if (rule.includes("&&")) {
      return rule.split("&&").map((p) => evalRule(ctx, p)).filter(Boolean).join("\n");
    }
    return evalSingle(ctx, rule);
  }
  function evalList(ctx, rule) {
    rule = String(rule || "").trim();
    if (!rule) return [];
    if (isJsonRule(rule)) return jsonPath(ctx.json, rule);
    if (isJs(rule) || isXPath(rule)) throw new Error("暂不支持 JS / XPath 规则");
    const at = rule.lastIndexOf("@");
    const selPart = at > 0 ? rule.slice(0, at) : rule;
    return selectNodes(ctx, selPart);
  }

  /* ---------------- 页面上下文 ---------------- */
  function makeCtx(body, url, contentType) {
    const ctx = { base: url, doc: null, json: null };
    const text = String(body || "");
    const trimmed = text.replace(/^\uFEFF/, "").trim();
    if ((contentType && /json/i.test(contentType)) || /^[\[{]/.test(trimmed)) {
      try { ctx.json = JSON.parse(trimmed); } catch (e) {}
    }
    if (ctx.json == null && typeof DOMParser !== "undefined") {
      try {
        const doc = new DOMParser().parseFromString(text, "text/html");
        const baseEl = doc.createElement("base");
        baseEl.href = url;
        doc.head.appendChild(baseEl);
        ctx.doc = doc;
      } catch (e) {}
    }
    return ctx;
  }
  function headersOf(src) {
    const h = { "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36" };
    if (src.header) {
      try {
        const j = JSON.parse(src.header);
        Object.assign(h, j);
      } catch (e) {}
    }
    return h;
  }

  /* ---------------- 搜索 ---------------- */
  function buildSearchReq(src, key) {
    let raw = String(src.searchUrl || "").trim();
    if (!raw) {
      // 无 searchUrl：尝试首页 GET（部分书源靠 exploreUrl，此处退化为空）
      return null;
    }
    let opts = {};
    const oi = raw.indexOf(";{");
    if (oi >= 0) {
      try { opts = JSON.parse(raw.slice(oi + 1)); } catch (e) {}
      raw = raw.slice(0, oi);
    }
    const enc = encodeURIComponent(key);
    raw = raw.replace(/\{\{\s*key\s*\}\}/g, enc).replace(/\{\{\s*searchKey\s*\}\}/g, enc);
    const method = String(opts.method || "GET").toUpperCase();
    let url = raw, body = null;
    const headers = headersOf(src);
    if (method === "POST") {
      body = String(opts.body || "").replace(/\{\{\s*key\s*\}\}/g, key).replace(/\{\{\s*searchKey\s*\}\}/g, key);
      if (opts.charset) headers["Content-Type"] = "application/x-www-form-urlencoded";
      else if (!headers["Content-Type"]) headers["Content-Type"] = opts.body && /^[\[{]/.test(String(opts.body).trim()) ? "application/json" : "application/x-www-form-urlencoded";
    } else {
      url = raw.replace(/\bsearchKey\b/g, enc).replace(/\bkey\b(?==)/g, enc);
    }
    if (!/^https?:\/\//i.test(url)) url = absUrl(url, src.bookSourceUrl);
    return { url, method, headers, body };
  }
  async function search(src, key, http) {
    if (!src.enabled) return [];
    if (hasJsRule({ ruleSearch: src.ruleSearch, searchUrl: src.searchUrl })) throw new Error("该书源含 JS 规则，暂不支持");
    const req = buildSearchReq(src, key);
    if (!req) throw new Error("书源未配置搜索地址");
    const res = await http(req.url, { method: req.method, headers: req.headers, body: req.body, timeout: 15000 });
    if (!res || !res.ok) throw new Error("HTTP " + (res && res.status));
    const ctx = makeCtx(res.body, req.url, res.contentType);
    const rs = src.ruleSearch || {};
    const list = evalList(ctx, rs.list || rs.bookList || "");
    const out = [];
    for (const el of list.slice(0, 30)) {
      const c = { base: req.url, doc: ctx.doc, json: ctx.json, node: el };
      const nodeCtx = { base: req.url, doc: null, json: null };
      // 以当前元素为根构造子文档
      if (el && typeof el === "object" && el.outerHTML != null && typeof DOMParser !== "undefined") {
        nodeCtx.doc = new DOMParser().parseFromString("<body>" + el.outerHTML + "</body>", "text/html");
      } else if (el && typeof el === "object") {
        nodeCtx.json = el;
      }
      const get = (r) => {
        if (!r) return "";
        if (isJsonRule(r) && nodeCtx.json != null) return evalRule(nodeCtx, r);
        if (nodeCtx.doc) return evalRule(nodeCtx, r);
        return evalRule(c, r);
      };
      const name = get(rs.bookName || rs.name || "");
      if (!name) continue;
      out.push({
        name,
        author: get(rs.author || ""),
        url: absUrl(get(rs.bookUrl || rs.url || ""), req.url),
        cover: absUrl(get(rs.coverUrl || ""), req.url),
        intro: get(rs.intro || ""),
        kind: get(rs.kind || ""),
        wordCount: get(rs.wordCount || ""),
        lastChapter: get(rs.lastChapter || ""),
        sourceName: src.bookSourceName,
        sourceUrl: src.bookSourceUrl,
      });
    }
    return out;
  }

  /* ---------------- 书籍详情 ---------------- */
  async function bookInfo(src, bookUrl, http) {
    const res = await http(bookUrl, { headers: headersOf(src), timeout: 15000 });
    if (!res || !res.ok) throw new Error("HTTP " + (res && res.status));
    const ctx = makeCtx(res.body, bookUrl, res.contentType);
    const ri = src.ruleBookInfo || {};
    const get = (r) => evalRule(ctx, r || "");
    return {
      name: get(ri.name || ri.bookName || ""),
      author: get(ri.author || ""),
      intro: get(ri.intro || ""),
      cover: absUrl(get(ri.coverUrl || ""), bookUrl),
      tocUrl: absUrl(get(ri.tocUrl || ""), bookUrl) || bookUrl,
      lastChapter: get(ri.lastChapter || ""),
      wordCount: get(ri.wordCount || ""),
    };
  }

  /* ---------------- 目录 ---------------- */
  async function toc(src, tocUrl, http, maxPages) {
    const rt = src.ruleToc || {};
    if (!rt.chapterList) throw new Error("书源缺少目录规则");
    const chapters = [];
    let url = tocUrl, pages = 0;
    const limit = maxPages || 40;
    while (url && pages < limit) {
      const res = await http(url, { headers: headersOf(src), timeout: 15000 });
      if (!res || !res.ok) break;
      const ctx = makeCtx(res.body, url, res.contentType);
      const list = evalList(ctx, rt.chapterList);
      for (const el of list) {
        let nodeCtx = { base: url, doc: null, json: null };
        if (el && typeof el === "object" && el.outerHTML != null && typeof DOMParser !== "undefined") {
          nodeCtx.doc = new DOMParser().parseFromString("<body>" + el.outerHTML + "</body>", "text/html");
        } else if (el && typeof el === "object") nodeCtx.json = el;
        else continue;
        const title = evalRule(nodeCtx, rt.chapterName || "");
        const curl = absUrl(evalRule(nodeCtx, rt.chapterUrl || ""), url);
        if (!title || !curl) continue;
        chapters.push({ title, url: curl, isVolume: !!evalRule(nodeCtx, rt.isVolume || "") });
      }
      pages++;
      const next = evalRule(ctx, rt.nextTocUrl || "");
      url = next ? absUrl(next, url) : "";
      if (url && chapters.length && url === tocUrl) break;
    }
    // 去掉卷标记（可选保留）
    return chapters.filter((c) => !c.isVolume || c.url);
  }

  /* ---------------- 正文 ---------------- */
  function applyReplace(html, rule) {
    if (!rule) return html;
    // 格式：##正则##替换  或  ##正则（删除）；多条用换行分隔
    const lines = String(rule).split(/\n/);
    for (const line of lines) {
      const m = line.match(/^##([\s\S]*?)(?:##([\s\S]*))?$/);
      if (!m || !m[1]) continue;
      try {
        const re = new RegExp(m[1], "g");
        html = html.replace(re, m[2] || "");
      } catch (e) {}
    }
    return html;
  }
  async function content(src, chapterUrl, http, maxPages) {
    const rc = src.ruleContent || {};
    if (!rc.content) throw new Error("书源缺少正文规则");
    let url = chapterUrl, pages = 0, parts = [];
    const limit = maxPages || 12;
    while (url && pages < limit) {
      const res = await http(url, { headers: headersOf(src), timeout: 15000 });
      if (!res || !res.ok) throw new Error("HTTP " + (res && res.status));
      const ctx = makeCtx(res.body, url, res.contentType);
      let html = evalRule(ctx, rc.content);
      if (!html) {
        // 回退：整页文本
        html = ctx.doc ? textOfNode(ctx.doc.body) : String(res.body || "");
      }
      html = applyReplace(stripTags(html), rc.replaceRegex || "");
      if (/<(p|br|div|h\d)\b/i.test(html)) parts.push(html);
      else parts.push(htmlToParas(html));
      pages++;
      const next = evalRule(ctx, rc.nextContentUrl || "");
      const nurl = next ? absUrl(next, url) : "";
      url = nurl && nurl !== url ? nurl : "";
    }
    let html = parts.join("\n");
    if (!/<p\b/i.test(html)) html = htmlToParas(html.replace(/<[^>]+>/g, "\n"));
    return html;
  }

  return {
    parseSources, hasJsRule, search, bookInfo, toc, content,
    absUrl, hostOf, escHtml, stripTags,
    _internal: { evalRule, evalList, makeCtx, compileCss, jsonPath },
  };
});