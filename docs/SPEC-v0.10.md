# Orbit v0.10 – v0.12 — Số liệu biết nói và AI

Ngày 04/12/2026. Trang nghiên cứu đã duyệt: [Nghiên cứu Orbit v0.10](https://claude.ai/artifact/HjzZEVjk2yYbtqD24FZGDt). Quyết định từ D-76.

Gốc: chủ dự án muốn thêm tính năng làm người dùng thích mở app, trong phạm vi nội tại: không thông báo đẩy, không liên kết ví hay ngân hàng, chỉ dùng dữ liệu trong máy và key OpenAI đã có. Sáu tính năng được duyệt, cộng thêm nhập bằng giọng nói do chủ dự án yêu cầu sau khi duyệt.

Sáu điều đã chốt: (1) dự báo vẽ trên vòng ở Tổng quan (hướng A), không làm đường tháng ở Thống kê; (2) dòng mặc định vẫn là "Hôm nay còn tiêu được", câu dự báo hiện khi chạm vòng; (3) màn Ghi thêm một dòng thử; (4) ảnh gửi tới OpenAI với công tắc riêng tắt sẵn, hóa đơn nhiều dòng chỉ lấy tổng; (5) kỷ lục không có huy hiệu, đứt chuỗi thì im lặng; (6) ba giọng, mặc định Dịu.

## 1. Quỹ đạo cuối tháng (v0.10)

- **Vòng**: thêm một chấm rỗng là điểm hạ cánh (chỗ của tiền để tiêu dự báo đã tiêu tới cuối tháng) và một cung chấm nối từ chấm hiện tại tới đó. Khoảng trống còn lại của vòng là tiền dư. Cung chấm khép kín vòng là tiền hết trước khi hết tháng. Tháng đã vượt thì không vẽ.
- **Câu khi chạm vòng**: "Với nhịp này, cuối tháng dư khoảng 700k", "… hết tiền khoảng 24/12", "… cuối tháng vừa khít" (lệch dưới 2% tiền để tiêu), hoặc "… cuối tháng vượt khoảng 2,2tr" khi đã vượt. Chưa dự báo được thì vẫn là câu phần trăm của v0.8.
- **Lịch**: ngày dự báo hết tiền có viền Hoàng hôn.
- **Cách tính** (`src/domain/forecast.ts`):
  - Chỉ tính tiền để tiêu: khoản cố định của kế hoạch và chi từ quỹ nằm ngoài.
  - Nhịp một ngày = trung bình tiền tiêu của tối đa 14 ngày ngay trước hôm nay, lấy cả ngày của tháng trước, không lấy ngày trước khi bắt đầu dùng Orbit. Hôm nay không vào nhịp vì chưa hết ngày.
  - Ngày tiêu hơn 3 lần ngày thường (trung vị các ngày có tiêu) chỉ tính bằng 3 lần.
  - Dự báo = đã tiêu tới hết hôm qua + max(đã tiêu hôm nay, nhịp) + nhịp × số ngày sau hôm nay.
  - Cần ít nhất 5 ngày có ghi trong cửa sổ.
  - Số dư làm tròn xuống, số thiếu làm tròn lên; bước 100k (dưới 100k thì 10k).
- **Cổng chất lượng**: cuối tháng 12, chạy lại công thức trên dữ liệu thật. Từ ngày 8, dự báo phải lệch không quá 15% tiền để tiêu ở ít nhất 8 trên 10 ngày; không đạt thì chỉnh công thức.
- **Để sau**: nhịp riêng cho từng thứ trong tuần (cần 4 tuần dữ liệu); đường tháng ở Thống kê.

## 2. Ghi là thử (v0.10)

Một dòng dưới hàng danh mục ở màn Ghi, hiện khi đang gõ một khoản Chi thường cho hôm nay và tháng có kế hoạch.

- Khoản nằm trong phần của hôm nay: "Lưu xong, hôm nay còn 130k" hoặc "Lưu xong là hết phần của hôm nay".
- Khoản lớn hơn: quy ra ngày tiêu từ 1,5 ngày ("Bằng gần 2 ngày tiêu"), nhỏ hơn thì nói phần quá ("Quá phần hôm nay 40k"); vế sau là cuối tháng dư còn hay thiếu bao nhiêu, số thiếu màu Sao Hỏa.
- Không hiện khi sửa giao dịch, trả khoản cố định, ghi cho ngày khác, tháng đã vượt, hoặc đang có ghi chú của AI ở vùng đó.

## 3. Nhập nhanh: ảnh và giọng nói (v0.11)

Bảng Nhập bằng câu thành **Nhập nhanh** với ba lối vào, chung một bảng xem lại trước khi lưu:

- **Gõ câu**: như hiện nay.
- **Ảnh**: Chụp ảnh hoặc Chọn ảnh (ô chọn tệp của máy). Máy thu ảnh về cạnh dài 1.024 điểm rồi gửi. AI trả loại ảnh, số tiền, ngày, nội dung, tên danh mục; hóa đơn nhiều dòng chỉ lấy tổng. Số tiền khớp một hóa đơn cố định chưa trả thì gợi ý gắn vào khoản đó.
- **Giọng nói**: bấm Nói, nói một câu như khi gõ; ghi âm gửi OpenAI chuyển thành chữ (`gpt-4o-mini-transcribe`), số nói bằng chữ đổi sang số viết trên máy, rồi tách khoản bằng bộ tách câu đã có. Nhận dạng giọng nói của trình duyệt không chạy trong web app đã cài trên iPhone nên không dùng (D-77). Cần thử trên máy thật: có báo cáo micro trong app đã cài trên iOS hỏng sau khi đóng mở lại app.
- **Riêng tư**: công tắc ảnh và công tắc giọng nói tắt sẵn kể cả khi đã có key; lần bật đầu nói rõ dữ liệu gửi tới OpenAI. Lời nhắc yêu cầu không trả tên người và số tài khoản. Ảnh và ghi âm không lưu trong máy, không vào file sao lưu.
- **Phải đo trước khi chốt**: token và thời gian trên 10 ảnh thật; chọn lại model nhỏ mặc định vì trang model của OpenAI ghi `gpt-5-mini` là "Deprecated".

## 4. Giọng của Orbit (v0.11)

Cài đặt → AI có lựa chọn giọng: Dịu (mặc định), Thẳng, Cà khịa. Áp dụng cho Nhận xét AI của tuần, của tháng và câu trả lời của Hỏi Orbit. Bước kiểm số D-33 giữ nguyên với mọi giọng. Khóa lưu đệm thêm tên giọng.

## 5. Phát hiện và Kỷ lục (v0.12)

Hai họ quy tắc mới trên bộ máy insight đã có, tính trên máy.

| Mã | Câu mẫu | Điều kiện |
|---|---|---|
| P-01 | Thứ Sáu bạn tiêu gấp 2,1 lần ngày thường. | Một thứ có từ 3 mẫu, cao từ 1,5 lần các ngày khác |
| P-02 | 70% tiền Ăn uống tháng này rơi vào 3 ngày. | 3 ngày cao nhất chiếm từ 50% một danh mục, danh mục từ 300k |
| P-03 | Cà phê tuần này 320k, thường là 180k. | Cao hơn trung bình 4 tuần của chính nó từ 40% và từ 100k |
| P-04 | "Highlands" 6 lần tháng này, tổng 330k. | Cùng một ghi chú từ 4 lần trong tháng |
| P-05 | Cuối tuần bạn tiêu 62% tiền cả tuần. | Thứ Bảy và Chủ nhật chiếm từ 50%, có từ 3 tuần |
| K-01 | 6 ngày liền trong mức. | Ngày có ghi (hoặc đã đánh dấu không tiêu) và tiêu không quá hạn mức ngày |
| K-02 | Tuần tiêu nhẹ nhất: 980k. | Tuần trọn, có ghi từ 5 ngày |
| K-03 | 3 ngày không chi trong tháng. | Dùng lại số của Hết vòng |

- Phát hiện hiện ở đầu trang Xem lại tuần: mỗi tuần một câu, chọn cái lệch mạnh nhất, cùng một mã không lặp trong 4 tuần, mở được danh sách giao dịch đã lọc.
- Kỷ lục mới báo bằng thông báo viên Đêm một lần; mục Kỷ lục gập sẵn ở cuối tab Thống kê, có chuỗi đang chạy bên cạnh kỷ lục.
- Ngày không ghi không tính là ngày trong mức. Đứt chuỗi thì không báo.
- Không làm "giờ tiêu nhiều nhất": Orbit chỉ biết giờ ghi.

## 6. Chặng

| Bản | Sprint | Nội dung |
|---|---|---|
| 0.10 | 36 | `domain/forecast.ts` và unit test |
| 0.10 | 37 | Điểm hạ cánh trên vòng, câu dự báo, viền ngày hết tiền; dòng thử ở màn Ghi; phát hành v0.10.0 |
| 0.11 | 38 | Nhập nhanh: ảnh và giọng nói; chọn lại model nhỏ |
| 0.11 | 39 | Giọng của Orbit; phát hành v0.11.0 |
| 0.12 | 40 | Phát hiện P-01 đến P-05 |
| 0.12 | 41 | Kỷ lục K-01 đến K-03; phát hành v0.12.0 |
