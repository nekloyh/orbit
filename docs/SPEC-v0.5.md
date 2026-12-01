# Orbit v0.5 — Đánh giá trải nghiệm và thiết kế lại phần chi tiêu

Ngày 01/12/2026. Theo góp ý của người dùng sau v0.4.0:
- Tập trung 100% vào quản lý chi tiêu.
- Ngoài khoản chi thường, mọi việc khác có nhập tiền đều rườm rà; cần một chuyên gia UX phê bình thẳng và gỡ điểm nghẽn.
- Muốn mọi thứ gọn hơn, màn hình có nhiều khoảng thở hơn, màu dịu hơn (Vàng #FFD23F quá gắt).

Cách làm: 5 người rà song song đọc mã và ảnh chụp trên iPhone 12 mini:
- luồng ghi chính;
- các việc tiền khác;
- lập kế hoạch;
- cấu trúc điều hướng;
- phần nhìn.

Một người tổng hợp kiểm lại từng nhận định với mã rồi xếp hạng. Số chạm đếm từ mã: một chạm là một lần chạm, gõ số ghi riêng là "gõ", phải cuộn mới thấy ghi là "cuộn". Tracker Thói quen nằm ngoài phạm vi.

## 1. Mười điểm nghẽn (xếp theo mức nặng)

| # | Điểm nghẽn | Ví dụ, trước → sau |
|---|---|---|
| N1 | Số điền sẵn bị gõ nối vào thay vì thay | Sửa 30.000 thành 35.000: gõ 3 ra 300.003, ⌫ ra 3.000.000; phải biết giữ ⌫ nửa giây. 5 chạm, 2 lớp → 2 chạm, 1 lớp |
| N2 | Các việc khác bị giấu trong ô chip cuộn bên trong (cao ~145pt) và chia đôi giữa Chi tiêu / Thu nhập | Đi vay: 6 chạm + cuộn → 5; Thu nợ: 5 + cuộn → 4 |
| N3 | Bảy luồng phụ, mỗi luồng một bảng riêng, làm mất ví, ngày, ghi chú | Trả nợ một phần: 5 + cuộn, ví ghi sai (lấy ví lần trước) → 4, ví hiện rõ |
| N4 | Sửa giao dịch dùng giao diện khác, sâu hơn màn Thêm | Đổi ví + ngày + ghi chú: 10 chạm → 5 |
| N5 | Trả hóa đơn cố định qua nút + bị tính hai lần | "Còn lại để tiêu" trừ hai lần, hóa đơn vẫn "chưa trả" → gắn khoản cố định trong 1 chạm |
| N6 | Ô số tiền trong biểu mẫu mở bảng chồng lên bảng | Cho người mới vay: 2–3 lớp → 1 lớp |
| N7 | Lập ngân sách: 17 lần mở bảng số trên trang cao ~2.560pt; sang tháng mới không có ngân sách | Đổi một hạn mức: 6 chạm + 2 lần cuộn dài → 3 |
| N8 | Ngày và ví mỗi thứ tốn một bảng chọn, mặc định sai (ghi lương vào Ngân hàng làm khoản cà phê sau mặc định Ngân hàng) | Khoản chi hôm qua từ Ngân hàng: 7 chạm, 2 lớp → 3–4 chạm, 1 lớp |
| N9 | Bàn phím iOS che nút Lưu khi gõ ghi chú; danh mục đoán đổi âm thầm | Khoản chi có ghi chú: 5 → 3 |
| N10 | Việc tới hạn (nhận lương, trả hóa đơn) nằm sâu ở tab Ngân sách | Nhận lương: 3 chạm + cuộn ở tab khác → 2 chạm từ Tổng quan |

Phần nhìn:
- Tiêu đề 40–52px, số lớn 68–84px, chip và nút cao 44–52pt, đường kẻ Mực 2px ở mọi mục.
- Khối Vàng #FFD23F phủ 248–280pt đầu màn; thanh điều hướng đen đặc 78pt.
- Màn Thêm chỉ thấy 2,8 hàng chip.
- Tổng quan chỉ thấy 3 dòng giao dịch.
- Tên bảng trượt xuống hai dòng.

## 2. Nguyên tắc

1. **Một màn ghi cho mọi khoản tiền.** Ghi mới, ghi có điền sẵn (hóa đơn, thu nhập, nợ, quỹ) và sửa đều dùng chung màn Thêm: cùng số tiền, bàn phím, hàng ngày · ví · ghi chú, nút Lưu.
2. **Số điền sẵn đang được chọn.** Gõ là thay, ⌫ là xóa, như chữ được bôi đen trên iOS (D-54).
3. **Một lớp.** Không bảng chồng bảng. Số tiền gõ trên bàn phím ngay trong lớp đang mở.
4. **Không giấu trong ô cuộn.** Loại giao dịch là các tab luôn thấy; danh mục hiện đủ không cần cuộn.
5. **Mặc định khôn, thấy được, nhớ được.** Ngày ghi bù được giữ. Ví theo danh mục, kế hoạch hoặc khoản nợ. Số tiền điền sẵn từ kế hoạch hoặc khoản nợ.
6. **Đúng từ gốc, luôn hoàn tác được.** Khoản trả một mục kế hoạch mang liên kết của mục đó. Mọi lần ghi có thông báo nêu ví và nút Hoàn tác.

## 3. Hệ thống nhìn v0.5 (D-53)

- **Màu:**
  - Khối lớn đổi từ Vàng #FFD23F sang kem #FFF0BF. Độ chênh với nền trắng giảm từ 1,44 xuống 1,14, chữ Mực trên kem đạt 15,5:1.
  - Mật ong #F2C94C chỉ dùng cho điểm nhấn nhỏ: nút +, thanh tiến độ, chữ nhấn trên nền Mực.
  - Đỏ vượt #C4372F, đạt 4,7:1 trên nền kem.
  - Nền mờ sau bảng trượt nhạt hơn (40%).
  - Thanh điều hướng nền trắng, kẻ mảnh phía trên.
- **Chữ:**

  | Vị trí | Trước | Sau |
  |---|---|---|
  | Số ở màn Thêm | 84 | 64 |
  | Số chính Tổng quan | 76 | 56 |
  | Số các trang | 68 | 48 |
  | Tên màn | 40 | 28 |
  | Tên bảng trượt (một dòng) | 40 | 22 |
  | Tên mục | 26 | 20 |
  | Tổng ngày | 28 | 20 |

  Chữ thân giữ 15/22 vì cần chỗ cho dấu tiếng Việt.
- **Khối:**
  - Chip cao 36, vùng chạm vẫn 44; nền xám nhạt, không viền.
  - Nút 48 / 40.
  - Phím số 44.
  - Hàng giao dịch 48, đầu ngày 36, ô lịch 36.
  - Đường kẻ Mực 1px.
- **Giữ:** chữ Big Shoulders cho số, chữ Mực trên giấy, không thẻ nổi, khối màu ở đầu Tổng quan và màn Thêm, lịch tô cam, dải trên 94pt, vùng chạm 44pt.

## 4. Kế hoạch

| Sprint | Bản | Nội dung | Gỡ |
|---|---|---|---|
| 20 | 0.5.0 | Gõ là thay; bảng màu dịu, thang chữ và khối gọn, thanh điều hướng sáng | N1, phần nhìn |
| 21 | 0.5.1 | Màn Thêm có 5 tab luôn thấy: Chi · Thu · Chuyển ví · Quỹ · Vay nợ. Ngày Hôm nay / Hôm qua / chọn ngày, nhớ ngày ghi bù. Ví đổi bằng một chạm, mặc định theo danh mục. Thêm người mới, quỹ mới ngay trong màn. Thông báo không che bàn phím | N2, N6 (một phần), N8 |
| 22 | 0.5.2 | Một màn ghi cho mọi khoản: sửa giao dịch, trả hóa đơn, nhận thu nhập, trả/thu nợ, góp/chi quỹ đều mở màn Thêm có điền sẵn. Chip hóa đơn chưa trả. Khối "Cần làm" ở Tổng quan. Số chính Tổng quan là "Còn lại để tiêu". Dòng "Lưu … · danh mục" ngay trên bàn phím iOS | N3, N4, N5, N9, N10 |
| 23 | 0.5.3 | Bàn phím gắn đáy cho biểu mẫu (không bảng chồng bảng, có phím "tr"). Lập ngân sách dạng danh sách gọn, mẫu hóa đơn có sẵn, "Dùng lại ngân sách tháng trước", chạm hạn mức để sửa, "Đặt theo chi tiêu 3 tháng". Tab Ngân sách sắp lại, Vay nợ luôn hiện | N6, N7 |

Để sau:
- Đổi tên và gộp tab Thống kê.
- Sắp lại Cài đặt.
- Gộp "Nhập bằng câu" vào ô ghi chú.
- Trả một phần khoản chia tiền.
- Vuốt xuống để đóng màn Thêm.
- Giao diện tối.
- Thói quen.
