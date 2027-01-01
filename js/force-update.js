/* 墨悦 Web · 强制更新（v1.17-1227c）
 * 解决 Safari / iOS 需要反复刷新才能拿到新网页文件的问题：
 * 1) 以 no-store + 随机参数拉取 version.json，和本机记录的构建号比对；
 * 2) 发现新版本（或用户点“强制更新”）时清空 CacheStorage、注销 Service Worker；
 * 3) 两段式带版本参数跳转：先带 ?_v=... 拿新资源，再回干净地址，确保旧缓存彻底失效；
 * 4) 启动、切回前台（focus / visibilitychange）、Safari bfcache 恢复（pageshow.persisted）以及每 60 秒都会自动检查。 */
(function () {
  "use strict";
  var VER_KEY = "moread_web_build_v1";
  var STAGE_KEY = "mr_force_stage";

  function cleanBase() {
    return location.href.split("#")[0].split("?")[0];
  }

  function purge() {
    var tasks = [];
    try {
      if (window.caches && caches.keys) {
        tasks.push(caches.keys().then(function (ks) {
          return Promise.all(ks.map(function (k) { return caches.delete(k); }));
        }));
      }
    } catch (e) {}
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        tasks.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
          return Promise.all(rs.map(function (r) { return r.unregister(); }));
        }));
      }
    } catch (e) {}
    return Promise.all(tasks).then(function () {}, function () {});
  }

  function readVersion() {
    var url = "./version.json?__cb=" + Date.now() + "_" + Math.random().toString(36).slice(2);
    return fetch(url, { cache: "no-store", headers: { "Cache-Control": "no-cache" } })
      .then(function (r) { if (!r.ok) throw new Error("version.json " + r.status); return r.json(); })
      .then(function (j) {
        return { version: String(j.version || ""), build: String(j.build || j.version || "") };
      });
  }

  function stored() { try { return localStorage.getItem(VER_KEY) || ""; } catch (e) { return ""; } }
  function save(v) { try { localStorage.setItem(VER_KEY, v); } catch (e) {} }

  function hardReload(token) {
    var base = cleanBase();
    var q = "?_v=" + encodeURIComponent(token) + "&_t=" + Date.now();
    try {
      if (sessionStorage.getItem(STAGE_KEY) === "1") {
        sessionStorage.setItem(STAGE_KEY, "0");
        q += "&_s=2";
      }
    } catch (e) {}
    location.replace(base + q);
  }

  function check(manual) {
    if (!window.fetch) return Promise.resolve(false);
    return readVersion().then(function (v) {
      var cur = v.version + "|" + v.build;
      var old = stored();
      if (old && old !== cur) {
        save(cur);
        return purge().then(function () {
          if (manual) { try { sessionStorage.setItem(STAGE_KEY, "1"); } catch (e) {} }
          hardReload(v.build || v.version || String(Date.now()));
          return true;
        });
      }
      if (!old) save(cur);
      return false;
    }).catch(function () { return false; });
  }

  function forceUpdate() {
    return purge().then(function () {
      try { localStorage.removeItem(VER_KEY); sessionStorage.setItem(STAGE_KEY, "1"); } catch (e) {}
      return readVersion().then(function (v) {
        hardReload(v.build || v.version || String(Date.now()));
        return true;
      }).catch(function () {
        hardReload(String(Date.now()));
        return true;
      });
    });
  }

  var inFlight = false;
  function softCheck() {
    if (inFlight || document.visibilityState === "hidden") return;
    inFlight = true;
    check(false).then(function () { inFlight = false; }, function () { inFlight = false; });
  }

  window.MRForceUpdate = forceUpdate;
  window.MRCheckWebUpdate = softCheck;

  setTimeout(softCheck, 900);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") softCheck(); });
  window.addEventListener("focus", softCheck);
  window.addEventListener("pageshow", function (e) { if (e.persisted) softCheck(); });
  setInterval(softCheck, 60000);

  // 清理地址栏中的刷新参数，保留其他业务参数
  try {
    if (/[?&]_v=/.test(location.search) && history.replaceState) {
      var clean = location.href.replace(/([?&])(_v|_t|_s)=[^&#]*/g, "$1").replace(/[?&]+$/, "").replace(/\?&/, "?").replace(/\?$/, "");
      history.replaceState(null, "", clean + location.hash);
    }
  } catch (e) {}
})();