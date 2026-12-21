#!/usr/bin/env node
/**
 * 站内文档同步
 *
 * 仓库根的 TUTORIALS.md / FAQ.md / ROADMAP.md / CHANGELOG.md 是唯一内容源，
 * 静态官网不能直接读仓库根文件（Pages 只发布 docs/），因此把它们复制到
 * docs/content/ 供 docs/docs.html 的站内阅读器加载。
 *
 * --check  只校验 docs/content 与源文件逐字节一致（供 docs:health 门禁用），不一致即失败
 *
 * 「文档须随发版自动同步」：release.mjs 与 deploy-site.mjs 在部署前都会调用本脚本。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DOCS_DIR = path.join(ROOT, 'docs', 'content');

/** 源文件 → 站内目标文件名 */
export const DOC_SOURCES = [
  { file: 'TUTORIALS.md', target: 'tutorials.md' },
  { file: 'FAQ.md', target: 'faq.md' },
  { file: 'ROADMAP.md', target: 'roadmap.md' },
  { file: 'CHANGELOG.md', target: 'changelog.md' },
];

/** 统一换行并按 UTF-8 返回内容，避免 CRLF/LF 差异造成假漂移 */
export function readSource(rel, root = ROOT) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) {
    const err = new Error(`缺少文档源文件: ${rel}`);
    err.code = 'DOC_SOURCE_MISSING';
    throw err;
  }
  return fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
}

export function syncDocs({ check = false, root = ROOT, outDir = DOCS_DIR } = {}) {
  const results = [];
  if (!check) fs.mkdirSync(outDir, { recursive: true });
  for (const { file, target } of DOC_SOURCES) {
    const text = readSource(file, root);
    const dest = path.join(outDir, target);
    if (check) {
      const current = fs.existsSync(dest) ? fs.readFileSync(dest, 'utf8').replace(/\r\n/g, '\n') : null;
      results.push({ file, target, synced: current === text, exists: current !== null });
    } else {
      fs.writeFileSync(dest, text, 'utf8');
      results.push({ file, target, synced: true, exists: true });
    }
  }
  return results;
}

export function assertDocsSynced(options = {}) {
  const results = syncDocs({ ...options, check: true });
  const drifted = results.filter((r) => !r.synced);
  if (drifted.length) {
    const err = new Error(`站内文档与源文件不一致: ${drifted.map((d) => d.target).join(', ')}；请执行 node scripts/sync-docs-content.mjs`);
    err.code = 'DOCS_OUT_OF_SYNC';
    throw err;
  }
  return results.length;
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  const check = process.argv.includes('--check');
  try {
    const results = syncDocs({ check });
    if (check) console.log(`[docs-sync] 校验通过：${results.length} 份站内文档与源文件一致`);
    else {
      console.log(`[docs-sync] 已同步 ${results.length} 份文档到 docs/content/`);
      for (const r of results) console.log(`- ${r.file} -> docs/content/${r.target}`);
    }
  } catch (err) {
    console.error(`[docs-sync] FAIL: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
