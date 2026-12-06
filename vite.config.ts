import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

/** Module chỉ dùng trong vỏ native hay màn Phép thử máy (bộ thử v0.17). */
const NATIVE_ONLY = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?@capacitor|\/src\/app\/(?:native|lab)[A-Z]|\/src\/features\/settings\/(?:LabPage|labActions|PrivacyPage)\.|\/bench\//;

// Địa chỉ app cố định: https://<tài-khoản>.github.io/orbit/ — đổi base là đổi origin/path, dữ liệu trên iPhone gắn với nó.
// `vite build --mode native` (pnpm build:native, bộ thử v0.17, C3): bản cho vỏ Capacitor, phục vụ ở https://localhost/,
// ra dist-native/, không service worker, không manifest PWA.
export default defineConfig(({ mode }) => ({
  base: mode === 'native' ? '/' : '/orbit/',
  build: {
    ...(mode === 'native' ? { outDir: 'dist-native' } : {}),
    rollupOptions: {
      output: {
        // Gói chỉ dùng trong vỏ native hoặc màn Phép thử máy (Capacitor, plugin, bộ thử v0.17) ra assets/native/, để
        // service worker của bản web không tải sẵn chúng (globIgnores bên dưới).
        chunkFileNames: (chunk) => (chunk.moduleIds.some((id) => NATIVE_ONLY.test(id)) ? 'assets/native/[name]-[hash].js' : 'assets/[name]-[hash].js'),
      },
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Vỏ native tự chứa mọi file: tắt service worker; virtual:pwa-register thành bản rỗng (không hỏi cập nhật).
      disable: mode === 'native',
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: '/orbit/',
        name: 'Orbit — Quản lý chi tiêu',
        short_name: 'Orbit',
        description: 'Ghi chi tiêu trong 3 chạm, kế hoạch tháng 1 phút, dữ liệu chỉ nằm trên máy.',
        lang: 'vi',
        start_url: '/orbit/',
        scope: '/orbit/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#fff0bf', // màn chờ nền Trăng (D-67)
        theme_color: '#fff0bf', // trùng SURFACE_TOP trong src/ui/theme.ts (D-53)
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        // console gỡ lỗi chỉ tải khi bật (?debug=1), không cần chạy offline
        // Màn Phép thử máy, Capacitor và chính sách quyền riêng tư (mở ở thẻ mới khi có mạng) cũng không tải sẵn.
        globIgnores: ['**/eruda-*.js', 'assets/native/**', 'privacy.html'],
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
    }),
  ],
  server: {
    // cloudflared quick tunnel để thử trên iPhone qua HTTPS
    allowedHosts: ['.trycloudflare.com'],
  },
}));
