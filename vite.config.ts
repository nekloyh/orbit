import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// Địa chỉ app cố định: https://<tài-khoản>.github.io/orbit/ — đổi base là đổi origin/path, dữ liệu trên iPhone gắn với nó.
// `vite build --mode native` (pnpm build:native, D-136): bản cho vỏ Capacitor, phục vụ từ gốc capacitor://localhost/, ra dist-native/,
// không service worker (vỏ tự chứa mọi file), không manifest PWA.
export default defineConfig(({ mode }) => ({
  base: mode === 'native' ? '/' : '/orbit/',
  build: { outDir: mode === 'native' ? 'dist-native' : 'dist' },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Tắt thì virtual:pwa-register thành bản rỗng: không đăng ký gì, không hỏi cập nhật.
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
        // suc-khoe/tuong.json: lưới tượng cơ thể của Tiến bộ (D-130), tải khi mở màn đó; giữ sẵn để dùng được khi không có mạng.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}', 'suc-khoe/*.json'],
        // console gỡ lỗi chỉ tải khi bật (?debug=1), không cần chạy offline
        globIgnores: ['**/eruda-*.js'],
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
