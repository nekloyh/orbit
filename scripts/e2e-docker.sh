#!/usr/bin/env bash
# Chạy e2e trong container Playwright chính thức. Dùng khi máy không chạy được WebKit của Playwright
# (CachyOS/Arch thiếu libicu74 và libxml2 bản cũ). Cần `pnpm build` trước. Tham số chuyển thẳng cho `playwright test`.
# E2E_PORT (mặc định 4173): đổi cổng khi chạy nhiều bản song song ở các worktree khác nhau.
# E2E_SCREENS=1: chạy bộ so ảnh chụp thay cho bộ e2e thường (xem playwright.config.ts và e2e/anh-chup.spec.ts).
set -euo pipefail
cd "$(dirname "$0")/.."
port=${E2E_PORT:-4173}
version=$(node -p "require('@playwright/test/package.json').version")
node node_modules/vite/bin/vite.js preview --port "$port" --strictPort >/dev/null 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do curl -sf -o /dev/null "http://localhost:$port/orbit/" && break; sleep 1; done
docker run --rm --network host --ipc=host -u "$(id -u):$(id -g)" -e HOME=/tmp -e E2E_PORT="$port" -e E2E_SCREENS -v "$PWD":/work -w /work \
  "mcr.microsoft.com/playwright:v${version}-noble" npx playwright test "$@"
