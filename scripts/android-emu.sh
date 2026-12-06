#!/usr/bin/env bash
# Máy ảo Android không màn hình trong container (bộ thử v0.17, C8), để kiểm APK trên máy không có Android SDK. Cần /dev/kvm.
# Ảnh hệ thống: Android 15 (API 35) google_apis x86_64, màn 1080×2220 ở 420 dpi (khổ CSS 411×846, gần Galaxy S9+ 412×846).
# Lần đầu tải emulator và ảnh hệ thống (khoảng 4 GB) vào volume `orbit-android-sdk`.
#
#   bash scripts/android-emu.sh start            # dựng và khởi động máy ảo (chờ tới khi boot xong)
#   bash scripts/android-emu.sh install X.apk    # cài APK (giữ dữ liệu cũ)
#   bash scripts/android-emu.sh shot ten.png     # chụp màn hình ra file
#   bash scripts/android-emu.sh adb shell ...    # lệnh adb bất kỳ trong container
#   bash scripts/android-emu.sh stop
set -euo pipefail
cd "$(dirname "$0")/.."
image=orbit-android:1
name=orbit-emu
sysimg="system-images;android-35;google_apis;x86_64"

ex() { docker exec -i "$name" "$@"; }

case "${1:-}" in
  start)
    docker image inspect "$image" >/dev/null 2>&1 || docker build -t "$image" scripts/android
    docker rm -f "$name" >/dev/null 2>&1 || true
    docker run --rm -d --name "$name" --device /dev/kvm -v orbit-android-sdk:/sdk -v "$PWD":/work -w /work "$image" bash -c "
      set -e
      [ -d /sdk/emulator ] && [ -d /sdk/system-images/android-35/google_apis/x86_64 ] || {
        yes | sdkmanager --sdk_root=/sdk --licenses >/dev/null
        sdkmanager --sdk_root=/sdk emulator platform-tools '$sysimg' >/dev/null
      }
      # Tạo AVD bằng tay: avdmanager không thấy ảnh hệ thống khi cmdline-tools nằm ngoài thư mục SDK.
      avd=\$HOME/.android/avd
      mkdir -p \$avd/orbit.avd
      printf 'avd.ini.encoding=UTF-8\npath=%s/orbit.avd\ntarget=android-35\n' \$avd > \$avd/orbit.ini
      printf '%s\n' 'image.sysdir.1=system-images/android-35/google_apis/x86_64/' 'tag.id=google_apis' 'abi.type=x86_64' \
        'hw.cpu.arch=x86_64' 'hw.cpu.ncore=4' 'hw.ramSize=4096' 'hw.lcd.width=1080' 'hw.lcd.height=2220' 'hw.lcd.density=420' \
        'hw.keyboard=yes' 'hw.gpu.enabled=yes' 'hw.gpu.mode=swiftshader_indirect' 'disk.dataPartition.size=6G' 'hw.audioInput=no' \
        'showDeviceFrame=no' > \$avd/orbit.avd/config.ini
      exec emulator -avd orbit -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -no-metrics"
    echo "Chờ máy ảo khởi động…"
    for _ in $(seq 1 180); do
      [ "$(ex adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && { echo "Đã khởi động."; exit 0; }
      docker inspect "$name" >/dev/null 2>&1 || { echo "Container đã dừng." >&2; exit 1; }
      sleep 5
    done
    echo "Quá thời gian chờ." >&2
    docker logs --tail 40 "$name" >&2
    exit 1
    ;;
  install)
    ex adb install -r "/work/$2"
    ;;
  shot)
    ex adb exec-out screencap -p > "$2"
    ;;
  adb)
    shift
    ex adb "$@"
    ;;
  stop)
    docker rm -f "$name" >/dev/null
    ;;
  *)
    echo "Dùng: $0 start | install X.apk | shot ten.png | adb ... | stop" >&2
    exit 2
    ;;
esac
