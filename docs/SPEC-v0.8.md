# Orbit v0.8 — Soft: nổi là chạm được, lõm là đang ở đây

Ngày 03/12/2026. Bản thiết kế đã duyệt nằm ở [trang nghiên cứu hướng soft](https://claude.ai/artifact/Qp4jSZ1ytd3WL4caURvR5a). Quyết định từ D-69.

Gốc: chủ dự án muốn độ hoàn thiện cao hơn v0.7, theo một shot soft UI trên Dribbble và một app ngân hàng. Họ chỉ ra ba bài học: thành phần nhiều chữ là viên có hốc chứa icon nét vẽ; trang nhiều thông tin vẫn chừa khoảng trống và ánh sáng được làm kỹ; màn một việc thì chỉ có một câu, một số, một nút. Bản đầu phủ hiệu ứng lên bố cục cũ bị chê "clone rẻ tiền"; bản ghép hai hướng bị chê rối mắt. Bản này chọn một hướng và cắt mạnh. Hai điều chủ dự án chốt: Tổng quan mặc định là một dải tuần (chạm tên tháng để mở cả tháng), vòng và chấm vẽ phẳng.

## 1. Nguyên tắc

- Khối có hai dạng, mỗi dạng một nghĩa: **nổi** (núm) là chạm được; **lõm** (hốc) là "đang ở đây": tab đang chọn, phím xóa.
- Mỗi màn chỉ một nút Đêm, là việc chính của màn.
- Một hình dữ liệu duy nhất: vòng quỹ đạo và chấm, vẽ phẳng.
- Một sự thật ở một chỗ: số đã có ở khối Trăng thì phần dưới không nhắc lại.
- Số chính không đếm chạy, không kèm ₫ ở Tổng quan, Ghi, Hết vòng.

## 2. Lớp

1. **Khối Trăng** ở đầu màn, bo đáy 36. Ánh sáng hai lớp: vệt sáng trên trái, bóng ấm phía dưới. Chứa tên màn, số chính và một dòng.
2. **Nền đất** #ECEAE4 kéo tới đáy màn. Danh sách nằm thẳng trên nền đất; các dòng tách nhau bằng khoảng trống, không kẻ.
3. **Thứ nổi**: thanh tab trắng, thông báo viên Đêm, bảng trượt.

Trang chồng (Cài đặt, Ví, Sao lưu…) vẫn là trang trắng như v0.7.

## 3. Thành phần

| Thành phần | Lớp CSS | Dùng cho |
|---|---|---|
| Núm | `knob` | Hình danh mục tròn 40, nút phụ |
| Hốc | `well` | Tab đang chọn (tròn 42), phím xóa |
| Nút Đêm | `ink` | Nút chính, một cái mỗi màn |
| Khối Trăng | `hero` | Đầu mỗi tab, màn Ghi |
| Thẻ | `card` | Khối trắng nổi, chỉ khi cần gom vài dòng |

Icon danh mục là nét vẽ dày 1,9 trong núm tròn 40, màu Đêm; tiền vào màu Cực quang. Danh mục người dùng tự đặt emoji không có icon thì giữ emoji.

Thanh tab: khối trắng nổi cao 56, năm ô chỉ có icon nét. Tab đang chọn nằm trong hốc tròn 42. Ô Ghi là ô Nắng 48 × 40.

## 4. Màu thêm

| Tên | Hex | Token | Nghĩa |
|---|---|---|---|
| Nền đất | #ECEAE4 | `nen` | Nền dưới khối Trăng, khung app |
| Rãnh | #DFDCD4 | `ranh` | Đáy hốc |

Các màu D-62 giữ nguyên nghĩa.

## 5. Chữ

Số chính 64 (v0.7: 56). Các bậc khác giữ D-61.

## 6. Màn

- **Tổng quan**: vòng lớn phẳng trong khối Trăng, số "Còn để tiêu" ở giữa vòng. Chạm vòng để đổi dòng dưới giữa "Hôm nay còn tiêu được X" và câu nhịp tiêu. "Tháng 12 ⌄" mở hoặc gập lịch cả tháng; mặc định là dải tuần 7 ô tròn 42. Dưới là danh sách của ngày đang chọn. Bánh răng mở Cài đặt.
- **Ghi**: màn một việc. Khối Trăng có nút đóng, ngữ cảnh và nút nhập bằng câu. Số 64 căn trái, không ₫; dòng "hôm nay · Tiền mặt · ghi chú"; 5 núm danh mục (4 hay dùng và "Khác"); bàn phím v0.7 giữ nguyên, đặt trên nền đất; nút Lưu Đêm.
- **Màn chào**: vòng phẳng có 4 điểm ứng với 4 bước, bước hiện tại là viên Đêm. Giữ "Khôi phục từ file" (D-68).
- **Hết vòng**: vòng phẳng, số còn dư, "Tiêu X trên Y", một nút.

## 7. Chặng

| Sprint | Nội dung |
|---|---|
| 30 | Nền và khung: nền đất, khối Trăng, núm, hốc, nút Đêm, thanh tab trắng, icon danh mục nét vẽ, danh sách không kẻ |
| 31 | Tổng quan: vòng lớn phẳng, dải tuần và lịch tháng |
| 32 | Ghi: màn một việc |
| 33 | Màn chào, Hết vòng; phát hành v0.8.0 |
