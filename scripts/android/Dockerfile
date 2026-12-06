# Ảnh dựng APK cho bộ thử v0.17 (C8): JDK 21, Node 24 (Capacitor 9 cần Node ≥ 24), công cụ dòng lệnh Android.
# Bộ SDK (platform, build-tools, emulator) không nằm trong ảnh mà trong volume `orbit-android-sdk`, cài lần đầu bằng
# sdkmanager, để dựng lại ảnh không phải tải lại cả gigabyte.
FROM node:24-bookworm-slim AS node

FROM eclipse-temurin:21-jdk-noble
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
# Thư viện hệ thống cho emulator chạy không màn hình (-no-window).
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && apt-get update \
 && apt-get install -y --no-install-recommends unzip curl ca-certificates libpulse0 libnss3 libxcomposite1 libxcursor1 \
    libxdamage1 libxi6 libxtst6 libgl1 libdrm2 libgbm1 libasound2t64 libxkbfile1 libbz2-1.0 libtinfo6 \
 && rm -rf /var/lib/apt/lists/*
ARG CMDLINE=17093898
RUN mkdir -p /opt/cmdline-tools \
 && curl -fsSL -o /tmp/c.zip "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE}_latest.zip" \
 && unzip -q /tmp/c.zip -d /opt/cmdline-tools && mv /opt/cmdline-tools/cmdline-tools /opt/cmdline-tools/latest && rm /tmp/c.zip \
 && chmod -R a+rX /opt/cmdline-tools
ENV ANDROID_HOME=/sdk ANDROID_SDK_ROOT=/sdk GRADLE_USER_HOME=/gradle \
    PATH=/opt/cmdline-tools/latest/bin:/sdk/platform-tools:/sdk/emulator:$PATH
