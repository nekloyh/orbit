# Orbit v0.7 — Quỹ đạo: một cuốn lịch, một vòng quỹ đạo

Ngày 02–03/12/2026. Bản thiết kế đã duyệt: [Orbit v0.7 bản final](https://claude.ai/artifact/U3iVQZMPUxsZt4WooWfJ1M). Quyết định D-61 đến D-67 (D-65 là tinh gọn test).

Gốc: người thử nói "nhiều chữ, rối" (v0.6). Chủ dự án muốn app "premium, tối giản, có chiều sâu, không phải đoán". Họ thích nhìn lịch, nên lịch vẫn là màn chính. Ngày 03/12 họ còn chê hai chỗ trên bản nháp: ô hôm nay "thô", và danh sách chia thành nhiều khối nên "không liền mạch". Họ cũng muốn màn Ghi giữ dạng toàn trang như v0.6.

## 1. Ý tưởng

Một tháng là một vòng; tiền đã tiêu là một chấm đi trên vòng đó. Chấm đi sau hôm nay thì ổn, đi trước thì đang tiêu nhanh.
- Hằng ngày: lịch ở giữa màn Tổng quan, vòng nhịp tiêu 84 pt đứng cạnh số "Còn để tiêu".
- Vòng lớn chỉ hiện ở icon app, lần mở đầu và màn Hết vòng.
- Ba từ thương hiệu, chỉ ở tiêu đề khoảnh khắc, luôn kèm câu thường có số: Đúng quỹ đạo, Lệch quỹ đạo, Hết vòng. Nút, ô nhập, báo lỗi, tên màn không dùng.

## 2. Màu (mỗi màu một nghĩa)

| Tên | Hex | Token | Nghĩa |
|---|---|---|---|
| Đêm | #17172B | `muc` | Chữ, nút chính, ô hôm nay |
| Trăng | #FFF0BF | `vang` | Dải đầu mỗi tab |
| Nắng | #F2C94C | `vang-dam` | Tiền đã tiêu đang ổn, nút Ghi |
| Hoàng hôn | #F28A1C | `nhiet-4` | Tiêu nhanh hơn ngày |
| Sao Hỏa | #C4372F | `vuot` | Vượt, xóa |
| Cực quang | #0F7553 | `thu` | Tiền vào |
| Bụi sao | #55566B | `chu-phu` | Chữ phụ |
| Nền | #F5F4F0 | `nen-phim` | Vòng hình danh mục, phím số, nút phụ |
| Giấy | #FFFFFF | `giay` | Tờ nội dung |

Nắng và Hoàng hôn không tô chữ. Danh mục không có màu riêng; nó dùng emoji có sẵn.

## 3. Chữ

Sáu bậc (D-61): 56 số chính (một lần mỗi màn), 28 tên màn, 20 số phụ, 15 chữ, 13 phụ, 11 lịch và trục. Ô nhập cỡ 16. Big Shoulders chỉ cho số và tên màn. Be Vietnam Pro chỉ hai độ đậm, 400 và 600.

## 4. Lớp

1. Dải Trăng phẳng ở đầu mỗi tab.
2. Một tờ giấy trắng liền, bo 28 hai góc trên, gối 28 pt lên dải, kéo tới đáy màn. Nội dung chia bằng tiêu đề nhóm và khoảng trắng.
3. Thứ nổi: thanh tab kính, thông báo viên Đêm, bảng trượt. Chỉ lớp này có bóng.

## 5. Component

- Thanh tab: một thanh kính chỉ có icon, cao 56, cách đáy 22. Năm ô: Lịch, Giao dịch, Ghi (ô vuông Nắng ở giữa), Thống kê, Ngân sách (cái ví). Đang chọn: icon đặc màu Đêm. Giữ ngón tay để xem tên.
- Ô lịch: ba mức màu theo mức ngày (để tiêu ÷ số ngày của tháng; có kế hoạch thì so phần tiêu linh hoạt của ngày). Hôm nay: cả ô nền Đêm. Ngày đang xem: viền Đêm. Chấm Cực quang: có tiền vào. Hình thoi: hóa đơn tới hạn chưa trả.
- Đổi tracker: dòng "Tracker" trong Cài đặt (D-64); màn Hôm nay của Thói quen vẫn có nút ở đầu.
- Dòng: cao 56, hình danh mục 36 (emoji trong vòng nền ấm), một dòng chữ (ghi chú hoặc tên danh mục), số tiền chữ thường. Kẻ 0,5 pt từ mép chữ.
- Nút phụ, chip, nhãn: nền Đêm 6%, không viền. Thanh tiến độ: rãnh nhạt bo tròn.
- Màn Ghi: toàn trang như v0.6. Dải Trăng có nút đóng, nút nhập bằng câu và số tiền. Tờ giấy chứa loại khoản, ghi nhanh, danh mục, ghi chú, ngày, ví, bàn phím và nút Lưu.
- Ngân sách (D-66): dải Trăng là số Thực có; tờ giấy chia Sắp tới, Ví, Quỹ, Vay nợ, Hạn mức, Kế hoạch tháng. Không còn mục gập.
- Hết vòng (D-67): lần mở đầu của tháng mới khi tháng trước có kế hoạch; vòng lớn khép lại, số còn dư ở giữa, nút "Sang tháng N".

## 6. Chặng

| Chặng | Nội dung |
|---|---|
| Nền | Thang chữ D-61, cắt chữ thừa, bộ màu ấm, bỏ viền đen, khối tờ giấy / tiêu đề nhóm / dòng trong `src/ui` |
| Khung | Thanh tab chỉ icon, giữ để xem tên, dải Trăng, mép cuộn mờ, thông báo nổi trên thanh |
| Tổng quan | Lịch ba mức, hai dấu, ô hôm nay, vòng nhịp tiêu, danh sách theo ngày đang chọn |
| Ba tab còn lại | Giao dịch, Thống kê, Ngân sách trên tờ giấy |
| Ghi và khoảnh khắc | Màn Ghi, Hết vòng, lần mở đầu, icon app, màn chờ; phát hành v0.7.0 |
