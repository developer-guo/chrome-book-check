/* global chrome */
(function () {
  var statusEl = document.getElementById("status");
  var btn = document.getElementById("refresh");

  function fmtTime(ts) {
    if (!ts) return "尚无";
    try {
      return new Date(ts).toLocaleString("zh-CN", { hour12: false });
    } catch (e) {
      return String(ts);
    }
  }

  function renderStatus(info, extra) {
    var lines = [];
    lines.push("缓存书目：" + (info.catalogCount || 0) + " 本");
    lines.push("最近拉取：" + fmtTime(info.fetchedAt));
    if (info.updated) lines.push("站点 updated：" + info.updated);
    if (extra) lines.push(extra);
    statusEl.innerHTML = lines
      .map(function (l) {
        return "<div>" + l + "</div>";
      })
      .join("");
  }

  function load() {
    chrome.runtime.sendMessage({ type: "BW_GET_STATUS" }, function (res) {
      if (chrome.runtime.lastError || !res) {
        statusEl.textContent = "无法读取缓存状态";
        return;
      }
      renderStatus(res);
    });
  }

  btn.addEventListener("click", function () {
    btn.disabled = true;
    btn.textContent = "刷新中…";
    chrome.runtime.sendMessage({ type: "BW_REFRESH_CATALOG" }, function (res) {
      btn.disabled = false;
      btn.textContent = "刷新书目";
      if (chrome.runtime.lastError || !res) {
        statusEl.textContent = "刷新失败";
        return;
      }
      renderStatus(
        {
          catalogCount: res.catalogCount,
          fetchedAt: res.fetchedAt
        },
        res.ok ? (res.stale ? "已用旧缓存（网络异常）" : "刷新成功") : "刷新失败：" + (res.error || "")
      );
    });
  });

  load();
})();
