# Orbit v0.2 — "Orbit AI" cho tài chính

Viết 01/12/2026. Nối tiếp [SPEC v0.1](SPEC-v0.1.md); điểm nào không nhắc ở đây thì giữ như v0.1. Lý do của từng lựa chọn: [DECISIONS](DECISIONS.md).

## 1. Mục tiêu

- Ghi nhiều khoản bằng một câu; AI giúp tách câu và đoán danh mục nhưng app vẫn chạy đủ khi không có AI.
- AI là lớp tùy chọn: chưa có key, tắt công tắc, mất mạng, API lỗi hay hết hạn mức thì quay về cách làm của v0.1, không hỏng luồng ghi.
- Gửi ít dữ liệu nhất có thể: chỉ ghi chú, số tiền, tên danh mục hoặc số tổng hợp. Không gửi tên người trong vay nợ, không gửi cả sổ.
- Sửa hiển thị trên iPhone: chữ dưới thanh trạng thái bị mờ, khoảng thừa dưới thanh điều hướng.
- Làm các mục backlog không cần AI.

## 2. Tính năng và tiêu chí nghiệm thu

### 2.1 Giao diện trên iPhone

| ID | Tính năng | Tiêu chí nghiệm thu |
|---|---|---|
| UI-01 | Tránh vùng mờ dưới thanh trạng thái | Trên 12 mini (vùng an toàn trên 50pt), hàng chữ hoặc nút đầu tiên của mọi màn, trang, màn Thêm và bảng trượt bắt đầu từ 94pt trở xuống (50 + 44). Khi vùng an toàn trên bằng 0 (trình duyệt máy tính) thì không thêm khoảng nào. |
| UI-02 | Thanh điều hướng gọn | Cao 78pt (5 + 53 + 20) thay vì 92pt; nút + và nhãn tab cách mép dưới màn hình ít nhất 20pt. Nút Lưu ở màn Thêm và nút cuối của bảng trượt cũng cách mép dưới 20pt thay vì 46pt. |

### 2.2 Backlog không cần AI

| ID | Tính năng | Tiêu chí nghiệm thu |
|---|---|---|
| B-01 | Gõ số lẻ dưới 10.000 | Gõ 4 chữ số không bấm 000 (ví dụ 2500) thì số lớn hiện 2.500.000 ₫ như cũ, kèm nút "Hay là 2.500 ₫?". Chạm nút thì số thành 2.500 ₫ và nút đổi thành "Hay là 2.500.000 ₫?". Có ở màn Thêm và bảng nhập số tiền. |
| B-02 | Số dư theo ví | Ngân sách có mục "Ví" với số dư của Tiền mặt, Ngân hàng, Ví điện tử. Số dư = số dư đầu + tiền vào − tiền ra theo bảng ở mục 4. Trang Ví hiện số dư đầu từng ví; chạm một ví, nhập số tiền đang có thật thì app lưu số dư đầu tương ứng (D-12). |
| B-03 | Chuyển tiền giữa ví | Ở màn Thêm (Chi tiêu) có chip "Chuyển ví". Chọn ví đến, gõ số, Lưu: tạo một giao dịch loại chuyển ví, số dư ví đi giảm và ví đến tăng đúng số tiền. Khoản chuyển không tính vào thu, chi, ngân sách, lịch nhiệt, thống kê. Hoàn tác được. Tab Giao dịch hiện "Tiền mặt → Ngân hàng", không có dấu + hay −. |
| B-04 | Thống kê mở Giao dịch đã lọc | Chạm một dòng ở "Chi vào đâu" hoặc "Thu từ đâu" thì chuyển sang tab Giao dịch, lọc sẵn danh mục và tháng đó; bỏ lọc được bằng chip Tất cả và nút "Xem mọi tháng". |
| B-05 | Tách gói tải lần đầu | Zod và mã sao lưu chỉ tải khi mở trang Sao lưu. Gói JS chính sau gzip nhỏ hơn v0.1 (191,55 kB) ít nhất 15%, tức tối đa 162,8 kB (số đo ghi ở SPRINTS). |

### 2.3 AI

| ID | Tính năng | Tiêu chí nghiệm thu |
|---|---|---|
| A-01 | Cài đặt → AI | Dán key vào ô kiểu mật khẩu; "Kiểm tra key" gọi GET /v1/models (không tốn token) và báo hợp lệ hay không. Chọn model nhỏ và model lớn. Đặt giới hạn token/ngày cho từng loại; xem số token đã dùng hôm nay. Công tắc riêng cho Nhập bằng câu, Đoán danh mục, Nhận xét tổng kết: khóa khi chưa có key, bật sẵn khi lưu key lần đầu. "Xóa key". Sau khi lưu, key chỉ hiện 4 ký tự cuối. |
| A-02 | Một cổng gọi AI | Mọi lời gọi đi qua `src/ai/client.ts`. Trước khi gọi: kiểm tra công tắc, key, mạng, hạn mức ngày. Sau khi gọi: cộng số token (vào + ra, gồm token suy luận) vào bộ đếm ngày. Quá 20 giây thì hủy. Lỗi thì trả "không dùng được" để màn hình dùng cách offline. Đổi sang proxy chỉ sửa file này. |
| A-03 | Nhập bằng câu | Nút "Nhập bằng câu" ở màn Thêm. Gõ câu, bấm Tách: hiện bảng xem lại từng khoản (số tiền, Chi/Thu, danh mục, ghi chú, ngày); sửa hoặc bỏ từng khoản; "Lưu N khoản" lưu cùng lúc; thanh báo "Đã lưu N khoản · Hoàn tác" và hoàn tác xóa đủ N khoản. Không có AI: tách theo dấu phẩy, chấm phẩy, chữ "và", xuống dòng, rồi đọc từng phần như nhập một dòng (F-63). Có AI: model nhỏ trả JSON theo schema; danh mục lạ đổi thành Khác. Câu "sáng phở 45, grab 60, tối siêu thị 320" ra đúng 3 khoản 45.000, 60.000, 320.000 cả khi không có AI. |
| A-04 | AI đoán danh mục | Ở màn Thêm, khi ghi chú không khớp lịch sử hay từ khóa và người dùng chưa tự chọn danh mục: hỏi model nhỏ (chỉ gửi ghi chú và tên các danh mục), chọn chip đó và hiện nhãn "AI đoán". Cùng một ghi chú không hỏi lại (lưu đệm). |
| A-05 | Nhận xét tổng kết | Trang Tổng kết tháng và Tổng kết tuần có nút "Nhận xét bằng AI": gửi số tổng hợp (tổng thu, chi, theo danh mục, so với kỳ trước, ngân sách), không gửi ghi chú hay tên người. Model lớn trả tiêu đề, tối đa 3 ý, 1 gợi ý. "Vì sao?" hiện đúng số liệu đã gửi, model và số token. Lưu đệm theo kỳ; "Viết lại" gọi lại. |
| A-06 | Dự phòng | Mất mạng, API lỗi hay hết hạn mức: luồng ghi chạy như v0.1, có dòng báo ngắn vì sao AI không chạy. Không có lỗi nào làm mất khoản đang nhập. |

## 3. Bảo mật key

- Key chỉ nằm trong IndexedDB của iPhone (bảng `secrets`). Không nằm trong mã nguồn, biến `VITE_`, bản build, log, file sao lưu, commit.
- Khôi phục file sao lưu không xóa key. "Xóa toàn bộ dữ liệu" xóa cả key.
- Test tự động kiểm tra thư mục `dist` không chứa chuỗi giống key (`sk-`).
- Dữ liệu gửi đi có thể được OpenAI dùng để huấn luyện (chính sách chia sẻ dữ liệu); trang Cài đặt → AI ghi rõ điều này.

## 4. Quy tắc tính số dư ví (B-02, B-03)

| Loại | Ví ghi trên giao dịch |
|---|---|
| Thu, Hoàn tiền, Đi vay, Thu nợ | Cộng |
| Chi (kể cả chi từ quỹ), Cho vay, Trả nợ | Trừ |
| Góp quỹ | Không đổi (quỹ là phần tiền để riêng, tiền vẫn nằm trong ví) |
| Chuyển ví | Trừ ví đi, cộng ví đến |

## 5. Dữ liệu

- IndexedDB lên version 2: thêm bảng `secrets`, `aiUsage` (token theo ngày và loại model), `aiCache` (kết quả AI đã lưu đệm). Ba bảng này không nằm trong file sao lưu.
- Giao dịch: thêm loại `transfer` và trường `toWalletId`.
- Cài đặt: thêm `ai` (công tắc, model, giới hạn) và `walletOpening` (số dư đầu từng ví).
- File sao lưu vẫn version 1, chỉ thêm trường tùy chọn; file của v0.1 nhập được như cũ.

## 6. Ngoài phạm vi v0.2

- Proxy (Cloudflare Worker): kiến trúc đã chừa chỗ, chưa làm.
- Trả lời từng chữ (streaming), đọc ảnh hóa đơn, nhập bằng giọng nói.
- Thêm, đổi tên, xóa ví.

## 7. Kiểm tra tổng thể

- Mỗi sprint: `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm e2e` xanh, chạy e2e thêm một lần với `--repeat-each 2`.
- Test e2e giả lập OpenAI bằng `page.route`; chỉ `scripts/ai-smoke.ts` gọi API thật, mỗi lần dưới 5.000 token.
