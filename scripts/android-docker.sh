#!/usr/bin/env bash
# Dựng APK debug của bộ thử v0.17 (C8) mà không cài Java hay Android SDK vào máy: Capacitor CLI (cần Node 24) và Gradle
# chạy trong container `orbit-android` (scripts/android/Dockerfile). Bộ SDK và đệm Gradle nằm trong hai volume Docker
# (`orbit-android-sdk`, `orbit-gradle`), tải một lần.
#
#   bash scripts/android-docker.sh apk        # pnpm build:native + cap sync + gradlew assembleDebug → orbit-thu-<commit>.apk
#   bash scripts/android-docker.sh sync       # chỉ cap sync (sau khi đổi plugin)
#   bash scripts/android-docker.sh shell      # vào container để gỡ lỗi
set -euo pipefail
cd "$(dirname "$0")/.."
image=orbit-android:1
sdk_packages=("platform-tools" "build-tools;37.0.0" "platforms;android-37.0")

docker image inspect "$image" >/dev/null 2>&1 || docker build -t "$image" scripts/android

# Volume SDK: cài gói còn thiếu (lần đầu khoảng 300 MB), chấp nhận giấy phép SDK. Chạy bằng root rồi mở quyền cho uid thường.
docker volume create orbit-android-sdk >/dev/null
docker volume create orbit-gradle >/dev/null
docker run --rm -v orbit-android-sdk:/sdk -v orbit-gradle:/gradle "$image" bash -c "
  if [ ! -d /sdk/platforms/android-37.0 ] || [ ! -d /sdk/build-tools/37.0.0 ]; then
    yes | sdkmanager --sdk_root=/sdk --licenses >/dev/null
    sdkmanager --sdk_root=/sdk ${sdk_packages[*]@Q} >/dev/null
  fi
  chmod -R a+rwX /sdk /gradle"

run() {
  # CAP_TELEMETRY_DISABLED: Capacitor CLI không gửi số liệu sử dụng.
  # ANDROID_USER_HOME trong volume: khóa ký debug (debug.keystore, KHÔNG phải khóa phát hành) giữ nguyên giữa các lần dựng,
  # nên APK mới cài đè được APK cũ mà không phải gỡ (gỡ là mất dữ liệu trong app).
  docker run --rm -i -u "$(id -u):$(id -g)" -e HOME=/tmp -e GRADLE_USER_HOME=/gradle -e ANDROID_USER_HOME=/gradle/android-user \
    -e CAP_TELEMETRY_DISABLED=1 \
    -v orbit-android-sdk:/sdk -v orbit-gradle:/gradle -v "$PWD":/work -w /work "$image" "$@"
}
cap() { run node node_modules/@capacitor/cli/bin/capacitor "$@"; }

case "${1:-apk}" in
  sync)
    [ -d android ] || cap add android
    cap sync android
    ;;
  apk)
    pnpm build:native
    [ -d android ] || cap add android
    cap sync android
    run bash -c "cd android && ./gradlew --no-daemon assembleDebug"
    commit=$(git rev-parse --short HEAD)
    out="orbit-thu-${commit}.apk"
    cp android/app/build/outputs/apk/debug/app-debug.apk "$out"
    ls -l "$out"
    ;;
  shell)
    run bash
    ;;
  *)
    echo "Dùng: $0 [apk|sync|shell]" >&2
    exit 2
    ;;
esac
