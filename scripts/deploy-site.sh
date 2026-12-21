#!/usr/bin/env bash
# 官网双托管部署（POSIX 包装器）；源脚本：scripts/deploy-site.mjs
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec node "$ROOT/scripts/deploy-site.mjs" "$@"
