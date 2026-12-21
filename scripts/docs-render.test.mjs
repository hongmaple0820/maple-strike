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
