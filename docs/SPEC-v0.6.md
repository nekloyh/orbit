# Orbit v0.6 — Góp ý "nhiều chữ, rối, vay nợ ra +20tr"

Ngày 02/12/2026. Người thử app nhắn sau v0.5.2:
- "Nhiều chữ thật." "Màu thì ok."
- "Tối ưu lại UI đi, nhiều hạng mục để chung được. Cái gì cần thì xổ ra thôi. Để hết lên bị rối."
- "Chưa kể chỉ xài được mỗi trên iPhone."
- "T ghi vay nợ MoMo 20tr, nma sao t lại +20tr? Phải âm chứ."

## 1. Phân tích từng ý

| Góp ý | Đúng ở đâu | Chỗ cần cân nhắc | Làm trong v0.6.0 |
|---|---|---|---|
| Nhiều chữ | Nhiều chú thích giải thích cơ chế ("Orbit không tự cộng tiền vào ví", "Chia một khoản: ở màn Thêm…") lặp lại điều người dùng đã thấy. | Một số câu mang thông tin thật (cảnh báo đã ghi thu, số dư ví đầu). Giữ chúng, chỉ rút ngắn. | Cắt chú thích ở Ngân sách, Kế hoạch, Ví, Chia tiền, Tổng quan, màn Thêm; dòng thu nhập và hóa đơn còn một dòng số. |
| Gộp, xổ ra khi cần | Tab Ngân sách xếp 7 khối liền nhau (Kế hoạch, Hạn mức, Thu nhập, Hóa đơn, Ví, Quỹ, Vay nợ), mỗi khối 3–8 dòng: phải cuộn 3 màn mới thấy Vay nợ. | Gập hết thì việc gấp (hóa đơn sắp tới hạn, vượt hạn mức, nợ quá hạn) bị giấu. | Mỗi khối gập thành một dòng: tên + một số tóm tắt. Khối nào cần làm ngay thì tự mở. Mở hay đóng được nhớ trong phiên. |
| Chỉ dùng được trên iPhone | App là PWA nên chạy trên mọi trình duyệt, nhưng màn đầu chỉ dạy "Thêm vào Màn hình chính" của Safari và gọi bản trình duyệt là "dùng thử". | Dữ liệu nằm trên từng máy, chưa đồng bộ. Đồng bộ cần máy chủ và tài khoản, đi ngược nguyên tắc "dữ liệu chỉ ở máy này". | Màn đầu trên Android, máy tính: "Bắt đầu dùng" + chỉ cài từ menu trình duyệt. Chuyển máy bằng file sao lưu. Đồng bộ để lại (xem §3). |
| Đi vay 20tr ra +20tr | Dòng đi vay tô xanh giống thu nhập và Ví cộng 20tr, nên đọc như vừa kiếm thêm tiền. | Về sổ sách, ví thật sự có thêm 20tr: tiền vay vẫn tiêu được, và số dư ví phải khớp tài khoản MoMo. Ghi âm thì số dư sai. | Giữ dấu + (tiền vào ví) nhưng bỏ màu xanh. Tổng ngày không tính tiền vay là thu. Khối Ví thêm hai dòng "Đang nợ" và "Thực có" (tổng ví trừ nợ). |

## 2. Quy tắc mới

1. Một khối một dòng khi đóng. Dòng tóm tắt là con số trả lời câu "khối này ổn không" (đã trả 2/4, vượt 1, đang nợ 20tr).
2. Khối tự mở khi có việc trong 3 ngày, đã vượt 90% hạn mức, nợ quá hạn, hoặc lương chưa ghi. Người dùng đóng hay mở tay thì giữ lựa chọn đó.
3. Màu xanh chỉ dành cho tiền kiếm được (thu nhập, hoàn tiền). Tiền vay, thu nợ, rút quỹ, chuyển ví có dấu + nhưng màu chữ thường.
4. Chú thích chỉ giữ khi nói điều không thấy được trên màn hình.

## 3. Để lại

- Đồng bộ giữa nhiều máy: cần máy chủ, tài khoản và mã hóa đầu cuối. Hiện chuyển máy bằng Cài đặt → Sao lưu → mở file trên máy mới.
- Gập mục ở Tổng quan và Giao dịch: hai màn này đã ngắn. Chờ góp ý sau khi dùng v0.6.
