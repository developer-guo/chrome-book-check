/**
 * Shared catalog matching for 带我看书 Chrome extension.
 * Works in service worker (importScripts) and Node tests.
 */
(function (root) {
  "use strict";

  function t2sMap() { return root.BW_T2S || {}; }

  var PUNCT_RE = /[\s\u3000\u00A0\-–—_·•.,，。!！?？:：;；'""''""（）()\[\]【】《》<>「」『』\/\\|@#$%^&*+=~`]+/g;
  var CJK_RE = /[\u4e00-\u9fff]/;
  var ISBN13_RE = /\b97[89][\d\-–—\s]{10,20}\d\b/g;
  var ISBN10_RE = /\b(?:\d[\d\-–—\s]{8,15}[\dXx])\b/g;
  // Trailing paren group: full-width or half-width, non-greedy last segment
  var TRAILING_PAREN_RE = /[（(][^（）()]*[）)]\s*$/;

  function toSimplified(str) {
    var map = t2sMap();
    var out = "";
    for (var i = 0; i < str.length; i++) {
      var ch = str.charAt(i);
      out += map[ch] || ch;
    }
    return out;
  }

  function normalizeTitle(raw) {
    if (!raw) return "";
    var s = String(raw);
    try {
      s = s.normalize("NFKC");
    } catch (e) {}
    s = toSimplified(s);
    s = s.toLowerCase();
    s = s.replace(PUNCT_RE, "");
    return s;
  }

  function normalizeIsbn(raw) {
    if (!raw) return "";
    var s = String(raw).toUpperCase().replace(/[^0-9X]/g, "");
    return s;
  }

  /**
   * Short title: Chinese text before full/half-width parentheses.
   * Do not take foreign language inside or outside parentheses.
   */
  function shortTitle(raw) {
    if (!raw) return "";
    var s = String(raw).trim();
    var idx = -1;
    var full = s.indexOf("（");
    var half = s.indexOf("(");
    if (full >= 0 && half >= 0) idx = Math.min(full, half);
    else if (full >= 0) idx = full;
    else if (half >= 0) idx = half;
    var head = idx >= 0 ? s.slice(0, idx).trim() : s;
    if (CJK_RE.test(head)) return head;
    // front is foreign; if paren holds Chinese, use Chinese-bearing inside as short
    if (idx >= 0) {
      var closeFull = s.indexOf("）", idx + 1);
      var closeHalf = s.indexOf(")", idx + 1);
      var end = -1;
      if (closeFull >= 0 && closeHalf >= 0) end = Math.min(closeFull, closeHalf);
      else if (closeFull >= 0) end = closeFull;
      else if (closeHalf >= 0) end = closeHalf;
      if (end > idx) {
        var inner = s.slice(idx + 1, end).trim();
        if (CJK_RE.test(inner)) return inner;
      }
    }
    return head || s;
  }

  /**
   * Strip one trailing parenthesis group (full or half width), e.g.
   * "The Book of Debugging（调试之书）" → "The Book of Debugging"
   */
  function baseTitle(raw) {
    if (!raw) return "";
    var s = String(raw).trim();
    return s.replace(TRAILING_PAREN_RE, "").trim();
  }

  /**
   * Main title: on top of baseTitle, for CJK titles take text before the first
   * full/half colon. Latin titles keep the colon (Z-Lib etc. use it as subtitle).
   * "人机沟通法则：理解数字世界的设计与形成" → "人机沟通法则"
   * "Docker: Complete Guide…" → unchanged (no bare "Docker")
   */
  function mainTitle(raw) {
    var base = baseTitle(raw);
    if (!base) return "";
    // Latin main titles: do not cut on colon (site-dependent subtitle marker)
    if (startsWithLatin(base)) return base;
    var idxFull = base.indexOf("：");
    var idxHalf = base.indexOf(":");
    var idx = -1;
    if (idxFull >= 0 && idxHalf >= 0) idx = Math.min(idxFull, idxHalf);
    else if (idxFull >= 0) idx = idxFull;
    else if (idxHalf >= 0) idx = idxHalf;
    if (idx >= 0) return base.slice(0, idx).trim();
    return base;
  }

  /**
   * Inner text of a trailing parenthesis group, if present.
   * "…（How to Speak Machine）" → "How to Speak Machine"
   */
  function parenInner(raw) {
    if (!raw) return "";
    var s = String(raw).trim();
    var m = s.match(TRAILING_PAREN_RE);
    if (!m) return "";
    var chunk = m[0];
    // strip outer paren chars
    return chunk.replace(/^[（(]/, "").replace(/[）)]\s*$/, "").trim();
  }

  function startsWithLatin(s) {
    return /^[A-Za-z]/.test(s || "");
  }

  /**
   * English main title: when title (or baseTitle) starts with Latin letters,
   * take text before the first subtitle/edition separator punctuation.
   * "Bootstrapping Microservices, Second Edition" → "Bootstrapping Microservices"
   * "Docker Deep Dive - Fifth Edition" → "Docker Deep Dive"
   * Does NOT cut on ":" / "：" (Z-Lib Latin colon is subtitle; cutting → bare "Docker").
   * Does not treat word-internal dots (Node.js) as separators.
   */
  function engMain(raw) {
    if (!raw) return "";
    var full = String(raw).trim();
    var base = baseTitle(full);
    var source = "";
    if (startsWithLatin(full)) source = full;
    else if (startsWithLatin(base)) source = base;
    else return "";

    var cut = -1;
    for (var i = 0; i < source.length; i++) {
      var ch = source.charAt(i);

      // Strong edition/subtitle separators (no colon — site-dependent for Latin)
      if (
        ch === "," ||
        ch === "，" ||
        ch === ";" ||
        ch === "；" ||
        ch === "!" ||
        ch === "！" ||
        ch === "?" ||
        ch === "？" ||
        ch === "(" ||
        ch === "（" ||
        ch === "/" ||
        ch === "|"
      ) {
        cut = i;
        break;
      }

      // Dash/en-dash/em-dash: separator when whitespace on at least one side
      // (avoids cutting intra-word hyphens like Real-Time)
      if (ch === "-" || ch === "–" || ch === "—") {
        var leftSpace = i > 0 && /\s/.test(source.charAt(i - 1));
        var rightSpace = i + 1 < source.length && /\s/.test(source.charAt(i + 1));
        if (leftSpace || rightSpace) {
          cut = i;
          while (cut > 0 && /\s/.test(source.charAt(cut - 1))) cut--;
          break;
        }
      }

      // Period: only ". " then Edition / 版 / uppercase (not Node.js)
      if (ch === ".") {
        if (i + 1 < source.length && source.charAt(i + 1) === " ") {
          var after = source.slice(i + 2);
          if (/^(Edition\b|Ed\b|版|[A-Z])/.test(after)) {
            cut = i;
            break;
          }
        }
      }
    }

    if (cut < 0) {
      // No separator on full with trailing paren → prefer Latin baseTitle
      if (source === full && base && startsWithLatin(base)) return base;
      return source.trim();
    }
    return source.slice(0, cut).trim();
  }

  /**
   * Latin fragment before the first colon, only when ≥2 words.
   * Lets "Main Title: Long Subtitle…" match catalog "Main Title（…）"
   * without adding bare "Docker" from "Docker: Complete Guide…".
   * engMain intentionally does not cut on colon (Docker false positives);
   * this is a separate, guarded variant for matching only.
   */
  function latinColonMain(raw) {
    if (!raw) return "";
    var full = String(raw).trim();
    var base = baseTitle(full);
    var source = "";
    if (startsWithLatin(full)) source = full;
    else if (startsWithLatin(base)) source = base;
    else return "";
    var idxFull = source.indexOf("：");
    var idxHalf = source.indexOf(":");
    var idx = -1;
    if (idxFull >= 0 && idxHalf >= 0) idx = Math.min(idxFull, idxHalf);
    else if (idxFull >= 0) idx = idxFull;
    else if (idxHalf >= 0) idx = idxHalf;
    if (idx < 0) return "";
    var head = source.slice(0, idx).trim();
    if (!head) return "";
    var words = head.split(/\s+/).filter(Boolean);
    if (words.length < 2) return "";
    return head;
  }

  /**
   * High-confidence title variants (raw strings). Empty strings omitted.
   * Comparison is always after normalizeTitle.
   */
  function titleVariants(raw) {
    if (!raw) return [];
    var full = String(raw).trim();
    var list = [
      full,
      shortTitle(full),
      baseTitle(full),
      mainTitle(full),
      parenInner(full),
      engMain(full),
      latinColonMain(full)
    ];
    var out = [];
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var v = list[i] ? String(list[i]).trim() : "";
      if (!v) continue;
      var n = normalizeTitle(v);
      if (!n || seen[n]) continue;
      seen[n] = true;
      out.push(v);
    }
    return out;
  }

  function extractIsbnsFromText(text) {
    if (!text) return [];
    var found = [];
    var seen = {};
    var m;
    var t = String(text);
    ISBN13_RE.lastIndex = 0;
    while ((m = ISBN13_RE.exec(t))) {
      var n = normalizeIsbn(m[0]);
      if ((n.length === 13 || n.length === 10) && !seen[n]) {
        seen[n] = true;
        found.push(n);
      }
    }
    ISBN10_RE.lastIndex = 0;
    while ((m = ISBN10_RE.exec(t))) {
      var n2 = normalizeIsbn(m[0]);
      if (n2.length === 10 && !seen[n2]) {
        seen[n2] = true;
        found.push(n2);
      }
    }
    return found;
  }

  /**
   * Compare page variants vs book variants (already normalized unique sets).
   * Any equal pair → high-confidence hit.
   */
  function scoreVariants(pageNorms, bookNorms) {
    if (!pageNorms.length || !bookNorms.length) return null;
    var bookSet = {};
    for (var i = 0; i < bookNorms.length; i++) bookSet[bookNorms[i]] = true;
    for (var j = 0; j < pageNorms.length; j++) {
      if (bookSet[pageNorms[j]]) {
        return { rank: 0, diff: 0, reason: "variant" };
      }
    }
    return null;
  }

  /** Lowercase/simplify but keep spaces (for slug whole-word prefix). */
  function normalizeTitleSpaces(raw) {
    if (!raw) return "";
    var s = String(raw);
    try {
      s = s.normalize("NFKC");
    } catch (e) {}
    s = toSimplified(s).toLowerCase();
    s = s.replace(/[^a-z0-9\u4e00-\u9fff\s]+/g, " ");
    s = s.replace(/\s+/g, " ").trim();
    return s;
  }

  /** True when engMain did not cut on subtitle/edition punctuation (whole Latin string). */
  function engMainHadNoCut(raw) {
    if (!raw) return false;
    var full = String(raw).trim();
    var base = baseTitle(full);
    var source = "";
    if (startsWithLatin(full)) source = full;
    else if (startsWithLatin(base)) source = base;
    else return false;
    var em = engMain(full);
    if (!em) return false;
    // Whole-string / no punct cut (paren-stripped base alone is not a slug miss case)
    return em === source.trim();
  }

  /**
   * URL-slug titles lose ":" / " - "; when page engMain has no separator cut,
   * allow whole-word prefix against book's engMain/baseTitle.
   * e.g. "Docker Deep Dive Zero to ..." ↔ catalog "Docker Deep Dive（…）"
   */
  function scoreSlugPrefix(pageTitle, bookTitle) {
    if (!pageTitle || !bookTitle) return null;
    if (!startsWithLatin(String(pageTitle).trim())) return null;
    if (!engMainHadNoCut(pageTitle)) return null;
    var pageNorm = normalizeTitleSpaces(pageTitle);
    if (!pageNorm) return null;
    var candidates = [engMain(bookTitle), baseTitle(bookTitle)];
    var seen = {};
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i] ? String(candidates[i]).trim() : "";
      if (!c || !startsWithLatin(c)) continue;
      var bookNorm = normalizeTitleSpaces(c);
      if (!bookNorm || seen[bookNorm]) continue;
      seen[bookNorm] = true;
      // Require at least 2 words in book key to avoid tiny prefixes
      if (bookNorm.split(" ").length < 2) continue;
      if (pageNorm === bookNorm || pageNorm.indexOf(bookNorm + " ") === 0) {
        return { rank: 0, diff: 0, reason: "slug-prefix" };
      }
    }
    return null;
  }


  /**
   * @param {{title?:string,isbn?:string}} query
   * @param {Array<{title:string,slug:string,isbn?:string}>} books
   * @returns {{matches: Array, mode: string, confidence: string}}
   */
  function matchBook(query, books) {
    var title = (query && query.title) || "";
    var isbn = normalizeIsbn((query && query.isbn) || "");
    var pageVariants = titleVariants(title);
    var pageNorms = pageVariants.map(normalizeTitle).filter(Boolean);

    if (isbn && books && books.length) {
      var isbnHits = [];
      for (var i = 0; i < books.length; i++) {
        var bi = normalizeIsbn(books[i].isbn || "");
        if (bi && bi === isbn) {
          isbnHits.push({
            title: books[i].title,
            slug: books[i].slug,
            isbn: books[i].isbn || null,
            reason: "isbn"
          });
        }
      }
      if (isbnHits.length) {
        return { matches: isbnHits.slice(0, 3), mode: "isbn", confidence: "high" };
      }
    }

    if (!pageNorms.length) {
      return { matches: [], mode: "none", confidence: "none" };
    }

    var scored = [];
    for (var j = 0; j < books.length; j++) {
      var book = books[j];
      var bookVariants = titleVariants(book.title);
      var bookNorms = bookVariants.map(normalizeTitle).filter(Boolean);
      var sc = scoreVariants(pageNorms, bookNorms);
      if (!sc) sc = scoreSlugPrefix(title, book.title);
      if (!sc) continue;
      var bookNorm = normalizeTitle(book.title);
      var pageNorm = normalizeTitle(title);
      scored.push({
        title: book.title,
        slug: book.slug,
        isbn: book.isbn || null,
        reason: sc.reason,
        rank: sc.rank,
        diff: sc.diff,
        lenDiff: Math.abs((bookNorm || "").length - (pageNorm || "").length)
      });
    }

    scored.sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.diff !== b.diff) return a.diff - b.diff;
      if (a.lenDiff !== b.lenDiff) return a.lenDiff - b.lenDiff;
      return (a.title || "").length - (b.title || "").length;
    });

    // Keep all within best rank+diff tier, then up to 3
    if (!scored.length) return { matches: [], mode: "none", confidence: "none" };
    var bestRank = scored[0].rank;
    var bestDiff = scored[0].diff;
    var top = [];
    for (var k = 0; k < scored.length; k++) {
      if (scored[k].rank === bestRank && scored[k].diff === bestDiff) {
        top.push(scored[k]);
      } else if (top.length === 0) {
        break;
      } else {
        break;
      }
    }
    var out = top.slice(0, 3).map(function (x) {
      return {
        title: x.title,
        slug: x.slug,
        isbn: x.isbn,
        reason: x.reason
      };
    });
    return { matches: out, mode: "title", confidence: "high" };
  }

  function bookIntroUrl(slug) {
    return "https://book.guo.gx.cn/book?slug=" + encodeURIComponent(slug);
  }

  function requestUrl(title, author, link) {
    var params = ["title=" + encodeURIComponent(String(title || "").slice(0, 200))];
    if (author) {
      params.push("author=" + encodeURIComponent(String(author).slice(0, 200)));
    }
    if (link) {
      params.push("link=" + encodeURIComponent(String(link).slice(0, 500)));
    }
    return "https://book.guo.gx.cn/requests.html?" + params.join("&");
  }

  function searchUrl(title) {
    var q = String(title || "").trim().slice(0, 200);
    return "https://book.guo.gx.cn/?" + (q ? "q=" + encodeURIComponent(q) : "");
  }

  var api = {
    normalizeTitle: normalizeTitle,
    normalizeIsbn: normalizeIsbn,
    shortTitle: shortTitle,
    baseTitle: baseTitle,
    mainTitle: mainTitle,
    parenInner: parenInner,
    engMain: engMain,
    latinColonMain: latinColonMain,
    normalizeTitleSpaces: normalizeTitleSpaces,
    engMainHadNoCut: engMainHadNoCut,
    scoreSlugPrefix: scoreSlugPrefix,
    titleVariants: titleVariants,
    extractIsbnsFromText: extractIsbnsFromText,
    matchBook: matchBook,
    bookIntroUrl: bookIntroUrl,
    requestUrl: requestUrl,
    searchUrl: searchUrl
  };

  root.BwMatch = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
