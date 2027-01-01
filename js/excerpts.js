window.MR = window.MR || {};

/* 摘录与笔记：双栏 —— 左侧卡片列表（书签/摘录/划线），右侧原文位置预览 */
MR.excerpts = (function () {
  const U = MR.util;
  const esc = U.esc;
  const state = () => MR.store.state;

  const ui = { bookId: "", type: "", query: "", root: null, selected: "" };
  const KIND_LABEL = { bookmark: "书签", note: "摘录", highlight: "划线" };

  function allItems() {
    const items = [];
    state().library.forEach((book) => {
      (book.highlights || []).forEach((h) => items.push({ key: "h:" + h.id, kind: h.note ? "note" : "highlight", book, d: h, ts: h.createdAt || 0 }));
      (book.bookmarks || []).forEach((b) => items.push({ key: "b:" + b.id, kind: "bookmark", book, d: b, ts: b.createdAt || 0 }));
    });
    items.sort((a, b) => b.ts - a.ts);
    return items;
  }
  function filtered(items) {
    const q = ui.query.trim().toLowerCase();
    return items.filter((it) => {
      if (ui.bookId && it.book.id !== ui.bookId) return false;
      if (ui.type && it.kind !== ui.type) return false;
      if (q) {
        const hay = [it.book.title, it.book.author, it.d.text, it.d.excerpt, it.d.note].filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
  function textOf(it) { return it.kind === "bookmark" ? (it.d.excerpt || "") : (it.d.text || ""); }
  function chapterName(book, ch) {
    if (book.progress && book.progress.chapter === ch && book.progress.chapterTitle) return book.progress.chapterTitle;
    return "第 " + ((Number(ch) || 0) + 1) + " 章";
  }
  function fmtTime(at) {
    if (!at) return "";
    const d = new Date(at);
    const now = new Date();
    const day = (x) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
    const diff = Math.round((new Date(day(now)) - new Date(day(d))) / 86400000);
    if (diff <= 0) return "今天";
    if (diff === 1) return "昨天";
    if (diff === 2) return "前天";
    if (diff < 7) return `${diff} 天前`;
    return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
  }

  function cardHtml(it) {
    const t = textOf(it);
    return '<article class="ee-card' + (ui.selected === it.key ? " active" : "") + '" data-key="' + esc(it.key) + '">' +
      '<div class="ee-card-head"><span class="ee-kind ' + it.kind + '">' + KIND_LABEL[it.kind] + '</span><b class="ee-book">' + esc(it.book.title || "未命名") + "</b></div>" +
      '<p class="ee-quote' + (t ? "" : " empty") + '">' + (t ? esc(t) : it.kind === "bookmark" ? "（无摘录的书签）" : "（空白划线）") + "</p>" +
      (it.d.note ? '<p class="ee-note">' + esc(it.d.note) + "</p>" : "") +
      '<div class="ee-card-foot"><span class="ee-time">' + (it.ts ? "时间：" + fmtTime(it.ts) : "") + '</span><span class="ee-acts">' +
        '<button class="ee-view" data-view="' + esc(it.key) + '">查看详情</button>' +
        '<button class="ee-del" data-del="' + esc(it.key) + '">删除</button>' +
      "</span></div></article>";
  }

  function render() {
    const root = ui.root;
    if (!root) return;
    const items = allItems();
    const list = filtered(items);
    const n = (k) => items.filter((x) => x.kind === k).length;
    const books = [];
    const seen = new Set();
    items.forEach((it) => { if (!seen.has(it.book.id)) { seen.add(it.book.id); books.push(it.book); } });

    root.innerHTML =
      '<div class="excerpts-view">' +
        '<div class="ee-left">' +
          '<h1 class="display ee-title">摘录与笔记</h1>' +
          '<div class="ee-filterrow">' +
            '<label class="ee-bookpick"><select id="eeBook" aria-label="按书筛选"><option value="">书籍</option>' +
              books.map((b) => '<option value="' + esc(b.id) + '"' + (ui.bookId === b.id ? " selected" : "") + ">" + esc(b.title || "未命名") + "</option>").join("") +
            "</select></label>" +
            '<div class="ee-stats"><span>' + n("bookmark") + "个书签</span><span>" + n("note") + "个摘录</span><span>" + n("highlight") + "个划线</span></div>" +
          "</div>" +
          '<div class="ee-list" id="eeList">' +
            (items.length
              ? (list.length ? list.slice(0, 400).map(cardHtml).join("") + (list.length > 400 ? '<div class="ee-more">仅显示前 400 条，复制仍包含全部 ' + list.length + " 条</div>" : "")
                : '<div class="ee-empty"><b>没有匹配的摘录</b><p>换个关键词，或把筛选改回「全部」。</p></div>')
              : '<div class="ee-empty"><b>还没有摘录</b><p>在阅读器里选中文字划线、写笔记或加书签，<br>它们会集中出现在这里。</p></div>') +
          "</div>" +
          '<div class="ee-tools">' +
            '<select id="eeType" aria-label="按类型筛选"><option value="">全部类型</option><option value="bookmark"' + (ui.type === "bookmark" ? " selected" : "") + ">书签</option><option value=\"note\"" + (ui.type === "note" ? " selected" : "") + ">摘录</option><option value=\"highlight\"" + (ui.type === "highlight" ? " selected" : "") + ">划线</option></select>" +
            '<input type="search" id="eeQ" placeholder="搜索摘录、笔记、书名或章节" value="' + esc(ui.query) + '">' +
            '<span class="ee-count">' + list.length + " / " + items.length + " 条</span>" +
            '<button class="btn sm ghost" data-copy="md">MD</button>' +
            '<button class="btn sm ghost" data-copy="txt">文本</button>' +
            '<button class="btn sm ghost" data-copy="json">JSON</button>' +
          "</div>" +
        "</div>" +
        '<aside class="ee-right">' +
          '<h2 class="ee-origin-title">原文位置</h2>' +
          '<div class="ee-origin" id="eeOrigin"></div>' +
          '<div class="ee-right-foot"><button class="ee-enter" id="eeEnter" hidden>进入阅读</button></div>' +
        "</aside>" +
      "</div>";

    renderOrigin(list);

    root.querySelector("#eeBook").addEventListener("change", (e) => { ui.bookId = e.target.value; render(); });
    root.querySelector("#eeType").addEventListener("change", (e) => { ui.type = e.target.value; render(); });
    let qt = null;
    root.querySelector("#eeQ").addEventListener("input", (e) => { clearTimeout(qt); const v = e.target.value; qt = setTimeout(() => { ui.query = v; render(); }, 140); });
    root.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => copyAs(b.dataset.copy, list)));
    root.querySelector("#eeList").addEventListener("click", (e) => {
      const del = e.target.closest("[data-del]");
      if (del) { removeItem(del.dataset.del); return; }
      const view = e.target.closest("[data-view]");
      const card = e.target.closest("[data-key]");
      const key = (view && view.dataset.view) || (card && card.dataset.key);
      if (!key) return;
      ui.selected = key;
      root.querySelectorAll(".ee-card").forEach((c) => c.classList.toggle("active", c.dataset.key === key));
      renderOrigin(list);
    });
    root.querySelector("#eeEnter").addEventListener("click", () => {
      const it = list.find((x) => x.key === ui.selected) || list[0];
      if (it) MR.reader.open(it.book.id, { chapter: it.d.chapter || 0 });
    });
  }

  function renderOrigin(list) {
    const box = ui.root.querySelector("#eeOrigin");
    const enter = ui.root.querySelector("#eeEnter");
    const it = list.find((x) => x.key === ui.selected) || list[0];
    if (!it) {
      box.innerHTML = '<div class="ee-origin-empty">选中左侧任意一条摘录，<br>这里会显示它的原文与笔记。</div>';
      enter.hidden = true;
      return;
    }
    ui.selected = it.key;
    enter.hidden = false;
    const t = textOf(it);
    box.innerHTML =
      '<div class="ee-origin-meta">《' + esc(it.book.title || "未命名") + "》 · " + esc(chapterName(it.book, it.d.chapter)) + "</div>" +
      '<div class="ee-origin-text">' + (t ? esc(t) : "（这条记录没有正文）") + "</div>" +
      (it.d.note ? '<div class="ee-origin-note"><b>笔记</b>' + esc(it.d.note) + "</div>" : "");
  }

  async function removeItem(key) {
    const it = allItems().find((x) => x.key === key);
    if (!it) return;
    const ok = await MR.ui.confirm("删除这条记录？", "《" + (it.book.title || "") + "》的" + KIND_LABEL[it.kind] + "将被移除，且不可恢复。", { okText: "删除", danger: true });
    if (!ok) return;
    const arr = it.kind === "bookmark" ? it.book.bookmarks : it.book.highlights;
    const i = (arr || []).findIndex((x) => x.id === it.d.id);
    if (i >= 0) arr.splice(i, 1);
    await MR.store.persistBook(it.book);
    if (ui.selected === key) ui.selected = "";
    MR.ui.toast("已删除", "ok", 1400);
    render();
  }

  function copyAs(kind, list) {
    if (!list.length) { MR.ui.toast("没有可复制的内容"); return; }
    let text = "";
    if (kind === "json") {
      text = JSON.stringify({ app: "MoRead", exportedAt: new Date().toISOString(), total: list.length, items: list.map((it) => ({ book: it.book.title, author: it.book.author, chapter: chapterName(it.book, it.d.chapter), kind: it.kind, text: textOf(it), note: it.d.note || "", createdAt: it.ts ? new Date(it.ts).toISOString() : "" })) }, null, 2);
    } else if (kind === "md") {
      const lines = ["# 摘录 · 墨悦", "", "> 共 " + list.length + " 条 · 导出于 " + new Date().toLocaleString("zh-CN"), ""];
      let last = "";
      list.forEach((it) => {
        if (it.book.title !== last) { last = it.book.title; lines.push("## 《" + last + "》" + (it.book.author ? " · " + it.book.author : ""), ""); }
        lines.push("### " + chapterName(it.book, it.d.chapter), "");
        const t = textOf(it);
        if (t) lines.push("> " + t.replace(/\n/g, "\n> "), "");
        if (it.d.note) lines.push("笔记：" + it.d.note, "");
        lines.push("*" + KIND_LABEL[it.kind] + (it.ts ? " · " + fmtTime(it.ts) : "") + "*", "");
      });
      text = lines.join("\n");
    } else {
      text = list.map((it) => "《" + it.book.title + "》 " + chapterName(it.book, it.d.chapter) + "\n" + textOf(it) + (it.d.note ? "\n笔记：" + it.d.note : "")).join("\n\n——\n\n");
    }
    const done = (ok) => MR.ui.toast(ok ? "已复制 " + list.length + " 条" : "复制失败，请检查剪贴板权限", ok ? "ok" : "err", 2200);
    function fallback() {
      try {
        const ta = document.createElement("textarea");
        ta.value = text; ta.style.position = "fixed"; ta.style.left = "-9999px";
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand("copy");
        ta.remove(); done(ok);
      } catch (e) { done(false); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => done(true)).catch(() => fallback());
    } else fallback();
  }

  function renderRoot(root) {
    ui.root = root;
    render();
  }

  MR.excerpts = { render: renderRoot };
  return MR.excerpts;
})();