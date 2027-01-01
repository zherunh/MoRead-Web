window.MR = window.MR || {};

/* 阅读统计：今日 / 累计 / 连续天数、近 30 天柱状图、12 时段热力图、书籍时长分布 */
MR.stats = (function () {
  const U = MR.util;
  const esc = U.esc;
  const state = () => MR.store.state;
  const SLOT_LABELS = ["0", "2", "4", "6", "8", "10", "12", "14", "16", "18", "20", "22"];

  function dayKeyOffset(daysAgo) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - daysAgo);
    return { key: U.dateKey(d), day: d.getDate(), label: (d.getMonth() + 1) + "/" + d.getDate() };
  }

  function render(root) {
    const s = state().stats || { days: {}, slots: {}, sessions: {}, words: {}, books: {} };
    const todayK = U.dateKey(Date.now());
    const yest = dayKeyOffset(1).key;
    const todaySec = s.days[todayK] || 0;
    const yestSec = s.days[yest] || 0;
    const totalSec = Object.values(s.days || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    const totalWords = Object.values(s.words || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    const totalSessions = Object.values(s.sessions || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    const streak = MR.store.streakDays();
    // 最长连续
    let best = 0;
    {
      const keys = Object.keys(s.days || {}).filter((k) => (s.days[k] || 0) > 0).sort();
      let run = 0, prev = null;
      keys.forEach((k) => {
        const d = new Date(k + "T12:00:00");
        if (prev && Math.round((d - prev) / 86400000) === 1) run++; else run = 1;
        prev = d; if (run > best) best = run;
      });
    }
    const activeDays = Object.keys(s.days || {}).filter((k) => (s.days[k] || 0) > 0).length;

    if (totalSec < 1 && totalWords < 1) {
      root.innerHTML = '<div class="empty"><div class="empty-ico">' + MR.icon("chart") + "</div><h3>还没有阅读数据</h3><p>打开任意一本书开始阅读，阅读时长、时段与书籍分布会自动记录在这里。</p></div>";
      return;
    }

    let html = "";
    // 头部 + 分享
    html += '<div class="stats-head"><div><h2 class="st-title">阅读统计</h2><p class="st-sub2">本地记录 · 只属于你的阅读足迹</p></div>' +
      '<button class="btn sm" id="stShare">' + MR.icon("share") + "分享图片</button></div>";
    // 四张统计卡
    html += '<div class="stat-grid">' +
      statCard("今日阅读", todaySec > 0 ? U.fmtShortDuration(todaySec) : "0<small>分钟</small>", todaySec >= yestSec ? (yestSec > 0 ? "比昨天多 " + U.fmtShortDuration(Math.max(0, todaySec - yestSec)) : "今天已开始阅读") : "昨天 " + U.fmtShortDuration(yestSec), "sun") +
      statCard("累计时长", U.fmtShortDuration(totalSec), "共阅读 " + activeDays + " 天 · " + totalSessions + " 次", "clock") +
      statCard("连续阅读", streak + "<small>天</small>", "最长连续 " + best + " 天", "flame") +
      statCard("累计字数", U.fmtWords(totalWords), totalSec > 60 ? "约 " + Math.round(totalWords / (totalSec / 60)) + " 字/分钟" : "按实际阅读估算", "type") +
    "</div>";

    // 近 7 天阅读折线（绿色曲线 + 深色圆点，纵轴小时）
    const WEEK_CN = ["日", "一", "二", "三", "四", "五", "六"];
    const week = [];
    let maxW = 0;
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i);
      const v = s.days[U.dateKey(d)] || 0;
      week.push({ label: WEEK_CN[d.getDay()], sec: v });
      if (v > maxW) maxW = v;
    }
    const maxH = Math.max(2, Math.ceil(maxW / 3600 / 2) * 2);
    const W = 320, H = 170, L = 30, R = 12, T = 12, B = 26;
    const xs = week.map((_, i) => L + (i * (W - L - R)) / 6);
    const ys = week.map((w) => T + (1 - w.sec / 3600 / maxH) * (H - T - B));
    let path = "M" + xs[0].toFixed(1) + " " + ys[0].toFixed(1);
    for (let i = 1; i < xs.length; i++) {
      const mx = ((xs[i - 1] + xs[i]) / 2).toFixed(1);
      path += " C" + mx + " " + ys[i - 1].toFixed(1) + ", " + mx + " " + ys[i].toFixed(1) + ", " + xs[i].toFixed(1) + " " + ys[i].toFixed(1);
    }
    const yTicks = [];
    for (let t = 0; t <= maxH; t += 2) yTicks.push(t);
    html += '<div class="chart-card"><h4>近 7 天阅读<span>单位：小时</span></h4>' +
      '<svg class="week-chart" viewBox="0 0 ' + W + " " + H + '" aria-hidden="true">' +
      xs.map((x) => '<line class="wc-grid" x1="' + x.toFixed(1) + '" y1="' + T + '" x2="' + x.toFixed(1) + '" y2="' + (H - B) + '"></line>').join("") +
      yTicks.map((t) => { const y = T + (1 - t / maxH) * (H - T - B); return '<text class="wc-y" x="' + (L - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end">' + t + "h</text>"; }).join("") +
      '<path class="wc-line" d="' + path + '"></path>' +
      xs.map((x, i) => '<circle class="wc-dot" cx="' + x.toFixed(1) + '" cy="' + ys[i].toFixed(1) + '" r="3.4"><title>' + week[i].label + " · " + U.fmtShortDuration(week[i].sec) + "</title></circle>").join("") +
      xs.map((x, i) => '<text class="wc-x" x="' + x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + week[i].label + "</text>").join("") +
      "</svg></div>";

    // 日均阅读卡
    let sum7 = 0;
    for (let i = 0; i < 7; i++) sum7 += s.days[dayKeyOffset(i).key] || 0;
    html += '<div class="avg-card"><div><div class="avg-t">日均阅读</div><div class="avg-s">每天阅读一点点，积少成多</div></div><b>' + U.fmtShortDuration(sum7 / 7) + "</b></div>";



    // 时段热力
    const slots = new Array(12).fill(0);
    for (let i = 29; i >= 0; i--) {
      const k = dayKeyOffset(i).key;
      const arr = s.slots[k];
      if (Array.isArray(arr)) arr.forEach((v, idx) => { if (idx < 12) slots[idx] += Number(v) || 0; });
    }
    const maxSlot = Math.max(1, ...slots);
    const peak = slots.indexOf(Math.max(...slots));
    html += '<div class="chart-card"><h4>阅读时段<span>' + (slots.some((v) => v > 0) ? "最常在 " + SLOT_LABELS[peak] + ":00–" + (Number(SLOT_LABELS[peak]) + 2) + ":00 阅读" : "暂无时段数据") + "</span></h4>" +
      '<div class="heat">' + slots.map((v) => {
        if (v <= 0) return '<div class="hcell" title="0 分钟"></div>';
        const r = v / maxSlot;
        const lv = r > 0.72 ? "l4" : r > 0.45 ? "l3" : r > 0.18 ? "l2" : "l1";
        return '<div class="hcell ' + lv + '" title="' + SLOT_LABELS[slots.indexOf(v)] + ' 点 · ' + U.fmtShortDuration(v) + '"></div>';
      }).join("") + "</div>" +
      '<div class="heat-labels"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>22:00</span></div></div>';

    // 书籍分布
    const booksArr = Object.entries(s.books || {}).map(([id, b]) => ({ id, seconds: Number(b.seconds) || 0, title: b.title || ((state().library.find((x) => x.id === id) || {}).title || "未知书籍"), sessions: b.sessions || 0 }))
      .filter((b) => b.seconds > 0).sort((a, b) => b.seconds - a.seconds);
    html += '<div class="chart-card"><h4>书籍阅读时长<span>' + (booksArr.length ? "共 " + booksArr.length + " 本" : "") + "</span></h4>";
    if (booksArr.length) {
      const top = booksArr.slice(0, 6);
      const maxB = Math.max(1, top[0].seconds);
      const sumB = booksArr.reduce((a, b) => a + b.seconds, 0) || 1;
      html += top.map((b) =>
        '<div class="dist-row"><span class="dr-name">' + esc(b.title) + '</span><div class="dr-track"><i style="width:' + Math.max(4, Math.round((b.seconds / maxB) * 100)) + '%"></i></div><span class="dr-val">' + U.fmtShortDuration(b.seconds) + "</span></div>").join("");
      const rest = sumB - top.reduce((a, b) => a + b.seconds, 0);
      if (rest > 0 || top.length > 1) html += '<div class="chart-card-foot" style="font-size:11.5px;color:var(--faint);margin-top:10px;text-align:right">占全部时长 ' + Math.round((top[0].seconds / sumB) * 100) + "% 来自《" + esc(top[0].title) + "》</div>";
    } else {
      html += '<div style="font-size:12.5px;color:var(--faint);padding:6px 0">暂无书籍时长记录</div>';
    }
    html += "</div>";



    root.innerHTML = html;
    bindShare(root, {
      totalSec, activeDays, totalSessions, streak,
      words: U.fmtWords(totalWords || 0),
      finished: (state().library || []).filter((b) => b.finished || (b.progress && b.progress.percent >= 100)).length,
      week: (function () {
        const out = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i);
          out.push({ label: "周" + "日一二三四五六"[d.getDay()], v: s.days[U.dateKey(d)] || 0 });
        }
        return out;
      })(),
    });
  }

  function statCard(label, valHtml, sub, ic) {
    return '<div class="stat-card"><div class="st-label">' + MR.icon(ic) + esc(label) + '</div><div class="st-val">' + valHtml + '</div><div class="st-sub">' + esc(sub) + "</div></div>";
  }

  /* ---------------- 分享图片 ---------------- */
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawReport(snap) {
    const W = 750, H = 1080;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#F1F2F4"; ctx.fillRect(0, 0, W, H);
    const ink = "#20221F", accent = "#66AF96", ink2 = "#5D564C", faint = "#9A9287";
    ctx.fillStyle = ink; ctx.font = "600 52px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.fillText("墨悦 · 阅读报告", 56, 118);
    ctx.fillStyle = faint; ctx.font = "24px sans-serif";
    const dt = new Date();
    ctx.fillText(dt.getFullYear() + "." + (dt.getMonth() + 1) + "." + dt.getDate() + " · 本地记录", 56, 158);
    ctx.fillStyle = "#FFFFFF"; roundRect(ctx, 56, 200, 638, 240, 28); ctx.fill();
    ctx.fillStyle = ink2; ctx.font = "26px sans-serif"; ctx.fillText("累计阅读时长", 96, 268);
    ctx.fillStyle = ink; ctx.font = "700 96px 'PingFang SC','Microsoft YaHei',sans-serif";
    const hrs = snap.totalSec / 3600;
    ctx.fillText(hrs >= 1 ? (Math.round(hrs * 10) / 10) + " h" : Math.round(snap.totalSec / 60) + " 分钟", 96, 386);
    ctx.fillStyle = faint; ctx.font = "26px sans-serif";
    ctx.fillText("共 " + snap.activeDays + " 天 · " + snap.totalSessions + " 次阅读", 96, 418);
    const cards = [["连续阅读", snap.streak + " 天"], ["累计字数", snap.words], ["已读完", snap.finished + " 本"]];
    cards.forEach(([label, val], i) => {
      const x = 56 + i * 216;
      ctx.fillStyle = "#FFFFFF"; roundRect(ctx, x, 472, 200, 150, 22); ctx.fill();
      ctx.fillStyle = ink2; ctx.font = "22px sans-serif"; ctx.fillText(label, x + 26, 522);
      ctx.fillStyle = ink; ctx.font = "600 40px sans-serif"; ctx.fillText(String(val), x + 26, 580);
    });
    ctx.fillStyle = "#FFFFFF"; roundRect(ctx, 56, 654, 638, 300, 28); ctx.fill();
    ctx.fillStyle = ink2; ctx.font = "26px sans-serif"; ctx.fillText("近 7 天", 96, 712);
    const bars = snap.week;
    const maxV = Math.max.apply(null, bars.map((b) => b.v).concat([600]));
    const bw = 52, gap = 38, bx0 = 96, by0 = 902;
    bars.forEach((b, i) => {
      const h = Math.max(8, Math.round((b.v / maxV) * 148));
      const x = bx0 + i * (bw + gap);
      ctx.fillStyle = b.v > 0 ? accent : "#E7E7E7";
      roundRect(ctx, x, by0 - h, bw, h, 10); ctx.fill();
      ctx.fillStyle = b.v > 0 ? ink2 : faint; ctx.font = "20px sans-serif";
      ctx.textAlign = "center"; ctx.fillText(b.label, x + bw / 2, by0 + 34); ctx.textAlign = "left";
    });
    ctx.fillStyle = faint; ctx.font = "24px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("MoRead · 探索未知之境，沉浸书海之中", W / 2, 1030); ctx.textAlign = "left";
    return cv;
  }
  function bindShare(root, snap) {
    const btn = root.querySelector("#stShare");
    if (!btn) return;
    btn.addEventListener("click", async () => {
      try {
        if (MR.bridge.haptic) MR.bridge.haptic();
        const cv = drawReport(snap);
        const url = cv.toDataURL("image/png");
        const done = await MR.bridge.shareImage(url, "墨悦 · 阅读报告");
        if (!done) MR.ui.toast("已生成图片", "ok", 1200);
      } catch (e) { MR.ui.toast("分享失败：" + e, "err", 2400); }
    });
  }

  MR.stats = { render };
  return MR.stats;
})();