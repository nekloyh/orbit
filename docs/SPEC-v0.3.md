# Orbit v0.3 — "Trợ lý và tracker Thói quen"

Viết 01/12/2026. Nối tiếp [SPEC v0.2](SPEC-v0.2.md); điểm nào không nhắc ở đây thì giữ như v0.2. Lý do của từng lựa chọn: [DECISIONS](DECISIONS.md).

## 1. Mục tiêu

- Hỏi về chi tiêu bằng tiếng Việt và nhận câu trả lời đúng số. Mọi phép tính chạy trên máy; AI chỉ chọn hàm truy vấn và diễn đạt câu trả lời từ số tổng hợp.
- Tracker thứ hai: Thói quen, check-in mỗi ngày, xem chuỗi ngày và lịch theo cùng ADN với Tài chính.
- Gợi ý AI mỗi tuần cho thói quen, cùng quy tắc ngân sách token và tối thiểu dữ liệu của v0.2.
- Dữ liệu mới có bước nâng cấp IndexedDB; file sao lưu lên version 2 nhưng vẫn nhập được file version 1.

## 2. Tính năng và tiêu chí nghiệm thu

### 2.1 Hỏi đáp chi tiêu

| ID | Tính năng | Tiêu chí nghiệm thu |
|---|---|---|
| Q-01 | Hàm truy vấn trên máy | Các hàm: tổng chi, tổng thu (theo kỳ, có thể theo danh mục), danh mục chi nhiều nhất, khoản chi lớn nhất, chi trung bình mỗi ngày, so sánh hai kỳ, số dư ví. Kỳ: hôm nay, hôm qua, tuần này, tuần trước, tháng này, tháng trước, tháng N, năm nay. Có unit test cho từng hàm và từng kỳ. |
| Q-02 | Hiểu câu hỏi không cần AI | "tháng này ăn uống bao nhiêu?", "tuần trước chi bao nhiêu", "tháng 11 thu bao nhiêu", "khoản lớn nhất tháng này", "chi nhiều nhất vào đâu", "so với tháng trước", "trung bình mỗi ngày", "tiền mặt còn bao nhiêu" đều chọn đúng hàm và tham số bằng quy tắc trên máy. |
| Q-03 | Trang "Hỏi Orbit" | Mở từ nút Hỏi ở Thống kê. Ô hỏi, chip câu mẫu. Trả lời một câu chính có số lớn, bảng số liệu bên dưới, và "Vì sao?" hiện hàm đã chạy, tham số, dữ liệu đã gửi cho AI (nếu có), model, token. Câu hỏi không hiểu: nói rõ là chưa hiểu và gợi ý câu mẫu. |
| Q-04 | AI chọn hàm và diễn đạt | Khi bật "Hỏi đáp" và có key: model nhỏ nhận câu hỏi, ngày hôm nay, tên danh mục, tên các hàm; trả về hàm và tham số theo schema. App tự tính, rồi model nhỏ diễn đạt câu trả lời từ số tổng hợp (không gửi ghi chú, không gửi giao dịch lẻ trừ số tiền khoản lớn nhất). Số trong câu AI phải khớp số app tính; không khớp thì dùng câu mẫu trên máy. Hết hạn mức, mất mạng, lỗi: dùng Q-02 và câu mẫu. |

### 2.2 Tracker Thói quen

| ID | Tính năng | Tiêu chí nghiệm thu |
|---|---|---|
| H-01 | Chọn tracker | Bảng "Chọn tracker" và Cài đặt hiện Thói quen là "Đang dùng được". Chạm Thói quen thì app chuyển sang tracker Thói quen; chạm Tài chính thì quay lại. Lựa chọn được nhớ khi mở lại app. Dữ liệu hai tracker độc lập. |
| H-02 | Thói quen | Tạo, sửa, ẩn thói quen: tên, mục tiêu (mỗi ngày, hoặc N ngày mỗi tuần). Thứ tự theo lúc tạo. |
| H-03 | Hôm nay | Khối Vàng "Hôm nay x/y" và thanh tổng. Mỗi thói quen một dòng: tên, chuỗi ngày hiện tại, nút tròn check-in 44pt. Chạm để đánh dấu xong, chạm lại để bỏ; có thanh báo hoàn tác. Check-in bù cho hôm qua bằng nút ngày. |
| H-04 | Chuỗi ngày | Chuỗi hiện tại: số ngày liên tiếp đạt tính đến hôm nay (hôm nay chưa check-in thì tính đến hôm qua, không mất chuỗi). Thói quen N ngày/tuần: chuỗi tính theo tuần đạt. Chuỗi dài nhất. Có unit test cho đổi tháng, năm nhuận, ngày tạo thói quen. |
| H-05 | Lịch | Lịch tháng dùng ô lịch của Tài chính; màu theo tỷ lệ thói quen hoàn thành trong ngày (4 mức nhiệt), ngày chưa có thói quen viền đứt. Chạm một ngày xem và sửa check-in của ngày đó. |
| H-06 | Thống kê | Theo tháng: tỷ lệ hoàn thành từng thói quen, chuỗi dài nhất, số ngày đạt mọi thói quen. |
| H-07 | Gợi ý tuần bằng AI | Ở Thống kê Thói quen: "Gợi ý tuần này". Gửi cho model lớn: tên thói quen, mục tiêu, số ngày đạt 7 ngày qua và 7 ngày trước đó, chuỗi hiện tại. Không gửi gì của Tài chính. Trả tối đa 3 gợi ý ngắn; "Vì sao?" hiện dữ liệu đã gửi. Lưu đệm theo tuần; "Viết lại" gọi lại. Không có AI: gợi ý theo quy tắc trên máy (thói quen tụt nhiều nhất, thói quen sắp mất chuỗi). |

### 2.3 Dữ liệu

| ID | Tính năng | Tiêu chí nghiệm thu |
|---|---|---|
| DL-01 | IndexedDB version 3 | Thêm bảng `habits`, `habitLogs`. Mở app từ dữ liệu version 1 hoặc 2 không mất giao dịch, key AI hay bộ đếm. |
| DL-02 | File sao lưu version 2 | File mới có `habits`, `habitLogs`, `settings.activeTracker`. Nhập file version 1 (v0.1, v0.2) thành công với thói quen rỗng. Có file mẫu version 2 trong test. |

## 3. Ngoài phạm vi v0.3

- Nhắc giờ cho từng thói quen (PWA trên iOS không hẹn giờ được thông báo cục bộ); vẫn dùng file lịch .ics nhắc chung.
- Tracker Sức khỏe, Thời gian.
- Hỏi đáp về thói quen; hỏi đáp có nhớ ngữ cảnh nhiều lượt.

## 4. Kiểm tra tổng thể

- Mỗi sprint: `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm e2e` xanh, chạy e2e thêm một lần với `--repeat-each 2`.
- Test e2e giả lập OpenAI bằng `page.route`; `scripts/ai-smoke.ts` thêm một câu hỏi đáp, mỗi lần chạy vẫn dưới 5.000 token.
