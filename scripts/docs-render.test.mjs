#!/usr/bin/env node
/**
 * 站内文档渲染与同步的单元测试
 * - docs/docs.js 的 renderMarkdown / sliceLang（在 vm 沙箱里加载，无需浏览器）
 * - scripts/sync-docs-content.mjs 的 syncDocs / assertDocsSynced（临时目录构造漂移）
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { syncDocs, assertDocsSynced, DOC_SOURCES } from './sync-docs-content.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 在最小 DOM 沙箱里执行 docs/docs.js，只取它导出的纯函数 */
function loadMapleDocs() {
  const code = fs.readFileSync(path.join(ROOT, 'docs', 'docs.js'), 'utf8');
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.document = {
    readyState: 'complete',
    documentElement: { lang: 'zh', getAttribute: () => null, setAttribute: () => {} },
    // 返回 null 让脚本走「非文档页」分支：只导出纯函数，不做 DOM 初始化
    getElementById: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  };
  sandbox.location = { hash: '' };
  sandbox.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  sandbox.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'docs/docs.js' });
  return sandbox.MapleDocs;
}

const docs = loadMapleDocs();
const md = (src) => docs.renderMarkdown(src);

test('renderMarkdown: 标题与段落', () => {
  assert.equal(md('# Title'), '<h1>Title</h1>');
  assert.equal(md('## Sub'), '<h2>Sub</h2>');
  assert.equal(md('hello world'), '<p>hello world</p>');
});

test('renderMarkdown: 加粗与行内代码互不干扰', () => {
  assert.equal(md('Hello **world**'), '<p>Hello <strong>world</strong></p>');
  // 行内代码里的 * 不能被当成加粗
  assert.equal(md('use `a*b*c` here'), '<p>use <code>a*b*c</code> here</p>');
});

test('renderMarkdown: 围栏代码块转义且不再解析', () => {
  const html = md(['```js', 'const a = 1 < 2 && "x";', '```'].join('\n'));
  assert.equal(html, '<pre><code>const a = 1 &lt; 2 &amp;&amp; &quot;x&quot;;</code></pre>');
});

test('renderMarkdown: 表格', () => {
  const html = md(['| 名称 | 值 |', '| --- | --- |', '| PV | 12 |'].join('\n'));
  assert.match(html, /class="md-table-wrap"/);
  assert.match(html, /<th>名称<\/th>/);
  assert.match(html, /<td>12<\/td>/);
});

test('renderMarkdown: 列表与引用', () => {
  assert.equal(md('- one\n- two'), '<ul><li>one</li><li>two</li></ul>');
  assert.equal(md('1. x\n2. y'), '<ol><li>x</li><li>y</li></ol>');
  assert.equal(md('> note'), '<blockquote>note</blockquote>');
});

test('renderMarkdown: 链接与裸 URL', () => {
  const a = md('[官网](https://strike.hongmaple.top/)');
  assert.match(a, /<a href="https:\/\/strike\.hongmaple\.top\/" target="_blank" rel="noopener">官网<\/a>/);
  const b = md('see <https://example.com/a>');
  assert.match(b, /<a href="https:\/\/example\.com\/a" target="_blank" rel="noopener">/);
});

test('renderMarkdown: HTML 转义防注入', () => {
  const html = md('<img src=x onerror=alert(1)>');
  assert.ok(!html.includes('<img'), '不得输出未转义的标签');
  assert.match(html, /&lt;img/);
});

test('sliceLang: 中文只取 English 之前', () => {
  const src = '## 一、中文\n\n中文正文\n\n## English\n\n## 1. English\n\nEnglish body\n';
  const zh = docs.sliceLang(src, 'zh');
  assert.ok(zh.includes('中文正文'));
  assert.ok(!zh.includes('English body'));
});

test('sliceLang: 英文取 English 分节并保留标题', () => {
  const src = '## 一、中文\n\n中文正文\n\n## English\n\n## 1. English\n\nEnglish body\n';
  const en = docs.sliceLang(src, 'en');
  assert.ok(en.startsWith('## English'), '应保留 English 分节标题');
  assert.ok(en.includes('English body'));
  assert.ok(!en.includes('中文正文'));
});

test('sliceLang: 无 English 分节时原样返回', () => {
  const src = '## 只有中文\n\n正文\n';
  assert.equal(docs.sliceLang(src, 'zh'), src);
  assert.equal(docs.sliceLang(src, 'en'), src);
});

/* ---------- 站内文档同步 ---------- */

function makeTmpRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maplestrike-docs-'));
  for (const { file } of DOC_SOURCES) {
    fs.writeFileSync(path.join(root, file), `# ${file}\n\n中文\n\n## English\n\nEN\n`, 'utf8');
  }
  return root;
}

test('syncDocs: 写入后 --check 通过', () => {
  const root = makeTmpRoot();
  const outDir = path.join(root, 'out');
  const written = syncDocs({ root, outDir });
  assert.equal(written.length, DOC_SOURCES.length);
  for (const r of written) assert.ok(fs.existsSync(path.join(outDir, r.target)));
  assert.equal(assertDocsSynced({ root, outDir }), DOC_SOURCES.length);
  fs.rmSync(root, { recursive: true, force: true });
});

test('syncDocs: 源文件改动后 --check 报 DOCS_OUT_OF_SYNC', () => {
  const root = makeTmpRoot();
  const outDir = path.join(root, 'out');
  syncDocs({ root, outDir });
  fs.writeFileSync(path.join(root, 'FAQ.md'), '# FAQ.md\n\n漂移\n', 'utf8');
  let err = null;
  try { assertDocsSynced({ root, outDir }); } catch (e) { err = e; }
  assert.ok(err, '应抛出错误');
  assert.equal(err.code, 'DOCS_OUT_OF_SYNC');
  assert.match(err.message, /faq\.md/);
  fs.rmSync(root, { recursive: true, force: true });
});

test('syncDocs: 缺少源文件时报 DOC_SOURCE_MISSING', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'maplestrike-docs-empty-'));
  let err = null;
  try { syncDocs({ root, outDir: path.join(root, 'out') }); } catch (e) { err = e; }
  assert.ok(err);
  assert.equal(err.code, 'DOC_SOURCE_MISSING');
  fs.rmSync(root, { recursive: true, force: true });
});

test('仓库实际的 docs/content 与源文件一致', () => {
  assert.equal(assertDocsSynced(), DOC_SOURCES.length);
});

/* --------------------------------------------------------------------------
   生态伙伴页与页顶轮播横幅
   -------------------------------------------------------------------------- */

function mkEl(id) {
  const el = {
    id, hidden: true, textContent: '', innerHTML: '', children: [], style: {}, offsetWidth: 0,
    _attrs: {}, _h: {},
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); },
      toggle(c, on) { if (on) this._s.add(c); else this._s.delete(c); },
    },
    setAttribute(k, v) { this._attrs[k] = v; },
    getAttribute(k) { return this._attrs[k]; },
    addEventListener(t, fn) { this._h[t] = fn; },
    appendChild(c) { this.children.push(c); return c; },
  };
  // 浏览器里 a.href = x 会反射到属性，桩需要一致行为
  Object.defineProperty(el, 'href', {
    get() { return this._attrs.href; },
    set(v) { this._attrs.href = v; },
  });
  return el;
}

function runInDom(relFile, elements, store = {}) {
  // 假定时器：banner.js 的自动轮播会持有真实 interval，会让 node --test 无法退出
  const timers = new Map();
  let timerSeq = 0;
  const sandbox = {
    console,
    document: {
      documentElement: { lang: 'zh', getAttribute: () => 'dark', setAttribute: () => {} },
      getElementById: (id) => elements[id] || null,
      createElement: (tag) => mkEl(tag),
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: { appendChild: () => {}, removeChild: () => {} },
    },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    },
    sessionStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    },
    navigator: {},
    setInterval: (fn, ms) => { timers.set(++timerSeq, { fn, ms }); return timerSeq; },
    clearInterval: (id) => { timers.delete(id); },
    setTimeout: () => 0,
  };
  sandbox.window = sandbox;
  sandbox.window.matchMedia = () => ({ matches: false });
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, relFile), 'utf8'), sandbox, { filename: relFile });
  sandbox.__timers = timers;
  return sandbox;
}

test('sponsor.html 的 data-i18n 键与 sponsor.js 词典双向对齐', () => {
  const sandbox = runInDom('docs/sponsor.js', {});
  const dict = sandbox.MapleSponsor.dict;
  const html = fs.readFileSync(path.join(ROOT, 'docs', 'sponsor.html'), 'utf8');
  const used = [...new Set([...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]))];
  assert.ok(used.length > 60, `页面引用的 i18n 键过少: ${used.length}`);
  const missingZh = used.filter((k) => !dict.zh[k]);
  const missingEn = used.filter((k) => !dict.en[k]);
  assert.deepEqual(missingZh, [], 'zh 词典缺少: ' + missingZh.join(','));
  assert.deepEqual(missingEn, [], 'en 词典缺少: ' + missingEn.join(','));
  const zhOnly = Object.keys(dict.zh).filter((k) => !dict.en[k]);
  const enOnly = Object.keys(dict.en).filter((k) => !dict.zh[k]);
  assert.deepEqual(zhOnly, [], '仅 zh 有: ' + zhOnly.join(','));
  assert.deepEqual(enOnly, [], '仅 en 有: ' + enOnly.join(','));
});

test('sponsor.html 的推广链接都带 sponsored 标注', () => {
  const html = fs.readFileSync(path.join(ROOT, 'docs', 'sponsor.html'), 'utf8');
  const links = html.split('href="https://go.open-design.ai').length - 1;
  assert.ok(links >= 2, '赞助链接应同时出现在 hero 与主卡，实际 ' + links);
  const sponsored = (html.match(/rel="noopener sponsored"/g) || []).length;
  assert.ok(sponsored >= links, `sponsored 标注 ${sponsored} 少于推广链接 ${links}`);
  assert.match(html, /data-i18n="pDisclose"/, '缺少推广披露声明');
});

test('banner.js: 没有 topbar 时安全退出，不污染全局', () => {
  const sandbox = runInDom('docs/banner.js', {});
  assert.equal(sandbox.MapleBanner, undefined);
});

test('banner.js: 使用 MapleDataClient v2.4.0 统一挂载且不可关闭，首位固定为主站官网', () => {
  const ids = ['topbar', 'tbChip', 'tbText', 'tbCta', 'tbDots', 'tbClose'];
  const els = {};
  for (const id of ids) els[id] = mkEl(id);
  let mountedCfg = null;
  let updatedSlides = null;
  const mockMdc = {
    getFallback: () => ({ ok: true }),
    buildSubsiteRailSlides: (_src, opts) => ([
      {
        id: 'author-site', kind: 'author', sponsored: false, external: true,
        badge: opts.lang === 'en' ? 'Official Site' : '主站官网',
        name: opts.lang === 'en' ? 'SCALE OS · Official Site' : '鸿枫 · 主站官网',
        href: 'https://scale-os.hongmaple.top/',
      },
      {
        id: 'opendesign-ai', kind: 'partner', sponsored: true, external: true,
        badge: opts.lang === 'en' ? 'Platinum' : '首席赞助',
        name: 'OpenDesign AI',
        href: 'https://go.open-design.ai/',
      },
    ]),
    mountUnifiedCarousel: (_el, cfg) => {
      mountedCfg = cfg;
      return {
        update: (nextSlides, nextCfg) => {
          updatedSlides = nextSlides;
          if (nextCfg && nextCfg.lang) mountedCfg.lang = nextCfg.lang;
        },
      };
    },
    loadSponsors: () => Promise.resolve({ source: 'fallback', data: { ok: true } }),
  };

  const code = fs.readFileSync(path.join(ROOT, 'docs', 'banner.js'), 'utf8');
  const sandbox = {
    console,
    setInterval: () => 1,
    clearInterval: () => {},
    localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    document: {
      getElementById: (id) => els[id] || null,
      querySelector: () => null,
      addEventListener: () => {},
      hidden: false,
    },
    location: { pathname: '/index.html' },
    MapleDataClient: mockMdc,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(code, sandbox);

  assert.ok(mountedCfg, '应调用 mountUnifiedCarousel');
  assert.equal(mountedCfg.role, 'sponsor');
  assert.equal(mountedCfg.sticky, 'sticky');
  assert.equal(mountedCfg.dismissible, false, '官网落地页不允许关闭赞助商轮播');
  assert.equal(mountedCfg.slides[0].kind, 'author');
  assert.equal(mountedCfg.slides[0].href, 'https://scale-os.hongmaple.top/');
  assert.equal(mountedCfg.slides[1].kind, 'partner');

  sandbox.MapleBanner.setLang('en');
  assert.ok(updatedSlides, '切换语言应刷新轮播');
  assert.equal(updatedSlides[0].badge, 'Official Site');
  assert.equal(mountedCfg.lang, 'en');
});

/* --------------------------------------------------------------------------
   全站搜索（docs/search.js）
   -------------------------------------------------------------------------- */

function loadMapleSearch() {
  const code = fs.readFileSync(path.join(ROOT, 'docs', 'search.js'), 'utf8');
  const sandbox = { console };
  sandbox.window = sandbox;
  // 没有 searchOverlay 时脚本应只导出纯函数，不做任何 DOM 初始化
  sandbox.document = {
    getElementById: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    body: {},
  };
  sandbox.location = { pathname: '/', search: '', hash: '' };
  sandbox.localStorage = { getItem: () => null, setItem: () => {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'docs/search.js' });
  return sandbox.MapleSearch;
}

const search = loadMapleSearch();

test('search: 无 DOM 时只导出纯函数，不抛错', () => {
  assert.ok(search, 'MapleSearch 应存在');
  for (const fn of ['buildIndex', 'rank', 'mark', 'excerpt', 'splitMarkdown', 'sliceLang', 'stripMd', 'tokens']) {
    assert.equal(typeof search[fn], 'function', fn + ' 必须是函数');
  }
});

test('search: splitMarkdown 按标题分节并生成文档深链', () => {
  const md = [
    '# 枫击', '', '开头正文', '',
    '## 一、安装', '', '安装正文', '',
    '### 前置条件', '', '需要 Node 18', '',
    '## 二、运行', '', '运行正文',
  ].join('\n');
  const items = search.splitMarkdown(md, { key: 'tutorials', zh: '使用教程', en: 'Tutorials' }, 'zh');
  assert.equal(items.length, 4);
  assert.equal(items.map((i) => i.title).join(' | '),
    '枫击 | 枫击 · 一、安装 | 一、安装 · 前置条件 | 枫击 · 二、运行');
  assert.match(items[2].href, /^\.\/docs\.html\?h=.+#tutorials$/);
  assert.equal(items[0].page, '使用教程');
  assert.equal(items[0].group, 'docs');
});

test('search: splitMarkdown 跳过代码围栏里的伪标题', () => {
  const md = ['## 真标题', '', '正文', '', '```bash', '# 这是注释不是标题', '```', '', '收尾'].join('\n');
  const items = search.splitMarkdown(md, { key: 'faq', zh: '常见问题', en: 'FAQ' }, 'zh');
  assert.equal(items.length, 1, '代码块里的 # 不应切出新的小节');
  assert.match(items[0].body, /收尾/);
});

test('search: rank 标题命中优先于正文命中，并支持空格分词的 AND 语义', () => {
  const idx = search.buildIndex([
    { title: '发版手册', body: 'cloudflared 隧道托管', page: '站点' },
    { title: '常见问题', body: '发版失败怎么办', page: '站点' },
  ]);
  const single = search.rank(idx, '发版');
  assert.equal(single.length, 2);
  assert.equal(single[0].item.title, '发版手册', '标题命中应排在正文命中之前');

  const both = search.rank(idx, '发版 隧道');
  assert.equal(both[0].item.title, '发版手册', '同时命中两个词的条目应排最前');
});

test('search: rank 大小写与全角空格都能归一', () => {
  const idx = search.buildIndex([{ title: 'WebSocket 联机', body: '30Hz 同步', page: '站点' }]);
  assert.equal(search.rank(idx, 'websocket').length, 1);
  assert.equal(search.rank(idx, 'ＷＥＢ').length, 0, '全角字母不做隐式转换');
  assert.equal(search.rank(idx, '  websocket  ').length, 1, '首尾空格不应影响');
});

test('search: mark 先转义再高亮，杜绝注入', () => {
  assert.equal(search.mark('<img src=x> 发版', '发版'), '&lt;img src=x&gt; <mark>发版</mark>');
  const html = search.mark('a<b>c', '<b>');
  assert.ok(!html.includes('<b>'), '不能输出原始标签');
  assert.equal(search.mark('无命中', 'xyz'), '无命中');
});

test('search: excerpt 围绕命中截窗并加省略号', () => {
  const body = '前'.repeat(300) + '目标关键词' + '后'.repeat(300);
  const out = search.excerpt(body, '目标关键词', 80);
  assert.ok(out.includes('目标关键词'));
  assert.ok(out.startsWith('…') && out.endsWith('…'));
  assert.ok(out.length <= 84);
  assert.equal(search.excerpt('短正文', 'x', 80), '短正文');
});

test('search: 词典中英键完全对齐', () => {
  const d = search.dict;
  assert.deepEqual(Object.keys(d.zh).sort(), Object.keys(d.en).sort());
});

test('search: 每条静态入口都有英文对照（SEED_EN 与 SEED 等长）', () => {
  const src = fs.readFileSync(path.join(ROOT, 'docs', 'search.js'), 'utf8');
  const enBlock = src.split('var SEED_EN = [')[1].split('];')[0];
  const enRows = (enBlock.match(/^\s*"[^"]+\|[^"]+\|/gm) || []).length;
  assert.ok(search.seed.length >= 20, '静态入口过少: ' + search.seed.length);
  assert.equal(enRows, search.seed.length, 'SEED_EN 条目数必须与 SEED 一致');
  for (const row of enBlock.match(/^\s*"[^"]+\|[^"]+\|/gm) || []) {
    assert.equal(row.split('|').length, 3, '英文条目必须是 标题|描述|关键词 三段: ' + row.trim());
  }
});

test('search: 三个页面都接入了搜索骨架与脚本', () => {
  for (const page of ['index.html', 'docs.html', 'sponsor.html']) {
    const html = fs.readFileSync(path.join(ROOT, 'docs', page), 'utf8');
    for (const id of ['searchBtn', 'searchOverlay', 'searchInput', 'searchResults', 'searchEmpty', 'searchClose']) {
      assert.ok(html.includes('id="' + id + '"'), page + ' 缺少 id=' + id);
    }
    assert.match(html, /<script src="\.\/search\.js"><\/script>/, page + ' 未引入 search.js');
    assert.ok(html.includes('class="sr-only" id="searchTitle"'), page + ' 搜索框缺少可访问标题');
  }
});

test('search: 用真实站内文档构建索引，能命中发版 / EADDRINUSE / 隧道', () => {
  const items = [];
  for (const meta of search.docsMeta) {
    const raw = fs.readFileSync(path.join(ROOT, 'docs', 'content', meta.file), 'utf8');
    items.push(...search.splitMarkdown(search.sliceLang(raw, 'zh'), meta, 'zh'));
  }
  const idx = search.buildIndex(items);
  assert.ok(idx.length >= 40, '文档分节过少: ' + idx.length);

  for (const q of ['发版', 'EADDRINUSE', '隧道']) {
    const hits = search.rank(idx, q);
    assert.ok(hits.length > 0, '搜不到: ' + q);
    // 结果必须指向文档页，且带小节深链
    assert.match(hits[0].item.href, /^\.\/docs\.html\?h=.+#/);
  }
  const rel = search.rank(idx, 'EADDRINUSE')[0].item;
  assert.equal(rel.group, 'docs');
  assert.ok(rel.page.length > 0, '结果必须带来源文档名');
});

test('search: 静态入口能命中武器与皮肤名', () => {
  const idx = search.buildIndex(search.seed.map((s) => ({
    href: s.href, ext: !!s.ext, group: 'site', page: '站点',
    title: s.zh.t, body: s.zh.d, keys: s.zh.k,
  })));
  for (const q of ['M24', '霰弹枪', 'harbor', '皮肤']) {
    assert.ok(search.rank(idx, q).length > 0, '静态入口搜不到: ' + q);
  }
});
