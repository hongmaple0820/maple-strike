#!/usr/bin/env bash
# Cloudflare Actions Secrets 初始化（POSIX 包装器）
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec node "$ROOT/scripts/setup-secrets.mjs" "$@"
