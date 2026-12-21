import test from 'node:test';
import assert from 'node:assert/strict';
import { checkContract, assertVersionSync, extractSiteVersion, assertIndexVersionFallback } from './docs-health.mjs';
import { parseArgs as parseSiteArgs } from './deploy-site.mjs';
import { parseArgs as parseGameArgs } from './deploy-game.mjs';

test('契约检查：完整文本通过', () => {
  const r = checkContract('demo', '--target --dry-run', ['--target', '--dry-run']);
  assert.equal(r.checked, 2);
});

test('契约检查：删掉任一契约即失败（负向）', () => {
  assert.throws(
    () => checkContract('demo', '--target', ['--target', '--dry-run']),
    (err) => err.code === 'CONTRACT_MISSING' && /--dry-run/.test(err.message),
  );
});

test('契约检查：空文本即失败（负向）', () => {
  assert.throws(() => checkContract('empty', '', ['wrangler']), /缺少契约/);
});

test('官网双端部署：同一域名同时绑两端必须拦截', () => {
  assert.throws(
    () => parseSiteArgs(['--target', 'both', '--domain', 'strike.hongmaple.top', '--pages-domain', 'strike.hongmaple.top']),
    /禁止把同一个域名/,
  );
  const ok = parseSiteArgs(['--target', 'both']);
  assert.equal(ok.domain, 'strike.hongmaple.top');
  assert.equal(ok.pagesDomain, '');
});

test('游戏双模式部署：主备域名相同必须拦截', () => {
  assert.throws(
    () => parseGameArgs(['--mode', 'both', '--domain', 'a.hongmaple.top', '--proxy-domain', 'a.hongmaple.top']),
    /不能相同/,
  );
  const ok = parseGameArgs(['--mode', 'containers']);
  assert.equal(ok.domain, 'blacksite.hongmaple.top');
});

test('版本同步：官网版本号必须等于 package.json', () => {
  assert.equal(assertVersionSync('2.0.0', 'window.X = { version: "2.0.0" };'), '2.0.0');
  assert.throws(
    () => assertVersionSync('2.0.0', 'window.X = { version: "1.9.9" };'),
    (err) => err.code === 'VERSION_MISMATCH' && /1\.9\.9/.test(err.message),
  );
});

test('版本同步：releases.js 缺 version 必须拦截', () => {
  assert.throws(
    () => extractSiteVersion('window.X = { changelog: [] };'),
    (err) => err.code === 'SITE_VERSION_MISSING',
  );
});

test('版本同步：index.html 的 data-version 回退值必须同步', () => {
  assert.equal(assertIndexVersionFallback('2.0.0', '<span data-version>v2.0.0</span>'), 1);
  assert.throws(
    () => assertIndexVersionFallback('2.0.0', '<span data-version>v1.9.9</span>'),
    (err) => err.code === 'VERSION_MISMATCH',
  );
  assert.throws(
    () => assertIndexVersionFallback('2.0.0', '<span>no version here</span>'),
    (err) => err.code === 'SITE_VERSION_MISSING',
  );
});
