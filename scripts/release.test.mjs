import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, resolveWaitCi, verifyGithubReleaseAssets, requiredAssets } from './release.mjs';

function fakeFetch({ releaseStatus = 200, assets = null, sumsStatus = 200, probeStatus = 200, sumsText = '' } = {}) {
  const names = assets || ['maple-strike-v9.9.9-source.zip', 'maple-strike-v9.9.9-site.zip', 'SHA256SUMS.txt'];
  const list = names.map((name) => ({ name, browser_download_url: `https://example.test/${name}` }));
  const isProbe = (init) => Boolean(init.headers?.Range) || init.method === 'HEAD';
  return async (url, init = {}) => {
    const u = String(url);
    if (u.includes('/releases/tags/')) {
      return {
        status: releaseStatus, ok: releaseStatus === 200,
        json: async () => ({ assets: list }),
      };
    }
    if (u.includes('SHA256SUMS.txt') && !isProbe(init)) {
      return { status: sumsStatus, ok: sumsStatus === 200, text: async () => sumsText };
    }
    if (isProbe(init)) return { status: probeStatus, ok: probeStatus === 200 || probeStatus === 206 };
    return { status: 200, ok: true, text: async () => '' };
  };
}

const tag = 'v9.9.9';
const sums = `${requiredAssets(tag).slice(0, 2).map((n) => `abc  ${n}`).join('\n')}\nabc  SHA256SUMS.txt\n`;

test('waitCi 默认开启，仅 --no-wait-ci 关闭', () => {
  assert.equal(resolveWaitCi(parseArgs([])), true);
  assert.equal(resolveWaitCi(parseArgs(['--no-wait-ci'])), false);
  assert.equal(resolveWaitCi(parseArgs(['--mode', 'github'])), true);
});

test('参数解析：模式与跳过开关', () => {
  const o = parseArgs(['--mode', 'github', '--skip-release-verify', '--skip-deploy', '--tag', 'v1.2.3']);
  assert.equal(o.mode, 'github');
  assert.equal(o.skipReleaseVerify, true);
  assert.equal(o.skipDeploy, true);
  assert.equal(o.tag, 'v1.2.3');
  assert.throws(() => parseArgs(['--mode', 'bad']), /无效/);
});

test('Release 资产全量通过', async () => {
  const r = await verifyGithubReleaseAssets({
    repo: 'hongmaple0820/maple-strike', tag, fetchImpl: fakeFetch({ sumsText: sums }),
  });
  assert.equal(r.ok, true);
  assert.equal(r.assets.length, 3);
});

test('Release 资产缺项必须拦截', async () => {
  const partialSums = sums.split('\n').filter((l) => !l.includes('site.zip')).join('\n');
  await assert.rejects(
    verifyGithubReleaseAssets({ repo: 'o/r', tag, fetchImpl: fakeFetch({ sumsText: partialSums }) }),
    (e) => e.code === 'ASSET_MISSING',
  );
});

test('Release 404 必须拦截', async () => {
  await assert.rejects(
    verifyGithubReleaseAssets({ repo: 'o/r', tag, fetchImpl: fakeFetch({ releaseStatus: 404 }) }),
    (e) => e.code === 'RELEASE_404',
  );
});

test('Release 资产下载 404 必须拦截', async () => {
  await assert.rejects(
    verifyGithubReleaseAssets({ repo: 'o/r', tag, fetchImpl: fakeFetch({ sumsText: sums, probeStatus: 404 }) }),
    (e) => e.code === 'ASSET_404',
  );
});

test('Range 探针命中 206 视为可下载', async () => {
  const r = await verifyGithubReleaseAssets({
    repo: 'o/r', tag, fetchImpl: fakeFetch({ sumsText: sums, probeStatus: 206 }),
  });
  assert.equal(r.ok, true);
});

test('SHA256SUMS.txt 无需列在自己里面', async () => {
  const realSums = `${requiredAssets(tag).slice(0, 2).map((n) => `abc  ${n}`).join('\n')}\n`;
  const r = await verifyGithubReleaseAssets({ repo: 'o/r', tag, fetchImpl: fakeFetch({ sumsText: realSums }) });
  assert.equal(r.ok, true);
});
