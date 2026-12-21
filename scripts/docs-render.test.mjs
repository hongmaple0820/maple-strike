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

test('banner.js: 渲染 3 条轮播且首条指向伙伴页', () => {
  const ids = ['topbar', 'tbChip', 'tbText', 'tbCta', 'tbDots', 'tbClose'];
  const els = {};
  for (const id of ids) els[id] = mkEl(id);
  const sandbox = runInDom('docs/banner.js', els);

  assert.equal(els.topbar.hidden, false, '未关闭过时应展开');
  assert.equal(els.tbDots.children.length, 3);
  assert.match(els.tbText.innerHTML, /OpenDesign Go/);
  assert.equal(els.tbCta.getAttribute('href'), './sponsor.html');
  assert.ok(els.tbDots.children[0].classList.contains('on'));

  sandbox.MapleBanner.setLang('en');
  assert.equal(els.tbChip.textContent, 'Partner', '语言切换应同步横幅');

  els.tbDots.children[1]._h.click();
  assert.equal(els.tbCta.getAttribute('href'), './docs.html', '第 2 条应指向文档中心');
});

test('banner.js: 关闭后写入记忆并保持不渲染', () => {
  const ids = ['topbar', 'tbChip', 'tbText', 'tbCta', 'tbDots', 'tbClose'];
  const els = {};
  for (const id of ids) els[id] = mkEl(id);
  const store = {};
  runInDom('docs/banner.js', els, store);
  els.tbClose._h.click();
  assert.equal(els.topbar.hidden, true);
  assert.ok(Number(store['maplestrike.banner.dismissed']) > 0);

  const els2 = {};
  for (const id of ids) els2[id] = mkEl(id);
  const sandbox2 = runInDom('docs/banner.js', els2, store);
  assert.equal(els2.topbar.hidden, true, '7 天内二次访问应保持关闭');
  assert.equal(sandbox2.MapleBanner, undefined);
});
