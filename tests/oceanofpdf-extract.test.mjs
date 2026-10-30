/**
 * OceanofPDF 抽取纯函数测试（内联 HTML 字符串，不连网、无 DOM 依赖）。
 * 规则对齐 content.js：详情 Full Book Name / Author Name / ISBN #；
 * 列表 title-link + postmetainfo Author / Download by。
 */
import assert from "assert";

function cleanIsbn(raw) {
  return String(raw || "").replace(/[^0-9Xx]/g, "");
}

function stripTags(s) {
  return String(s || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanOceanDirtyTitle(raw) {
  var t = String(raw || "").replace(/\s+/g, " ").trim();
  t = t.replace(/^\[(?:PDF|EPUB)\]\s*/i, "");
  t = t.replace(/^\[(?:PDF|EPUB)\]\s*/i, "");
  t = t.replace(/\s+Download\s*$/i, "").trim();
  return t;
}

/** Mirror content.js oceanEntryLiValue against raw HTML. */
function oceanEntryLiValue(html, labelRe) {
  const re = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = re.exec(html))) {
    const inner = m[1];
    const sm = inner.match(/<strong\b[^>]*>([\s\S]*?)<\/strong>/i);
    if (!sm) continue;
    const lab = stripTags(sm[1]);
    if (!lab || !labelRe.test(lab)) continue;
    const withoutStrong = inner.replace(/<strong\b[^>]*>[\s\S]*?<\/strong>/i, "");
    return stripTags(withoutStrong).replace(/^[\s:：]+/, "").trim();
  }
  return "";
}

function extractOceanDetailFromHtml(html) {
  const titleClean =
    oceanEntryLiValue(html, /^Full\s+Book\s+Name\s*:?\s*$/i) ||
    (() => {
      const hm = html.match(/<h1\b[^>]*class="[^"]*entry-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/i);
      return hm ? cleanOceanDirtyTitle(stripTags(hm[1])) : "";
    })();
  const author = oceanEntryLiValue(html, /^Author\s+Name\s*:?\s*$/i);
  const isbnRaw = oceanEntryLiValue(html, /^ISBN\s*#?\s*:?\s*$/i);
  const metaAuthorM = html.match(/<meta\s+name=["']author["']\s+content=["']([^"']*)["']/i);
  return {
    title: titleClean,
    author,
    isbn: cleanIsbn(isbnRaw),
    metaAuthor: metaAuthorM ? metaAuthorM[1] : "",
  };
}

function extractOceanListItemFromHtml(html) {
  const titleM = html.match(
    /<h2\b[^>]*class="[^"]*entry-title[^"]*"[^>]*>[\s\S]*?<a\b[^>]*class="[^"]*entry-title-link[^"]*"[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i
  ) || html.match(
    /<a\b[^>]*class="[^"]*entry-title-link[^"]*"[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i
  );
  const title = titleM ? cleanOceanDirtyTitle(stripTags(titleM[2])) : "";
  const href = titleM ? titleM[1] : "";
  let author = "";
  const metaM = html.match(/<div\b[^>]*class="[^"]*postmetainfo[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if (metaM) {
    const am = metaM[1].match(/Author\s*:\s*([\s\S]*?)(?:<br\s*\/?>|$)/i);
    if (am) author = stripTags(am[1]);
  }
  if (!author) {
    const dm = stripTags(html).match(/Download\s+by\s+([^.]+?)(?:\.|$)/i);
    if (dm) author = dm[1].replace(/\s+/g, " ").trim();
  }
  return { title, author, href };
}

function isOceanDetailPath(path) {
  return /^\/authors\/[^/]+\/pdf(?:-epub)?-[^/]*download\/?$/i.test(path);
}

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("OK  ", name);
  } catch (e) {
    console.error("FAIL", name);
    console.error(" ", e && e.message);
    process.exitCode = 1;
  }
}

test("detail prefers Full Book Name / Author Name / ISBN #", () => {
  const html = `
    <h1 class="entry-title">[PDF] UML Distilled Download</h1>
    <meta name="author" content="Ocean Staff" />
    <div class="entry-content">
      <ul>
        <li><strong>Full Book Name:</strong> UML Distilled: A Brief Guide to the Standard Object Modeling Language</li>
        <li><strong>Author Name:</strong> Martin Fowler</li>
        <li><strong>ISBN #</strong> 978-0-321-19368-1</li>
      </ul>
    </div>`;
  const r = extractOceanDetailFromHtml(html);
  assert.strictEqual(
    r.title,
    "UML Distilled: A Brief Guide to the Standard Object Modeling Language"
  );
  assert.strictEqual(r.author, "Martin Fowler");
  assert.strictEqual(r.isbn, "9780321193681");
  assert.strictEqual(r.metaAuthor, "Ocean Staff");
});

test("detail falls back to cleaned h1 when no li fields", () => {
  const html = `
    <h1 class="entry-title">[PDF] [EPUB] Some Book Title Download</h1>
    <div class="entry-content"><p>no fields</p></div>`;
  const r = extractOceanDetailFromHtml(html);
  assert.strictEqual(r.title, "Some Book Title");
  assert.strictEqual(r.author, "");
  assert.strictEqual(r.isbn, "");
});

test("detail path matcher accepts pdf- and pdf-epub- download", () => {
  assert.ok(
    isOceanDetailPath(
      "/authors/martin-fowler/pdf-uml-distilled-a-brief-guide-to-the-standard-object-modeling-language-download/"
    )
  );
  assert.ok(
    isOceanDetailPath(
      "/authors/neal-stephenson/pdf-epub-in-the-beginning-was-the-command-line-download/"
    )
  );
  assert.ok(!isOceanDetailPath("/authors/martin-fowler/"));
  assert.ok(!isOceanDetailPath("/category/genres/computer-science/"));
});

test("list card title + postmetainfo author", () => {
  const html = `
    <article class="post entry">
      <h2 class="entry-title">
        <a class="entry-title-link" href="https://oceanofpdf.com/authors/a/pdf-cursor-book-download/">Cursor Book</a>
      </h2>
      <div class="postmetainfo">Author: Ada Lovelace<br>Language: English</div>
    </article>`;
  const r = extractOceanListItemFromHtml(html);
  assert.strictEqual(r.title, "Cursor Book");
  assert.strictEqual(r.author, "Ada Lovelace");
  assert.ok(/pdf-cursor-book-download/.test(r.href));
});

test("list card author fallback Download by + dirty title cleanup", () => {
  const html = `
    <article class="post type-post entry">
      <h2 class="entry-title">
        <a class="entry-title-link" href="/authors/x/pdf-foo-download/">[PDF] Foo Download</a>
      </h2>
      <div class="entry-content">
        <p>[PDF] Foo Download by <strong>Jane Doe</strong>. Download Foo by Jane Doe.</p>
      </div>
    </article>`;
  const r = extractOceanListItemFromHtml(html);
  assert.strictEqual(r.title, "Foo");
  assert.strictEqual(r.author, "Jane Doe");
});

console.log(`\n${passed} oceanofpdf-extract tests passed`);
