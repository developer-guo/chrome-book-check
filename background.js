/* global BwMatch, BW_T2S, chrome */
"use strict";

importScripts("lib/t2s.js", "lib/match.js");

var CATALOG_URL = "https://book.guo.gx.cn/catalog.json";
var CACHE_KEY = "bwCatalogCache";
var TTL_MS = 6 * 60 * 60 * 1000;

async function readCache() {
  var data = await chrome.storage.local.get(CACHE_KEY);
  return data[CACHE_KEY] || null;
}

async function writeCache(payload) {
  await chrome.storage.local.set({ [CACHE_KEY]: payload });
}

async function fetchCatalog() {
  var res = await fetch(CATALOG_URL, { cache: "no-cache" });
  if (!res.ok) throw new Error("catalog HTTP " + res.status);
  var json = await res.json();
  if (!json || !Array.isArray(json.books)) throw new Error("catalog shape");
  return {
    fetchedAt: Date.now(),
    updated: json.updated || null,
    books: json.books.map(function (b) {
      return {
        title: b.title || "",
        slug: b.slug || "",
        isbn: b.isbn || null,
        authors: b.authors || ""
      };
    })
  };
}

async function getCatalog(force) {
  var cached = await readCache();
  var now = Date.now();
  if (!force && cached && cached.books && cached.fetchedAt && now - cached.fetchedAt < TTL_MS) {
    return { ok: true, stale: false, catalog: cached };
  }
  try {
    var fresh = await fetchCatalog();
    await writeCache(fresh);
    return { ok: true, stale: false, catalog: fresh };
  } catch (err) {
    if (cached && cached.books) {
      return { ok: true, stale: true, catalog: cached, error: String(err && err.message || err) };
    }
    return { ok: false, stale: false, catalog: null, error: String(err && err.message || err) };
  }
}

function matchPayload(msgTitle, msgIsbn, state) {
  if (!state.ok || !state.catalog) {
    return {
      ok: false,
      unavailable: true,
      matches: [],
      error: state.error || "catalog unavailable"
    };
  }
  var result = BwMatch.matchBook(
    { title: msgTitle || "", isbn: msgIsbn || "" },
    state.catalog.books
  );
  return {
    ok: true,
    unavailable: false,
    stale: !!state.stale,
    matches: result.matches,
    mode: result.mode,
    confidence: result.confidence || "none",
    queryTitle: msgTitle || "",
    catalogCount: state.catalog.books.length,
    fetchedAt: state.catalog.fetchedAt
  };
}

chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
  if (!msg || !msg.type) return;

  if (msg.type === "BW_MATCH") {
    getCatalog(false).then(function (state) {
      sendResponse(matchPayload(msg.title || "", msg.isbn || "", state));
    });
    return true;
  }


  if (msg.type === "BW_REFRESH_CATALOG") {
    getCatalog(true).then(function (state) {
      sendResponse({
        ok: !!state.ok,
        stale: !!state.stale,
        error: state.error || null,
        catalogCount: state.catalog ? state.catalog.books.length : 0,
        fetchedAt: state.catalog ? state.catalog.fetchedAt : null
      });
    });
    return true;
  }

  if (msg.type === "BW_GET_STATUS") {
    readCache().then(function (cached) {
      sendResponse({
        hasCache: !!(cached && cached.books),
        catalogCount: cached && cached.books ? cached.books.length : 0,
        fetchedAt: cached ? cached.fetchedAt : null,
        updated: cached ? cached.updated : null
      });
    });
    return true;
  }
});

chrome.runtime.onInstalled.addListener(function () {
  getCatalog(true).catch(function () {});
});
chrome.runtime.onStartup.addListener(function () {
  getCatalog(false).catch(function () {});
});
