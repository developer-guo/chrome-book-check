/* global chrome */
(function () {
  "use strict";

  var SITE = "https://book.guo.gx.cn";
  var LIST_CONCURRENCY = 3;

  function text(el) {
    return el ? String(el.textContent || "").replace(/\s+/g, " ").trim() : "";
  }

  function meta(sel, attr) {
    var el = document.querySelector(sel);
    if (!el) return "";
    return (attr ? el.getAttribute(attr) : el.content) || "";
  }

  function cleanIsbn(raw) {
    return String(raw || "").replace(/[^0-9Xx]/g, "");
  }

  /* ---------- Douban ---------- */

  function isDoubanSubjectPage() {
    return (
      location.hostname === "book.douban.com" &&
      /^\/subject\/\d+\/?$/.test(location.pathname)
    );
  }

  function extractAuthorFromInfo() {
    var fromMeta = meta('meta[property="book:author"]', "content");
    if (fromMeta) {
      return String(fromMeta).replace(/\s+/g, " ").trim().slice(0, 200);
    }

    var info = document.querySelector("#info");
    if (!info) return "";

    var pl = info.querySelectorAll("span.pl");
    var authorSpan = null;
    for (var j = 0; j < pl.length; j++) {
      if (text(pl[j]).indexOf("作者") === 0) {
        authorSpan = pl[j];
        break;
      }
    }
    if (authorSpan) {
      var authorLinks = [];
      var cur = authorSpan.nextSibling;
      while (cur) {
        if (cur.nodeType === 1) {
          var tag = (cur.tagName || "").toLowerCase();
          if (tag === "br") break;
          if (
            tag === "span" &&
            (cur.classList.contains("pl") ||
              /作者|译者|出版社|出版年|页数|定价|装帧|丛书|ISBN|原作名|副标题/.test(
                text(cur)
              ))
          ) {
            break;
          }
          if (tag === "a") {
            var t = text(cur);
            if (t) authorLinks.push(t);
          } else if (cur.querySelectorAll) {
            var nested = cur.querySelectorAll("a");
            for (var k = 0; k < nested.length; k++) {
              var nt = text(nested[k]);
              if (nt) authorLinks.push(nt);
            }
          }
        }
        cur = cur.nextSibling;
      }
      if (authorLinks.length) return authorLinks.join("/").slice(0, 200);
    }

    var infoText = info.innerText || info.textContent || "";
    var m = infoText.match(/作者\s*[:：]\s*([^\n]+)/);
    if (m) {
      return m[1]
        .replace(/\s+/g, " ")
        .replace(/\s*\/\s*/g, "/")
        .trim()
        .slice(0, 200);
    }
    return "";
  }

  function extractDoubanSubject() {
    if (!isDoubanSubjectPage()) return null;

    var title =
      text(document.querySelector('h1 span[property="v:itemreviewed"]')) ||
      text(document.querySelector("#wrapper h1 span")) ||
      meta('meta[property="og:title"]', "content") ||
      "";

    title = title.replace(/\s*\(豆瓣\)\s*$/, "").trim();
    if (!title) return null;

    var isbn = "";
    var isbnMeta =
      meta('meta[property="book:isbn"]', "content") ||
      meta('meta[name="isbn"]', "content");
    if (isbnMeta) isbn = cleanIsbn(isbnMeta);
    if (!isbn) {
      var info = document.querySelector("#info");
      if (info) {
        var infoText = info.innerText || info.textContent || "";
        var m =
          infoText.match(/ISBN[:：\s]*([0-9X\-–—\s]{10,20})/i) ||
          infoText.match(/\b(97[89][\d\-–—\s]{10,16}\d)\b/);
        if (m) isbn = cleanIsbn(m[1]);
      }
    }

    return {
      title: title,
      isbn: isbn || "",
      author: extractAuthorFromInfo() || "",
      link: String(location.href || "").split("#")[0].slice(0, 500),
      source: "douban"
    };
  }

  /* ---------- Z-Library (mirrors) ---------- */

  var ZLIB_HOSTS = {
    "z-library.biz": 1,
    "z-library.bz": 1,
    "z-library.sk": 1,
    "z-lib.sk": 1,
    "z-library.im": 1,
    "1lib.sk": 1,
    "z-lib.gd": 1,
    "z-lib.gl": 1,
    "z-lib.by": 1,
    "z-library.website": 1,
    "zlib.bz": 1,
    "z-library.qa": 1
  };

  function isZlibHost() {
    var host = String(location.hostname || "").toLowerCase();
    return !!ZLIB_HOSTS[host];
  }

  function isZLibraryBookPage() {
    if (!isZlibHost()) return false;
    return /^\/book\//i.test(location.pathname || "");
  }

  function isZLibrarySearchPage() {
    if (!isZlibHost()) return false;
    // /s/<query> 与 /category/<id>（分类列表，DOM 同搜索结果）
    var path = location.pathname || "";
    return /^\/s\//i.test(path) || /^\/category\//i.test(path);
  }

  function extractZLibraryIsbnFromRoot(root) {
    var scope = root || document;
    var blocks = scope.querySelectorAll(
      "div.bookProperty.property_isbn, div.bookProperty.property_isbn_10, div.bookProperty.property_isbn_13"
    );
    var isbn13 = "";
    var isbn10 = "";
    var combined = "";

    for (var i = 0; i < blocks.length; i++) {
      var block = blocks[i];
      var label = text(block.querySelector(".property_label"));
      var value = text(block.querySelector(".property_value"));
      if (!value) continue;
      var cleaned = cleanIsbn(value);
      if (!cleaned) continue;
      if (/ISBN\s*13/i.test(label) || /isbn.?13/i.test(block.className || "")) {
        if (!isbn13) isbn13 = cleaned;
      } else if (
        /ISBN\s*10/i.test(label) ||
        /isbn.?10/i.test(block.className || "")
      ) {
        if (!isbn10) isbn10 = cleaned;
      } else if (/ISBN/i.test(label)) {
        if (!combined) combined = cleaned;
      } else if (!combined) {
        combined = cleaned;
      }
    }

    if (!isbn13 && !isbn10 && !combined) {
      var props = scope.querySelectorAll("div.bookProperty");
      for (var p = 0; p < props.length; p++) {
        var lab = text(props[p].querySelector(".property_label"));
        var val = text(props[p].querySelector(".property_value"));
        if (!val || !/ISBN/i.test(lab)) continue;
        var c = cleanIsbn(val);
        if (!c) continue;
        if (/ISBN\s*13/i.test(lab)) {
          if (!isbn13) isbn13 = c;
        } else if (/ISBN\s*10/i.test(lab)) {
          if (!isbn10) isbn10 = c;
        } else if (!combined) {
          combined = c;
        }
      }
    }

    if (!isbn13 && !isbn10 && !combined && scope !== document) {
      var cardText = scope.innerText || scope.textContent || "";
      var m =
        cardText.match(/ISBN[:：\s]*([0-9X\-–—\s]{10,20})/i) ||
        cardText.match(/\b(97[89][\d\-–—\s]{10,16}\d)\b/);
      if (m) return cleanIsbn(m[1]);
    }

    return isbn13 || combined || isbn10 || "";
  }

  function extractZLibraryIsbn() {
    return extractZLibraryIsbnFromRoot(document);
  }

  function extractZLibraryBook() {
    if (!isZLibraryBookPage()) return null;

    var titleEl =
      document.querySelector('h1[itemprop="name"]') ||
      document.querySelector("h1");
    var title = text(titleEl);
    if (!title) return null;

    var authorNodes = document.querySelectorAll('[itemprop="author"]');
    var authors = [];
    for (var i = 0; i < authorNodes.length; i++) {
      var a = text(authorNodes[i]);
      var nameEl =
        authorNodes[i].querySelector('[itemprop="name"]') ||
        authorNodes[i].querySelector("a") ||
        null;
      if (nameEl) {
        var nt = text(nameEl);
        if (nt) a = nt;
      }
      if (a && authors.indexOf(a) === -1) authors.push(a);
    }

    return {
      title: title,
      isbn: extractZLibraryIsbn(),
      author: authors.join("/").slice(0, 200),
      link: String(location.href || "").split("#")[0].slice(0, 500),
      source: "zlib"
    };
  }

  function absoluteBookUrl(href) {
    if (!href) return "";
    try {
      return new URL(href, location.origin).href.split("#")[0].slice(0, 500);
    } catch (e) {
      return String(href).split("#")[0].slice(0, 500);
    }
  }

  function titleFromHref(href) {
    if (!href) return "";
    try {
      var seg = decodeURIComponent(String(href).split("/").pop() || "");
      return seg.replace(/\.html?$/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
    } catch (e) {
      return "";
    }
  }

  function titleHasSubtitleSep(title) {
    if (!title) return false;
    // Colon / dash-with-spaces / fullwidth comma-ish subtitle markers
    if (/[:：,，]/.test(title)) return true;
    if (/\s[-–—]\s/.test(title)) return true;
    return false;
  }

  /**
   * Quality title: from open shadow (.title / volume[title] / z-cover[title]),
   * or has subtitle separators, or differs from href slug title.
   */
  function hasQualityTitle(meta) {
    if (!meta || !meta.title) return false;
    if (meta.titleSource === "shadow") return true;
    if (titleHasSubtitleSep(meta.title)) return true;
    var hrefTitle = "";
    if (meta.bookCard) {
      hrefTitle = titleFromHref(meta.bookCard.getAttribute("href") || "");
    } else if (meta.link) {
      try {
        hrefTitle = titleFromHref(meta.link);
      } catch (e) {}
    }
    if (hrefTitle && meta.title.replace(/\s+/g, " ").trim() !== hrefTitle) return true;
    return false;
  }

  function extractZLibrarySearchItem(card) {
    if (!card) return null;

    var bookCard = card.querySelector("z-bookcard");
    var shadow = bookCard && bookCard.shadowRoot ? bookCard.shadowRoot : null;

    // Prefer open-shadow title/author when available; always mount in light DOM for list.
    if (bookCard) {
      var title = "";
      var titleEl = null;
      var author = "";
      var titleSource = "";

      if (shadow) {
        titleEl =
          shadow.querySelector("div.title") ||
          shadow.querySelector(".title") ||
          null;
        title = text(titleEl);
        if (title) titleSource = "shadow";

        if (!title) {
          var vol =
            shadow.querySelector("div.volume.main[title]") ||
            shadow.querySelector(".volume.main[title]") ||
            shadow.querySelector("[title].volume");
          if (vol) {
            title = (vol.getAttribute("title") || "").replace(/\s+/g, " ").trim();
            if (title) {
              titleSource = "shadow";
              if (!titleEl) titleEl = vol;
            }
          }
        }

        if (!title) {
          var cover =
            shadow.querySelector("z-cover[title]") ||
            shadow.querySelector("z-cover");
          if (cover) {
            var coverTitle = (cover.getAttribute("title") || "").replace(/\s+/g, " ").trim();
            if (coverTitle) {
              title = coverTitle;
              titleSource = "shadow";
              if (!titleEl) titleEl = cover;
            }
          }
        }

        var authorEl = shadow.querySelector("div.author") || shadow.querySelector(".author");
        author = text(authorEl);
        if (authorEl) {
          var authorLinks = authorEl.querySelectorAll("a");
          if (authorLinks.length) {
            var parts = [];
            for (var ai = 0; ai < authorLinks.length; ai++) {
              var at = text(authorLinks[ai]);
              if (at && parts.indexOf(at) === -1) parts.push(at);
            }
            if (parts.length) author = parts.join("/");
          }
        }
        if (!author) {
          var coverAuth = shadow.querySelector("z-cover[author]");
          if (coverAuth) {
            author = (coverAuth.getAttribute("author") || "").replace(/\s+/g, " ").trim();
          }
        }
      }

      var href = bookCard.getAttribute("href") || "";
      if (!href && shadow) {
        var shA = shadow.querySelector('a[href^="/book/"]');
        if (shA) href = shA.getAttribute("href") || "";
      }
      if (!title) {
        title = titleFromHref(href);
        if (title) titleSource = "href";
      }
      if (!title) {
        var visible = text(card.querySelector(".book-info"));
        if (visible) {
          title = visible.slice(0, 200);
          titleSource = "visible";
        }
      }
      if (!title) return null;

      var isbnAttr = cleanIsbn(bookCard.getAttribute("isbn") || "");
      return {
        title: title,
        isbn: isbnAttr || extractZLibraryIsbnFromRoot(card) || "",
        author: (author || "").slice(0, 200),
        link: absoluteBookUrl(href),
        source: "zlib",
        titleEl: titleEl,
        shadowRoot: shadow,
        bookCard: bookCard,
        mountInShadow: false,
        titleSource: titleSource
      };
    }

    // Older mirrors: itemprop / h3
    var titleElOld =
      card.querySelector('[itemprop="name"]') ||
      card.querySelector("h3 a") ||
      card.querySelector("h3") ||
      null;
    var titleOld = text(titleElOld);
    if (!titleOld) return null;

    var authorNodes = card.querySelectorAll(
      '.authors a[itemprop="author"], [itemprop="author"]'
    );
    var authors = [];
    for (var i = 0; i < authorNodes.length; i++) {
      var a = text(authorNodes[i]);
      if (a && authors.indexOf(a) === -1) authors.push(a);
    }

    var bookA = card.querySelector('a[href^="/book/"]');
    if (!bookA && titleElOld && titleElOld.closest) {
      var wrapA = titleElOld.closest("a");
      if (wrapA && /^\/book\//i.test(wrapA.getAttribute("href") || "")) {
        bookA = wrapA;
      }
    }
    var linkOld = bookA
      ? absoluteBookUrl(bookA.getAttribute("href") || bookA.href)
      : "";

    return {
      title: titleOld,
      isbn: extractZLibraryIsbnFromRoot(card),
      author: authors.join("/").slice(0, 200),
      link: linkOld,
      source: "zlib",
      titleEl: titleElOld,
      shadowRoot: null,
      bookCard: null,
      mountInShadow: false,
      titleSource: "dom"
    };
  }


  /* ---------- OceanofPDF ---------- */

  function isOceanHost() {
    var host = String(location.hostname || "").toLowerCase();
    return host === "oceanofpdf.com" || host === "www.oceanofpdf.com";
  }

  /** Detail: /authors/{slug}/pdf-...-download/ or pdf-epub-...-download/; not bare /authors/{slug}/ */
  function isOceanDetailPage() {
    if (!isOceanHost()) return false;
    var path = location.pathname || "";
    if (/^\/authors\/[^/]+\/pdf(?:-epub)?-[^/]*download\/?$/i.test(path)) {
      return true;
    }
    try {
      if (
        document.body &&
        document.body.classList &&
        document.body.classList.contains("single-post") &&
        /^\/authors\//i.test(path) &&
        /download\/?$/i.test(path)
      ) {
        return true;
      }
    } catch (e) {}
    return false;
  }

  function isOceanSearchPage() {
    if (!isOceanHost()) return false;
    var q = String(location.search || "");
    return /(?:^|[?&])s=/.test(q);
  }

  function isOceanCategoryPage() {
    if (!isOceanHost()) return false;
    return /^\/category\//i.test(location.pathname || "");
  }

  function isOceanListPage() {
    return isOceanSearchPage() || isOceanCategoryPage();
  }

  /** Read "Label: value" from entry-content <li><strong>Label:</strong> value</li> */
  function oceanEntryLiValue(labelRe) {
    var lis = document.querySelectorAll("div.entry-content li");
    for (var i = 0; i < lis.length; i++) {
      var li = lis[i];
      var strong = li.querySelector("strong");
      var lab = text(strong);
      if (!lab || !labelRe.test(lab)) continue;
      var full = text(li);
      var rest = full;
      if (lab && full.indexOf(lab) === 0) {
        rest = full.slice(lab.length).replace(/^[\s:：]+/, "").trim();
      } else {
        // clone without strong
        var clone = li.cloneNode(true);
        var s2 = clone.querySelector("strong");
        if (s2) s2.remove();
        rest = text(clone);
      }
      return rest;
    }
    return "";
  }

  function cleanOceanDirtyTitle(raw) {
    var t = String(raw || "").replace(/\s+/g, " ").trim();
    t = t.replace(/^\[(?:PDF|EPUB)\]\s*/i, "");
    t = t.replace(/^\[(?:PDF|EPUB)\]\s*/i, "");
    t = t.replace(/\s+Download\s*$/i, "").trim();
    return t;
  }

  function extractOceanDetail() {
    if (!isOceanDetailPage()) return null;

    var title = oceanEntryLiValue(/^Full\s+Book\s+Name\s*:?\s*$/i);
    var author = oceanEntryLiValue(/^Author\s+Name\s*:?\s*$/i);
    var isbnRaw = oceanEntryLiValue(/^ISBN\s*#?\s*:?\s*$/i);
    // Do NOT use meta[name=author] — site staff pen name

    if (!title) {
      title =
        cleanOceanDirtyTitle(text(document.querySelector("h1.entry-title"))) ||
        cleanOceanDirtyTitle(meta('meta[property="og:title"]', "content")) ||
        "";
    }
    if (!title) return null;

    var link = "";
    var canon = document.querySelector('link[rel="canonical"]');
    if (canon) link = (canon.getAttribute("href") || "").trim();
    if (!link) link = String(location.href || "");
    link = link.split("#")[0].slice(0, 500);

    return {
      title: title,
      isbn: cleanIsbn(isbnRaw) || "",
      author: (author || "").slice(0, 200),
      link: link,
      source: "oceanofpdf"
    };
  }

  function extractOceanAuthorFromCard(card) {
    if (!card) return "";
    var metaEl =
      card.querySelector("div.postmetainfo") ||
      card.querySelector(".postmetainfo") ||
      null;
    if (metaEl) {
      var html = metaEl.innerHTML || "";
      // Author: Name<br> or Author: Name
      var m = html.match(/Author\s*:\s*([\s\S]*?)(?:<br\s*\/?>|$)/i);
      if (m) {
        var a = String(m[1] || "")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        if (a) return a.slice(0, 200);
      }
      var plain = text(metaEl);
      var m2 = plain.match(/Author\s*:\s*(.+?)(?:\s+Language:|\s+Genre:|$)/i);
      if (m2) return m2[1].replace(/\s+/g, " ").trim().slice(0, 200);
    }
    // Fallback: "… Download by <strong>Author</strong>"
    var content =
      card.querySelector("div.entry-content") ||
      card.querySelector(".entry-content");
    if (content) {
      var strongs = content.querySelectorAll("strong");
      for (var i = 0; i < strongs.length; i++) {
        var prev = strongs[i].previousSibling;
        var prevText = "";
        while (prev) {
          if (prev.nodeType === 3) {
            prevText = String(prev.textContent || "") + prevText;
          } else if (prev.nodeType === 1) {
            break;
          }
          prev = prev.previousSibling;
        }
        if (/Download\s+by\s*$/i.test(prevText) || /by\s*$/i.test(prevText)) {
          var nm = text(strongs[i]);
          if (nm) return nm.slice(0, 200);
        }
      }
      var ct = text(content);
      var m3 = ct.match(/Download\s+by\s+([^.]+?)(?:\.|$)/i);
      if (m3) return m3[1].replace(/\s+/g, " ").trim().slice(0, 200);
    }
    return "";
  }

  function extractOceanListItem(card) {
    if (!card) return null;
    var titleA =
      card.querySelector("h2.entry-title a.entry-title-link") ||
      card.querySelector("h2.entry-title a") ||
      card.querySelector(".entry-title a") ||
      null;
    var title = text(titleA);
    if (!title) return null;
    title = cleanOceanDirtyTitle(title);
    if (!title) return null;

    var href = titleA ? titleA.getAttribute("href") || titleA.href || "" : "";
    var link = absoluteBookUrl(href);
    // drop #more-… fragments already handled by absoluteBookUrl (#)

    var titleEl = card.querySelector("h2.entry-title") || titleA;

    return {
      title: title,
      isbn: "",
      author: extractOceanAuthorFromCard(card),
      link: link,
      source: "oceanofpdf",
      titleEl: titleEl,
      titleLink: titleA
    };
  }


  /* ---------- Unified page routing ---------- */

  function extractPageMeta() {
    if (isDoubanSubjectPage()) return extractDoubanSubject();
    if (isZLibraryBookPage()) return extractZLibraryBook();
    if (isOceanDetailPage()) return extractOceanDetail();
    return null;
  }

  function isSupportedBookPage() {
    return (
      isDoubanSubjectPage() || isZLibraryBookPage() || isOceanDetailPage()
    );
  }

  /* ---------- URLs / dismiss ---------- */

  function introUrl(slug) {
    return SITE + "/book?slug=" + encodeURIComponent(slug);
  }

  function requestUrl(title, author, link) {
    var params = [];
    params.push(
      "title=" + encodeURIComponent(String(title || "").slice(0, 200))
    );
    if (author) {
      params.push(
        "author=" + encodeURIComponent(String(author).slice(0, 200))
      );
    }
    if (link) {
      params.push("link=" + encodeURIComponent(String(link).slice(0, 500)));
    }
    return SITE + "/requests.html?" + params.join("&");
  }

  function searchUrl(title) {
    var q = String(title || "").trim().slice(0, 200);
    return SITE + "/" + (q ? "?q=" + encodeURIComponent(q) : "");
  }

  function dismissKey() {
    return "bwDismissed:" + location.pathname;
  }

  function sessionDismissed() {
    try {
      return sessionStorage.getItem(dismissKey()) === "1";
    } catch (e) {
      return false;
    }
  }

  function setDismissed() {
    try {
      sessionStorage.setItem(dismissKey(), "1");
    } catch (e) {}
  }

  function removeUi() {
    var nodes = document.querySelectorAll(".bw-book-root");
    for (var i = 0; i < nodes.length; i++) nodes[i].remove();
  }

  function openLink(url) {
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function makeActionBtn(label, cls, onClick) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bw-book-action " + cls;
    btn.textContent = label;
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  function attachDismiss(root, opts) {
    opts = opts || {};
    root.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (opts.sessionDismiss !== false) setDismissed();
      root.remove();
    });
  }

  /**
   * @param {object} state
   * @param {{ placement?: 'corner'|'inline', getLiveMeta?: function, sessionDismiss?: boolean }} opts
   */
  function buildHitBadge(state, opts) {
    opts = opts || {};
    var placement = opts.placement || "corner";
    var root = document.createElement("div");
    root.className =
      "bw-book-root" +
      (placement === "inline"
        ? " bw-book-root--inline"
        : " bw-book-root--corner");
    root.setAttribute("data-bw", "1");

    var badge = document.createElement("button");
    badge.type = "button";
    badge.className = "bw-book-badge";
    badge.setAttribute("data-state", "hit");

    var dot = document.createElement("span");
    dot.className = "bw-book-dot";
    badge.appendChild(dot);

    var label = document.createElement("span");
    label.className = "bw-book-label";
    label.textContent = state.label;
    badge.appendChild(label);
    root.appendChild(badge);

    var panel = null;
    var needsPanel = state.matches && state.matches.length > 1;

    if (needsPanel) {
      panel = document.createElement("div");
      panel.className = "bw-book-panel";
      panel.setAttribute("data-open", "0");

      var head = document.createElement("div");
      head.className = "bw-book-panel-head";
      var ptitle = document.createElement("div");
      ptitle.className = "bw-book-panel-title";
      ptitle.textContent = "已收录 · 选择简介";
      head.appendChild(ptitle);
      var close = document.createElement("button");
      close.type = "button";
      close.className = "bw-book-close";
      close.setAttribute("aria-label", "关闭面板");
      close.textContent = "×";
      close.addEventListener("click", function (e) {
        e.stopPropagation();
        panel.setAttribute("data-open", "0");
      });
      head.appendChild(close);
      panel.appendChild(head);

      var list = document.createElement("ul");
      list.className = "bw-book-list";
      state.matches.forEach(function (m) {
        var li = document.createElement("li");
        var a = document.createElement("a");
        a.className = "bw-book-item";
        a.href = introUrl(m.slug);
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        var t = document.createElement("div");
        t.className = "bw-book-item-title";
        t.textContent = m.title;
        a.appendChild(t);
        var metaEl = document.createElement("div");
        metaEl.className = "bw-book-item-meta";
        metaEl.textContent = "打开简介页";
        a.appendChild(metaEl);
        li.appendChild(a);
        list.appendChild(li);
      });
      panel.appendChild(list);

      var dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "bw-book-dismiss";
      dismiss.textContent = "本次关闭";
      dismiss.addEventListener("click", function (e) {
        e.stopPropagation();
        if (opts.sessionDismiss !== false) setDismissed();
        root.remove();
      });
      panel.appendChild(dismiss);
      root.appendChild(panel);
    }

    badge.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (state.matches.length === 1) {
        openLink(introUrl(state.matches[0].slug));
        return;
      }
      if (panel) {
        var open = panel.getAttribute("data-open") === "1";
        panel.setAttribute("data-open", open ? "0" : "1");
      }
    });

    attachDismiss(root, opts);
    return root;
  }

  function buildDualActions(state, opts) {
    opts = opts || {};
    var placement = opts.placement || "corner";
    var getLiveMeta =
      typeof opts.getLiveMeta === "function"
        ? opts.getLiveMeta
        : function () {
            return extractPageMeta();
          };

    var root = document.createElement("div");
    root.className =
      "bw-book-root bw-book-root--dual" +
      (placement === "inline"
        ? " bw-book-root--inline"
        : " bw-book-root--corner");
    root.setAttribute("data-bw", "1");

    if (state.kind === "loading") {
      var loading = document.createElement("span");
      loading.className = "bw-book-badge";
      loading.setAttribute("data-state", "loading");
      var dot = document.createElement("span");
      dot.className = "bw-book-dot";
      loading.appendChild(dot);
      var lab = document.createElement("span");
      lab.className = "bw-book-label";
      lab.textContent = "查找中…";
      loading.appendChild(lab);
      root.appendChild(loading);
      return root;
    }

    if (state.kind === "error" && placement !== "inline") {
      var tip = document.createElement("span");
      tip.className = "bw-book-badge";
      tip.setAttribute("data-state", "error");
      tip.title = "书目暂不可用，可点扩展图标刷新；仍可去搜索或求书";
      var tipDot = document.createElement("span");
      tipDot.className = "bw-book-dot";
      tip.appendChild(tipDot);
      var tipLab = document.createElement("span");
      tipLab.className = "bw-book-label";
      tipLab.textContent = "书目暂不可用";
      tip.appendChild(tipLab);
      root.appendChild(tip);
    }

    var actions = document.createElement("span");
    actions.className = "bw-book-actions";

    actions.appendChild(
      makeActionBtn("去搜索", "bw-book-action--search", function () {
        var live = getLiveMeta();
        var title = (live && live.title) || state.queryTitle || "";
        openLink(searchUrl(title));
      })
    );
    actions.appendChild(
      makeActionBtn("求书", "bw-book-action--request", function () {
        var live = getLiveMeta();
        var title = (live && live.title) || state.queryTitle || "";
        var author = (live && live.author) || state.queryAuthor || "";
        var link =
          (live && live.link) ||
          state.queryLink ||
          String(location.href || "").split("#")[0].slice(0, 500);
        openLink(requestUrl(title, author, link));
      })
    );
    root.appendChild(actions);

    attachDismiss(root, opts);
    return root;
  }

  function buildUi(state, opts) {
    if (state.kind === "hit") return buildHitBadge(state, opts);
    return buildDualActions(state, opts);
  }

  function mountCorner(node) {
    if (!node) return false;
    var body = document.body;
    if (!body) return false;
    body.appendChild(node);
    return true;
  }

  function insertAfter(anchor, node) {
    if (!anchor || !anchor.parentNode || !node) return false;
    if (anchor.nextSibling) {
      anchor.parentNode.insertBefore(node, anchor.nextSibling);
    } else {
      anchor.parentNode.appendChild(node);
    }
    return true;
  }

  function hitLabel(matches) {
    var n = matches && matches.length ? matches.length : 0;
    var base = "已收录";
    if (n > 1) base = base + " · " + n + " 本";
    return { kind: "hit", label: base };
  }

  function matchOne(metaInfo, cb) {
    chrome.runtime.sendMessage(
      {
        type: "BW_MATCH",
        title: metaInfo.title,
        isbn: metaInfo.isbn || "",
        source: metaInfo.source || "douban"
      },
      function (res) {
        if (chrome.runtime.lastError) {
          cb({
            kind: "error",
            label: "书目暂不可用",
            queryTitle: metaInfo.title,
            queryAuthor: metaInfo.author || "",
            queryLink: metaInfo.link || ""
          });
          return;
        }
        if (!res || res.unavailable || !res.ok) {
          cb({
            kind: "error",
            label: "书目暂不可用",
            queryTitle: metaInfo.title,
            queryAuthor: metaInfo.author || "",
            queryLink: metaInfo.link || ""
          });
          return;
        }
        if (res.matches && res.matches.length) {
          var hl = hitLabel(res.matches);
          cb({
            kind: hl.kind,
            label: hl.label,
            matches: res.matches,
            confidence: res.confidence || "high",
            queryTitle: metaInfo.title,
            queryAuthor: metaInfo.author || "",
            queryLink: metaInfo.link || ""
          });
          return;
        }
        cb({
          kind: "miss",
          label: "可求书",
          matches: [],
          confidence: "none",
          queryTitle: metaInfo.title,
          queryAuthor: metaInfo.author || "",
          queryLink: metaInfo.link || ""
        });
      }
    );
  }

  /* ---------- Detail page (corner) ---------- */

  function runBookPage() {
    var metaInfo = extractPageMeta();
    if (!metaInfo) return;
    if (sessionDismissed()) return;

    removeUi();
    var loading = buildUi(
      {
        kind: "loading",
        label: "查找中…",
        queryTitle: metaInfo.title,
        queryAuthor: metaInfo.author,
        queryLink: metaInfo.link
      },
      { placement: "corner" }
    );
    if (!mountCorner(loading)) return;

    matchOne(metaInfo, function (state) {
      if (sessionDismissed()) return;
      removeUi();
      var node = buildUi(state, { placement: "corner" });
      mountCorner(node);
    });
  }

  /* ---------- Search list (inline after title) ---------- */


  /** Compact styles for badges mounted inside z-bookcard open shadow (content.css does not pierce). */
  var SHADOW_BADGE_CSS =
    '.bw-book-root{position:relative;display:inline-flex;align-items:center;gap:8px;margin-left:8px;vertical-align:middle;z-index:20;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;font-size:17px;line-height:1.35;color:#1a1a1a;pointer-events:none;max-width:min(420px,70vw);flex-wrap:wrap;box-sizing:border-box}' +
    '.bw-book-root *,.bw-book-root *::before,.bw-book-root *::after{box-sizing:border-box}' +
    '.bw-book-badge,.bw-book-panel,.bw-book-close,.bw-book-action,.bw-book-actions,.bw-book-dismiss{pointer-events:auto}' +
    '.bw-book-badge{display:inline-flex;align-items:center;gap:8px;padding:2px 10px;border-radius:999px;border:1px solid rgba(0,0,0,.08);background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.06);cursor:pointer;user-select:none;font:inherit;font-size:17px;font-weight:600;line-height:1.35}' +
    '.bw-book-badge[data-state="hit"]{background:#ecfdf3;border-color:#abefc6;color:#067647}' +
    '.bw-book-badge[data-state="loading"],.bw-book-badge[data-state="error"]{background:#f8fafc;border-color:#e2e8f0;color:#475569;cursor:default}' +
    '.bw-book-dot{width:8px;height:8px;border-radius:50%;background:currentColor;flex-shrink:0;opacity:.85}' +
    '.bw-book-label{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:17px}' +
    '.bw-book-actions{display:inline-flex;align-items:center;gap:8px}' +
    '.bw-book-action{display:inline-flex;align-items:center;padding:2px 10px;border-radius:999px;border:1px solid rgba(0,0,0,.1);background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.06);cursor:pointer;user-select:none;font:inherit;font-size:17px;font-weight:600;line-height:1.35}' +
    '.bw-book-action--search{background:#eff6ff;border-color:#bfdbfe;color:#1d4ed8}' +
    '.bw-book-action--request{background:#fff7ed;border-color:#fdc6a0;color:#9a3412}' +
    '.bw-book-panel{position:absolute;left:0;right:auto;top:calc(100% + 6px);bottom:auto;width:min(400px,calc(100vw - 32px));max-height:min(40vh,360px);overflow:auto;background:#fff;border:1px solid rgba(0,0,0,.08);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.16);padding:10px;display:none;text-align:left;z-index:30}' +
    '.bw-book-panel[data-open="1"]{display:block}' +
    '.bw-book-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}' +
    '.bw-book-panel-title{font-weight:700;font-size:20px}' +
    '.bw-book-close{border:none;background:transparent;color:#64748b;cursor:pointer;font-size:24px;line-height:1;padding:2px 6px;border-radius:6px}' +
    '.bw-book-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}' +
    '.bw-book-item{display:block;width:100%;text-align:left;text-decoration:none;color:#0f172a;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;cursor:pointer}' +
    '.bw-book-item-title{font-weight:600;font-size:20px}' +
    '.bw-book-item-meta{margin-top:2px;font-size:17px;color:#64748b}' +
    '.bw-book-dismiss{margin-top:8px;width:100%;border:none;background:transparent;color:#64748b;font-size:17px;cursor:pointer;padding:4px}';


  function ensureShadowBadgeStyles(shadowRoot) {
    if (!shadowRoot) return;
    if (shadowRoot.querySelector("style[data-bw-style]")) return;
    var style = document.createElement("style");
    style.setAttribute("data-bw-style", "1");
    style.textContent = SHADOW_BADGE_CSS;
    shadowRoot.appendChild(style);
  }

  function findSearchCards() {
    var box = document.querySelector("#searchResultBox");
    if (!box) return [];
    var cards = box.querySelectorAll(
      ".book-item.resItemBoxBooks, .resItemBoxBooks, .resItemBox, div[class*='resItemBox']"
    );
    var out = [];
    var seen = [];
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      if (seen.indexOf(c) !== -1) continue;
      if (c.hasAttribute("hidden")) continue;
      if (c.getAttribute("aria-hidden") === "true") continue;
      seen.push(c);
      out.push(c);
    }
    return out;
  }

  function shadowTitleReady(shadow) {
    if (!shadow) return false;
    var titleEl =
      shadow.querySelector("div.title") || shadow.querySelector(".title") || null;
    if (text(titleEl)) return true;
    var vol =
      shadow.querySelector("div.volume.main[title]") ||
      shadow.querySelector(".volume.main[title]") ||
      shadow.querySelector("[title].volume");
    if (vol) {
      var t = (vol.getAttribute("title") || "").replace(/\s+/g, " ").trim();
      if (t) return true;
    }
    var cover = shadow.querySelector("z-cover[title]") || shadow.querySelector("z-cover");
    if (cover) {
      var ct = (cover.getAttribute("title") || "").replace(/\s+/g, " ").trim();
      if (ct) return true;
    }
    return false;
  }

  /** Soft wait for quality (shadow) title before matching on href slug. */
  var searchSoftWaitUntil = 0;

  function cardReady(card) {
    if (!card) return false;
    var meta = extractZLibrarySearchItem(card);
    return !!(meta && meta.title);
  }

  /**
   * Within soft window: if we only have href-derived title and shadow may still
   * paint a real title, wait. Do not treat href-only as ready.
   */
  function cardNeedsWait(card) {
    if (!card) return false;
    if (Date.now() >= searchSoftWaitUntil) return false;
    var bc = card.querySelector("z-bookcard");
    if (!bc) return false;
    var meta = extractZLibrarySearchItem(card);
    if (!meta || !meta.title) return true;
    if (hasQualityTitle(meta)) return false;
    // href-only (or weak) title: wait if shadow missing or not ready yet
    if (!bc.shadowRoot || !shadowTitleReady(bc.shadowRoot)) return true;
    return false;
  }

  function cardAlreadyMarked(card) {
    if (card.getAttribute("data-bw") === "1") return true;
    if (card.querySelector(".bw-book-root")) return true;
    var bc = card.querySelector("z-bookcard");
    if (bc && bc.shadowRoot && bc.shadowRoot.querySelector(".bw-book-root")) {
      return true;
    }
    return false;
  }

  function clearSearchCardMark(card) {
    if (!card) return;
    card.removeAttribute("data-bw");
    card.removeAttribute("data-bw-title");
    var roots = card.querySelectorAll(".bw-book-root");
    for (var i = 0; i < roots.length; i++) {
      try {
        roots[i].remove();
      } catch (e) {}
    }
    var bc = card.querySelector("z-bookcard");
    if (bc && bc.shadowRoot) {
      var sroots = bc.shadowRoot.querySelectorAll(".bw-book-root");
      for (var j = 0; j < sroots.length; j++) {
        try {
          sroots[j].remove();
        } catch (e2) {}
      }
    }
  }

  function normTitleKey(t) {
    return String(t || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  /** If a later pass finds a better title than the one we matched, rematch. */
  function maybeUpgradeSearchCard(card) {
    if (!card || card.getAttribute("data-bw") !== "1") return false;
    var prev = card.getAttribute("data-bw-title") || "";
    var meta = extractZLibrarySearchItem(card);
    if (!meta || !meta.title) return false;
    if (!hasQualityTitle(meta)) return false;
    if (prev && normTitleKey(prev) === normTitleKey(meta.title)) return false;
    // Stored href-only (or different) title → clear and rematch with quality title
    clearSearchCardMark(card);
    return true;
  }

  function mountSearchBadge(metaInfo, node) {
    if (!metaInfo || !node) return false;
    // List strategy: always light DOM — after z-bookcard, else after titleEl, else append card
    if (metaInfo.bookCard && insertAfter(metaInfo.bookCard, node)) return true;
    if (metaInfo.titleEl && metaInfo.titleEl.getRootNode() === document && insertAfter(metaInfo.titleEl, node)) {
      return true;
    }
    var host = metaInfo.bookCard && metaInfo.bookCard.closest
      ? metaInfo.bookCard.closest(".book-item, .resItemBoxBooks, .resItemBox")
      : null;
    if (host) {
      host.appendChild(node);
      return true;
    }
    return false;
  }

  function processSearchCard(card, done) {
    if (!card) {
      done();
      return;
    }
    // Rematch when href-only mark can upgrade to shadow quality title
    if (card.getAttribute("data-bw") === "1") {
      if (!maybeUpgradeSearchCard(card)) {
        done();
        return;
      }
    } else if (cardAlreadyMarked(card)) {
      done();
      return;
    }
    if (cardNeedsWait(card)) {
      done();
      return;
    }
    var metaInfo = extractZLibrarySearchItem(card);
    if (!metaInfo || !metaInfo.title) {
      done();
      return;
    }
    // Still in soft window with only href title and open shadow expected — skip match
    if (Date.now() < searchSoftWaitUntil && !hasQualityTitle(metaInfo)) {
      var bc = card.querySelector("z-bookcard");
      if (bc && (!bc.shadowRoot || !shadowTitleReady(bc.shadowRoot))) {
        done();
        return;
      }
    }

    var getLiveMeta = function () {
      return extractZLibrarySearchItem(card);
    };

    var loading = buildUi(
      {
        kind: "loading",
        label: "查找中…",
        queryTitle: metaInfo.title,
        queryAuthor: metaInfo.author,
        queryLink: metaInfo.link
      },
      { placement: "inline", sessionDismiss: false, getLiveMeta: getLiveMeta }
    );
    if (!mountSearchBadge(metaInfo, loading)) {
      try {
        card.appendChild(loading);
      } catch (e) {
        done();
        return;
      }
    }
    card.setAttribute("data-bw", "1");
    card.setAttribute("data-bw-title", metaInfo.title);

    matchOne(metaInfo, function (state) {
      if (!card.isConnected) {
        done();
        return;
      }
      if (loading.parentNode) loading.remove();
      var live = extractZLibrarySearchItem(card) || metaInfo;
      // If title improved before callback, rematch once with better title
      if (
        live &&
        live.title &&
        hasQualityTitle(live) &&
        normTitleKey(live.title) !== normTitleKey(metaInfo.title)
      ) {
        card.setAttribute("data-bw-title", live.title);
        matchOne(live, function (state2) {
          if (!card.isConnected) {
            done();
            return;
          }
          var node2 = buildUi(state2, {
            placement: "inline",
            sessionDismiss: false,
            getLiveMeta: getLiveMeta
          });
          if (!mountSearchBadge(live, node2)) {
            card.appendChild(node2);
          }
          done();
        });
        return;
      }
      var node = buildUi(state, {
        placement: "inline",
        sessionDismiss: false,
        getLiveMeta: getLiveMeta
      });
      if (!mountSearchBadge(live, node)) {
        card.appendChild(node);
      }
      done();
    });
  }

  function runSearchListPass() {
    if (!isZLibrarySearchPage()) return;
    var box = document.querySelector("#searchResultBox");
    if (!box) return;

    var cards = findSearchCards();
    var pending = [];
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      if (c.getAttribute("data-bw") === "1") {
        if (maybeUpgradeSearchCard(c)) pending.push(c);
        continue;
      }
      if (!cardAlreadyMarked(c)) pending.push(c);
    }
    if (!pending.length) return;

    var idx = 0;
    var active = 0;

    function next() {
      while (active < LIST_CONCURRENCY && idx < pending.length) {
        active++;
        var card = pending[idx++];
        processSearchCard(card, function () {
          active--;
          next();
        });
      }
    }
    next();
  }

  var searchObserver = null;
  var searchTimer = null;

  function scheduleSearchPass() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      searchTimer = null;
      runSearchListPass();
    }, 250);
  }

  function observeSearchList() {
    var box = document.querySelector("#searchResultBox");
    if (!box) return;
    if (searchObserver) return;
    searchObserver = new MutationObserver(function () {
      scheduleSearchPass();
    });
    searchObserver.observe(box, { childList: true, subtree: true });
  }

  function runSearchPage() {
    searchSoftWaitUntil = Date.now() + 1800;
    runSearchListPass();
    observeSearchList();

    // customElements may be null (typeof "object") — never bare-access whenDefined
    var ce = typeof customElements !== "undefined" ? customElements : null;
    if (ce && typeof ce.whenDefined === "function") {
      try {
        ce.whenDefined("z-bookcard").then(function () {
          scheduleSearchPass();
        });
      } catch (e) {}
    }

    var delays = [300, 800, 1500, 2000, 4000, 6000];
    for (var di = 0; di < delays.length; di++) {
      setTimeout(runSearchListPass, delays[di]);
    }
  }


  /* ---------- OceanofPDF list (search / category) ---------- */

  function findOceanListCards() {
    var root =
      document.querySelector("main#genesis-content") ||
      document.querySelector("#genesis-content") ||
      document.querySelector("main.content") ||
      document;
    var cards = root.querySelectorAll(
      "article.entry, article.post.entry, article.type-post"
    );
    var out = [];
    var seen = [];
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      if (seen.indexOf(c) !== -1) continue;
      if (c.hasAttribute("hidden")) continue;
      if (c.getAttribute("aria-hidden") === "true") continue;
      // skip if nested somehow
      if (!c.querySelector("h2.entry-title a, .entry-title a")) continue;
      seen.push(c);
      out.push(c);
    }
    return out;
  }

  function oceanCardAlreadyMarked(card) {
    if (!card) return true;
    if (card.getAttribute("data-bw") === "1") return true;
    if (card.querySelector(".bw-book-root")) return true;
    return false;
  }

  function mountOceanListBadge(metaInfo, node) {
    if (!metaInfo || !node) return false;
    // Prefer after h2.entry-title (inline next to title), else after title link
    if (metaInfo.titleEl && insertAfter(metaInfo.titleEl, node)) return true;
    if (metaInfo.titleLink && insertAfter(metaInfo.titleLink, node)) return true;
    return false;
  }

  function processOceanListCard(card, done) {
    if (!card) {
      done();
      return;
    }
    if (oceanCardAlreadyMarked(card)) {
      done();
      return;
    }
    var metaInfo = extractOceanListItem(card);
    if (!metaInfo || !metaInfo.title) {
      done();
      return;
    }

    var getLiveMeta = function () {
      return extractOceanListItem(card);
    };

    var loading = buildUi(
      { kind: "loading", matches: [] },
      { placement: "inline", sessionDismiss: false, getLiveMeta: getLiveMeta }
    );
    if (!mountOceanListBadge(metaInfo, loading)) {
      card.appendChild(loading);
    }
    card.setAttribute("data-bw", "1");

    matchOne(metaInfo, function (state) {
      var live = extractOceanListItem(card) || metaInfo;
      var existing = card.querySelector(".bw-book-root");
      if (existing) {
        try {
          existing.remove();
        } catch (e) {}
      }
      var node = buildUi(state, {
        placement: "inline",
        sessionDismiss: false,
        getLiveMeta: getLiveMeta
      });
      if (!mountOceanListBadge(live, node)) {
        card.appendChild(node);
      }
      done();
    });
  }

  var oceanListObserver = null;
  var oceanListTimer = null;

  function runOceanListPass() {
    if (!isOceanListPage()) return;
    var cards = findOceanListCards();
    var pending = [];
    for (var i = 0; i < cards.length; i++) {
      if (!oceanCardAlreadyMarked(cards[i])) pending.push(cards[i]);
    }
    if (!pending.length) return;

    var idx = 0;
    var active = 0;
    function next() {
      while (active < LIST_CONCURRENCY && idx < pending.length) {
        active++;
        var card = pending[idx++];
        processOceanListCard(card, function () {
          active--;
          next();
        });
      }
    }
    next();
  }

  function scheduleOceanListPass() {
    if (oceanListTimer) clearTimeout(oceanListTimer);
    oceanListTimer = setTimeout(function () {
      oceanListTimer = null;
      runOceanListPass();
    }, 250);
  }

  function observeOceanList() {
    var box =
      document.querySelector("main#genesis-content") ||
      document.querySelector("#genesis-content") ||
      document.querySelector("main.content") ||
      document.body;
    if (!box) return;
    if (oceanListObserver) return;
    oceanListObserver = new MutationObserver(function () {
      scheduleOceanListPass();
    });
    oceanListObserver.observe(box, { childList: true, subtree: true });
  }

  function runOceanListPage() {
    runOceanListPass();
    observeOceanList();
    var delays = [300, 800, 1500, 3000];
    for (var di = 0; di < delays.length; di++) {
      setTimeout(runOceanListPass, delays[di]);
    }
  }


  function boot() {
    if (isSupportedBookPage()) {
      runBookPage();
      return;
    }
    if (isZLibrarySearchPage()) {
      runSearchPage();
      return;
    }
    if (isOceanListPage()) {
      runOceanListPage();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
