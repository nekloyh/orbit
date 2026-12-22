#!/usr/bin/env bash
# Lấy file .ipa của commit đang đứng (D-136): máy macOS của GitHub biên dịch và chạy thử trên Simulator, máy này chỉ chờ rồi tải về
# dist-ios/. Commit phải đã đẩy lên. Commit đã có lượt chạy thì dùng lại lượt đó. Cần `gh` đã đăng nhập.
set -euo pipefail
cd "$(dirname "$0")/.."
sha=$(git rev-parse HEAD)
branch=$(git branch --show-current)
if [ -n "$(git status --porcelain)" ]; then echo "Có thay đổi chưa commit: bản .ipa sẽ không có chúng." >&2; fi
if [ "$(git ls-remote origin "refs/heads/$branch" | cut -f1)" != "$sha" ]; then
  echo "Commit $sha chưa có trên origin/$branch. Đẩy lên trước: git push" >&2
  exit 1
fi

find_run() {
  gh run list --workflow ios.yml --commit "$sha" --limit 10 --json databaseId,status,conclusion \
    --jq '[.[] | select(.status != "completed" or .conclusion == "success")][0].databaseId // empty'
}
run=$(find_run)
if [ -z "$run" ]; then
  gh workflow run ios.yml --ref "$branch"
  for _ in $(seq 1 20); do
    sleep 3
    run=$(find_run)
    [ -n "$run" ] && break
  done
fi
[ -n "$run" ] || { echo "Không thấy lượt chạy của workflow App iOS" >&2; exit 1; }

gh run watch "$run" --exit-status --interval 20
mkdir -p dist-ios
rm -f dist-ios/orbit-*.ipa
gh run download "$run" --name orbit-ios-chua-ky --dir dist-ios
ls -lh dist-ios/orbit-*.ipa
