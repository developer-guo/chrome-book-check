# 带我看书 · 书目检查（Chrome 扩展）

在豆瓣读书与 Z-Library 书详情页检查当前书是否已收录于 [带我看书](https://book.guo.gx.cn)，并一键打开站内简介、去搜索或求书。

侧载自用，不上架应用店。当前版本 `0.1.17`。

## 侧载步骤

1. 打开 Chrome，地址栏输入 `chrome://extensions/` 回车。
2. 打开右上角「开发者模式」。
3. 点「加载已解压的扩展程序」，选中本目录 `chrome-book-check`（或解压后的同名文件夹）。
4. 打开豆瓣 / Z-Library / OceanofPDF 书详情或列表页试用。
5. 书名标题后应出现：「已收录」，或同时出现「去搜索」「求书」。点扩展图标可手动刷新书目缓存。

若已加载过旧版：在扩展页点「重新加载」，或移除后重新选择解压目录。不要只拖 zip 进扩展页（需「已解压」目录）。

## 覆盖站点（MVP）

- `https://book.douban.com/subject/*`（豆瓣读书书详情；**不支持**豆瓣搜索列表）
- Z-Library 镜像书详情（`/book/*`，只读徽章，不抓下载）
- Z-Library 镜像搜索列表（`/s/*`）与分类列表（`/category/*`，每条结果书名后挂徽章）
- 镜像主机：
  - `z-library.biz`、`z-library.bz`、`z-library.sk`、`z-lib.sk`、`z-library.im`
  - `1lib.sk`、`z-lib.gd`、`z-lib.gl`、`z-lib.by`、`z-library.website`、`zlib.bz`、`z-library.qa`
- OceanofPDF（`oceanofpdf.com` / `www.oceanofpdf.com`）：
  - 详情：`/authors/.../pdf-...-download/` 或 `pdf-epub-...-download/`（右下角徽章；只读书名/作者/ISBN/链接，不点下载）
  - 搜索列表：`/?s=…`；分类列表：`/category/…`（每条 `article.entry` 书名后内联徽章）
  - 作者归档 `/authors/{slug}/`（无 `pdf-*-download`）不当详情

> 0.1.3 起不再注入豆瓣图书搜索列表页。

## 匹配规则摘要

1. **ISBN 优先**：从页面抽取 ISBN-13/10，去掉短横与空格后与 `catalog.json` 的 `isbn` 比对。
2. **否则比书名变体**（简繁、空白、标点归一后，页面与书目各自生成变体，任一相等即命中）：
   - 全名；
   - 短标题（括号前中文；若括号前为外文且括号内含中文，则用括号内中文）；
   - **基名 baseTitle**：去掉末尾一组全角/半角括号及内容（如 `英文（中文）` → `英文`）；
   - **主名 mainTitle**：在基名上再取第一个 `：` / `:` 前一段；
   - **括号内 parenInner**：末尾括号内文案（有则加入）；
   - **英文主名 engMain**：标题（或去括号后）以拉丁字母开头时，取第一个分隔标点前的英文（`,`/` - `/`（` 等；**不按冒号截断**，以免 `Docker: …` 变成裸 `Docker`；不把 `Node.js` 词内点当分隔）。
   - **拉丁冒号主名 latinColonMain**（仅匹配用）：拉丁标题在第一个 `:` / `：` 前的片段，且词数 ≥ 2 才加入变体（如 `Spec-Driven Development with BMAD: Master…` → 主名；`Docker: Complete Guide…` 单字不加入）。
3. **不使用模糊包含**：一方包含另一方不再算命中（不再显示「疑似收录」）。中英双语书名（`英文（中文）`）按去括号基名匹配为已收录。
4. **多本命中**：按最短标题差排序，并列时列出最多 3 本供点选；每项打开简介页。
5. **文案**：ISBN / 标题变体命中 →「已收录」；否则未命中，同时显示「去搜索」「求书」。
6. **书目缓存**：`chrome.storage.local`，TTL 6 小时；拉取失败则沿用旧缓存，并显示「书目暂不可用」（仍可去搜索/求书）。

## 徽章行为

显示位置：

- **详情页**（豆瓣 / Z-Library `/book/*` / OceanofPDF `pdf-*-download`）：页面右下角固定浮层；多本命中时面板向上展开。
- **Z-Library 搜索/分类列表**（`/s/*`、`/category/*`）与 **OceanofPDF 搜索/分类列表**（`/?s=`、`/category/*`）：每条结果的书名后内联徽章（较小）；多本命中时面板向下展开。

徽章不显示品牌字。抽不到书名则不显示。

Z-Library 搜索列表结果在自定义元素 `z-bookcard` 的 **open shadow DOM** 内（`div.title` / `div.author`）；扩展会把徽章挂进 shadow，并注入一份样式（页面 content.css 穿不进 shadow）。

| 状态 | 文案 / 入口 | 点击 |
|------|-------------|------|
| 命中 1 本（ISBN 或标题变体精确） | 已收录 | 打开简介页 |
| 命中多本 | 已收录 · N 本 | 展开列表，点进各自简介 |
| 未命中 | **去搜索** + **求书**（两枚并列） | 去搜索 → `/?q=书名`；求书 → `requests.html?title&author&link` |
| 加载中 | 查找中… | — |
| 失败 | 书目暂不可用 + **去搜索** + **求书** | 同未命中；也可在弹窗刷新书目 |

求书参数：`title`（书名）、`author`（有则带）、`link`（当前详情 URL）。站点侧需识别 `author`/`link` 才会预填。

右键整块 UI 可「本次关闭」（session 级）。

## 自测（开发）

```bash
node tests/match.test.mjs
node tests/zlib-isbn.test.mjs
node tests/oceanofpdf-extract.test.mjs
```

使用本地 `/workspace/book-ro/catalog.json`（若存在）或内置样例。

## 已知限制

- 豆瓣仅书详情；Z-Library / OceanofPDF 支持详情 + 搜索/分类列表；其它购书站暂不支持。
- 豆瓣或 Z-Library DOM 变更可能导致抽不到书名；云端/bot 往往无法抓取 Z-Library 实页（超时/人机校验），选择器按公开文档编写，若结构漂移请把详情页 HTML 另存到 Downloads 以便改选择器。
- catalog 里多数书无 ISBN，主要靠标题变体精确匹配；同名或主名过短时可能多命中。
- 简繁转换依赖内置单字表，极少数异体/词汇级繁简可能漏归一。
- 求书页需在浏览器中打开；站点侧需识别 `author`/`link` 参数才会预填（扩展已带上）。
- 不跟踪、无远程代码；书目请求仅指向 `book.guo.gx.cn`。不抓取 Z-Library / OceanofPDF 下载链接或点击下载按钮。

## 0.1.3 变更

- 移除豆瓣搜索列表页注入与徽章。
- 移除「疑似收录」：模糊包含一律当未命中。
- 未命中/书目暂不可用时同时显示「去搜索」「求书」。
- 求书继续带 `title`/`author`/`link`；去搜索打开站内 `/?q=`。

## 0.1.4 变更

- 标题匹配增加可组合变体：基名（去末尾括号）、主名（冒号前）、括号内文案；归一后任一相等即「已收录」。
- 中英双语书名（如 `The Book of Debugging（调试之书）`）与豆瓣英文原名可对上。
- 点「求书」时现场再抽豆瓣作者与链接，保证打开的 URL 带齐 `title`/`author`/`link`。

## 0.1.5 变更

- 标题匹配增加英文主名 engMain：拉丁字母开头的书名取第一个分隔标点前再比（如 `Bootstrapping Microservices, Second Edition`、`Docker Deep Dive - Fifth Edition`）。
- 词内小数点（如 `Node.js`）不当分隔；点号仅在「`. ` + Edition/版/大写」版次模式时切开。

## 0.1.6 变更

- 新增 Z-Library（`z-library.biz/book/*`）书详情：抽取书名 / 作者 / ISBN，徽章 UI 与豆瓣一致。
- ISBN 优先取「ISBN 13」，其次综合 ISBN，再次 ISBN 10。
- 「去搜索」「求书」点击时按当前站点现场再抽 meta（豆瓣或 Z-Library）。

## 0.1.7 变更

- 徽章 / 「去搜索」「求书」改为页面右下角固定显示（豆瓣与 Z-Library 一致）。
- 支持更多 Z-Library 镜像域名（与 `z-library.biz` 同一套详情抽取）：`z-library.bz`、`z-library.sk`、`z-lib.sk`、`z-library.im`、`1lib.sk`、`z-lib.gd`、`z-lib.gl`、`z-lib.by`、`z-library.website`、`zlib.bz`、`z-library.qa`。

## 0.1.8 变更

- Z-Library 搜索列表（`/s/*`，各镜像）：对 `#searchResultBox .resItemBox` 逐条抽取书名/作者/链接/ISBN，徽章挂在书名后。
- 详情页仍用右下角浮层；豆瓣搜索列表继续不支持。
- 列表结果懒加载时用轻量 MutationObserver 补扫；并发匹配限流。

## 0.1.9 变更

- 修复 Z-Library 搜索列表无徽章：卡片为 `z-bookcard` open shadow（无 `itemprop="name"`），从 shadow 内 `div.title` / `div.author` 抽取，徽章插在书名后并注入 shadow 内样式。
- 跳过 `hidden` / `aria-hidden` 的结果卡片；兼容旧版 itemprop 结构。

## 0.1.10 变更

- 徽章 / 「去搜索」「求书」字号约放大一倍（详情右下角与搜索列表 shadow 内一致）。

## 0.1.11 变更

- Z-Library 搜索列表：等 `z-bookcard` 与 shadow 书名就绪再挂徽章（`customElements.whenDefined` + 300/800/1500/3000/6000/10000ms 补扫 + MutationObserver/轮询）；未就绪不写 `data-bw`，仅挂载成功后标记。

## 0.1.12 变更

- 徽章字号改为原尺寸约 1.5 倍（详情 label/action 18px，列表 inline 17px）。
- Z-Library 搜索列表改为 light DOM 挂徽章（插在 `z-bookcard` 后）；shadow 可读则用书名，否则立刻用 `href` 段名；`customElements` 空值防护，避免 `whenDefined` 报错。

## 0.1.13 变更

- Z-Library 搜索列表：优先等 shadow/`z-cover` 真书名再匹配，href 段名可升级重匹配；slug 丢冒号时用书目 engMain 整词前缀回退（如 Docker Deep Dive）。

## 0.1.14 变更

- 拉丁书名不再按冒号截取 `engMain`/`mainTitle`（Z-Lib 冒号是副标题，截成 `Docker` 会误匹配）；CJK 冒号截取与 slug 整词前缀回退保留。

## 0.1.15

- Z-Library 分类列表（`/category/*`，各镜像）与搜索列表同样挂徽章。


## 0.1.17

- 外站长标题（主书名+冒号副标题，且副标题里还有逗号）可命中目录主书名：匹配变体增加 `latinColonMain`（冒号前 ≥2 词才加入），避免再被逗号截成中间串；单字如 `Docker:` 仍不加入，不误伤。

## 0.1.16

- 新增 OceanofPDF（`oceanofpdf.com`）：详情页右下角徽章；搜索（`/?s=`）与分类（`/category/*`）列表每条书名后内联徽章。
- 详情优先抽 `entry-content` 中 `Full Book Name` / `Author Name` / `ISBN #`（不用 `meta[name=author]`）；脏标题回退去掉 `[PDF]`/`[EPUB]` 与 `Download`。
- 列表抽 `h2.entry-title a.entry-title-link` + `postmetainfo` 的 Author（或摘要 `Download by`）；只读元数据，不抓下载。

