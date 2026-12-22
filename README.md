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

### Bản app iOS (thử)

Cùng mã với bản web, bọc bằng Capacitor. Xcode không chạy trên Linux, nên máy macOS của GitHub biên dịch, chạy thử trên iPhone Simulator, rồi máy này tải file `.ipa` về. Cần iOS 16 trở lên.

```sh
pnpm ios:ipa       # chờ GitHub biên dịch commit đang đứng (đã đẩy lên), tải về dist-ios/orbit-<phiên bản>-b<số>.ipa
```

File `.ipa` chưa ký. Ký và cài bằng Apple ID thường, từ Arch:

1. `sudo pacman -S usbmuxd` và `yay -S iloader-bin` ([iloader](https://github.com/nab138/iloader)).
2. Cắm iPhone bằng cáp, bấm **Tin cậy** trên iPhone.
3. Mở iloader, đăng nhập Apple ID (nên dùng một Apple ID phụ vì đây là công cụ của bên thứ ba), chọn nhập file IPA và trỏ tới file trong `dist-ios/`.
4. Trên iPhone: Cài đặt → Quyền riêng tư và bảo mật → **Chế độ nhà phát triển** → bật, khởi động lại. Rồi Cài đặt → Cài đặt chung → VPN và quản lý thiết bị → tin cậy Apple ID vừa dùng.

- Apple ID miễn phí ký được 7 ngày. Hết hạn thì app không mở được; cài lại file `.ipa` đè lên bằng cùng Apple ID thì dữ liệu còn. **Đừng xóa app**: xóa là mất dữ liệu.
- App iOS và PWA là hai kho dữ liệu riêng. Chuyển dữ liệu: PWA → Sao lưu ngay → Lưu vào Tệp, rồi trong app iOS → Khôi phục từ file sao lưu.

Android: mở địa chỉ app bằng Chrome rồi cài từ menu của trình duyệt.

Sao lưu: Cài đặt → Sao lưu và khôi phục → **Sao lưu ngay** → Lưu vào Tệp (iCloud Drive). App nhắc khi quá 7 ngày chưa sao lưu.

Gỡ lỗi trên máy: mở `…/orbit/?debug=1` (tắt bằng `?debug=0`) hoặc bật "Console gỡ lỗi" trong Cài đặt.

## Phát triển (Linux)

Cần Node 22 và pnpm 12.

```sh
pnpm install
pnpm dev           # http://localhost:5173/orbit/
pnpm test          # unit test (Vitest)
pnpm lint          # ESLint, có quy tắc hook của React; không được có lỗi hay cảnh báo
pnpm build         # kiểm tra kiểu + build vào dist/
pnpm e2e           # test giao diện: WebKit giả lập iPhone 12 mini, Chromium khổ Galaxy S9+ (cần build trước)
pnpm e2e:docker    # như pnpm e2e nhưng chạy trong container Playwright (máy thiếu thư viện cho WebKit, ví dụ Arch/CachyOS)
pnpm e2e:screens   # so 13 ảnh chụp các màn chính với ảnh mẫu trong e2e/anh-mau/ (container, cần build trước)
pnpm e2e:screens:update  # tạo lại ảnh mẫu sau khi đổi giao diện có chủ ý
pnpm ios:sync      # build bản native và chép vào dự án Xcode ios/ (cần Node 24 trở lên)
pnpm perf          # đo Lưu, khởi động, số dòng đọc ở 0 / 2.000 / 20.000 khoản (Chromium)
pnpm gate          # lint + unit + build + e2e lặp hai lần + so ảnh chụp; chạy trước khi gắn tag
```

Lần đầu chạy e2e: `pnpm exec playwright install webkit chromium`. Ảnh chụp các màn hình nằm ở `test-results/screens/`. Các lệnh chạy trong container cần Docker; `E2E_PORT` đổi cổng khi chạy song song ở nhiều worktree.

So ảnh chụp chỉ chạy trong container Playwright chính thức (`mcr.microsoft.com/playwright`, cùng phiên bản với `@playwright/test`), ở máy dev cũng như trên GitHub Actions. Font và cách khử răng cưa khác nhau giữa các máy làm ảnh lệch dù giao diện không đổi; trong cùng một container thì hai lần chụp giống nhau, nên ảnh mẫu có nghĩa. Ca hỏng để lại ảnh thực tế và ảnh khác biệt trong `test-results/`. Đổi giao diện có chủ ý: chạy `pnpm e2e:screens:update`, mở từng ảnh trong `e2e/anh-mau/` xem đúng ý rồi commit cùng thay đổi.

Thử trên iPhone khi đang code: `pnpm dev --host` rồi mở qua `cloudflared tunnel --url http://localhost:5173` (Safari cần HTTPS cho service worker).

## Phát hành

Push lên `main` và pull request chỉ chạy test. Gắn tag có chú thích (`git tag -a vX.Y.Z`) khớp `version` trong `package.json` thì GitHub Actions chạy test, build rồi chờ chủ dự án duyệt trước khi đưa lên GitHub Pages. Máy người dùng nhận bản mới ở lần mở app kế tiếp (có nút "Cập nhật"). Quy tắc phiên bản và nhánh: [CLAUDE.md](CLAUDE.md).

## Cấu trúc

```
src/domain/    logic thuần: tiền, ngày, ngân sách, dự báo, tách câu, quy tắc lời nhắc (có unit test)
src/db/        IndexedDB (Dexie): schema, thao tác dữ liệu, sao lưu và khôi phục
src/ai/        cổng gọi AI, lời nhắc, lớp gọi OpenAI
src/app/       khung app: điều hướng, vòng đời mở app, PWA, nút Quay lại Android
src/features/  các màn hình
src/ui/        thành phần dùng chung và cổng kiểm thiết kế
e2e/           test giao diện Playwright
ios/           dự án Xcode của vỏ Capacitor, có test giao diện chạy trên Simulator
docs/          tài liệu
```

`.env` chỉ dùng ở máy dev và không được commit. Không đặt tiền tố `VITE_` cho key bí mật vì Vite nhúng các biến đó vào bản build công khai.
