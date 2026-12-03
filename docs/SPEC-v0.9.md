# Orbit v0.9 — Ngân sách ba việc, chạy cả trên Galaxy S9+

Ngày 03/12/2026. Trang nghiên cứu đã duyệt: [Ngân sách và Galaxy S9+](https://claude.ai/artifact/2e5T48ip3ZMS9n4V7QTHyU). Quyết định từ D-74.

Gốc: chủ dự án thấy trang Ngân sách "cần cải thiện thêm" và muốn app chạy trên Samsung Galaxy S9+. Đo bản 0.8.0 với dữ liệu mẫu: Ngân sách dài 2,3 màn, 7 nhóm cùng một kiểu dòng, 47 con số, 23 chỗ chạm; tiền trong ví hiện 3 lần; 3 dòng trùng Tổng quan; 4 lối vào trang Kế hoạch; 2 kiểu thanh tiến độ. Chủ dự án chọn hướng B và thêm một ý: mục nào cũng gập được, gập thì chỉ còn tiêu đề ("Sắp tới"). Máy S9+ dùng Chrome, không phóng to màn hình.

## 1. Ngân sách (hướng B)

- **Khối Trăng**: tên màn và tháng; số Thực có 64, không ₫; ba núm Ví · Quỹ · Đang nợ (Ví − Đang nợ = Thực có). Núm mở trang Ví, trang Quỹ (mới), trang Vay nợ. Bỏ nút + ở đầu màn.
- **Nền đất**: Lưu ý; Sắp tới; Hạn mức; Kế hoạch tháng; Tổng kết tháng trước.
- **Sắp tới**: thu nhập dự kiến, hóa đơn chưa trả, khoản vay có hẹn trong tháng; xếp theo ngày, mỗi dòng một nút "Đã trả" / "Đã nhận". Việc xong gom một dòng "Đã xong: …" kèm số.
- **Hạn mức**: vòng nhỏ phẳng thay thanh tiến độ (Nắng, Hoàng hôn từ 90%, Sao Hỏa khi vượt); chữ nói còn hay vượt bao nhiêu.
- **Kế hoạch tháng**: một dòng "Để tiêu" kèm phép tính; là lối duy nhất vào trang Kế hoạch.
- **Mục gập**: Sắp tới, Hạn mức, Kế hoạch gập được; gập thì còn dòng tiêu đề 44 pt có số tóm tắt. Nhớ trên máy.
- Bỏ khỏi Ngân sách: nhóm Ví, Quỹ, Vay nợ (đã vào núm); Đã tiêu, Còn lại, Hôm nay nên tiêu (đã có ở Tổng quan).

## 2. Galaxy S9+ (Android, Chrome)

Khổ 412 × 846 (tỷ lệ 3,5); app đã cài còn 412 × 774 sau thanh trạng thái và ba nút Android. Bản 0.8.0 không tràn ngang ở khổ này.

- **Nút Quay lại của Android**: đóng lớp trên cùng (bảng, thẻ chọn, màn Ghi, trang), ở tab khác thì về Tổng quan, ở Tổng quan mới thoát app. Trên iPhone không đổi gì.
- **Kiểm thử**: một nhóm e2e chạy Chromium khổ 412 × 774.
- **Chẩn đoán**: hiện khổ màn để đo trên máy thật.
- **Không đổi cỡ chữ hay lưới theo bề ngang**: máy rộng hơn iPhone 12 mini và không phóng to, chỉ cần không tràn (D-75).

## 3. Chặng

| Sprint | Nội dung |
|---|---|
| 34 | Ngân sách hướng B, mục gập, trang Quỹ |
| 35 | Android: nút Quay lại, e2e Chromium 412 × 774, khổ màn ở Chẩn đoán; phát hành v0.9.0 |
