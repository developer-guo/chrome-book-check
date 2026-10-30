import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import assert from "assert";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);

// Load t2s then match (CommonJS-style IIFE attaches to globalThis)
const t2sCode = fs.readFileSync(path.join(root, "lib/t2s.js"), "utf8");
const matchCode = fs.readFileSync(path.join(root, "lib/match.js"), "utf8");
eval(t2sCode);
eval(matchCode);
const BwMatch = globalThis.BwMatch;

const catalogPath = "/workspace/book-ro/catalog.json";
let books = [];
if (fs.existsSync(catalogPath)) {
  const cat = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
  books = cat.books;
} else {
  books = [
    {
      title: "软件工程：经典、现代和前沿",
      slug: "software-engineering-classic-modern-frontier",
      isbn: "978-7-301-34801-7"
    },
    {
      title:
        "高薪賽道：選擇比努力重要！走對路徑的職場換軌與談薪心法（高薪赛道：选择比努力重要）",
      slug: "gaoxin-saidao",
      isbn: "978-626-470-007-8"
    },
    {
      title: "Jumpstart Snowflake（Snowflake 快速上手）",
      slug: "jumpstart-snowflake",
      isbn: "979-8-8688-1532-4"
    }
  ];
}

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("OK  ", name);
  } catch (e) {
    console.error("FAIL", name);
    console.error("   ", e.message);
    process.exitCode = 1;
  }
}

test("ISBN hit", () => {
  const r = BwMatch.matchBook(
    { title: "任意", isbn: "9787301348017" },
    books
  );
  // catalog stores 978-7-301-34801-7
  const r2 = BwMatch.matchBook(
    { title: "任意", isbn: "978-7-301-34801-7" },
    books
  );
  assert.ok(r2.matches.length >= 1, "expected isbn match");
  assert.equal(r2.matches[0].slug, "software-engineering-classic-modern-frontier");
  assert.equal(r2.mode, "isbn");
});

test("exact title", () => {
  const r = BwMatch.matchBook(
    { title: "软件工程：经典、现代和前沿" },
    books
  );
  assert.ok(r.matches.some((m) => m.slug === "software-engineering-classic-modern-frontier"));
});

test("short title before paren (Chinese)", () => {
  const r = BwMatch.matchBook(
    { title: "人机沟通法则：理解数字世界的设计与形成" },
    books
  );
  // may or may not be in catalog; test shortTitle helper + paren book
  assert.equal(
    BwMatch.shortTitle("人机沟通法则：理解数字世界的设计与形成（How to Speak Machine）"),
    "人机沟通法则：理解数字世界的设计与形成"
  );
  assert.ok(
    !BwMatch.shortTitle("人机沟通法则：理解数字世界的设计与形成（How to Speak Machine）").includes(
      "How to Speak"
    )
  );
});

test("foreign front uses Chinese inside paren", () => {
  const short = BwMatch.shortTitle("Jumpstart Snowflake（Snowflake 快速上手）");
  assert.ok(/快速上手/.test(short) || /Snowflake/.test(short));
  assert.ok(BwMatch.normalizeTitle(short).includes("快速上手") || short.includes("快速上手"));
  const r = BwMatch.matchBook({ title: "Snowflake 快速上手" }, books);
  assert.ok(r.matches.some((m) => m.slug === "jumpstart-snowflake"), JSON.stringify(r));
});

test("traditional / simplified normalize", () => {
  const a = BwMatch.normalizeTitle("高薪賽道：選擇比努力重要");
  const b = BwMatch.normalizeTitle("高薪赛道：选择比努力重要");
  assert.equal(a, b);
  // Exact short-title (paren-front) after t2s — not fuzzy contains
  const r = BwMatch.matchBook(
    { title: "高薪賽道：選擇比努力重要！走對路徑的職場換軌與談薪心法" },
    books
  );
  assert.ok(r.matches.some((m) => m.slug === "gaoxin-saidao"), JSON.stringify(r.matches));
  assert.equal(r.confidence, "high");
  // Trailing-paren inner (simplified) is a high-confidence variant hit
  const viaParen = BwMatch.matchBook({ title: "高薪赛道：选择比努力重要" }, books);
  assert.ok(viaParen.matches.some((m) => m.slug === "gaoxin-saidao"), JSON.stringify(viaParen));
  assert.equal(viaParen.confidence, "high");
});

test("miss", () => {
  const r = BwMatch.matchBook(
    { title: "一本绝对不存在的书名XYZ123456" },
    books
  );
  assert.equal(r.matches.length, 0);
});

test("urls", () => {
  assert.equal(
    BwMatch.bookIntroUrl("foo-bar"),
    "https://book.guo.gx.cn/book?slug=foo-bar"
  );
  assert.ok(BwMatch.requestUrl("测试书").includes("requests.html?title="));
});

test("isbn normalize strips dashes", () => {
  assert.equal(BwMatch.normalizeIsbn("978-7-301-34801-7"), "9787301348017");
});


test("confidence high on isbn", () => {
  const r = BwMatch.matchBook(
    { title: "任意", isbn: "978-7-301-34801-7" },
    books
  );
  assert.equal(r.confidence, "high");
  assert.equal(r.mode, "isbn");
});

test("confidence high on exact title", () => {
  const r = BwMatch.matchBook(
    { title: "软件工程：经典、现代和前沿" },
    books
  );
  assert.ok(r.matches.length >= 1);
  assert.equal(r.confidence, "high");
});

test("contains is miss (no suspect)", () => {
  const local = [
    { title: "人人都能学AI编程实战指南加长版标题", slug: "long-ai", isbn: null },
    { title: "完全无关的书", slug: "other", isbn: null }
  ];
  const r = BwMatch.matchBook({ title: "人人都能学AI编程" }, local);
  assert.equal(r.matches.length, 0, JSON.stringify(r));
  assert.equal(r.confidence, "none");
});

test("searchUrl uses q param", () => {
  assert.ok(typeof BwMatch.searchUrl === "function");
  assert.equal(
    BwMatch.searchUrl("活着"),
    "https://book.guo.gx.cn/?q=" + encodeURIComponent("活着")
  );
});

test("requestUrl carries author and link", () => {
  const u = BwMatch.requestUrl("活着", "余华", "https://book.douban.com/subject/1/");
  assert.ok(u.includes("title="));
  assert.ok(u.includes("author="));
  assert.ok(u.includes("link="));
});

test("confidence none on miss", () => {
  const r = BwMatch.matchBook(
    { title: "一本绝对不存在的书名XYZ123456" },
    books
  );
  assert.equal(r.matches.length, 0);
  assert.equal(r.confidence, "none");
});


test("baseTitle strips trailing paren", () => {
  assert.equal(
    BwMatch.baseTitle("The Book of Debugging（调试之书）"),
    "The Book of Debugging"
  );
  assert.equal(
    BwMatch.baseTitle("Foo (bar)"),
    "Foo"
  );
});

test("mainTitle before colon on base", () => {
  assert.equal(
    BwMatch.mainTitle("人机沟通法则：理解数字世界的设计与形成（How to Speak Machine）"),
    "人机沟通法则"
  );
  // Latin: keep colon (do not cut to bare Docker)
  assert.equal(
    BwMatch.mainTitle("Docker: Complete Guide To Docker For Beginners And Intermediate"),
    "Docker: Complete Guide To Docker For Beginners And Intermediate"
  );
  assert.equal(
    BwMatch.mainTitle("Docker: Up & Running（第3版·Docker即学即用）"),
    "Docker: Up & Running"
  );
});

test("parenInner trailing group", () => {
  assert.equal(
    BwMatch.parenInner("人机沟通法则：理解数字世界的设计与形成（How to Speak Machine）"),
    "How to Speak Machine"
  );
});

test("Douban 38562406 The Book of Debugging ↔ catalog bilingual", () => {
  const local = [
    {
      title: "The Book of Debugging（调试之书）",
      slug: "the-book-of-debugging",
      isbn: null
    }
  ];
  const r = BwMatch.matchBook({ title: "The Book of Debugging" }, local);
  assert.ok(r.matches.some((m) => m.slug === "the-book-of-debugging"), JSON.stringify(r));
  assert.equal(r.confidence, "high");
});

test("Douban 37200344 人机沟通法则 ↔ catalog mainTitle", () => {
  const local = [
    {
      title: "人机沟通法则：理解数字世界的设计与形成（How to Speak Machine）",
      slug: "renji-goutong-faze",
      isbn: null
    }
  ];
  const r = BwMatch.matchBook({ title: "人机沟通法则" }, local);
  assert.ok(r.matches.some((m) => m.slug === "renji-goutong-faze"), JSON.stringify(r));
  assert.equal(r.confidence, "high");
});

test("Douban 34461424 How to Speak Machine ↔ catalog parenInner", () => {
  const local = [
    {
      title: "人机沟通法则：理解数字世界的设计与形成（How to Speak Machine）",
      slug: "renji-goutong-faze",
      isbn: null
    }
  ];
  const r = BwMatch.matchBook({ title: "How to Speak Machine" }, local);
  assert.ok(r.matches.some((m) => m.slug === "renji-goutong-faze"), JSON.stringify(r));
  assert.equal(r.confidence, "high");
});

test("engMain cuts at first separator punct", () => {
  assert.equal(
    BwMatch.engMain("Bootstrapping Microservices, Second Edition"),
    "Bootstrapping Microservices"
  );
  assert.equal(
    BwMatch.engMain("Docker Deep Dive - Fifth Edition"),
    "Docker Deep Dive"
  );
  assert.equal(BwMatch.engMain("Node.js in Action"), "Node.js in Action");
  assert.equal(
    BwMatch.engMain("Bootstrapping Microservices（第2版·用 Docker）"),
    "Bootstrapping Microservices"
  );
  // Colon is NOT a cut for Latin engMain
  assert.equal(
    BwMatch.engMain("Docker Deep Dive: Zero to Docker in a Single Book"),
    "Docker Deep Dive: Zero to Docker in a Single Book"
  );
  assert.equal(
    BwMatch.engMain("Docker: Complete Guide To Docker For Beginners"),
    "Docker: Complete Guide To Docker For Beginners"
  );
});

test("Douban 36920166 Bootstrapping Microservices, Second Edition ↔ catalog", () => {
  const local = [
    {
      title:
        "Bootstrapping Microservices（第2版·用 Docker、Kubernetes、GitHub Actions 与 Terraform 从零搭建微服务）",
      slug: "bootstrapping-microservices",
      isbn: null
    }
  ];
  const r = BwMatch.matchBook(
    { title: "Bootstrapping Microservices, Second Edition" },
    local
  );
  assert.ok(
    r.matches.some((m) => m.slug === "bootstrapping-microservices"),
    JSON.stringify(r)
  );
  assert.equal(r.confidence, "high");
});

test("Douban 37650662 Docker Deep Dive - Fifth Edition ↔ catalog", () => {
  const local = [
    {
      title: "Docker Deep Dive（2024版·深入浅出Docker）",
      slug: "docker-deep-dive",
      isbn: null
    }
  ];
  const r = BwMatch.matchBook(
    { title: "Docker Deep Dive - Fifth Edition" },
    local
  );
  assert.ok(
    r.matches.some((m) => m.slug === "docker-deep-dive"),
    JSON.stringify(r)
  );
  assert.equal(r.confidence, "high");
});

test("Z-Lib href-slug Docker Deep Dive Zero… ↔ catalog engMain prefix", () => {
  const local = [
    {
      title: "Docker Deep Dive（2024版·深入浅出Docker）",
      slug: "docker-deep-dive",
      isbn: null
    }
  ];
  const r = BwMatch.matchBook(
    { title: "Docker Deep Dive Zero to Docker in a Single Book" },
    local
  );
  assert.ok(
    r.matches.some((m) => m.slug === "docker-deep-dive"),
    JSON.stringify(r)
  );
  assert.equal(r.confidence, "high");
  // Colon kept in engMain; matches via latinColonMain variant (or slug-prefix fallback)
  const r2 = BwMatch.matchBook(
    { title: "Docker Deep Dive: Zero to Docker in a Single Book" },
    local
  );
  assert.ok(r2.matches.some((m) => m.slug === "docker-deep-dive"), JSON.stringify(r2));
  assert.ok(
    ["variant", "slug-prefix"].includes(r2.matches[0].reason),
    "unexpected reason: " + r2.matches[0].reason
  );
});

test("Z-Lib Docker: subtitle books must NOT match Docker catalog via bare Docker", () => {
  const local = [
    {
      title: "Docker Deep Dive（2024版·深入浅出Docker）",
      slug: "docker-deep-dive",
      isbn: null
    },
    {
      title: "Docker: Up & Running（第3版·Docker即学即用）",
      slug: "docker-up-and-running",
      isbn: null
    }
  ];
  for (const title of [
    "Docker: Complete Guide To Docker For Beginners And Intermediate",
    "Docker: The Ultimate Beginners Guide to Learn Docker Step-by-Step"
  ]) {
    const r = BwMatch.matchBook({ title }, local);
    assert.equal(
      r.matches.length,
      0,
      "false hit for " + title + ": " + JSON.stringify(r)
    );
  }
});

test("unrelated short containment still miss", () => {
  const local = [
    { title: "人人都能学AI编程实战指南加长版标题", slug: "long-ai", isbn: null }
  ];
  const r = BwMatch.matchBook({ title: "人人都能学AI编程" }, local);
  assert.equal(r.matches.length, 0, JSON.stringify(r));
});


test("latinColonMain: ≥2 words before colon; bare Docker skipped", () => {
  assert.equal(
    BwMatch.latinColonMain(
      "Spec-Driven Development with BMAD: Master Agentic Workflows using Cursor, BMAD, and Context Engineering"
    ),
    "Spec-Driven Development with BMAD"
  );
  assert.equal(
    BwMatch.latinColonMain(
      "Spec–Driven Development with BMAD: Master Agentic Workflows using Cursor, BMAD, and Context Engineering"
    ),
    "Spec–Driven Development with BMAD"
  );
  assert.equal(
    BwMatch.latinColonMain(
      "Docker: Complete Guide To Docker For Beginners And Intermediate"
    ),
    ""
  );
});

test("Ocean/Z-Lib long subtitle BMAD ↔ catalog engMain via latinColonMain", () => {
  const local = [
    {
      title: "Spec-Driven Development with BMAD（规格驱动开发与 BMAD）",
      slug: "spec-driven-development-bmad",
      isbn: null
    }
  ];
  for (const title of [
    "Spec-Driven Development with BMAD: Master Agentic Workflows using Cursor, BMAD, and Context Engineering",
    "Spec–Driven Development with BMAD: Master Agentic Workflows using Cursor, BMAD, and Context Engineering"
  ]) {
    const r = BwMatch.matchBook({ title }, local);
    assert.ok(
      r.matches.some((m) => m.slug === "spec-driven-development-bmad"),
      "miss for " + title + ": " + JSON.stringify(r)
    );
    assert.equal(r.confidence, "high");
  }
});

test("bare Docker catalog must NOT match Docker: long subtitle via colon prefix", () => {
  const local = [
    { title: "Docker", slug: "docker-bare", isbn: null },
    {
      title: "Docker Deep Dive（2024版·深入浅出Docker）",
      slug: "docker-deep-dive",
      isbn: null
    }
  ];
  const r = BwMatch.matchBook(
    {
      title:
        "Docker: Complete Guide To Docker For Beginners And Intermediate"
    },
    local
  );
  assert.equal(r.matches.length, 0, "false hit: " + JSON.stringify(r));
});

console.log("\nPassed", passed, "tests");
