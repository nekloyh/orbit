#!/usr/bin/env bash
# Chạy e2e trong container Playwright chính thức. Dùng khi máy không chạy được WebKit của Playwright
# (CachyOS/Arch thiếu libicu74 và libxml2 bản cũ). Cần `pnpm build` trước. Tham số chuyển thẳng cho `playwright test`.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('@playwright/test/package.json').version")
node node_modules/vite/bin/vite.js preview --port 4173 --strictPort >/dev/null 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do curl -sf -o /dev/null http://localhost:4173/orbit/ && break; sleep 1; done
docker run --rm --network host --ipc=host -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/work -w /work \
  "mcr.microsoft.com/playwright:v${version}-noble" npx playwright test "$@"
