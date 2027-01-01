window.MR = window.MR || {};

/* 书架：搜索、继续阅读、筛选、排序、网格/列表、封面卡片、导入、长按操作、作者推荐 */
MR.library = (function () {
  const U = MR.util;
  const esc = U.esc;
  const state = () => MR.store.state;

  const ui = { filter: "all", query: "", root: null };

  const FILTERS = [
    { k: "all", name: "全部" }, { k: "reading", name: "在读" }, { k: "unread", name: "未读" },
    { k: "finished", name: "读完" }, { k: "favorite", name: "收藏" },
  ];
  const SORTS = [
    { k: "recent", name: "最近阅读" }, { k: "added", name: "添加时间" }, { k: "title", name: "书名" },
    { k: "progress", name: "阅读进度" }, { k: "author", name: "作者" },
  ];

  function progressOf(b) { return Math.min(100, Math.max(0, Number(b.progress && b.progress.percent) || 0)); }
  function isUnread(b) { return !b.lastReadAt && progressOf(b) <= 0; }
  function matchesFilter(b, f) {
    if (f === "reading") return !isUnread(b) && !b.finished && progressOf(b) < 100;
    if (f === "unread") return isUnread(b);
    if (f === "finished") return !!b.finished || progressOf(b) >= 100;
    if (f === "favorite") return !!b.favorite;
    return true;
  }
  function sortList(list) {
    const sort = state().settings.libSort || "recent";
    const arr = list.slice();
    if (sort === "added") arr.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    else if (sort === "title") arr.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "zh-CN"));
    else if (sort === "author") arr.sort((a, b) => String(a.author || "").localeCompare(String(b.author || ""), "zh-CN"));
    else if (sort === "progress") arr.sort((a, b) => progressOf(b) - progressOf(a));
    else arr.sort((a, b) => (b.lastReadAt || b.addedAt || 0) - (a.lastReadAt || a.addedAt || 0));
    return arr;
  }
  function filtered() {
    const q = ui.query.trim().toLowerCase();
    return state().library.filter((b) => {
      if (!matchesFilter(b, ui.filter)) return false;
      if (!q) return true;
      return String(b.title || "").toLowerCase().includes(q) || String(b.author || "").toLowerCase().includes(q) || (b.category || "").toLowerCase().includes(q);
    });
  }

  /* ---------------- 封面 ---------------- */
  function coverHtml(book) {
    const url = state().coverUrls[book.id];
    if (url) return '<img src="' + url + '" alt="" draggable="false">';
    const p = U.coverPalette(book);
    return '<div class="cv" style="--cv1:' + p.c1 + ';--cv-ink:' + p.ink + '">' +
      '<div class="cv-title"><span>' + esc(book.title || "未命名") + "</span></div>" +
      '<div class="cv-author">' + esc(book.author || "佚名") + "</div>" +
      "</div>";
  }

  function bookCardHtml(book, view) {
    const pct = progressOf(book);
    const showPct = book.lastReadAt || pct > 0 || book.finished;
    const badges =
      (book.finished || pct >= 100 ? '<span class="cv-done">读毕</span>' : (book.favorite ? '<span class="cv-fav">' + MR.icon("starFill") + "</span>" : "")) +
      (pct > 0 && !book.finished && pct < 100 ? '<div class="cv-prog"><i style="width:' + pct + '%"></i></div>' : "");
    return '<div class="book-card" data-bid="' + esc(book.id) + '">' +
      '<div class="book-cover">' + coverHtml(book) + badges + "</div>" +
      '<div class="book-info">' +
        '<div class="book-title">' + esc(book.title || "未命名") + "</div>" +
        '<div class="book-author">' + esc(book.author || "佚名") + "</div>" +
        (view === "list" ? '<div class="book-pct">' + (showPct ? "已阅读：" + Math.round(pct) + "%" : (book.format || "") + " · " + (book.chapterCount || 0) + " 章") + '</div><div class="book-prog"><i style="width:' + Math.round(pct) + '%"></i></div>' : "") +
      "</div>" +
      '<button class="book-more-btn" data-more="' + esc(book.id) + '" aria-label="更多操作">' + MR.icon("more") + "</button>" +
    "</div>";
  }

  /* ---------------- 主页（Windows 同款） ---------------- */
  function plantArt() {
    return '<svg class="plant-art" viewBox="0 0 140 170" aria-hidden="true">' +
      '<ellipse cx="70" cy="158" rx="52" ry="7" fill="rgba(30,40,50,.08)"/>' +
      '<path d="M30 156c-4-14 6-26 20-27 10-1 18 5 21 13 3 8-2 14-10 14Z" fill="#8C9BAB"/>' +
      '<path d="M34 150c2-9 9-15 17-16 6-1 11 2 14 7-8-2-19 1-24 9Z" fill="#AEBBC9"/>' +
      '<path d="M78 156c-2-10 5-19 15-20 9-1 16 5 17 12 1 6-4 8-10 8Z" fill="#6E7F92"/>' +
      '<path d="M82 151c2-6 7-10 13-10 4 0 8 2 10 5-7-1-15 1-19 5Z" fill="#93A3B4"/>' +
      '<rect x="48" y="18" width="8" height="132" rx="4" fill="#5E9670"/>' +
      '<g stroke="#3E6E4F" stroke-width="2"><path d="M48 44h8M48 74h8M48 104h8M48 132h8"/></g>' +
      '<rect x="76" y="34" width="6" height="116" rx="3" fill="#6BA37C"/>' +
      '<g stroke="#4E8460" stroke-width="1.6"><path d="M76 60h6M76 88h6M76 116h6"/></g>' +
      '<g fill="#7FB08A"><path d="M52 36c10-12 26-16 40-12-10 10-26 14-40 12Z"/><path d="M52 34c-2-14 4-26 14-32 2 12-4 26-14 32Z"/><path d="M54 60c12-8 26-8 36-2-10 8-24 8-36 2Z"/></g>' +
      '<g fill="#5E9670"><path d="M80 52c10-10 24-12 34-8-8 9-22 12-34 8Z"/><path d="M80 48c0-12 6-22 14-26 1 10-5 22-14 26Z"/><path d="M50 96c-12-6-24-4-32 2 10 6 22 4 32-2Z"/></g>' +
      '<g fill="#8FC49A"><path d="M82 92c10-6 22-6 30 0-9 6-21 6-30 0Z"/><path d="M52 120c10-8 22-10 32-6-8 8-22 10-32 6Z"/></g>' +
      '<rect x="112" y="132" width="14" height="14" rx="2" fill="#C25549"/>' +
      '<path d="M115 136h8M115 140h8M119 135v9" stroke="#fff" stroke-width="1.2"/>' +
      "</svg>";
  }
  function heroMarkup(cont) {
    if (!cont) {
      return '<div class="hero" id="heroCard" style="cursor:default">' +
        '<div class="hero-cover empty-cover"><span class="empty-glyph">墨</span><span class="empty-hint">EMPTY SHELF</span></div>' +
        '<div class="hero-copy"><p class="eyebrow">书架为空</p><h2>还没有导入书籍</h2>' +
        '<div class="hero-sub"><span>支持 EPUB、TXT、Markdown、FB2、HTML</span></div>' +
        '<div class="hero-meta"><span>书籍保存在本机</span><span>·</span><span>无需联网</span></div>' +
        '<button class="btn primary hero-cta" id="heroImport">' + MR.icon("plus") + "导入书籍</button></div>" +
        '<div class="hero-side"><div class="hero-plant">' + plantArt() + '</div><div class="hero-quote">导入一本书开始阅读。</div></div></div>';
    }
    const pct = progressOf(cont);
    const raw = (cont.bookmarks && cont.bookmarks.length && cont.bookmarks[cont.bookmarks.length - 1].excerpt) || "闭门即是深山，读书随处净土。";
    const quote = String(raw).trim().replace(/^[“”"'「」『』]+/, "").replace(/[“”"'「」『』]+$/, "");
    return '<div class="hero" id="heroCard" data-bid="' + esc(cont.id) + '">' +
      '<div class="hero-cover">' + coverHtml(cont) + "</div>" +
      '<div class="hero-copy"><p class="eyebrow">继续阅读</p><h2>' + esc(String(cont.title || "").replace(/^《|》$/g, "")) + "</h2>" +
      '<div class="hero-sub"><span>' + esc(cont.author || "佚名") + '</span><i class="dotsep"></i><span>' + esc(cont.format || "") + '</span><i class="dotsep"></i><span>第 ' + (((cont.progress && cont.progress.chapter) || 0) + 1) + " / " + (cont.chapterCount || 0) + " 章</span></div>" +
      '<div class="hero-progress"><i style="width:' + pct + '%"></i></div>' +
      '<div class="hero-meta"><span>已读 ' + pct.toFixed(1) + "%</span><span>" + (U.fmtAgo(cont.lastReadAt) || "上次阅读") + "</span></div>" +
      '<button class="btn primary hero-cta" id="heroResume">' + MR.icon("play") + "继续阅读</button></div>" +
      '<div class="hero-side"><div class="hero-plant">' + plantArt() + '</div><div class="hero-read">' + Math.round(pct) + "<small>%</small></div>" +
      '<div class="hero-quote">“' + esc(quote) + '”</div></div></div>';  }

  /* ---------------- 主渲染 ---------------- */
  function render(root) {
    ui.root = root;
    const s = state();
    const view = s.settings.libView === "list" ? "list" : "grid";
    const books = sortList(filtered());
    const total = s.library.length;
    const cont = continueBook();

    let html = "";
    // 搜索行（点击打开搜索页）
    html += '<div class="lib-search-row">' +
      '<div class="search-box" id="libSearchTrigger" role="button" tabindex="0">' + MR.icon("search") +
        '<input id="libSearch" type="search" placeholder="搜索书名、作者、分类" readonly autocomplete="off">' +
      "</div>" +
    "</div>";

    // 继续阅读（Windows 同款 hero）
    html += heroMarkup(cont);

// 筛选 chips + 列表区域
    html += '<div id="libListArea"></div>';

    // FAB
    html += '<button class="fab" id="libFab" aria-label="导入书籍">' + MR.icon("plus") + "</button>";

    root.innerHTML = html;

    // 筛选与书籍列表独立渲染，输入时不闪烁
    renderListArea();

    // 事件
    const trigger = root.querySelector("#libSearchTrigger");
    if (trigger) trigger.addEventListener("click", openSearch);
    if (!root.__libBound) {
      root.__libBound = true;
      root.addEventListener("click", onClick);
      bindLongPress(root);
    }
    root.querySelector("#libFab").addEventListener("click", openImport);
    const heroEl = root.querySelector("#heroCard");
    if (heroEl) heroEl.addEventListener("click", (e) => {
      if (e.target.closest("#heroImport")) { openImport(); return; }
      if (!heroEl.dataset.bid) return;
      MR.bridge.haptic();
      MR.reader.open(heroEl.dataset.bid);
    });
  }

  /* ---------------- 筛选与列表区域（独立渲染，输入时不闪烁） ---------------- */
  function renderListArea() {
    const root = ui.root;
    if (!root || !document.body.contains(root)) return;
    const area = root.querySelector("#libListArea");
    if (!area) return;
    const s = state();
    const view = s.settings.libView === "list" ? "list" : "grid";
    const all = s.library;
    const counts = {};
    FILTERS.forEach((f) => { counts[f.k] = all.filter((b) => matchesFilter(b, f.k)).length; });
    const books = sortList(filtered());
    let html = "";
    html += '<div class="chip-row" id="libChips">' + FILTERS.map((f) =>
      '<button class="chip' + (ui.filter === f.k ? " active" : "") + '" data-filter="' + f.k + '">' + f.name + "<b>" + counts[f.k] + "</b></button>").join("") + "</div>";
    html += '<div class="lib-bar">' +
      '<span class="lib-count">' + (ui.query ? "找到 " + books.length + " 本" : "共 " + all.length + " 本") + "</span>" +
      '<div class="lib-bar-r">' +
        '<span class="pill-select"><span id="libSortLabel">' + (SORTS.find((x) => x.k === (s.settings.libSort || "recent")) || SORTS[0]).name + "</span>" + MR.icon("down") +
          '<select id="libSort" aria-label="排序">' + SORTS.map((x) => '<option value="' + x.k + '"' + ((s.settings.libSort || "recent") === x.k ? " selected" : "") + ">" + x.name + "</option>").join("") + "</select></span>" +
        '<button class="icon-btn sm' + (view === "grid" ? " active" : "") + '" data-lview="grid" aria-label="网格视图">' + MR.icon("list") + "</button>" +
        '<button class="icon-btn sm' + (view === "list" ? " active" : "") + '" data-lview="list" aria-label="列表视图">' + MR.icon("more") + "</button>" +
      "</div>" +
    "</div>";

    if (!all.length) {
      html += '<div class="empty"><div class="empty-ico">' + MR.icon("library") + "</div>" +
        "<h3>书架还是空的</h3><p>把 EPUB、TXT、Markdown、FB2 或漫画 CBZ 导入进来，随时随地开始阅读。</p>" +
        '<button class="btn primary" id="libEmptyImport">' + MR.icon("upload") + "导入书籍</button></div>";
    } else if (!books.length && ui.query) {
      html += '<div class="empty"><div class="empty-ico">' + MR.icon("search") + "</div><h3>没有找到匹配的书</h3><p>换个关键词试试，或者清空搜索。</p></div>";
    } else if (!books.length) {
      html += '<div class="empty"><div class="empty-ico">' + MR.icon("bookSmall") + "</div><h3>这里暂时没有书</h3><p>试试切换到其他分类，或导入新书。</p></div>";
    } else {
      html += '<div class="books ' + view + '" id="libBooks">' + books.map((b) => bookCardHtml(b, view)).join("") + "</div>";
    }
    area.innerHTML = html;

    const contEl = root.querySelector("#libContinue");
    if (contEl) contEl.addEventListener("click", () => { MR.bridge.haptic && MR.bridge.haptic(); MR.reader.open(contEl.dataset.bid); });
    const sortSel = area.querySelector("#libSort");
    if (sortSel) sortSel.addEventListener("change", () => {
      state().settings.libSort = sortSel.value;
      MR.store.saveSettings();
      renderListArea();
    });
    area.querySelectorAll("[data-lview]").forEach((b) => b.addEventListener("click", () => {
      const s2 = state();
      if (s2.settings.libView === b.dataset.lview) return;
      s2.settings.libView = b.dataset.lview;
      MR.store.saveSettings();
      renderListArea();
    }));
    area.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
      ui.filter = b.dataset.filter;
      MR.bridge.haptic && MR.bridge.haptic();
      renderListArea();
    }));
    const ei = area.querySelector("#libEmptyImport");
    if (ei) ei.addEventListener("click", openImport);
    bindLongPress(area.querySelector("#libBooks") || area);
  }

  function continueBook() {
    const list = state().library.filter((b) => b.lastReadAt > 0 && !b.finished && progressOf(b) < 100);
    if (!list.length) return null;
    list.sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0));
    return list[0];
  }

  /* ---------------- 事件 ---------------- */
  function findBook(id) { return state().library.find((b) => b.id === id); }

  function onClick(e) {
    const more = e.target.closest("[data-more]");
    if (more) { e.stopPropagation(); MR.bridge.haptic(); openBookActions(more.dataset.more); return; }
    if (e.target.closest("#libContinue, #libFab, .chip, .pill-select, [data-lview], #libSearchClear, #libEmptyImport")) return;
    const card = e.target.closest(".book-card");
    if (card) {
      if (suppressClick) { suppressClick = false; return; }
      MR.bridge.haptic();
      MR.reader.open(card.dataset.bid);
      return;
    }
  }

  let suppressClick = false;
  function bindLongPress(scope) {
    if (!scope) return;
    scope.addEventListener("touchstart", (e) => {
      const card = e.target.closest(".book-card, .cont-card");
      if (!card || e.target.closest(".book-more-btn")) return;
      const sx = e.touches[0].clientX, sy = e.touches[0].clientY;
      longTimer = setTimeout(() => {
        longTimer = null;
        suppressClick = true;
        MR.bridge.haptic();
        if (card.classList.contains("cont-card")) MR.reader.open(card.dataset.bid);
        else openBookActions(card.dataset.bid);
        setTimeout(() => { suppressClick = false; }, 900);
      }, 460);
      const cancel = (ev) => {
        if (ev.type === "touchmove" && ev.touches && (Math.abs(ev.touches[0].clientX - sx) > 10 || Math.abs(ev.touches[0].clientY - sy) > 10)) clearLong();
      };
      const clearLong = () => { if (longTimer) { clearTimeout(longTimer); longTimer = null; } scope.removeEventListener("touchmove", cancel); scope.removeEventListener("touchend", clearLong); scope.removeEventListener("touchcancel", clearLong); };
      scope.addEventListener("touchmove", cancel, { passive: true });
      scope.addEventListener("touchend", clearLong);
      scope.addEventListener("touchcancel", clearLong);
    }, { passive: true });
    scope.addEventListener("contextmenu", (e) => {
      const card = e.target.closest(".book-card");
      if (card) { e.preventDefault(); openBookActions(card.dataset.bid); }
    });
  }
  let longTimer = null;

  /* ---------------- 导入 ---------------- */
  function openImport() {
    const input = document.getElementById("filePick");
    if (!input) return;
    // iOS / iPadOS Safari 不会为 display:none 的 file input 弹出文件选择器：
    // 保持 input 在视口内存在（用 .file-pick 透明隐藏），并同步触发 click。
    input.removeAttribute("hidden");
    input.classList.add("file-pick");
    input.setAttribute("aria-hidden", "true");
    input.tabIndex = -1;
    if (!input.parentNode) document.body.appendChild(input);
    try { input.value = ""; } catch (e) {}
    input.setAttribute("accept", ".epub,.txt,.md,.markdown,.fb2,.html,.htm,.xhtml,.cbz,.zip,application/epub+zip,text/plain,application/zip");
    input.onchange = async () => {
      const files = Array.from(input.files || []);
      try { input.value = ""; } catch (e) {}
      if (!files.length) return;
      await MR.importer.importFiles(files, {
        onDone: async () => {
          await ensureCoverUrls();
          refresh();
        },
      });
    };
    input.click();
  }

  async function ensureCoverUrls() {
    const s = state();
    try {
      const covers = await MR.db.getAll("covers");
      (covers || []).forEach((c) => {
        if (!c || !c.id || !c.blob) return;
        if (!s.coverUrls[c.id]) {
          try { s.coverUrls[c.id] = URL.createObjectURL(c.blob); } catch (e) {}
        }
      });
    } catch (e) {}
  }

  /* ---------------- 操作表 ---------------- */
  function openBookActions(id) {
    const book = findBook(id);
    if (!book) return;
    const pct = progressOf(book);
    const hasProgress = pct > 0 || book.lastReadAt;
    MR.ui.actionSheet(book.title || "书籍操作", [
      { label: hasProgress ? "继续阅读" : "开始阅读", icon: "read", value: "open" },
      { label: book.favorite ? "取消收藏" : "收藏", icon: book.favorite ? "starFill" : "star", value: "fav" },
      { label: book.finished ? "标为未读完" : "标为已读完", icon: "check", value: "finish" },
      { label: "设置分类", icon: "tag", hint: book.category || "未分类", value: "cat" },
      { label: "书籍详情", icon: "info", value: "info" },
      { label: "删除书籍", icon: "trash", danger: true, value: "del" },
    ]).then(async (act) => {
      if (!act) return;
      if (act === "open") { MR.reader.open(book.id); return; }
      if (act === "fav") {
        book.favorite = !book.favorite; book.updatedAt = Date.now();
        MR.store.persistBook(book); MR.ui.toast(book.favorite ? "已收藏" : "已取消收藏", "ok", 1200); refresh();
      } else if (act === "finish") {
        book.finished = !book.finished;
        if (book.finished) book.progress.percent = 100;
        else if (pct >= 100) book.progress.percent = 99;
        MR.store.persistBook(book); MR.ui.toast(book.finished ? "已标为读完" : "已标为未读完", "ok", 1200); refresh();
      } else if (act === "cat") {
        const cur = book.category || "";
        const cats = MR.store.state.settings.categories || [];
        const val = await MR.ui.prompt("设置分类", cur, { message: "输入分类名，留空表示未分类" + (cats.length ? "。已有：" + cats.slice(0, 6).join("、") : ""), placeholder: "例如：小说、技术、收藏", okText: "保存" });
        if (val === null) return;
        const c = String(val).trim();
        book.category = c;
        if (c && !cats.includes(c)) { cats.push(c); MR.store.state.settings.categories = cats; MR.store.saveSettings(); }
        MR.store.persistBook(book); MR.ui.toast(c ? "已归入「" + c + "」" : "已清除分类", "ok", 1200); refresh();
      } else if (act === "info") {
        openBookDetail(book);
      } else if (act === "del") {
        const ok = await MR.ui.confirm("删除这本书？", "《" + book.title + "》的正文、书签与划线笔记将一并删除，无法恢复。", { okText: "删除", danger: true });
        if (!ok) return;
        await deleteBook(book);
      }
    });
  }

  function openBookDetail(book) {
    const rows = [
      ["书名", book.title || "未命名"],
      ["作者", book.author || "佚名"],
      ["格式", book.format || "—"],
      ["章节", (book.chapterCount || 0) + " 章"],
      ["字数", U.fmtWords(book.wordCount || 0)],
      ["阅读进度", Math.round(progressOf(book)) + "%" + (book.progress && book.progress.chapterTitle ? " · " + book.progress.chapterTitle : "")],
      ["书签", (book.bookmarks || []).length + " 个"],
      ["划线笔记", (book.highlights || []).length + " 条"],
      ["分类", book.category || "未分类"],
      ["收藏", book.favorite ? "是" : "否"],
      ["导入时间", U.fmtDate(book.addedAt, true)],
      ["最近阅读", book.lastReadAt ? U.fmtDate(book.lastReadAt, true) : "尚未阅读"],
      ["文件大小", U.fmtSize(book.size || 0)],
      ["源文件", book.sourceName || "—"],
    ];
    const html = '<div class="set-card" style="box-shadow:none;background:transparent;padding:0">' + rows.map(([k, v]) =>
      '<div class="set-row" style="padding:10px 2px"><div class="set-text"><b style="font-weight:400;color:var(--ink-2);font-size:13px">' + esc(k) + "</b></div><div class=\"set-val\" style=\"font-size:13px;max-width:62%;overflow-wrap:anywhere\">" + esc(String(v)) + "</div></div>").join("") + "</div>";
    MR.ui.openSheet({ title: "书籍详情", html });
  }

  async function deleteBook(book) {
    const s = state();
    try { await MR.db.delBook(book.id); } catch (e) {}
    if (s.coverUrls[book.id]) { try { URL.revokeObjectURL(s.coverUrls[book.id]); } catch (e) {} delete s.coverUrls[book.id]; }
    s.library = s.library.filter((b) => b.id !== book.id);
    if (s.stats && s.stats.books) { delete s.stats.books[book.id]; MR.store.persistStats(); }
    if (s.settings.lastBook === book.id) { s.settings.lastBook = ""; MR.store.saveSettings(); }
    MR.ui.toast("已删除《" + book.title + "》");
    refresh();
  }

  function refresh() {
    const view = document.getElementById("view");
    if (view && ui.root === view && state().view === "library") render(view);
  }

  function openForBook(bookId) {
    const book = findBook(bookId);
    if (book) openBookActions(bookId);
  }

  /* ---------------- 搜索页 ---------------- */
  const HIST_KEY = "moread.search.v1";
  let srchEl = null, srchOpen = false, hotSeed = 0;

  function readHistory() {
    try { const a = JSON.parse(localStorage.getItem(HIST_KEY) || "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string").slice(0, 8) : []; } catch (e) { return []; }
  }
  function pushHistory(q) {
    q = String(q || "").trim();
    if (!q) return;
    const arr = readHistory().filter((x) => x !== q);
    arr.unshift(q);
    try { localStorage.setItem(HIST_KEY, JSON.stringify(arr.slice(0, 8))); } catch (e) {}
  }
  function hotTerms() {
    const seen = new Set(); const out = [];
    const list = state().library.slice();
    if (hotSeed) list.sort(() => Math.sin(hotSeed++) - 0.5);
    for (const b of list) {
      const t = String(b.title || "").trim();
      if (!t || seen.has(t)) continue;
      seen.add(t);
      out.push(t.length > 10 ? t.slice(0, 10) + "…" : t);
      if (out.length >= 6) break;
    }
    return out;
  }
  function hl(text, q) {
    const t = String(text || "");
    if (!q) return esc(t);
    const i = t.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return esc(t);
    return esc(t.slice(0, i)) + "<em>" + esc(t.slice(i, i + q.length)) + "</em>" + esc(t.slice(i + q.length));
  }
  function searchResults(q) {
    const scope = (srchEl && srchEl.querySelector("#srchScope").value) || "title";
    const qq = q.trim().toLowerCase();
    return state().library.filter((b) => {
      const hay = scope === "author" ? String(b.author || "") : scope === "category" ? String(b.category || "") : String(b.title || "") + " " + String(b.author || "");
      return hay.toLowerCase().includes(qq);
    });
  }
  function renderSearchBody() {
    const body = srchEl.querySelector("#srchBody");
    const q = (srchEl.querySelector("#srchInput").value || "").trim();
    const scope = srchEl.querySelector("#srchScope").value;
    const foot = srchEl.querySelector("#srchFoot");
    if (foot) foot.textContent = scope === "source" ? "结果来自已启用的书源" : "以下结果仅为书架内数据";
    if (scope === "source") { renderSourceSearch(q); return; }
    if (!q) {
      const hot = hotTerms(); const hist = readHistory();
      let h = "";
      if (hot.length) {
        h += '<div class="srch-sec-head"><h4>热门搜索</h4><button class="hot-refresh" id="srchHotRefresh" aria-label="换一批">' + MR.icon("refresh") + "</button></div>" +
          '<div class="srch-pills">' + hot.map((t) => '<button class="srch-pill hot" data-sq="' + esc(t) + '">' + esc(t) + "</button>").join("") + "</div>";
      }
      if (hist.length) {
        h += '<div class="srch-sec-head"><h4>搜索历史</h4><button id="srchHistClear" aria-label="清空历史">' + MR.icon("trash") + "</button></div>" +
          '<div class="srch-pills">' + hist.map((t) => '<button class="srch-pill" data-sq="' + esc(t) + '">' + esc(t) + "</button>").join("") + "</div>";
      }
      if (!hot.length && !hist.length) h = '<div class="srch-empty">书架还是空的，导入书籍后即可搜索。</div>';
      body.innerHTML = h;
      const rf = body.querySelector("#srchHotRefresh");
      if (rf) rf.addEventListener("click", () => { hotSeed = Date.now() % 1000 + 1; renderSearchBody(); });
      const hc = body.querySelector("#srchHistClear");
      if (hc) hc.addEventListener("click", () => { try { localStorage.removeItem(HIST_KEY); } catch (e) {} renderSearchBody(); });
      body.querySelectorAll("[data-sq]").forEach((b) => b.addEventListener("click", () => {
        srchEl.querySelector("#srchInput").value = b.dataset.sq;
        renderSearchBody();
      }));
      return;
    }
    const hits = searchResults(q);
    if (!hits.length) {
      body.innerHTML = '<div class="srch-empty">没有找到「' + esc(q) + '」相关的书。<br>换个关键词试试。</div>';
      return;
    }
    body.innerHTML = '<div class="srch-found">为您找到 ' + hits.length + ' 本</div>' + hits.map((b) =>
      '<div class="srch-hit-book" data-bid="' + esc(b.id) + '">' +
        '<div class="book-cover">' + coverHtml(b) + "</div>" +
        '<div class="srch-hit-main">' +
          '<div class="srch-hit-title">' + hl(b.title || "未命名", q) + "</div>" +
          '<div class="srch-hit-author">' + esc(b.author || "佚名") + "</div>" +
          '<div class="srch-hit-desc">' + esc(U.fmtWords(b.wordCount || 0)) + " · " + (b.chapterCount || 0) + " 章 · " + esc(b.format || "") + "</div>" +
        "</div>" +
      "</div>").join("");
    body.querySelectorAll(".srch-hit-book").forEach((el) => el.addEventListener("click", () => {
      pushHistory(q);
      closeSearch();
      MR.reader.open(el.dataset.bid);
    }));
  }
  function ensureSearchEl() {
    if (srchEl) return;
    srchEl = document.createElement("section");
    srchEl.className = "srch-page";
    srchEl.id = "srchPage";
    srchEl.setAttribute("aria-hidden", "true");
    srchEl.innerHTML =
      '<div class="srch-head">' +
        '<div class="srch-bar">' +
          '<span class="srch-scope"><span id="srchScopeLabel">书籍</span>' + MR.icon("down") +
            '<select id="srchScope" aria-label="搜索范围"><option value="title">书籍</option><option value="author">作者</option><option value="category">分类</option><option value="source">书源</option></select></span>' +
          '<input id="srchInput" type="search" placeholder="搜索书架" autocomplete="off">' +
        "</div>" +
        '<button class="srch-cancel" id="srchCancel">取消</button>' +
      "</div>" +
      '<div class="srch-body" id="srchBody"></div>' +
      '<div class="srch-foot" id="srchFoot">以下结果仅为书架内数据</div>';
    document.body.appendChild(srchEl);
    srchEl.querySelector("#srchCancel").addEventListener("click", closeSearch);
    const inp = srchEl.querySelector("#srchInput");
    let t = null, composing = false;
    inp.addEventListener("compositionstart", () => { composing = true; });
    inp.addEventListener("compositionend", () => { composing = false; renderSearchBody(); });
    inp.addEventListener("input", () => { if (composing) return; clearTimeout(t); t = setTimeout(renderSearchBody, 120); });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { pushHistory(inp.value); renderSearchBody(); } });
    srchEl.querySelector("#srchScope").addEventListener("change", (e) => {
      srchEl.querySelector("#srchScopeLabel").textContent = { title: "书籍", author: "作者", category: "分类", source: "书源" }[e.target.value] || "书籍";
      renderSearchBody();
    });
  }
  let srchToken = 0;
  async function renderSourceSearch(q) {
    const body = srchEl.querySelector("#srchBody");
    const bindMgr = () => { const b = body.querySelector("#srchGoMgr"); if (b) b.addEventListener("click", () => MR.booksource.openManager()); };
    if (!q) {
      body.innerHTML = '<div class="srch-empty">输入书名，搜索已启用书源中的书籍。<br><br><button class="btn sm" id="srchGoMgr">管理书源</button></div>';
      bindMgr();
      return;
    }
    const token = ++srchToken;
    body.innerHTML = '<div class="srch-empty">正在搜索书源…</div>';
    let r;
    try { r = await MR.booksource.searchAll(q); } catch (e) {
      body.innerHTML = '<div class="srch-empty">搜索失败：' + esc(String((e && e.message) || e)) + "</div>";
      return;
    }
    if (token !== srchToken) return;
    if (!r.hits.length) {
      body.innerHTML = '<div class="srch-empty">没有搜到「' + esc(q) + '」。<br>试试其他关键词，或导入更多书源。<br><br><button class="btn sm" id="srchGoMgr">管理书源</button></div>';
      bindMgr();
      return;
    }
    body.innerHTML = '<div class="srch-found">为您找到 ' + r.hits.length + ' 本（书源）</div>' + r.hits.map((h, i) =>
      '<div class="srch-hit-book" data-hit="' + i + '">' +
        '<div class="book-cover">' + (h.cover ? '<img src="' + esc(h.cover) + '" alt="" draggable="false">' : "") + "</div>" +
        '<div class="srch-hit-main">' +
          '<div class="srch-hit-title">' + hl(h.name, q) + "</div>" +
          '<div class="srch-hit-author">' + esc(h.author || "佚名") + " · " + esc(h.sourceName) + "</div>" +
          '<div class="srch-hit-desc">' + esc(h.intro || h.lastChapter || "") + "</div>" +
        "</div>" +
      "</div>").join("") +
      '<div class="srch-foot" style="position:static;padding:10px 0 0">' + (r.errors.length ? r.errors.length + " 个书源失败 · " : "") + (r.skipped ? r.skipped + " 个含JS规则跳过 · " : "") + "点击书籍可加入书架</div>";
    body.querySelectorAll("[data-hit]").forEach((el) => el.addEventListener("click", () => {
      pushHistory(q);
      MR.booksource.openBookDetail(r.hits[Number(el.dataset.hit)]);
    }));
  }

  function openSearch() {
    ensureSearchEl();
    srchOpen = true;
    srchEl.classList.add("show");
    srchEl.setAttribute("aria-hidden", "false");
    renderSearchBody();
    setTimeout(() => srchEl.querySelector("#srchInput").focus(), 280);
  }
  function closeSearch() {
    if (!srchOpen) return false;
    srchOpen = false;
    srchEl.classList.remove("show");
    srchEl.setAttribute("aria-hidden", "true");
    MR.store.applyAppearance();
    return true;
  }

  MR.library = { render, refresh, openImport, openBookActions, ensureCoverUrls, coverHtml, progressOf, openForBook, openSearch, closeSearch, searchOpen: () => srchOpen };
  return MR.library;
})();