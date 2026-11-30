# Orbit v0.1 — Kế hoạch triển khai

Phạm vi tính năng: xem [SPEC-v0.1.md](SPEC-v0.1.md). Lập ngày 30/11/2026.

## 1. Cách đưa app lên iPhone

**Chọn: PWA đặt trên hosting tĩnh có HTTPS, cài bằng Safari → "Thêm vào Màn hình chính".**

| Phương án | Cần gì | Kết luận |
|---|---|---|
| PWA + hosting tĩnh | Chỉ cần máy Linux và một tài khoản hosting miễn phí | Chọn |
| App native build trên máy Mac thuê (Expo EAS, Codemagic) + TestFlight | Tài khoản Apple Developer 99 USD/năm; bản TestFlight hết hạn sau 90 ngày | Để dành cho v0.2 nếu cần widget, Siri |
| Sideload (AltStore, SideStore) | Ký lại app mỗi 7 ngày với tài khoản miễn phí | Loại, dễ gãy |

**Hosting: GitHub Pages**, vì máy này đã đăng nhập `gh` sẵn nên không phải tạo thêm tài khoản nào. Mỗi lần push lên nhánh `main`, GitHub Actions tự build và phát hành. Địa chỉ app có dạng `https://<tài-khoản>.github.io/orbit/`.

Ba điều cần biết về lựa chọn này:
- **Repo phải public** với gói GitHub miễn phí. Repo chỉ chứa mã nguồn; dữ liệu tài chính nằm trong iPhone, không bao giờ lên repo hay server.
- **Địa chỉ app là cố định vĩnh viễn.** Dữ liệu trên iPhone gắn với địa chỉ này. Đổi tên tài khoản, đổi tên repo hay chuyển hosting đều phải sao lưu rồi khôi phục thủ công.
- Nếu muốn repo private: dùng Cloudflare Workers (static assets) thay thế; cần tạo tài khoản Cloudflare và cài `wrangler`. Phải quyết trước khi ghi dữ liệu thật.

## 2. Việc cần bạn làm trước khi bắt đầu

1. Xác nhận tài khoản GitHub đang đăng nhập trên máy này là tài khoản muốn dùng, và chấp nhận repo public.
2. Kiểm tra iPhone: Cài đặt → Cài đặt chung → Giới thiệu, iOS phải từ 16.4 trở lên.
3. Chuẩn bị số liệu kế hoạch tháng 12: thu nhập dự kiến, các khoản cố định kèm ngày đến hạn, mục tiêu tiết kiệm.

## 3. Công nghệ

| Phần | Lựa chọn | Lý do |
|---|---|---|
| Ngôn ngữ, build | TypeScript, Vite | Chuẩn phổ biến, build nhanh |
| Giao diện | React, Tailwind CSS | Hệ sinh thái lớn nhất, ít rủi ro |
| Lưu trữ | IndexedDB qua Dexie | Có sẵn cơ chế nâng cấp schema và truy vấn phản ứng (`useLiveQuery`) |
| PWA | `vite-plugin-pwa` (Workbox) | Sinh service worker và manifest, cache toàn bộ app để chạy offline |
| Kiểm tra dữ liệu | Zod | Kiểm file sao lưu khi nhập |
| Test logic | Vitest | Test công thức tiền, quy tắc insight |
| Test giao diện | Playwright với engine WebKit, giả lập iPhone | WebKit trên Linux là thứ gần Safari nhất có thể chạy tự động |
| Gỡ lỗi trên iPhone | `eruda` (console trong app), bật bằng `?debug=1` | Linux không dùng được Web Inspector của Safari |
| Quản lý gói | pnpm | Đã có trên máy |

Không dùng router: app có 3 tab, giữ bằng state. Không dùng thư viện state riêng: dữ liệu đọc thẳng từ Dexie.

## 4. Kiến trúc

```
src/
  domain/        # hàm thuần, không đụng DB hay giao diện; phủ test
    money.ts       # parse/format số tiền (F-03, F-04)
    dates.ts       # ngày YYYY-MM-DD, số ngày còn lại
    budget.ts      # tiền linh hoạt, hạn mức ngày, nhịp chi, tổng thu/chi
    insights/      # mỗi quy tắc W-xx, S-xx một file + bộ chọn ưu tiên
    recurring.ts   # sinh khoản định kỳ đến hạn
    parseLine.ts   # nhập 1 dòng (F-63)
  db/
    schema.ts      # bảng Dexie + các phiên bản schema
    repo/          # đọc/ghi theo từng bảng
    backup.ts      # xuất, nhập, nâng cấp file cũ
    seed.ts        # danh mục mặc định
  features/
    entry/         # màn Nhập: bàn phím, lưới danh mục, hoàn tác
    ledger/        # Sổ giao dịch
    overview/      # Tổng quan, kế hoạch tháng
    insights/      # thẻ và dòng thông điệp
    settings/      # sao lưu, danh mục, tắt cảnh báo
    onboarding/
  app/             # khung 3 tab, vòng đời "mở app", theme
e2e/               # Playwright
```

Nguyên tắc:
- Mọi phép tính tiền nằm trong `domain/`, viết test trước.
- Tác vụ "khi mở app" chạy ở ba thời điểm: lúc khởi động, lúc app quay lại tiền cảnh (`visibilitychange`), lúc sang ngày mới.
- Mỗi lần đổi schema: tăng phiên bản Dexie, thêm bước nâng cấp file sao lưu, thêm một file sao lưu mẫu của phiên bản cũ vào test.
- Service worker: có bản mới thì hiện nút "Cập nhật", không tự tải lại giữa lúc đang nhập.

## 5. Quy trình làm việc trên Linux

| Việc | Cách làm |
|---|---|
| Phát triển | `pnpm dev`, xem trên trình duyệt máy tính ở khung 375px |
| Test tự động | `pnpm test` (Vitest) và `pnpm e2e` (Playwright WebKit) trước mỗi lần push |
| Thử trên iPhone khi đang làm | `cloudflared tunnel --url http://localhost:5173` cho một địa chỉ HTTPS tạm, mở bằng Safari trên iPhone. Mỗi lần là một địa chỉ mới nên không đụng dữ liệu thật |
| Phát hành | Push lên `main` → GitHub Actions chạy test, build, đưa lên Pages |
| Cập nhật trên iPhone | Mở app, bấm "Cập nhật" khi có thông báo bản mới |
| Trước mỗi bản phát hành có đổi schema | Xuất sao lưu trên iPhone trước khi bấm "Cập nhật" |

Service worker và chia sẻ file chỉ chạy trên HTTPS, nên không thử trên iPhone qua địa chỉ IP nội bộ được.

## 6. Kế hoạch theo đợt

### Đợt 0.1.0 — mục tiêu 01/12, chậm nhất 03/12

Trễ thì ghi bù bằng F-08. Làm theo thứ tự:

| # | Gói việc | Nội dung | Tính năng | Xong khi |
|---|---|---|---|---|
| 0 | Thử nghiệm trên iPhone | Trang PWA tối giản đưa lên Pages; thử 7 điểm ở mục 7 | — | Có kết quả từng điểm, chốt cách làm N-04 |
| 1 | Khung dự án | Vite, React, TS, Tailwind, PWA plugin, Vitest, Playwright, GitHub Actions, `base: /orbit/` | F-34 | Push là có bản mới trên Pages; app mở được khi tắt mạng |
| 2 | Lõi tính toán | `money.ts`, `dates.ts`, `budget.ts` theo mục 5 của spec, viết test trước | F-03, F-21–F-24 | Test phủ mọi ví dụ trong spec và các ca biên (tháng 28/31 ngày, tiền linh hoạt âm) |
| 3 | Lưu trữ | Schema Dexie v1 đủ mọi bảng của spec, repo, seed danh mục, `persist()` | F-30 | Ghi, tắt app, mở lại vẫn còn |
| 4 | Màn Nhập | Bàn phím số trong app, xem trước, lưới danh mục, loại, ngày, hoàn tác | F-01–F-08 | Ghi một khoản chi trong 3 chạm |
| 5 | Sổ | Danh sách theo ngày (cuộn ảo), sửa, xóa có hoàn tác, chuyển tháng | F-10–F-12 | Mượt với 1.000 giao dịch giả lập |
| 6 | Kế hoạch và Tổng quan | Form kế hoạch 1 phút, copy tháng trước, nhịp chi, hạn mức ngày, tổng thu/chi | F-20–F-25 | Số trên màn hình khớp test của gói 2 |
| 7 | Sao lưu | Xuất JSON/CSV, nhập có kiểm tra Zod, share sheet, thẻ nhắc 7 ngày | F-31–F-33, N-04, W-08 | Xuất → xóa → nhập → khớp 100% (test tự động) |
| 8 | Vỏ app | 3 tab, onboarding, chặn nhập khi chưa cài, sáng/tối, vùng an toàn | N-05–N-07, N-11 | Chạy hết luồng người dùng mới trên iPhone |
| 9 | Nghiệm thu | Chạy checklist mục 8 trên iPhone, nhập kế hoạch tháng 12 thật | — | Checklist đạt hết |

Schema v1 tạo sẵn mọi bảng (kể cả vay nợ, quỹ, định kỳ) để các đợt sau ít phải nâng cấp dữ liệu.

### Đợt 0.1.1 — mục tiêu 14/12

| # | Gói việc | Tính năng | Xong khi |
|---|---|---|---|
| 10 | Bộ máy insight | E-01, W-01, W-03, W-05 | Test: ≤ 1 thông điệp mỗi giao dịch, không lặp 24 giờ, đúng thứ tự ưu tiên, tắt được |
| 11 | Nhập nhanh | F-40–F-44, S-08 | Khoản lặp ghi bằng 1 chạm |
| 12 | Hóa đơn | F-50, W-04 | "Đã trả" tạo giao dịch và không làm đổi tiền linh hoạt khi đúng số kế hoạch |
| 13 | Thói quen | N-08, N-09, N-10, W-07 | Ngày đánh dấu không tiêu không kích hoạt W-07 |
| 14 | Tìm kiếm và danh mục | N-01, N-02 | Ẩn danh mục không làm mất giao dịch cũ |
| 15 | Xem lại tuần | N-13 | Hiện đúng vào Chủ nhật hoặc lần mở đầu tiên sau đó |

### Đợt 0.1.2 — trước 01/01/2027

| # | Gói việc | Tính năng | Xong khi |
|---|---|---|---|
| 16 | Định kỳ | F-60, F-61, S-02 | Khoản đến hạn được hỏi đúng một lần, kể cả khi nhiều ngày không mở app |
| 17 | Hạn mức danh mục | F-62, W-02, N-12 | Chuyển hạn mức không đổi tổng kế hoạch |
| 18 | Vay nợ | F-64, F-07 mở rộng, W-06 | Trả từng phần cập nhật đúng số còn lại; không lọt vào tổng thu/chi |
| 19 | Quỹ mục tiêu | F-65, N-03, S-03, S-04, S-07, S-09 | Chi từ quỹ không đổi tiền linh hoạt; góp vượt mục tiêu tiết kiệm thì có trừ |
| 20 | Nhập 1 dòng | F-63 | Parse đúng bộ ví dụ kiểm thử, luôn hỏi xác nhận |
| 21 | Tổng kết tháng | F-66, S-01, S-05, W-09 | Tổng kết tháng 12 khớp với Sổ |
| 22 | Chốt v0.1 | Rà toàn bộ tiêu chí mục 8 của spec | Đạt hết; sẵn sàng cho việc sang tháng 1 (copy kế hoạch, dời tiền dư) |

## 7. Điểm phải thử trên iPhone thật trước khi viết tính năng (gói 0)

| # | Điểm thử | Ảnh hưởng nếu không được |
|---|---|---|
| 1 | Nhận biết đang chạy dạng app đã cài (`display-mode: standalone`) | N-05 phải đổi cách |
| 2 | `navigator.storage.persist()` trả về gì | Tăng tần suất nhắc sao lưu |
| 3 | Dữ liệu IndexedDB còn sau khi tắt hẳn app và khởi động lại máy | Chặn phát hành |
| 4 | Chia sẻ file JSON qua share sheet vào Tệp/iCloud Drive | N-04 lùi về tải file |
| 5 | Chọn file từ Tệp để nhập sao lưu | Chặn phát hành |
| 6 | Tải file `.ics` và thêm vào Lịch từ app đã cài | N-10 đổi sang hướng dẫn tạo nhắc thủ công |
| 7 | Vùng an toàn và bàn phím trong app trên máy thật | Chỉnh bố cục màn Nhập |

## 8. Checklist nghiệm thu mỗi đợt (trên iPhone)

- [ ] Cài mới từ Safari, mở như app toàn màn hình
- [ ] Bật chế độ máy bay: ghi, xem, sửa được
- [ ] Chạm icon → lưu xong một khoản chi: ≤ 3 chạm, ≤ 5 giây
- [ ] Tắt hẳn app, mở lại: dữ liệu còn nguyên
- [ ] Xuất sao lưu vào Tệp → xóa dữ liệu → nhập lại → khớp
- [ ] Cập nhật từ bản trước lên bản mới: dữ liệu cũ còn nguyên
- [ ] Giao diện sáng và tối đều đọc được

## 9. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| Safari xóa dữ liệu của app | `persist()`, nhắc sao lưu 7 ngày, sao lưu 1 chạm ở đợt đầu tiên |
| Đổi địa chỉ app làm mất dữ liệu | Chốt hosting ở mục 2 trước khi ghi dữ liệu thật |
| Lỗi chỉ xảy ra trên Safari iOS, không thấy trên Linux | Playwright WebKit, `eruda`, checklist trên máy thật mỗi đợt |
| Nâng cấp schema làm hỏng dữ liệu | Schema v1 tạo đủ bảng; test nâng cấp bằng file sao lưu mẫu; xuất sao lưu trước khi cập nhật |
| Không có nhắc chủ động (không push) | N-10 nhắc qua Lịch; W-07 gợi ý ghi bù khi mở app |

## 10. Kế hoạch v0.2 và v0.3 (cập nhật 01/12/2026)

Phạm vi: [SPEC v0.2](SPEC-v0.2.md), [SPEC v0.3](SPEC-v0.3.md). Quyết định khi làm: [DECISIONS](DECISIONS.md). Việc bị chặn: [BLOCKERS](BLOCKERS.md).

| Sprint | Phiên bản | Nội dung |
|---|---|---|
| 11 | v0.2 | Vùng mờ trên cùng, thanh điều hướng gọn (UI-01, UI-02); số lẻ dưới 10.000 (B-01); số dư ví và chuyển ví (B-02, B-03); Thống kê mở Giao dịch đã lọc (B-04); tách gói sao lưu (B-05) |
| 12 | v0.2 | Nền tảng AI: bảng `secrets`/`aiUsage`/`aiCache`, cổng gọi AI duy nhất, bộ đếm và giới hạn token, Cài đặt → AI (A-01, A-02, A-06) |
| 13 | v0.2 | Nhập bằng câu, AI đoán danh mục, nhận xét tổng kết (A-03, A-04, A-05); smoke test API thật; phát hành v0.2.0 |
| 14 | v0.3 | Dữ liệu thói quen: IndexedDB version 3, file sao lưu version 2 (nhập được version 1); logic chuỗi ngày, lịch, tỷ lệ hoàn thành |
| 15 | v0.3 | Giao diện tracker Thói quen, chuyển tracker qua bảng Chọn tracker |
| 16 | v0.3 | Hỏi đáp chi tiêu (hàm truy vấn chạy trên máy, AI chọn hàm và diễn đạt), gợi ý thói quen hằng tuần; phát hành v0.3.0 |

Mỗi sprint theo thứ tự: logic thuần có unit test trước → dữ liệu và migration → giao diện → e2e trên `iphone-12-mini` → chụp từng màn mới và rà theo ADN. Cổng trước commit: `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm e2e`, rồi `pnpm e2e --repeat-each 2`. Sau đó commit, push, `gh run watch`, kiểm tra bản trên mạng.
