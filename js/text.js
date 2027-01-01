window.MR = window.MR || {};

/* 文本工具：编码识别、HTML 清理与纯文本化、TXT 章节切分、Markdown / HTML 渲染 */
MR.text = (function () {
  const U = MR.util;
  const esc = U.esc;

  /* ---------------- 编码识别 ---------------- */
  function decodeBuffer(u8) {
    u8 = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
    if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) {
      return new TextDecoder("utf-8").decode(u8.subarray(3));
    }
    if (u8.length >= 2 && u8[0] === 0xFF && u8[1] === 0xFE) {
      return new TextDecoder("utf-16le").decode(u8.subarray(2));
    }
    if (u8.length >= 2 && u8[0] === 0xFE && u8[1] === 0xFF) {
      return new TextDecoder("utf-16be").decode(u8.subarray(2));
    }
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(u8);
    } catch (e) {}
    try {
      return new TextDecoder("gb18030").decode(u8);
    } catch (e) {}
    try {
      return new TextDecoder("big5").decode(u8);
    } catch (e) {}
    return new TextDecoder("utf-8").decode(u8);
  }

  function decodeEntities(str) {
    if (!str || str.indexOf("&") < 0) return str || "";
    const ta = document.createElement("textarea");
    ta.innerHTML = str;
    return ta.value;
  }

  /* ---------------- HTML 清理 ---------------- */
  const BLOCK_TAGS = { P: 1, DIV: 1, BR: 1, LI: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, TR: 1, BLOCKQUOTE: 1, SECTION: 1, ARTICLE: 1, PRE: 1, HR: 1 };

  function stripHtml(html) {
    if (!html) return "";
    let s = String(html);
    s = s.replace(/<(script|style|svg|head)[^>]*>[\s\S]*?<\/\1>/gi, "");
    s = s.replace(/<br\s*\/?>/gi, "\n");
    s = s.replace(/<\/(p|div|li|h[1-6]|tr|blockquote|section|article|pre)>/gi, "\n");
    s = s.replace(/<[^>]+>/g, "");
    return decodeEntities(s).replace(/[ \t\u00a0]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  }

  function sanitizeInto(doc, root, opts) {
    opts = opts || {};
    const REMOVE = "script,style,link,meta,iframe,object,embed,form,input,button,select,textarea,noscript,svg,canvas,video,audio,source";
    root.querySelectorAll(REMOVE).forEach((n) => n.remove());
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, null);
    const els = [];
    let n;
    while ((n = walker.nextNode())) els.push(n);
    els.forEach((el) => {
      const tag = el.tagName.toLowerCase();
      Array.from(el.attributes).forEach((a) => {
        const name = a.name.toLowerCase();
        if (name.startsWith("on") || name === "style" && opts.dropStyle || name === "id" || name === "class" && opts.dropClass || name === "contenteditable") {
          el.removeAttribute(a.name);
        }
      });
      if (tag === "a") {
        const href = el.getAttribute("href") || "";
        if (/^\s*javascript:/i.test(href)) el.removeAttribute("href");
        el.removeAttribute("target");
      }
      if (tag === "img") {
        const src = el.getAttribute("src") || "";
        if (opts.imageResolver) {
          const resolved = opts.imageResolver(src, el);
          if (resolved) el.setAttribute("src", resolved);
          else el.removeAttribute("src");
        } else if (/^\s*(javascript:|data:text\/html)/i.test(src)) {
          el.removeAttribute("src");
        }
        el.setAttribute("loading", "lazy");
        el.removeAttribute("width"); el.removeAttribute("height");
      }
    });
  }

  function sanitizeHtml(html) {
    const doc = new DOMParser().parseFromString("<div id='root'>" + String(html || "") + "</div>", "text/html");
    const root = doc.getElementById("root");
    if (!root) return "";
    sanitizeInto(doc, root, {});
    return root.innerHTML.trim();
  }

  /* ---------------- 章节标题识别（卷 / 部分 / 简介 / 目录 / 章节 / 前后附文） ---------------- */
  const NUM_CH = "0-9０-９零〇一二三四五六七八九十百千万亿两廿卅壹贰叁肆伍陆柒捌玖拾佰仟";
  const RE_TOC = /^(?:目\s*录|章节目录|作品目录|内容目录|目录索引|contents|table\s+of\s+contents)(?:$|[\s　:：、.．·\-—].*)$/i;
  const RE_INTRO = /^(?:内容简介|作品简介|书籍简介|故事简介|小说简介|作者简介|内容介绍|作品介绍|内容提要|作品文案|文案|简\s*介)(?:$|[\s　:：、.．·\-—].*)$/i;
  const RE_VOLUME = new RegExp(
    "^(?:第\\s*[" + NUM_CH + "]{1,12}\\s*(?:卷|部|篇|集)(?:$|[\\s　:：、.．·\\-—].*)" +
    "|卷\\s*(?:之\\s*)?[" + NUM_CH + "]{1,10}(?:$|[\\s　:：、.．·\\-—].*)" +
    "|(?:上|中|下)\\s*(?:卷|部|篇|册)(?:$|[\\s　:：、.．·\\-—].*)" +
    "|(?:volume|book)\\s+(?:[0-9]+|[ivxlcdm]+)(?:$|[\\s:：·.\\-—].*))$", "i");
  const RE_PART = new RegExp(
    "^(?:第\\s*[" + NUM_CH + "]{1,12}\\s*(?:部分|分卷|分册)(?:$|[\\s　:：、.．·\\-—].*)" +
    "|部分\\s*(?:之\\s*)?[" + NUM_CH + "]{1,10}(?:$|[\\s　:：、.．·\\-—].*)" +
    "|part\\s+(?:[0-9]+|[ivxlcdm]+|one|two|three|four|five)(?:$|[\\s:：·.\\-—].*))$", "i");
  const RE_CHAPTER = new RegExp(
    "^(?:第\\s*[" + NUM_CH + "]{1,12}\\s*[章节回话幕].{0,45}" +
    "|chapter\\s+(?:[0-9]+|[ivxlcdm]+)(?:$|[\\s:：·.\\-—].*))$", "i");
  const RE_FRONT = /^(?:(?:序章|楔子|引子|前言|序言|卷首语|写在前面|总序|译序|代序|序[一二三四五六七八九十0-9]{1,2}|封面页?|书名页|扉页|版权页|版权信息|版权声明|出版信息|出版说明)(?:$|[\s　:：、.．·\-—].*)|序)$/;
  const RE_BACK = /^(?:后记|尾声|终章|番外(?:篇|[0-9零〇一二三四五六七八九十]+)?|外传|完本感言|作者的话|完本后记|后跋|附录|跋)(?:$|[\s　:：、.．·\-—].*)$/;

  function headingKind(line) {
    let t = String(line || "").trim();
    if (!t || t.length > 60) return null;
    // 去掉常见装饰括号与“正文”前缀（仅当前面确实还跟着标题内容）
    t = t.replace(/^[【〔［\[（(《〈]\s*/, "").replace(/\s*[】〕］\]）)》〉]\s*$/, "").trim();
    if (/^正文(?:[\s　·、:：\-—]+)/.test(t)) {
      const rest = t.replace(/^正文[\s　·、:：\-—]+/, "").trim();
      if (rest) t = rest;
    }
    if (!t || t.length > 60) return null;
    if (/[。；！？!?]/.test(t) || /[“”"]/.test(t)) return null;
    if (/[，、：:；]$/.test(t)) return null;
    if (RE_TOC.test(t)) return { kind: "toc", title: line.trim() };
    if (RE_INTRO.test(t)) return { kind: "intro", title: line.trim() };
    if (RE_PART.test(t)) return { kind: "part", title: line.trim() };
    if (RE_VOLUME.test(t)) return { kind: "volume", title: line.trim() };
    if (RE_CHAPTER.test(t)) return { kind: "chapter", title: line.trim() };
    if (RE_FRONT.test(t)) return { kind: "front", title: line.trim() };
    if (RE_BACK.test(t)) return { kind: "back", title: line.trim() };
    return null;
  }

  function labelFor(kind, seq) {
    if (kind === "volume") return "卷";
    if (kind === "part") return "部";
    if (kind === "intro") return "简介";
    if (kind === "toc") return "目录";
    if (kind === "front") return "序";
    if (kind === "back") return "后记";
    return seq > 0 ? "第" + U.cnNum(seq) + "章" : "";
  }

  function paragraphsToHtml(lines) {
    const out = [];
    let buf = [];
    const flush = () => {
      if (!buf.length) return;
      const text = buf.join("").trim();
      buf = [];
      if (text) out.push("<p>" + esc(text) + "</p>");
    };
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].replace(/\u3000/g, "　").trim();
      if (!raw) { flush(); continue; }
      buf.push(raw);
      // 单独成段的短行（对话等）遇到下一行也分段
      if (raw.length < 200) flush();
    }
    flush();
    return out.join("");
  }

  const PARA_RE = /^[\s　]{0,8}(?:"|“|「|『|（|\()/;

  function splitTxtChapters(text, fallbackTitle) {
    text = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    const lines = text.split("\n");
    const chapters = [];
    let cur = null, seqNo = 0, volumeTitle = "", partTitle = "";
    let paraLines = [];

    function flushChapter() {
      if (!cur) return;
      cur.html = paragraphsToHtml(paraLines);
      paraLines = [];
      const hasText = !!stripHtml(cur.html).trim();
      // 空章节（常见于卷标题页、简介/目录标题后紧接章节标题）不单独占章节，避免目录索引错位
      if (hasText) { cur.no = chapters.length + 1; chapters.push(cur); }
      cur = null;
    }
    function startChapter(h) {
      flushChapter();
      const kind = h.kind;
      if (kind === "volume") {
        volumeTitle = h.title; partTitle = "";
        cur = { title: h.title, label: "卷", kind, seq: 0, volume: volumeTitle, part: "", html: "" };
        return;
      }
      if (kind === "part") {
        partTitle = h.title;
        cur = { title: h.title, label: "部", kind, seq: 0, volume: volumeTitle, part: partTitle, html: "" };
        return;
      }
      if (kind === "chapter") {
        seqNo++;
        cur = { title: h.title, label: labelFor("chapter", seqNo), kind, seq: seqNo, volume: volumeTitle, part: partTitle, html: "" };
        return;
      }
      cur = { title: h.title, label: labelFor(kind, 0), kind, seq: 0, volume: volumeTitle, part: partTitle, html: "" };
    }

    // 前导内容
    let i = 0;
    const pre = [];
    let foundHeading = false;
    for (; i < lines.length; i++) {
      const h = headingKind(lines[i]);
      if (h) { foundHeading = true; break; }
      pre.push(lines[i]);
    }
    if (!foundHeading) {
      // 没有任何标题：按长度切分
      const clean = pre.filter((l) => l.trim());
      const chunks = [];
      let buf = [], size = 0;
      for (const l of clean) {
        buf.push(l); size += l.length;
        if (size >= 3800) { chunks.push(buf.splice(0)); size = 0; }
      }
      if (buf.length) chunks.push(buf);
      if (chunks.length <= 1) {
        return { chapters: [{ title: fallbackTitle || "正文", label: "", kind: "chapter", seq: 1, no: 1, volume: "", part: "", html: paragraphsToHtml(clean) }], wordCount: text.replace(/\s/g, "").length };
      }
      chunks.forEach((c, idx) => {
        chapters.push({ title: "第 " + (idx + 1) + " 节", label: "第" + U.cnNum(idx + 1) + "节", kind: "chapter", seq: idx + 1, no: idx + 1, volume: "", part: "", html: paragraphsToHtml(c) });
      });
      return { chapters, wordCount: text.replace(/\s/g, "").length };
    }
    if (pre.join("").trim().length > 20) {
      chapters.push({ title: "卷首", label: "序", kind: "front", seq: 0, no: 1, volume: "", part: "", html: paragraphsToHtml(pre) });
    }
    for (; i < lines.length; i++) {
      const line = lines[i];
      const h = headingKind(line);
      if (h) { startChapter(h); continue; }
      if (!cur) {
        cur = { title: fallbackTitle || "正文", label: "", kind: "chapter", seq: 0, volume: volumeTitle, part: partTitle, html: "" };
      }
      paraLines.push(line);
    }
    flushChapter();
    if (!chapters.length) chapters.push({ title: fallbackTitle || "正文", label: "", kind: "chapter", seq: 1, no: 1, volume: "", part: "", html: paragraphsToHtml(lines) });
    // 统一补全序号：只有真正的章节占用章节号，卷/部分/简介/目录/序/后记不参与编号
    let n = 0;
    chapters.forEach((ch, idx) => {
      ch.no = idx + 1;
      if ((ch.kind || "chapter") === "chapter") {
        ch.seq = ++n;
        ch.label = labelFor("chapter", n);
      } else {
        ch.seq = 0;
        if (!ch.label) ch.label = labelFor(ch.kind, 0);
      }
    });
    return { chapters, wordCount: text.replace(/\s/g, "").length };
  }

  /* ---------------- Markdown ---------------- */
  function mdInline(s) {
    let out = esc(s);
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, "$1");
    out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "<a href=\"$2\">$1</a>");
    return out;
  }

  function renderMarkdown(md) {
    const lines = String(md || "").replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    let i = 0, inCode = false, codeBuf = [], listType = null, listBuf = [];
    function flushList() {
      if (!listType) return;
      out.push("<" + listType + ">" + listBuf.map((x) => "<li>" + mdInline(x) + "</li>").join("") + "</" + listType + ">");
      listType = null; listBuf = [];
    }
    while (i < lines.length) {
      const line = lines[i];
      if (/^```/.test(line.trim())) {
        if (inCode) { out.push("<pre><code>" + esc(codeBuf.join("\n")) + "</code></pre>"); codeBuf = []; inCode = false; }
        else { flushList(); inCode = true; }
        i++; continue;
      }
      if (inCode) { codeBuf.push(line); i++; continue; }
      if (!line.trim()) { flushList(); i++; continue; }
      let m;
      if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
        flushList();
        const lv = Math.min(6, m[1].length + 1);
        out.push("<h" + lv + ">" + mdInline(m[2].trim()) + "</h" + lv + ">");
      } else if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
        flushList(); out.push("<hr>");
      } else if ((m = line.match(/^\s*>\s?(.*)$/))) {
        flushList();
        const q = [m[1]];
        while (i + 1 < lines.length && /^\s*>\s?/.test(lines[i + 1])) { i++; q.push(lines[i].replace(/^\s*>\s?/, "")); }
        out.push("<blockquote><p>" + mdInline(q.join(" ")) + "</p></blockquote>");
      } else if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) {
        if (listType !== "ul") { flushList(); listType = "ul"; }
        listBuf.push(m[1]);
      } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
        if (listType !== "ol") { flushList(); listType = "ol"; }
        listBuf.push(m[1]);
      } else {
        flushList();
        const p = [line.trim()];
        while (i + 1 < lines.length && lines[i + 1].trim() && !/^(#{1,6}\s|```|>\s?|[-*+]\s|\d+[.)]\s)/.test(lines[i + 1].trim())) { i++; p.push(lines[i].trim()); }
        out.push("<p>" + mdInline(p.join(" ")) + "</p>");
      }
      i++;
    }
    if (inCode) out.push("<pre><code>" + esc(codeBuf.join("\n")) + "</code></pre>");
    flushList();
    return out.join("\n");
  }

  function parseMarkdown(text, fallbackTitle) {
    text = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    const lines = text.split("\n");
    let level = 0;
    for (const l of lines) { const m = l.match(/^(#{1,2})\s+\S/); if (m) { level = m[1].length; break; } }
    const chapters = [];
    if (!level) {
      return { chapters: [{ title: fallbackTitle || "正文", label: "", kind: "chapter", seq: 1, no: 1, volume: "", part: "", html: renderMarkdown(text) }], wordCount: text.replace(/\s/g, "").length };
    }
    const re = level === 1 ? /^#\s+(.*)$/ : /^##\s+(.*)$/;
    let cur = null, buf = [], seqNo = 0, volumeTitle = "", partTitle = "";
    function flush() {
      if (!cur) return;
      cur.html = renderMarkdown(buf.join("\n"));
      const isStruct = cur.kind === "volume" || cur.kind === "part";
      if (!isStruct || stripHtml(cur.html).trim()) { cur.no = chapters.length + 1; chapters.push(cur); }
      cur = null; buf = [];
    }
    function mkChapter(title, forcedKind) {
      const hk = forcedKind ? { kind: forcedKind } : (headingKind(title) || { kind: "chapter" });
      const kind = hk.kind;
      if (kind === "volume") { volumeTitle = title; partTitle = ""; }
      else if (kind === "part") { partTitle = title; }
      else if (kind === "chapter") seqNo++;
      return {
        title: (title || "").trim(), kind, seq: kind === "chapter" ? seqNo : 0,
        label: labelFor(kind, kind === "chapter" ? seqNo : 0), no: 0,
        volume: volumeTitle, part: partTitle, html: "",
      };
    }
    for (const line of lines) {
      const m = line.match(re);
      if (m) {
        flush();
        cur = mkChapter(m[1], "");
      } else if (cur) buf.push(line);
      else if (line.trim()) {
        cur = mkChapter(fallbackTitle || "正文", "chapter");
        buf.push(line);
      }
    }
    flush();
    return { chapters, wordCount: text.replace(/\s/g, "").length };
  }

  /* ---------------- HTML 文件 ---------------- */
  function parseHtmlText(html, fallbackTitle) {
    const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    const title = (doc.querySelector("title") && doc.querySelector("title").textContent || fallbackTitle || "正文").trim();
    const body = doc.body || doc.documentElement;
    if (!body) return { chapters: [{ title, label: "", kind: "chapter", no: 1, volNo: 1, volume: "", html: "<p>" + esc(fallbackTitle || "正文") + "</p>" }], wordCount: 0 };
    sanitizeInto(doc, body, {});
    const children = Array.from(body.childNodes);
    const chapters = [];
    let cur = null, buf = [], hasHead = children.some((n) => n.nodeType === 1 && /^H[12]$/.test(n.tagName) && (n.textContent || "").trim().length <= 60 && (n.textContent || "").trim().length > 0);
    if (!hasHead) {
      return { chapters: [{ title, label: "", kind: "chapter", seq: 1, no: 1, volume: "", part: "", html: body.innerHTML.trim() }], wordCount: (body.textContent || "").replace(/\s/g, "").length };
    }
    let seqNo = 0, volumeTitle = "", partTitle = "";
    function pushHtmlCur() {
      if (!cur) return;
      const div = document.createElement("div");
      div.innerHTML = buf.join("");
      cur.html = div.innerHTML;
      const hasBody = !!(cur.html && (div.textContent.trim() || div.querySelector("img,svg,video,table")));
      if (!hasBody && (cur.kind === "volume" || cur.kind === "part")) { cur = null; buf = []; return; }
      if (hasBody || chapters.length === 0) { cur.no = chapters.length + 1; chapters.push(cur); }
      cur = null; buf = [];
    }
    function startHtmlChapter(headingText) {
      pushHtmlCur();
      const titleTxt = (headingText || "").trim();
      const hk = headingKind(titleTxt) || { kind: "chapter" };
      const kind = hk.kind;
      if (kind === "volume") { volumeTitle = titleTxt; partTitle = ""; }
      else if (kind === "part") { partTitle = titleTxt; }
      else if (kind === "chapter") seqNo++;
      cur = {
        title: titleTxt, kind, seq: kind === "chapter" ? seqNo : 0,
        label: labelFor(kind, kind === "chapter" ? seqNo : 0), no: 0,
        volume: volumeTitle, part: partTitle, html: "",
      };
      buf = [];
    }
    children.forEach((n) => {
      if (n.nodeType === 1 && /^H[12]$/.test(n.tagName) && (n.textContent || "").trim().length <= 60 && (n.textContent || "").trim().length > 0) {
        startHtmlChapter(n.textContent);
      } else {
        if (!cur) { seqNo = Math.max(seqNo, 1); cur = { title, kind: "chapter", seq: 1, no: 0, label: "", volume: volumeTitle, part: partTitle, html: "" }; }
        buf.push(n.outerHTML !== undefined ? n.outerHTML : esc(n.textContent || ""));
      }
    });
    pushHtmlCur();
    if (!chapters.length) chapters.push({ title, label: "", kind: "chapter", seq: 1, no: 1, volume: "", part: "", html: body.innerHTML.trim() });
    return { chapters, wordCount: (body.textContent || "").replace(/\s/g, "").length };
  }

  MR.text = {
    decodeBuffer, decodeEntities, stripHtml, sanitizeHtml, sanitizeInto,
    headingKind, labelFor, splitTxtChapters, renderMarkdown, parseMarkdown, parseHtmlText, paragraphsToHtml,
  };
  return MR.text;
})();