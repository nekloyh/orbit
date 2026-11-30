# Orbit

App ghi chép thu chi cá nhân cho iPhone, chạy dưới dạng web app cài vào màn hình chính (PWA). Dữ liệu chỉ nằm trong iPhone, không có máy chủ, dùng được khi không có mạng.

- Địa chỉ app: https://nekloyh.github.io/orbit/
- Thiết bị mục tiêu: iPhone 12 mini, iOS 27
- Giao diện: theo Master Design "Tracker App" (token màu, cỡ chữ, khoảng cách ở `src/index.css`; font Big Shoulders và Be Vietnam Pro kèm trong `public/fonts`, giấy phép OFL)
- Tài liệu: [Spec v0.1](docs/SPEC-v0.1.md) · [Kế hoạch](docs/PLAN.md) · [Nhật ký sprint](docs/SPRINTS.md)

## Cài lên iPhone

1. Mở địa chỉ app bằng **Safari**.
2. Bấm nút Chia sẻ → **Thêm vào Màn hình chính** → Thêm.
3. Mở Orbit từ biểu tượng trên màn hình chính. Chỉ dùng biểu tượng này: dữ liệu trong tab Safari và trong app đã cài là hai kho riêng.
4. Lần đầu mở: chạm avatar góc phải Tổng quan để vào Cài đặt → **Kiểm tra thiết bị**, chạy đủ 7 mục.

Sao lưu: Cài đặt → Sao lưu và khôi phục → **Sao lưu ngay** → Lưu vào Tệp (iCloud Drive). App nhắc khi quá 7 ngày chưa sao lưu.

Gỡ lỗi trên máy: mở `…/orbit/?debug=1` (tắt bằng `?debug=0`) hoặc bật "Console gỡ lỗi" trong Cài đặt.

## Phát triển (Linux)

Cần Node 22 và pnpm 12.

```sh
pnpm install
pnpm dev           # http://localhost:5173/orbit/
pnpm test          # unit test (Vitest)
pnpm build         # kiểm tra kiểu + build vào dist/
pnpm e2e           # test giao diện trên WebKit giả lập iPhone 12 mini (cần build trước)
```

Lần đầu chạy e2e: `pnpm exec playwright install webkit`. Ảnh chụp các màn hình nằm ở `test-results/screens/`.

Thử trên iPhone khi đang code: `pnpm dev --host` rồi mở qua `cloudflared tunnel --url http://localhost:5173` (Safari cần HTTPS cho service worker).

## Phát hành

Push lên `main` → GitHub Actions chạy unit test, build, test giao diện, rồi đưa lên GitHub Pages. Test hỏng thì không phát hành. iPhone nhận bản mới ở lần mở app kế tiếp (có nút "Cập nhật").

## Cấu trúc

```
src/domain/    logic thuần: tiền, ngày, ngân sách, định kỳ, quy tắc cảnh báo (có unit test)
src/db/        IndexedDB (Dexie): schema, thao tác dữ liệu, sao lưu/khôi phục
src/app/       khung app: điều hướng, vòng đời mở app, PWA
src/features/  các màn hình: Tổng quan, Giao dịch, Thêm giao dịch, Thống kê, Ngân sách, Cài đặt…
e2e/           test giao diện Playwright
```

`.env` chỉ dùng ở máy dev và không được commit. Không đặt tiền tố `VITE_` cho key bí mật vì Vite nhúng các biến đó vào bản build công khai.
