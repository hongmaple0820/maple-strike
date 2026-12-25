import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  checkContract, STATS_HUD_CONTRACT, STATS_GAME_CONTRACT, STAR_CTA_CONTRACT,
  assertFirstPartyCounter, assertGameWorkerStatsReadOnly, assertStandaloneStatsReadOnly,
  assertStarCountPlaceholder,
} from './docs-health.mjs';

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

test('官网统计 HUD：双源契约齐备（累计 PV/UV ← Vercount，今日/在线 ← 自建 Worker）', () => {
  const src = read('docs/stats-hud.js');
  assert.equal(checkContract('hud', src, STATS_HUD_CONTRACT).checked, STATS_HUD_CONTRACT.length);
  assert.match(src, /TELEMETRY_SITE = "maple-strike"/);
  assert.match(src, /VERCOUNT_API = "https:\/\/events\.vercount\.one\/api\/v2\/log"/);
});

test('官网统计 HUD：Vercount 计数缺 isNewUv 即失败（负向：UV 去重会失效）', () => {
  const src = read('docs/stats-hud.js');
  const mutated = src.replace('isNewUv: vcIsNewUv()', '');
  assert.notEqual(mutated, src, '负向锚点必须命中源码，否则变异没发生');
  assert.throws(() => checkContract('hud', mutated, STATS_HUD_CONTRACT), /缺少契约/);
});

test('官网统计 HUD：删掉回包 site 校验即失败（负向：白名单配错会串账）', () => {
  const src = read('docs/stats-hud.js');
  const mutated = src.replace('if (j.site !== TELEMETRY_SITE) return null;', '');
  assert.throws(() => checkContract('hud', mutated, STATS_HUD_CONTRACT), /缺少契约/);
});

test('官网统计 HUD：读写都不带 ?site= 即失败（负向：会记到默认站点）', () => {
  const src = read('docs/stats-hud.js');
  const mutated = src.split('"?site=" + encodeURIComponent(TELEMETRY_SITE)').join('""');
  assert.notEqual(mutated, src, '负向锚点必须命中源码，否则变异没发生');
  assert.throws(() => checkContract('hud', mutated, STATS_HUD_CONTRACT), /缺少契约/);
});

test('官网统计 HUD：删掉无头闸即失败（负向：验收流量会灌进 PV）', () => {
  const src = read('docs/stats-hud.js');
  const mutated = src.replace('if (navigator.webdriver) return false;', '');
  assert.throws(() => checkContract('hud', mutated, STATS_HUD_CONTRACT), /缺少契约/);
});

test('统计端点白名单：未放行的第三方计数脚本 / 端点回流即失败（负向）', () => {
  const src = read('docs/index.html');
  const gameHtml = read('index.html');
  assert.doesNotThrow(() => assertFirstPartyCounter('index.html', src));
  assert.doesNotThrow(() => assertFirstPartyCounter('index.html', gameHtml));
  for (const bad of [
    '<script src="https://vercount.one/js"></script>',
    'https://events.vercount.one.evil.example/collect',
    'https://hm.baidu.com/hm.js', 'googletagmanager',
    'https://www.google-analytics.com/analytics.js', 'cnzz.com',
  ]) {
    assert.throws(() => assertFirstPartyCounter('index.html', src + bad), /第三方计数端点/);
  }
  /* 51.LA 是既有站点统计，用户明确要求保留，与自建 HUD 并行，不应被门禁拦下 */
  assert.doesNotThrow(() => assertFirstPartyCounter('index.html', src + '<script src="//sdk.51.la/js-sdk-pro.min.js"></script>'));
  assert.doesNotThrow(() => assertFirstPartyCounter('index.html', gameHtml + '<script>LA.init({id:"x"})</script>'));
  /* Vercount 官方端点（events.vercount.one）按用户要求保留，只此一家放行 */
  assert.doesNotThrow(() => assertFirstPartyCounter('index.html', src + '<script src="https://events.vercount.one/js"></script>'));
  assert.doesNotThrow(() => assertFirstPartyCounter('hud', read('docs/stats-hud.js')));
  assert.doesNotThrow(() => assertFirstPartyCounter('game', read('src/site-stats.js')));
});

test('游戏统计：与官网分开记账（site id 不同），且保留 WS 会话在线口径', () => {
  const hud = read('docs/stats-hud.js');
  const game = read('src/site-stats.js');
  assert.equal(checkContract('game', game, STATS_GAME_CONTRACT).checked, STATS_GAME_CONTRACT.length);
  const siteOf = (s) => (s.match(/TELEMETRY_SITE = ['"]([a-z0-9_-]+)['"]/) || [])[1];
  assert.equal(siteOf(hud), 'maple-strike');
  assert.equal(siteOf(game), 'maple-strike-game');
  assert.notEqual(siteOf(hud), siteOf(game), '官网与游戏必须用不同 site id 分账');
  assert.match(game, /const ONLINE_URL = '\/stats'/);
  assert.match(game, /VERCOUNT_API = 'https:\/\/events\.vercount\.one\/api\/v2\/log'/);
});

test('游戏统计：删掉回包 site 校验即失败（负向）', () => {
  const src = read('src/site-stats.js');
  const mutated = src.replace('if (j.site !== TELEMETRY_SITE) return null;', '');
  assert.notEqual(mutated, src);
  assert.throws(() => checkContract('game', mutated, STATS_GAME_CONTRACT), /缺少契约/);
});

test('游戏统计：在线端点（WS 会话）被拿掉即失败（负向）', () => {
  const src = read('src/site-stats.js');
  const mutated = src.replace("const ONLINE_URL = '/stats';", "const ONLINE_URL = '/__gone__';");
  assert.notEqual(mutated, src);
  assert.throws(() => checkContract('game', mutated, STATS_GAME_CONTRACT), /缺少契约/);
});

test('游戏入口 Worker：/stats 只读不自增，写回 KV 即失败（负向）', () => {
  const src = read('game-worker/worker.mjs');
  assert.doesNotThrow(() => assertGameWorkerStatsReadOnly(src));
  const dirty = src.replace(
    'const online = await resolveOnline(request, env);',
    "const store = env.MAPLESTRIKE_STATS; await store.put('pv:total', '1');\n  const online = await resolveOnline(request, env);"
  );
  assert.notEqual(dirty, src, '负向锚点必须命中 handleStats');
  assert.throws(() => assertGameWorkerStatsReadOnly(dirty), /又在自增 PV/);
  assert.throws(() => assertGameWorkerStatsReadOnly('// 没有 handleStats 了'), /缺少 handleStats/);
});

test('本地 Node 服务：/stats 只读不自增，自增访问量即失败（负向）', () => {
  const src = read('server/standalone.mjs');
  assert.doesNotThrow(() => assertStandaloneStatsReadOnly(src));
  const dirty = src.replace("if (p === '/stats') {", "if (p === '/stats') {\n    bumpVisitStats();");
  assert.notEqual(dirty, src);
  assert.throws(() => assertStandaloneStatsReadOnly(dirty), /又在自增访问量/);
});

test('求 Star 引导：契约齐备，且三页星数占位只能是「—」', () => {
  const star = read('docs/star-cta.js');
  assert.equal(checkContract('star', star, STAR_CTA_CONTRACT).checked, STAR_CTA_CONTRACT.length);
  for (const rel of ['docs/index.html', 'docs/sponsor.html', 'docs/star-cta.js', 'index.html', 'src/main.js']) {
    assert.doesNotThrow(() => assertStarCountPlaceholder(rel, read(rel)));
  }
});

test('求 Star 引导：把 Star 数写死即失败（负向：数字必须由 GitHub 公开 API 实时填充）', () => {
  const src = read('docs/index.html');
  const mutated = src.replace('data-star-count>—<', 'data-star-count>408<');
  assert.notEqual(mutated, src, '负向锚点必须命中源码，否则变异没发生');
  assert.throws(() => assertStarCountPlaceholder('docs/index.html', mutated), /把 Star 数写死了/);
  assert.throws(() => assertStarCountPlaceholder('docs/index.html', '<p>没有占位</p>'), /缺少 data-star-count 占位/);
});

test('求 Star 引导：漏掉语言同步 / 漏引脚本即失败（负向）', () => {
  const siteJs = read('docs/site.js');
  assert.doesNotThrow(() => checkContract('site', siteJs, ['MapleStarCta\\.setLang\\(lang\\)']));
  const mutated = siteJs.replace('window.MapleStarCta.setLang(lang);', '');
  assert.notEqual(mutated, siteJs);
  assert.throws(() => checkContract('site', mutated, ['MapleStarCta\\.setLang\\(lang\\)']), /缺少契约/);

  const html = read('docs/sponsor.html');
  const noScript = html.replace('<script src="./star-cta.js"></script>', '');
  assert.notEqual(noScript, html);
  assert.throws(() => checkContract('sponsor', noScript, ['star-cta\\.js', 'id="starStrip"']), /缺少契约/);
});

test('求 Star 增长闭环：里程碑 / 分享 / 点亮反馈缺一即失败（负向）', () => {
  const star = read('docs/star-cta.js');
  const drop = (src, needle) => src.split(needle).join('');
  for (const [needle, token] of [
    ['nextMilestone', 'nextMilestone'],
    ['data-star-mile-short', 'data-star-mile-short'],
    ['navigator.share', 'navigator\\.share'],
    ['maplestrike.star.tap', 'maplestrike\\.star\\.tap'],
  ]) {
    const mutated = drop(star, needle);
    assert.notEqual(mutated, star, `负向锚点必须命中源码（${needle}），否则变异没发生`);
    assert.throws(() => checkContract('star', mutated, [token]), /缺少契约/);
  }
});

test('游戏求 Star 邀约：结算邀约 / 里程碑 / 战报引流缺一即失败（负向）', () => {
  const main = read('src/main.js');
  assert.doesNotThrow(() => checkContract('main', main, ['renderEndStarInvite', 'endStarTitle', 'cardShareText']));
  const noInvite = main.split('renderEndStarInvite').join('');
  assert.notEqual(noInvite, main);
  assert.throws(() => checkContract('main', noInvite, ['renderEndStarInvite']), /缺少契约/);

  const statsSrc = read('src/site-stats.js');
  const noMile = statsSrc.split('starMilestoneInfo').join('');
  assert.notEqual(noMile, statsSrc);
  assert.throws(() => checkContract('stats', noMile, ['starMilestoneInfo']), /缺少契约/);

  const card = read('src/battle-card.js');
  const noUrl = card.split('strike.hongmaple.top').join('');
  assert.notEqual(noUrl, card);
  assert.throws(() => checkContract('card', noUrl, ['strike\\.hongmaple\\.top']), /缺少契约/);
});
