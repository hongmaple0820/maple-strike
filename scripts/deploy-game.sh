#!/usr/bin/env bash
# 游戏 Cloudflare 部署（POSIX 包装器）；源脚本：scripts/deploy-game.mjs
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec node "$ROOT/scripts/deploy-game.mjs" "$@"
