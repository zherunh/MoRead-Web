window.MR = window.MR || {};

/* 书源管理 / 书源搜索 / 加入书架 / 章节正文拉取（依赖 booksource-core.js） */
MR.booksource = (function () {
  const U = MR.util;
  const esc = U.esc;
  const BS = window.MRBookSource;
  const KEY = "moread.booksources.v1";
  const state = () => MR.store.state;

  function sources() {
    try { const a = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
  }
  function http(url, opts) { return MR.bridge.http(url, opts || {}); }

  function mergeSources(incoming) {
    const list = sources();
    let added = 0, updated = 0;
    for (const s of incoming) {
      const i = list.findIndex((x) => x.bookSourceUrl === s.bookSourceUrl);
      if (i >= 0) { const en = list[i].enabled; list[i] = Object.assign({}, list[i], s, { enabled: en }); updated++; }
      else { list.push(s); added++; }
    }
    save(list);
    return { added, updated, total: list.length };
  }
  function importText(text) {
    const arr = BS.parseSources(text);
    if (!arr.length) throw new Error("没有解析到有效书源（需含 bookSourceUrl）");
    return mergeSources(arr);
  }
  async function importUrl(url) {
    const res = await http(url, { timeout: 20000 });
    if (!res || !res.ok) throw new Error("拉取失败（HTTP " + (res && res.status) + "）");
    return importText(res.body);
  }

  /* ---------------- 管理页 ---------------- */
  function listHtml() {
    const list = sources();
    if (!list.length) return '<div class="sub-note">还没有书源。导入后即可在书架搜索页选择「书源」搜索网络书籍。</div>';
    return list.map((s) =>
      '<div class="set-row" style="cursor:default">' +
        '<div class="set-text"><b>' + esc(s.bookSourceName) + "</b><small>" + esc(s.bookSourceGroup ? s.bookSourceGroup + " · " : "") + esc(BS.hostOf(s.bookSourceUrl)) + (BS.hasJsRule(s) ? " · 含JS规则(搜索跳过)" : "") + "</small></div>" +
        '<label class="switch"><input type="checkbox" data-bs-en="' + esc(s.bookSourceUrl) + '"' + (s.enabled ? " checked" : "") + "><i></i></label>" +
        '<button class="icon-btn sm plain" data-bs-del="' + esc(s.bookSourceUrl) + '" aria-label="删除书源">' + MR.icon("trash") + "</button>" +
      "</div>").join("");
  }
  function openManager() {
    let sheet = null;
    const html =
      '<div class="sub-block"><h4>导入书源</h4>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button class="btn sm" id="bsFile">' + MR.icon("upload") + '从文件导入</button>' +
          '<button class="btn sm" id="bsUrl">' + MR.icon("cloud") + '从链接导入</button>' +
          '<button class="btn sm" id="bsPaste">' + MR.icon("edit") + '粘贴 JSON</button>' +
        "</div>" +
        '<div class="sub-note">支持开源阅读（Legado）3.x 书源 JSON，可一次导入多个。含 JS / XPath 规则的书源可导入，但搜索时会被跳过。</div>' +
      "</div>" +
      '<div class="sub-block"><h4>已导入 <span id="bsCount">' + sources().length + "</span></h4>" +
        '<div class="set-card" id="bsList" style="padding:4px 10px">' + listHtml() + "</div>" +
      "</div>";
    const refreshList = (body) => {
      const l = body.querySelector("#bsList");
      if (l) l.innerHTML = listHtml();
      const c = body.querySelector("#bsCount");
      if (c) c.textContent = sources().length;
    };
    sheet = MR.ui.openSheet({
      title: "书源管理", html,
      onMount: (body) => {
        const file = document.createElement("input");
        file.type = "file"; file.accept = ".json,.txt,application/json,text/plain"; file.hidden = true;
        body.appendChild(file);
        file.addEventListener("change", async () => {
          const f = file.files && file.files[0];
          file.value = "";
          if (!f) return;
          try {
            const text = await f.text();
            const r = importText(text);
            MR.ui.toast("导入成功：新增 " + r.added + " · 更新 " + r.updated, "ok", 2200);
            refreshList(body);
          } catch (e) { MR.ui.toast("导入失败：" + (e && e.message || e), "err", 3200); }
        });
        body.querySelector("#bsFile").addEventListener("click", () => file.click());
        body.querySelector("#bsUrl").addEventListener("click", async () => {
          const url = await MR.ui.prompt("从链接导入书源", "", { message: "粘贴书源 JSON 的 http(s) 地址", placeholder: "https://…/sources.json", okText: "导入" });
          if (!url) return;
          try {
            const r = await importUrl(String(url).trim());
            MR.ui.toast("导入成功：新增 " + r.added + " · 更新 " + r.updated, "ok", 2200);
            refreshList(body);
          } catch (e) { MR.ui.toast("导入失败：" + (e && e.message || e), "err", 3200); }
        });
        body.querySelector("#bsPaste").addEventListener("click", async () => {
          const text = await MR.ui.prompt("粘贴书源 JSON", "", { message: "支持单个书源对象或书源数组", placeholder: '[{"bookSourceUrl":…}]', okText: "导入", multiline: true });
          if (!text) return;
          try {
            const r = importText(text);
            MR.ui.toast("导入成功：新增 " + r.added + " · 更新 " + r.updated, "ok", 2200);
            refreshList(body);
          } catch (e) { MR.ui.toast("导入失败：" + (e && e.message || e), "err", 3200); }
        });
        body.addEventListener("change", (e) => {
          const en = e.target.closest("[data-bs-en]");
          if (!en) return;
          const list = sources();
          const s = list.find((x) => x.bookSourceUrl === en.dataset.bsEn);
          if (s) { s.enabled = en.checked; save(list); }
        });
        body.addEventListener("click", (e) => {
          const del = e.target.closest("[data-bs-del]");
          if (!del) return;
          save(sources().filter((x) => x.bookSourceUrl !== del.dataset.bsDel));
          refreshList(body);
          MR.ui.toast("已删除书源", "ok", 1400);
        });
      },
    });
    return sheet;
  }

  /* ---------------- 搜索 ---------------- */
  async function searchAll(key) {
    const list = sources().filter((s) => s.enabled).slice(0, 12);
    const hits = [], errors = [];
    let skipped = 0;
    await Promise.all(list.map(async (s) => {
      if (BS.hasJsRule(s)) { skipped++; return; }
      try {
        const r = await BS.search(s, key, http);
        r.forEach((h) => hits.push(h));
      } catch (e) {
        errors.push(s.bookSourceName + "：" + String((e && e.message) || e).slice(0, 60));
      }
    }));
    hits.sort((a, b) => String(a.name).localeCompare(String(b.name), "zh-CN"));
    return { hits: hits.slice(0, 80), errors, skipped, total: list.length };
  }

  /* ---------------- 详情与加入书架 ---------------- */
  function parseWords(v) {
    const s = String(v || "");
    const m = s.match(/([\d.]+)\s*万/);
    if (m) return Math.round(parseFloat(m[1]) * 10000);
    const n = parseInt(s.replace(/[^\d]/g, ""), 10);
    return isFinite(n) ? n : 0;
  }
  function openBookDetail(hit) {
    const html =
      '<div style="display:flex;gap:14px;align-items:flex-start">' +
        (hit.cover ? '<img src="' + esc(hit.cover) + '" alt="" style="width:72px;height:96px;object-fit:cover;border-radius:10px;flex:none" onerror="this.style.display=\'none\'">' : "") +
        '<div style="flex:1;min-width:0">' +
          '<div style="font-family:var(--font-display);font-size:19px;line-height:1.3">' + esc(hit.name) + "</div>" +
          '<div style="font-size:12.5px;color:var(--faint);margin-top:4px">' + esc(hit.author || "佚名") + "</div>" +
          '<div style="font-size:11px;color:var(--accent);margin-top:6px">来源：' + esc(hit.sourceName) + "</div>" +
        "</div>" +
      "</div>" +
      (hit.intro ? '<div class="sub-note" style="margin-top:12px;max-height:150px;overflow:auto">' + esc(hit.intro) + "</div>" : "") +
      '<div class="sub-note" style="margin-top:8px">' + [hit.kind, hit.wordCount, hit.lastChapter].filter(Boolean).map(esc).join(" · ") + "</div>" +
      '<button class="btn primary block" id="bsAdd" style="margin-top:14px">' + MR.icon("plus") + "加入书架</button>";
    let sheet = null;
    sheet = MR.ui.openSheet({
      title: "书籍详情", html,
      onMount: (body) => {
        body.querySelector("#bsAdd").addEventListener("click", async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = "正在获取目录…";
          try {
            await addToShelf(hit);
            sheet.close();
          } catch (err) {
            MR.ui.toast("加入失败：" + (err && err.message || err), "err", 3200);
            btn.disabled = false;
            btn.innerHTML = MR.icon("plus") + "加入书架";
          }
        });
      },
    });
    return sheet;
  }
  async function addToShelf(hit) {
    const src = sources().find((s) => s.bookSourceUrl === hit.sourceUrl);
    if (!src) throw new Error("书源已被删除");
    const title = hit.name || "未命名";
    const dup = state().library.find((b) => b.format === "net" && b.title === title && (b.author || "") === (hit.author || ""));
    if (dup) { MR.ui.toast("书架已有《" + title + "》", "ok", 1800); return dup; }
    const info = await BS.bookInfo(src, hit.url, http);
    const tocUrl = info.tocUrl || hit.url;
    const chapters = await BS.toc(src, tocUrl, http);
    if (!chapters.length) throw new Error("未获取到章节目录");
    const id = U.uid("bk");
    const now = Date.now();
    const book = MR.store.normBook({
      id, title: info.name || title, author: info.author || hit.author || "", format: "net",
      sourceName: src.bookSourceName, chapterCount: chapters.length, wordCount: parseWords(info.wordCount || hit.wordCount),
      addedAt: now, updatedAt: now, lastReadAt: 0, hasCover: false,
      progress: { chapter: 0, page: 0, scroll: 0, percent: 0, updatedAt: 0 },
      bookmarks: [], highlights: [], favorite: false, finished: false, category: "", tags: [], reading: {},
    });
    const content = {
      id,
      chapters: chapters.map((c) => ({ title: c.title, url: c.url, html: "" })),
      format: "net",
      net: { sourceUrl: src.bookSourceUrl, bookUrl: hit.url, tocUrl, source: src },
    };
    await MR.db.put("books", book);
    await MR.db.put("content", content);
    state().library.unshift(book);
    if (MR.library && MR.library.refresh) MR.library.refresh();
    MR.ui.toast("已加入书架《" + book.title + "》（" + chapters.length + " 章）", "ok", 2400);
    return book;
  }
  async function fetchChapterHtml(net, url) {
    const src = (net && net.source) || sources().find((s) => s.bookSourceUrl === (net && net.sourceUrl));
    if (!src) throw new Error("书源已删除，无法拉取正文");
    return BS.content(src, url, http);
  }

  MR.booksource = { sources, save, importText, importUrl, openManager, searchAll, openBookDetail, addToShelf, fetchChapterHtml };
  return MR.booksource;
})();