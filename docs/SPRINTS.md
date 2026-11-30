# Orbit v0.1 — Nhật ký sprint

Cập nhật 30/11/2026. Phạm vi theo [SPEC-v0.1](SPEC-v0.1.md), cách làm theo [PLAN](PLAN.md).

## Kết quả

| Sprint | Nội dung | Tính năng | Trạng thái |
|---|---|---|---|
| 1 | Khung dự án, PWA, icon, CI/CD | F-34 | Xong |
| 2 | Logic thuần: nhập số, ngày, ngân sách, định kỳ, tách câu | F-03, F-21–F-23, F-60, F-61, F-63 | Xong, có unit test |
| 3 | Lưu trữ IndexedDB, sao lưu/khôi phục có phiên bản | F-30–F-33, N-04 | Xong, có unit test |
| 4 | Màn Nhập, onboarding, cổng cài đặt | F-01–F-08, F-40–F-44, N-03, N-05–N-09, N-11 | Xong |
| 5 | Sổ, sửa/xóa/nhân bản, tìm kiếm | F-10–F-12, F-42, N-01 | Xong |
| 6 | Tổng quan, kế hoạch tháng, hóa đơn, báo cáo | F-20–F-25, F-50, F-62, F-66, N-13 | Xong |
| 7 | Bộ máy cảnh báo và gợi ý: 19 quy tắc | E-01, W-01–W-09, S-01–S-09, N-12, N-13 | Xong, có unit test |
| 8 | Quỹ, vay nợ, định kỳ, cài đặt, kiểm tra thiết bị | F-60, F-64, F-65, N-02, N-10 | Xong |
| QA | Test giao diện trên iPhone 12 mini, sửa lỗi, tài liệu | — | Xong |
| 9 | Sửa trải nghiệm sau lần dùng thử đầu tiên trên iPhone (01/12) | F-40, F-43, F-44, cử chỉ iOS | Xong |

## QA

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 124 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812, có giả lập tai thỏ và thanh Home) | 26 | Đạt |

Test giao diện bao phủ:

- **Nhập:** nhập 3 chạm và hoàn tác; quy tắc gõ số; ghi bù; "hôm nay không tiêu gì"; tổng thu chi.
- **Sổ:** sửa, xóa, nhân bản bằng vuốt; tìm và lọc; 1.000 giao dịch cuộn mượt.
- **Sao lưu:** xuất JSON/CSV; xuất → xóa → khôi phục; từ chối file lạ.
- **Offline:** chạy offline sau lần mở đầu.
- **Cảnh báo:** W-05 có "Vì sao?", tắt được, không lặp lại.
- **Bố cục:** sáng và tối.
- **N-05:** cổng cài đặt.

Lỗi QA phát hiện và đã sửa:

| Lỗi | Sửa |
|---|---|
| Màn Nhập: thẻ cảnh báo bị thanh Chi/Thu đè, mất dòng "Vì sao?" | Vùng thẻ tự co và cuộn thay vì bị đè; "Vì sao?" mở bảng trượt; thu gọn khoảng cách và phím (vẫn ≥ 44pt) |
| Thanh tiêu đề trang: "Quay lại" xuống dòng khi tiêu đề dài | Không cho xuống dòng, tiêu đề dài thì cắt "…" |
| Đã vượt hạn mức hôm nay nhưng vẫn hiện khoảng 110k–130k | Hiện "vượt X" màu cảnh báo |
| Thẻ kế hoạch hiện "−0đ" | Hiện "0đ" |
| Khôi phục file sao lưu thiếu bảng cài đặt làm app trống | Tạo lại cài đặt và danh mục mặc định sau khi khôi phục |

Phản hồi sau lần dùng thử đầu tiên trên iPhone (01/12/2026) và cách xử lý:

| Vấn đề | Sửa |
|---|---|
| Ô xác nhận gõ "XÓA" không gõ được (bàn phím iOS ra "XOÁ") | Đổi sang gõ DELETE, tắt tự sửa chữ |
| Ghi xong khoản Thu/Cho vay/Góp quỹ, app vẫn đứng ở loại đó, mở lại cũng vậy | Luôn mở ở Chi, lưu xong loại khác tự quay về Chi |
| Gõ số + ghi chú xong thì bàn phím iOS che lưới danh mục, phải tắt bàn phím mới lưu được | Hàng "Lưu … vào" ngay dưới ô ghi chú, danh mục đoán sẵn đứng đầu, 1 chạm là lưu |
| Ô danh mục đổi chỗ ngay sau khi lưu, dễ chạm nhầm | Chỉ xếp lại khi mở lại app hoặc sang ngày |
| Không vuốt để đóng bảng hay quay lại trang như app iOS | Kéo xuống để đóng bảng; vuốt mép trái để quay lại |

Các điểm chốt khi làm: xem [SPEC mục 9](SPEC-v0.1.md#9-làm-rõ-khi-triển-khai-cập-nhật-30112026).

## Việc còn lại trên iPhone thật

Phần mềm giả lập không thay được máy thật ở 7 điểm của PLAN mục 7. Sau khi cài, vào Cài đặt → Kiểm tra thiết bị và chạy lần lượt:

1. Nhận biết chế độ app đã cài.
2. Kết quả `persist()`.
3. Dữ liệu còn sau khi tắt hẳn app và khởi động lại máy.
4. Chia sẻ file sao lưu vào Tệp.
5. Chọn file để khôi phục.
6. Thêm nhắc `.ics` vào Lịch.
7. Vùng an toàn và bàn phím.

Sau đó chạy checklist nghiệm thu ở PLAN mục 8.

## Backlog v0.2 (đề xuất, chưa làm)

| Ý tưởng | Ghi chú |
|---|---|
| Dùng OpenAI để tách câu tự do và viết nhận xét tuần/tháng | Có ngân sách 2M và 200k token/ngày theo chính sách chia sẻ dữ liệu: dữ liệu gửi đi có thể được OpenAI dùng để huấn luyện, nên chỉ gửi phần tối thiểu (ghi chú, số tiền), không gửi toàn bộ sổ. Key không được nằm trong bản build công khai: cần nhập key trên máy hoặc qua một proxy nhỏ. |
| Nhãn danh mục bị cắt trên lưới 5 cột ("Cà phê/…") | Cho phép tên ngắn riêng cho ô, hoặc 2 dòng chữ nhỏ |
| Tách gói Zod/sao lưu khỏi gói chính | Gói chính hiện khoảng 600KB, mở lần đầu chậm hơn cần thiết |
