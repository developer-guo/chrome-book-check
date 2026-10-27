/**
 * Tiny pure-function test for Z-Library ISBN preference from fake HTML strings.
 * Preference: ISBN 13 > combined ISBN > ISBN 10 (strip non digits/X).
 */
import assert from "assert";

function cleanIsbn(raw) {
  return String(raw || "").replace(/[^0-9Xx]/g, "");
}

/**
 * Parse fake Z-Library bookProperty HTML and pick preferred ISBN.
 * Same preference as content.js extractZLibraryIsbn.
 */
function extractZLibraryIsbnFromHtml(html) {
  const blocks = [];
  const re =
    /<div\s+class="([^"]*bookProperty[^"]*)"[^>]*>([\s\S]*?)<\/div>\s*(?=<div\s+class="[^"]*bookProperty|<\/|$)/gi;
  let m;
  const src = String(html || "");
  // Simpler: find each bookProperty block with label + value
  const blockRe =
    /<div\s+class="([^"]*)"[^>]*>\s*<div\s+class="property_label"[^>]*>([\s\S]*?)<\/div>\s*<div\s+class="property_value"[^>]*>([\s\S]*?)<\/div>/gi;
  while ((m = blockRe.exec(src))) {
    blocks.push({
      className: m[1],
      label: m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(),
      value: m[3].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()
    });
  }

  let isbn13 = "";
  let isbn10 = "";
  let combined = "";

  for (const block of blocks) {
    if (!/bookProperty/i.test(block.className) && !/ISBN/i.test(block.label)) {
      continue;
    }
    const cleaned = cleanIsbn(block.value);
    if (!cleaned) continue;
    const label = block.label;
    const cls = block.className || "";
    if (/ISBN\s*13/i.test(label) || /isbn.?13/i.test(cls)) {
      if (!isbn13) isbn13 = cleaned;
    } else if (/ISBN\s*10/i.test(label) || /isbn.?10/i.test(cls)) {
      if (!isbn10) isbn10 = cleaned;
    } else if (/ISBN/i.test(label)) {
      if (!combined) combined = cleaned;
    } else if (/property_isbn/i.test(cls) && !combined) {
      combined = cleaned;
    }
  }

  return isbn13 || combined || isbn10 || "";
}

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("OK  ", name);
  } catch (e) {
    console.error("FAIL", name);
    console.error(" ", e.message);
    process.exitCode = 1;
  }
}

test("prefers ISBN 13 over 10", () => {
  const html = `
    <div class="bookProperty property_isbn">
      <div class="property_label">ISBN 10:</div>
      <div class="property_value">0123456789</div>
    </div>
    <div class="bookProperty property_isbn">
      <div class="property_label">ISBN 13:</div>
      <div class="property_value">978-0-123456-78-9</div>
    </div>
  `;
  assert.strictEqual(extractZLibraryIsbnFromHtml(html), "9780123456789");
});

test("falls back to combined ISBN then 10", () => {
  const html = `
    <div class="bookProperty property_isbn">
      <div class="property_label">ISBN:</div>
      <div class="property_value">9781234567890</div>
    </div>
    <div class="bookProperty property_isbn">
      <div class="property_label">ISBN 10:</div>
      <div class="property_value">1234567890</div>
    </div>
  `;
  assert.strictEqual(extractZLibraryIsbnFromHtml(html), "9781234567890");
});

test("ISBN 10 only", () => {
  const html = `
    <div class="bookProperty property_isbn">
      <div class="property_label">ISBN 10:</div>
      <div class="property_value">0-123-45678-X</div>
    </div>
  `;
  assert.strictEqual(extractZLibraryIsbnFromHtml(html), "012345678X");
});

test("generic bookProperty with ISBN 13 label", () => {
  const html = `
    <div class="bookProperty">
      <div class="property_label">ISBN 13:</div>
      <div class="property_value">978 1 2345 6789 7</div>
    </div>
  `;
  assert.strictEqual(extractZLibraryIsbnFromHtml(html), "9781234567897");
});

console.log(`\n${passed} zlib-isbn tests passed`);
