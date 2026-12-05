# Orbit

App ghi chép thu chi cá nhân tiếng Việt, chạy dưới dạng web app cài vào màn hình chính (PWA). Dữ liệu chỉ nằm trong máy, không có máy chủ, dùng được khi không có mạng. Tính năng AI là lựa chọn, dùng key OpenAI của chính người dùng.

- Địa chỉ app: https://nekloyh.github.io/orbit/
- Máy thử: iPhone 12 mini (Safari) và Galaxy S9+ (Chrome)
- Tài liệu: [Sản phẩm hiện tại](docs/PRODUCT.md) · [Hướng đi v0.14 – v0.19](docs/SPEC-v0.14.md) · [Quyết định](docs/DECISIONS.md) · [Sổ model](docs/MODELS.md)

## Cài lên iPhone

1. Mở địa chỉ app bằng **Safari**.
2. Bấm nút Chia sẻ → **Thêm vào Màn hình chính** → Thêm.
3. Mở Orbit từ biểu tượng trên màn hình chính. Chỉ dùng biểu tượng này: dữ liệu trong tab Safari và trong app đã cài là hai kho riêng.
4. Lần đầu mở: chạm bánh răng ở Tổng quan để vào Cài đặt → **Kiểm tra thiết bị**.

Android: mở địa chỉ app bằng Chrome rồi cài từ menu của trình duyệt.

Sao lưu: Cài đặt → Sao lưu và khôi phục → **Sao lưu ngay** → Lưu vào Tệp (iCloud Drive). App nhắc khi quá 7 ngày chưa sao lưu.

Gỡ lỗi trên máy: mở `…/orbit/?debug=1` (tắt bằng `?debug=0`) hoặc bật "Console gỡ lỗi" trong Cài đặt.

## Phát triển (Linux)

Cần Node 22 và pnpm 12.

```sh
pnpm install
pnpm dev           # http://localhost:5173/orbit/
pnpm test          # unit test (Vitest)
pnpm build         # kiểm tra kiểu + build vào dist/
pnpm e2e           # test giao diện: WebKit giả lập iPhone 12 mini, Chromium khổ Galaxy S9+ (cần build trước)
pnpm gate          # unit + build + e2e lặp hai lần; chạy trước khi gắn tag
```

Lần đầu chạy e2e: `pnpm exec playwright install webkit chromium`. Ảnh chụp các màn hình nằm ở `test-results/screens/`.

Thử trên iPhone khi đang code: `pnpm dev --host` rồi mở qua `cloudflared tunnel --url http://localhost:5173` (Safari cần HTTPS cho service worker).

## Phát hành

Push lên `main` và pull request chỉ chạy test. Gắn tag `vX.Y.Z` khớp `version` trong `package.json` thì GitHub Actions chạy test, build rồi chờ chủ dự án duyệt trước khi đưa lên GitHub Pages. Máy người dùng nhận bản mới ở lần mở app kế tiếp (có nút "Cập nhật"). Quy tắc phiên bản và nhánh: [CLAUDE.md](CLAUDE.md).

## Cấu trúc

```
src/domain/    logic thuần: tiền, ngày, ngân sách, dự báo, tách câu, quy tắc lời nhắc (có unit test)
src/db/        IndexedDB (Dexie): schema, thao tác dữ liệu, sao lưu và khôi phục
src/ai/        cổng gọi AI, lời nhắc, lớp gọi OpenAI
src/app/       khung app: điều hướng, vòng đời mở app, PWA, nút Quay lại Android
src/features/  các màn hình
src/ui/        thành phần dùng chung và cổng kiểm thiết kế
e2e/           test giao diện Playwright
docs/          tài liệu
```

`.env` chỉ dùng ở máy dev và không được commit. Không đặt tiền tố `VITE_` cho key bí mật vì Vite nhúng các biến đó vào bản build công khai.
