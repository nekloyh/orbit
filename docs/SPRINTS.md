# Orbit v0.1 — Nhật ký sprint

Cập nhật 01/12/2026. Phạm vi theo [SPEC-v0.1](SPEC-v0.1.md), cách làm theo [PLAN](PLAN.md).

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
| 10 | Thiết kế lại toàn bộ theo Master Design (Tracker App) | Mọi màn | Xong |

## QA

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 138 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812, có giả lập tai thỏ và thanh Home) | 26 | Đạt |

Test giao diện bao phủ:

- **Thêm giao dịch:** nút + → gõ số → Lưu, hoàn tác; quy tắc gõ số và phím 000; ghi bù từ lịch; "không tiêu gì"; hoàn tiền; cho vay; đoán danh mục từ ghi chú; thứ tự chip.
- **Giao dịch:** sửa (số tiền, danh mục, ví), xóa, nhân bản bằng vuốt; tìm, chip lọc, lọc tháng; 1.000 giao dịch cuộn mượt.
- **Tổng quan, Thống kê, Ngân sách:** số còn lại, ô lịch, tổng chi/thu, hạn mức ngày, chấm báo.
- **Sao lưu:** xuất JSON/CSV; xuất → xóa → khôi phục; từ chối file lạ.
- **Offline:** chạy offline sau lần mở đầu.
- **Cảnh báo:** W-05 hiện trong thanh báo và mục Lưu ý, có "Vì sao?", tắt được, không lặp lại.
- **Bố cục:** kích thước theo thiết kế (thanh điều hướng 92, nút + 52, ô lịch 40, phím 48, nút Lưu 52), không tràn ngang, hệ thống để chế độ tối vẫn giữ nền trắng.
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

Sprint 10, thiết kế lại theo Master Design (file `Tracker App – Master Design.html`):

| Hạng mục | Cách làm |
|---|---|
| ADN | Vàng #FFD23F chỉ cho khối trên Tổng quan, khối số tiền và nút +; Mực #17172B cho chữ, nút, mục đang chọn; nền trắng; không thẻ nổi, không bóng; số dùng Big Shoulders, chữ dùng Be Vietnam Pro (font kèm trong app, chạy offline) |
| Điều hướng | 4 tab (Tổng quan, Giao dịch, Thống kê, Ngân sách) và nút + Vàng ở giữa; màn Nhập cũ thay bằng màn Thêm giao dịch toàn màn hình |
| Tổng quan | Số còn lại = thu − chi của tháng; lịch nhiệt 4 mức theo mức chi trung bình 30 ngày; chấm xanh ngày có thu; chạm ô để xem khoản trong ngày, ghi bù cho ngày đó |
| Thêm giao dịch | Chi tiêu/Thu nhập, chip danh mục (chọn sẵn danh mục dùng nhiều nhất), ghi chú, ngày, ví, bàn phím 3 cột có phím 000, nút Lưu; góp quỹ, cho vay, trả nợ, hoàn tiền, đi vay, thu nợ là chip có mũi tên |
| Ngân sách | Gom kế hoạch tháng, hạn mức hôm nay, mục Lưu ý (thông điệp, định kỳ đến hạn), từng danh mục, hóa đơn, quỹ, vay nợ; chấm đỏ trên tab khi có điều cần xem |
| Thống kê | Tổng chi/thu, câu so sánh tháng trước, cột 6 tháng (triệu ₫), tỷ trọng danh mục |
| Ví | 3 ví cố định: Tiền mặt, Ngân hàng, Ví điện tử; nhớ ví dùng lần trước. Chưa tách số dư theo ví |
| Khác thiết kế có chủ đích | Ô nhập chữ 16px thay vì 15px (iOS tự phóng to trang khi ô dưới 16px); chỉ giao diện sáng; emoji danh mục không hiện trên giao diện |
| Quy tắc gõ số | Giữ ×1.000 cho số dưới 10.000 (35 → 35.000 ₫); phím 000 chuyển sang gõ đúng số đồng (65 + 000 = 65.000 ₫); bỏ phím k, tr, dấu phẩy |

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
| Số dư theo từng ví | Thiết kế có ví nhưng v0.1 chỉ ghi ví cho từng khoản, chưa tính số dư hay chuyển tiền giữa ví |
| Tracker Thói quen, Sức khỏe, Thời gian | Thiết kế đã có chỗ, hiện là "Sắp có" |
| Tách gói Zod/sao lưu khỏi gói chính | Gói chính hiện khoảng 600KB, mở lần đầu chậm hơn cần thiết |

# Orbit v0.2 — Nhật ký sprint

Phạm vi theo [SPEC-v0.2](SPEC-v0.2.md), kế hoạch ở [PLAN mục 10](PLAN.md), quyết định ở [DECISIONS](DECISIONS.md).

| Sprint | Nội dung | Tính năng | Trạng thái |
|---|---|---|---|
| 11 | Vùng mờ trên cùng, thanh điều hướng 78pt; số lẻ dưới 10.000; số dư ví, chuyển ví; Thống kê mở Giao dịch đã lọc; tách gói trang ít dùng | UI-01, UI-02, B-01–B-05 | Xong |
| 12 | Nền tảng AI: IndexedDB version 2 (`secrets`, `aiUsage`, `aiCache`), cổng gọi AI duy nhất `src/ai/client.ts`, bộ đếm và hạn mức token, Cài đặt → AI | A-01, A-02 (A-06 phần cổng) | Xong |
| 13 | Nhập bằng câu (tách trên máy và bằng AI, bảng xem lại, lưu nhiều khoản, hoàn tác), AI đoán danh mục, nhận xét tổng kết tháng/tuần có "Vì sao?", dự phòng khi không có AI; smoke test API thật | A-03–A-06 | Xong |

Số đo B-05 (`pnpm build`): gói JS chính 155,36 kB gzip, v0.1 là 191,55 kB, giảm 18,9% (mục tiêu ≥ 15%). Gói Sao lưu (có Zod) 28,6 kB gzip chỉ tải khi mở trang Sao lưu.

Rà soát đối kháng Sprint 11 (4 hướng, mỗi phát hiện 2 người phản biện): 9 phát hiện, 8 đứng vững, gộp thành 4 lỗi đã sửa trước khi commit: vay người mới bỏ qua ví đang chọn; các đường ghi không có ô chọn ví luôn ghi Tiền mặt (D-17); bộ lọc từ Thống kê quay lại sau khi xóa dữ liệu; gói trang tải lỗi làm trắng app (D-18).

Rà soát đối kháng Sprint 12 (bảo mật key, cổng AI, trang AI): 7 phát hiện, 6 đứng vững, đã sửa: khôi phục sao lưu làm tắt tính năng AI, đổi hạn mức trước khi có key làm lần lưu key đầu không bật tính năng, quá giờ không cộng token (D-21), đọc phần thân không có hạn giờ, kết quả kiểm tra key cũ hiện dưới key mới, xóa key không hoàn tác được (D-22).

Rà soát đối kháng Sprint 13 (tách câu, đoán danh mục, nhận xét, test và gói): 19 phát hiện, 15 đứng vững, đã sửa: dấu phẩy thập phân bị tách thành hai khoản, "1tr200" thành 1,2 tỷ, "tối qua"/"sáng nay"/"hôm qua" giữa phần sai ngày (D-28); nhận biết vay nợ nhầm "váy", "muốn", bỏ sót khi liền dấu câu, AI đoán danh mục vẫn gửi ghi chú có vay nợ (D-26); khoản vay nợ lưu thành khoản chi (D-27); chạm hai lần "Lưu N khoản" lưu trùng; ghi chú AI mất số lượng; bấm "Điền" làm lời gọi AI bị bỏ phí; nhãn "AI đoán" còn sau khi đổi ghi chú; "Vì sao?" hiện số mới cho nhận xét cũ; bảng Nhập bằng câu tải lỗi làm trắng app; thêm test: nội dung gửi đi khớp chính xác, nhận xét tuần, AI lỗi ở màn Thêm và ở Tổng kết.

Kiểm tra Sprint 13: typecheck, 205 unit test, build (gói chính 157,07 kB gzip), 44 e2e, e2e lặp 2 lần 88/88 đạt. Smoke test API thật (`pnpm ai:smoke`): 3 lời gọi, 1.580 token, đạt cả 6 điểm kiểm tra.

## Phát hành v0.2.0 (01/12/2026)

Kết quả: xong cả 3 sprint (11–13), đủ mục UI-01, UI-02, B-01–B-05, A-01–A-06 của SPEC-v0.2. App: https://nekloyh.github.io/orbit/

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 205 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812, tai thỏ 50pt, thanh Home 34pt; OpenAI giả lập bằng `page.route`) | 44 | Đạt |
| Giao diện lặp 2 lần (`--repeat-each 2`) | 88 | Đạt |
| Smoke test OpenAI thật (`pnpm ai:smoke`, chạy tay, không chạy trong CI) | 6 điểm, 1.580 token | Đạt |
| Gói JS chính | 157,07 kB gzip (v0.1: 191,55 kB) | Đạt (B-05) |

Test giao diện mới của v0.2: vùng mờ trên cùng và đáy (đo vị trí thật), số lẻ dưới 10.000, số dư ví và chuyển ví, Thống kê mở Giao dịch đã lọc, gói trang tải sau; trang AI (dán, kiểm tra, xóa key có hoàn tác; công tắc; hạn mức; bản build không chứa key); nhập bằng câu có và không có AI; AI đoán danh mục; nhận xét tháng và tuần; dự phòng khi AI lỗi, mất mạng, hết hạn mức; câu và ghi chú có vay nợ không gửi đi.

Quyết định chính (đủ ở [DECISIONS](DECISIONS.md) D-01–D-28): vùng mờ 44pt dưới thanh trạng thái, thanh điều hướng 78pt (D-01, D-02); model nhỏ `gpt-5-mini`, model lớn `gpt-5` với mức suy luận thấp nhất (D-03, D-20); hạn mức mặc định 300.000 và 50.000 token/ngày (D-06); key chỉ nằm trong IndexedDB của máy, không vào file sao lưu (D-04); chuyển ví là một giao dịch (D-09); vay nợ không gửi lên AI (D-23, D-26, D-27).

### Cần thử trên iPhone

1. Mở app (Safari hoặc biểu tượng trên màn hình chính), chấp nhận bản cập nhật nếu được hỏi. Cài đặt → Phiên bản phải là 0.2.0.
2. Nhìn hàng "Tài chính" và avatar ở mọi tab: phải nằm dưới vùng mờ, không bị nhòe. Thanh điều hướng không còn khoảng trống thừa dưới cùng.
3. Cài đặt → AI: dán key OpenAI một lần, bấm Lưu key, rồi "Kiểm tra key". Thấy "sk-…" và 4 chữ cuối là đúng.
4. Nút + → biểu tượng "Nhập bằng câu" ở góc phải → gõ "sáng phở 45, grab 60, tối siêu thị 320" → Tách. Phải ra 3 khoản, dòng nhỏ ghi "Tách bằng AI · gpt-5-mini · … token". Sửa thử một khoản rồi "Lưu 3 khoản", thử Hoàn tác.
5. Màn Thêm: gõ số, ghi chú lạ như "bộ lego cho bé", chạm ra ngoài: chip danh mục đổi kèm nhãn "AI đoán".
6. Ngân sách → Tổng kết tháng 11 → "Nhận xét bằng AI" (mất khoảng 3 giây), bấm "Vì sao?" xem các dòng số đã gửi.
7. Bật chế độ máy bay rồi làm lại bước 4: vẫn ra 3 khoản, có dòng "Đang mất mạng, đã dùng cách trên máy."
8. Cài đặt → AI: xem bộ đếm token hôm nay tăng sau các bước trên.
9. Ví: sửa số dư Tiền mặt theo số tiền thật đang có; thử "Chuyển ví" từ Ngân hàng sang Tiền mặt, tổng chi không đổi.

# Orbit v0.3 — Nhật ký sprint

Phạm vi theo [SPEC-v0.3](SPEC-v0.3.md), kế hoạch ở [PLAN mục 10](PLAN.md), quyết định ở [DECISIONS](DECISIONS.md).

| Sprint | Nội dung | Tính năng | Trạng thái |
|---|---|---|---|
| 14 | Dữ liệu thói quen: IndexedDB version 3 (`habits`, `habitLogs`), file sao lưu version 2 (nhập được version 1), `settings.activeTracker`; logic chuỗi ngày, lịch theo tỷ lệ, thống kê tháng, số liệu tuần và gợi ý trên máy | DL-01, DL-02, H-04–H-07 (phần logic) | Xong |
| 15 | Giao diện tracker Thói quen: chuyển tracker ở bảng Chọn tracker (nhớ khi mở lại), Hôm nay (khối Vàng x/y, thanh tổng, nút check-in 44pt, hoàn tác, check-in bù hôm qua), Lịch (ô lịch dùng chung với Tài chính, 4 mức theo tỷ lệ), Thống kê tháng, danh sách thói quen (sửa, ẩn, hiện lại). Khối mới trong `src/ui`: `BottomNav`, `HeatCalendar`, `CheckCircle` | H-01–H-06 | Xong |
| 16 | Hỏi Orbit: hàm truy vấn trên máy (tổng chi, tổng thu, chi nhiều nhất, khoản lớn nhất, trung bình mỗi ngày, so với kỳ trước, số dư ví), hiểu câu hỏi bằng quy tắc, trang hỏi đáp có câu mẫu, số lớn, bảng số liệu, "Vì sao?"; có AI thì model nhỏ chọn hàm và diễn đạt, câu AI sai số thì dùng câu trên máy. Gợi ý thói quen tuần bằng model lớn, lưu đệm theo tuần | Q-01–Q-04, H-07 (AI) | Xong |

Rà soát đối kháng Sprint 14 (logic thói quen, lớp dữ liệu): 14 phát hiện, 11 đứng vững, đã sửa: thống kê tháng của thói quen N lần/tuần chấm theo ngày thay vì theo tuần (D-30); ẩn thói quen làm đổi lịch và thống kê quá khứ (D-30); ngày nghỉ đúng kế hoạch bị tính là bỏ lỡ; bỏ check-in bù không trả lại ngày bắt đầu (D-29); gợi ý gọi thói quen mới tạo là "bỏ", không cảnh báo thói quen tuần sắp mất chuỗi, so "giảm" lệch; chuỗi dài nhất của tháng lấy cả tháng khác; mục tiêu NaN làm file sao lưu không khôi phục được. Đổi mục tiêu tính lại cả lịch sử (D-31).

Rà soát đối kháng Sprint 15 (màn Thói quen, chuyển tracker, test): 15 phát hiện, 13 đứng vững, đã sửa: "Hôm nay x/y" đếm khác lịch ở ngày nghỉ của thói quen theo tuần (nay dùng chung quy tắc D-30, dòng có nhãn "Đủ tuần"); thống kê hiện "0/0 lần · 0%" và kéo tỷ lệ chung xuống khi tuần đầu chưa hết; danh sách ngày trong lịch thiếu thói quen đã ẩn mà ô lịch vẫn tính; tháng của Thói quen dùng chung với Tài chính và chọn được tháng tương lai (nay có tháng riêng); mở lại app vẽ màn Tài chính trước rồi mới sang Thói quen; thẻ "Lưu ý" của Tài chính bị ghi là đã hiện khi đang ở Thói quen (nay không chọn thẻ khi ở Thói quen, chuyển về thì chọn lại); thêm kiểm tra test cho thứ tự theo lúc tạo, viền liền/đứt, ghi chú đổi mục tiêu, bỏ check-in đúng ngày.

Kiểm tra Sprint 15: typecheck, 235 unit test, build (gói chính 158,27 kB gzip; gói Thói quen tải riêng), 49 e2e, e2e lặp 2 lần 98/98 đạt.

Rà soát đối kháng Sprint 16 (hiểu câu hỏi, AI chọn hàm và diễn đạt, gợi ý thói quen, test): 33 phát hiện, 31 đứng vững, đã sửa: "tuần qua", "tháng qua", "quá" bị hiểu là danh mục Quà; "thứ", "thú" bị hiểu là "thu"; "trả" bị hiểu là "trà" (D-36); "tháng này nhiều hơn tháng trước không" so tháng trước với tháng trước nữa; "so với tuần trước" so theo tháng; "tháng 11 so với tháng 9" so nhầm tháng 10 (D-37); danh mục bị bỏ qua ở so sánh, khoản lớn nhất, trung bình mà "Vì sao?" vẫn ghi danh mục; câu về vay nợ, tiết kiệm, ví, năm ngoái, câu lạ ("mấy giờ rồi", "nuôi mèo") được trả lời bằng tổng chi hay tổng thu (nay nói rõ không trả lời, không gọi AI; D-32, D-36); danh mục đã ẩn không hỏi được; tên gọi người trong sổ nợ ("Lan" của "Chị Lan") vẫn gửi lên AI; câu AI bịa "2 triệu" (số lấy từ câu hỏi), sai dấu số dư âm, đảo chiều "ít hơn" vẫn được nhận, câu đúng có nêu ngày đầu kỳ bị loại (D-33); khoản lớn nhất gửi cả danh mục và ngày của giao dịch đó; "Vì sao?" ghi "Không gửi gì lên AI" sau khi lời gọi lỗi đã tới OpenAI, ghi token cũ như vừa tốn khi lấy từ lưu đệm, ghi "hiểu bằng AI" khi AI trả "không biết"; gợi ý thói quen bằng AI mất sau mỗi lần check-in hay sang ngày mới (D-35); "Viết lại" lỗi báo "đang dùng gợi ý trên máy" trong khi gợi ý AI cũ vẫn hiện; "Tổng chi" của "chi nhiều nhất" khác tổng chi khi có hoàn tiền; so sánh năm lệch một ngày quanh năm nhuận; chip câu mẫu bị đọc là nút bật/tắt. Một agent rà soát sửa tạm `vitest.config.ts` để chạy thử mà không trả lại; đã khôi phục từ git.

Kiểm tra Sprint 16: typecheck, 318 unit test, build (gói chính 158,44 kB gzip; trang Hỏi Orbit tải riêng), 53 e2e, e2e lặp 2 lần 106/106 đạt. Một lượt e2e đầu có ca A-03 (từ Sprint 13, nhấn giữ 600 ms rồi bấm Hoàn tác) lỗi một lần khi chạy 4 luồng song song; chạy riêng 6/6, lượt lặp 2/2 và lượt chạy lại 53/53 đều đạt, nên coi là ca chập chờn do máy bận, chưa sửa. Smoke test API thật: 6 lời gọi, 3.010 token, đạt.

## Phát hành v0.3.0 (01/12/2026)

Kết quả: xong cả 3 sprint (14–16), đủ mục Q-01–Q-04, H-01–H-07, DL-01, DL-02 của SPEC-v0.3. App: https://nekloyh.github.io/orbit/

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 320 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812, tai thỏ 50pt, thanh Home 34pt; OpenAI giả lập bằng `page.route`) | 53 | Đạt |
| Giao diện lặp 2 lần (`--repeat-each 2`) | 106 | Đạt |
| Smoke test OpenAI thật (`pnpm ai:smoke`, chạy tay, không chạy trong CI) | 6 lời gọi, 3.010 token | Đạt |
| Gói JS chính | 158,47 kB gzip (v0.2: 157,07 kB; giới hạn 162,8 kB) | Đạt |

Test giao diện mới của v0.3: chọn tracker Thói quen, nhớ khi mở lại và không vẽ Tài chính trước; thêm, sửa, ẩn, hiện lại thói quen; check-in, hoàn tác, check-in bù hôm qua, chuỗi ngày; lịch theo tỷ lệ và sửa check-in ngày cũ; thống kê tháng; tuần đã đủ thì ngày nghỉ tính là xong; tháng của Thói quen tách khỏi Tài chính; Hỏi Orbit không có AI (câu mẫu, bảng số liệu, "Vì sao?", câu chưa hiểu, câu không so được); có AI (AI chọn hàm cho câu quy tắc không hiểu, nội dung gửi đi khớp chính xác, lưu đệm); câu AI sai số, AI lỗi, câu vay nợ; gợi ý thói quen bằng AI, giữ qua check-in trong tuần.

Quyết định chính (đủ ở [DECISIONS](DECISIONS.md) D-29–D-38): check-in bù trước ngày bắt đầu thì lùi ngày bắt đầu (D-29); thói quen N ngày/tuần chấm theo tuần thứ Hai–Chủ nhật, ẩn không đổi quá khứ (D-30); đổi mục tiêu tính lại lịch sử (D-31); hỏi đáp dùng hai lời gọi model nhỏ, câu vay nợ và câu ngoài phạm vi không gửi lên AI (D-32); câu AI phải khớp số chính, dấu, chiều so sánh (D-33); so kỳ đang chạy với cùng số ngày kỳ trước (D-34, D-37); gợi ý thói quen chỉ gọi khi bấm, lưu đệm theo tuần (D-35); trả lời "chưa hiểu" thay vì đoán sai (D-36); bật sẵn tính năng AI mới cho máy đã dùng AI (D-38).

### Cần thử trên iPhone

1. Mở app, chấp nhận bản cập nhật nếu được hỏi. Cài đặt → Phiên bản phải là 0.3.0. Cài đặt → AI: hai công tắc mới "Hỏi đáp chi tiêu" và "Gợi ý thói quen" đã bật (vì key đã có từ v0.2).
2. Chạm chữ "Tài chính" ở đầu màn (nút Đổi tracker) → chọn Thói quen. Vuốt tắt hẳn app rồi mở lại: app vào thẳng Thói quen, không nháy màn Tài chính.
3. Nút + → thêm "Đọc sách" (mỗi ngày) và một thói quen 3 ngày/tuần. Chạm nút tròn để check-in, thử Hoàn tác. Chọn "Hôm qua" rồi check-in bù: chuỗi thành 2 ngày.
4. Tab Lịch: ô hôm nay đổi màu theo tỷ lệ đã làm; chạm một ngày cũ để sửa check-in của ngày đó.
5. Tab Thống kê: xem tỷ lệ từng thói quen. Ở "Gợi ý tuần này" bấm "Gợi ý bằng AI" (khoảng 3 giây), bấm "Vì sao?" xem dữ liệu đã gửi. Check-in thêm rồi quay lại Thống kê: gợi ý AI vẫn còn, ghi "(đã lưu)".
6. Đổi tracker về Tài chính → Thống kê → nút "Hỏi". Chạm câu mẫu "Tháng này ăn uống bao nhiêu?" và so với số ở Thống kê. Gõ "khoản nào ngốn tiền nhất?" → dòng nhỏ ghi "Diễn đạt bằng AI"; bấm "Vì sao?" xem hàm đã chạy và dữ liệu đã gửi.
7. Gõ "tháng này cho Lan vay bao nhiêu": phải báo Hỏi Orbit chưa trả lời về vay nợ, không có số, không tốn token.
8. Bật chế độ máy bay, chạm một câu mẫu: vẫn có câu trả lời trên máy, kèm dòng "Đang mất mạng, đã dùng cách trên máy."
9. Cài đặt → Sao lưu: tải một file sao lưu mới (version 2, có thói quen) cất đi.

## Phát hành v0.3.1 (01/12/2026): góp ý sau v0.3.0

Sprint 17, theo hai góp ý của người dùng:

| Góp ý | Đã làm | Quyết định |
|---|---|---|
| "Lỗi mờ trên vẫn còn, có thể bỏ phần mờ" | Mọi tab có dải trên cùng đứng yên 94pt cùng màu nền (Vàng ở Tổng quan và Hôm nay). Nội dung chỉ cuộn bên dưới dải, không còn trôi vào lớp mờ iOS vẽ dưới thanh trạng thái. Trang con và màn Thêm vốn có tiêu đề đứng yên nên không đổi. | D-39 |
| "Thu nhập dự kiến không có ngày cộng vào cụ thể" | Kế hoạch tháng có Ngày nhận và Vào ví. Tab Ngân sách có mục Thu nhập với nút "Đã nhận" (sửa được số thực nhận và ví); tới ngày nhận thì thẻ Lưu ý nhắc (quy tắc W-10). Không tự cộng tiền. Ngày nhận và ví được chép sang tháng sau. | D-40, D-42 |
| "Người mới nhập số tiền đang có ở các ví, rồi thu chi chọn ví" | Màn bắt đầu có 4 bước, thêm bước "Tiền đang có" mở trang Ví để nhập số dư thật từng ví. Màn Thêm vẫn chọn ví ở mục "Nguồn tiền". | D-41 |

Rà soát đối kháng Sprint 17: 15 phát hiện, 9 đứng vững, đã sửa: người bắt đầu dùng sau ngày nhận lương bị nhắc ghi khoản lương đã nằm trong số dư vừa nhập (nay coi như đã có, không nhắc, kể cả W-09 "thu thấp"); mục Thu nhập bỏ qua khoản lương gõ tay nên mời ghi trùng (nay dùng chung quy tắc 80% với thẻ nhắc); bảng "Đã nhận" không biết tháng đã có khoản thu và thẻ nhắc cũ vẫn còn sau khi ghi (nay báo rõ, nút đổi thành "Ghi thêm", thẻ tắt); sửa khoản "Đã nhận" sang chi hay sang tháng khác vẫn giữ dấu; lời giải thích ở Ngân sách hứa nhắc khi chưa đặt ngày; hai kiểm tra e2e luôn đạt.

Kiểm tra Sprint 17: typecheck, 330 unit test, build (gói chính 159,96 kB gzip, giới hạn 162,8 kB), 55 e2e, e2e lặp 2 lần 110/110 đạt. Không đổi phần AI nên không chạy lại smoke test API thật.

### Cần thử trên iPhone (v0.3.1)

1. Mở app, nhận bản cập nhật. Cài đặt → Phiên bản là 0.3.1.
2. Ở Tổng quan, Thống kê, Ngân sách: cuộn xuống. Chữ không còn trôi lên vùng dưới thanh trạng thái; phần trên cùng là dải trắng (Vàng ở Tổng quan) đứng yên. Nếu vẫn thấy mờ ở đâu, chụp màn hình gửi lại.
3. Ngân sách → Kế hoạch tháng → Sửa → Thu nhập dự kiến: chọn Ngày nhận và Vào ví, Lưu. Tab Ngân sách có mục "Thu nhập".
4. Tới ngày nhận: tab Ngân sách có thẻ Lưu ý nhắc. Bấm "Đã nhận", sửa số nếu thực nhận khác, chọn ví, "Ghi đã nhận": số dư ví đó tăng đúng số, thẻ nhắc tắt.
5. Ngân sách → Ví → chạm từng ví, nhập số tiền đang có thật. Khi thêm khoản chi hay thu, chạm mục ví (biểu tượng ví cạnh ngày) để chọn ví trừ hoặc cộng.


# Orbit v0.4 — Nhật ký sprint

Phạm vi theo [SPEC-v0.4](SPEC-v0.4.md) (G-10 Chia tiền nhanh) và một góp ý về dải trên cùng, quyết định ở [DECISIONS](DECISIONS.md) D-43–D-52.

| Sprint | Nội dung | Tính năng | Trạng thái |
|---|---|---|---|
| 18 | Chia tiền nhanh: logic chia và làm tròn, số ròng theo người hai chiều, gợi ý nhóm, tách câu chia tiền trên máy, tin nhắn nhắc (`src/domain/split.ts`, `splitSentence.ts`); dữ liệu IndexedDB version 4, file sao lưu version 3, ghi/hoàn tác/tất toán (`src/db/splits.ts`); nút "Chia" ở màn Thêm và bảng Chia; dòng Chia tiền trong Nhập bằng câu; trang Chia tiền (số ròng, khoản lẻ, Đã nhận đủ / Trả hết, Nhắc qua Web Share, nhóm); "Xóa cả lần chia" ở Sửa giao dịch. Khối mới trong `src/ui`: `Stepper` | G-10.1–G-10.8 | Xong |
| 19 | Góp ý "phần màn hình ở trên bị mờ, phần vàng ở màn hình chính bị mất khoảng ở trên đầu": nền trang (html, body) đổi theo màu dải trên của màn; khung app, màn đang tải, màn lỗi luôn nền trắng; màn Thêm nền Vàng ở gốc; vùng cuộn Tổng quan, Hôm nay, Chào mừng, hướng dẫn cài có nền dự phòng Vàng/trắng và phần trắng phủ kín tới đáy | D-52 | Xong |

Rà soát đối kháng Sprint 18, vòng 1 (tách câu và riêng tư, trạng thái giao diện): 22 phát hiện (18 khác nhau), đã sửa cả 18. Nặng nhất: gõ câu chia tiền vào ô ghi chú màn Thêm thì AI đoán danh mục gửi cả tên người lên OpenAI (nay mọi chỗ gặp chữ "chia" chỉ xử lý trên máy, D-48). Các lỗi khác đã sửa: câu "tiệc chia tay 500", "mua bộ chia 150" bị bỏ khỏi danh sách; "…, Lan trả" ở cuối câu bị bỏ qua hoặc thành người tên "Lan Trả"; "tiền nhà trả 6tr", "hong tra 60" bị đọc thành người trả; chữ sau "chia với Minh" ("rồi về", "cà phê") thành người cùng chia; chữ chỉ ngày trong câu chia tiền làm các khoản sau mất ngày; gợi ý "Điền" lấy nhầm 3.000 ₫ từ "chia 3"; "Tách lại" làm mất dấu "Đã chia", hoàn tác lần chia mà dòng vẫn ghi "Đã chia"; nút lưu đóng bảng làm mất dòng chia chưa chia; phần chưa đọc được bị ẩn; tên người chỉ có trong chia tiền làm khoản chi thường bị coi là vay nợ; chạm hai lần "Xóa cả lần chia" làm mất Hoàn tác; ví chọn ở bảng Chia không thành ví mặc định; nút bộ đếm hẹp 36pt; nhãn "trả" dùng nền Vàng.

Vòng 2 (tính tiền và toàn vẹn dữ liệu, soát lại các bản sửa): 11 phát hiện, 8 đứng vững (7 khác nhau), đã sửa cả 7 và thêm một chỗ người phản biện chưa kịp xét: tiền trả dư trên khoản chia bị giấu và không bù trừ sang chiều kia (nay tính thành tiền nợ lại, tất toán trả lại phần dư, D-46); tách lại sau khi đã lưu một phần làm khoản đã lưu hiện lại để lưu trùng (nay khóa tách lại, D-51); chữ chỉ ngày mất ở hai nhánh ghép câu; bảng Chia bỏ ngày và danh mục đã chọn ở màn Thêm; iOS viết hoa chữ đầu câu làm "Lẩu Minh trả" thành người tên "Lẩu Minh"; "Tiệc chia tay 2tr chia 5" không nhận ra; hai dòng chia giống hệt nhau dùng chung một dấu đã lưu; "chia 3" đứng riêng thành khoản chi 3.000 ₫. Hai phát hiện bị bác: "Nhân bản" một dòng của lần chia chỉ chép dòng đó (đúng F-42); "Lan trả rồi" ở cuối câu (người dùng thấy và sửa được trước khi lưu).

Kiểm tra Sprint 18: typecheck, 366 unit test, build (gói chính 161,13 kB gzip, giới hạn 162,8 kB; bảng Chia và trang Chia tiền tải riêng), 59 e2e, e2e lặp 2 lần 118/118 đạt. Không đổi lời gọi OpenAI nào (chỉ thêm chỗ chặn gửi) nên không chạy lại smoke test API thật.

Sprint 19: iOS 26 không còn đọc theme-color mà lấy màu vùng thanh trạng thái từ nền trang, vốn luôn trắng, nên lớp mờ trắng phủ lên dải Vàng ở Tổng quan. Nay nền trang cùng màu với dải trên của màn đang mở (D-52). Thêm một e2e: màu nền trang và theme-color ở màn Chào mừng, trang Ví, Tổng quan, màn Thêm, Ngân sách, Hôm nay, Lịch; vùng cuộn có khối Vàng luôn được phủ kín kể cả khi chưa có giao dịch. Ảnh chụp Tổng quan trống: Vàng sát mép trên, phần dưới trắng.

Rà soát đối kháng Sprint 19: 8 phát hiện, 5 đứng vững (4 khác nhau), đã sửa cả 4. Mở "Chuyển tiền giữa ví" khi đang ở màn Chào mừng thì nền trang vẫn trắng dưới đầu Vàng của màn Thêm. Cả trang còn nảy được và lộ nền Vàng dưới thanh điều hướng; nay html đặt `overscroll-behavior: none`. Test chưa kiểm màn Thêm mở từ màn trắng, và ảnh chụp trùng tên với test bố cục. 3 phát hiện bị bác: vùng thanh trạng thái không tối theo nền mờ của bảng trượt; màu đổi trước khi màn mới vẽ xong; màn chờ tải giữ màu màn cũ.

Kiểm tra Sprint 19: typecheck, 366 unit test, build (gói chính 161,25 kB gzip), 60 e2e, e2e lặp 2 lần 120/120 đạt.

## Phát hành v0.4.0 (01/12/2026)

Kết quả: xong G-10.1–G-10.8 của SPEC-v0.4 (Chia tiền nhanh) và góp ý dải trên cùng. Bản này gồm cả v0.3.1 (dải trên đứng yên, ngày nhận thu nhập, tiền đang có ở các ví), vì v0.3.1 chưa lên được bản live do lỗi mạng (xem [BLOCKERS](BLOCKERS.md)). App: https://nekloyh.github.io/orbit/

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 366 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812, tai thỏ 50pt, thanh Home 34pt; OpenAI giả lập bằng `page.route`) | 60 | Đạt |
| Giao diện lặp 2 lần (`--repeat-each 2`) | 120 | Đạt |
| Gói JS chính | 161,25 kB gzip (v0.3.0: 158,47 kB; giới hạn 162,8 kB) | Đạt |

Test giao diện mới của v0.4: chia 3 mình trả (chỉ phần mình vào thống kê, ví trừ đủ tổng, hoàn tác xóa cả); người khác trả qua câu "Lan trả cơm 150 chia 3, phở 45" (không gọi AI), số ròng, tin nhắn nhắc qua Web Share, "Trả hết" từ Ngân hàng, hoàn tác; làm tròn 100k/3 và phần lẻ, gợi ý nhóm rồi đặt tên, chia theo phần; câu và ghi chú có tên người không gửi lên AI, dòng chia chưa chia giữ bảng mở, hoàn tác mở lại dòng, khóa tách lại; màu nền trang theo dải trên.

Quyết định chính (đủ ở [DECISIONS](DECISIONS.md) D-43–D-52): mỗi người một khoản vay chia tiền mỗi chiều, số ròng tính FIFO, trả dư thành tiền nợ lại (D-44–D-46); làm tròn xuống 1.000 ₫ cho người khác, phần lẻ mình chịu (D-43); gợi ý nhóm từ 2 lần dùng (D-47); mọi chỗ có chữ "chia" hay tên người trong sổ chỉ xử lý trên máy (D-48, D-51); file sao lưu version 3 (D-49); "Xóa cả lần chia" ở Sửa giao dịch (D-50); nền trang theo màu dải trên cho iOS 26 (D-52).

### Cần thử trên iPhone (v0.4.0)

1. Mở app, nhận bản cập nhật. Cài đặt → Phiên bản là 0.4.0.
2. Tổng quan: khối Vàng phủ sát mép trên, vùng thanh trạng thái cũng Vàng, không còn lớp mờ trắng. Cuộn xuống, kéo quá mép trên: chỉ thấy Vàng. Sang Ngân sách: vùng trên trắng. Nếu còn thấy mờ, chụp màn hình gửi lại.
3. Nút + → gõ 120 → chọn Ăn uống → nút "Chia" → chạm "+ Người mới" hai lần, gõ tên → Chia đều → Ai trả: Mình → Lưu. Thống kê chỉ tăng 40.000 ₫; ví trừ 120.000 ₫.
4. Nút + → biểu tượng Nhập bằng câu (góc phải trên) → gõ "Lan trả cơm 150 chia 3, phở 45" → Tách: có một dòng Chia tiền và một khoản phở. Lưu khoản phở, chia dòng còn lại.
5. Ngân sách → "Chia tiền": mỗi người một số ròng. Bấm "Nhắc" → Chia sẻ qua Zalo/Messenger xem tin nhắn. Bấm "Trả hết" hoặc "Đã nhận đủ", chọn ví, rồi thử Hoàn tác.
6. Ngân sách → Kế hoạch tháng: đặt Ngày nhận và Vào ví cho thu nhập dự kiến (từ v0.3.1). Ngân sách → Ví: nhập số tiền đang có thật ở từng ví.
7. Cài đặt → Sao lưu: tải một file sao lưu mới (version 3, có chia tiền) cất đi.


# Orbit v0.5 — Nhật ký sprint

Phạm vi theo [SPEC-v0.5](SPEC-v0.5.md): đánh giá trải nghiệm phần chi tiêu, gỡ 10 điểm nghẽn, giao diện gọn và màu dịu. Quyết định từ D-53.

| Sprint | Nội dung | Gỡ | Trạng thái |
|---|---|---|---|
| 20 | Gõ là thay (`pressFresh` trong `src/domain/money.ts`, `useAmountInput` có `fresh`/`prefill`, nền mờ sau số đang chọn); bảng màu kem/mật ong (`src/ui/theme.ts`), thanh điều hướng sáng; thang chữ, chip 36, nút 48/40, phím 44, hàng 48/36, kẻ 1px | N1, phần nhìn | Xong |
| 21 | Màn Thêm 5 loại luôn thấy (Chi · Thu · Chuyển ví · Quỹ · Vay nợ) với chip riêng từng loại; chip "Hôm qua", nhớ ngày ghi bù trong phiên; ví chạm để đổi, mặc định theo danh mục; người mới, quỹ mới gõ tên ngay tại chỗ (khối mới `InlineNameChip`, `DateChip`, `Segmented fit` trong `src/ui/controls.tsx`; `deleteGoal`); thông báo cũ đóng khi mở màn Thêm; 4 bảng ít dùng tải sau để gói chính còn chỗ | N2, N6, N8 | Xong |
| 22 | Một màn ghi cho mọi khoản: sửa giao dịch, trả khoản cố định, nhận thu nhập, thu/trả nợ, góp/chi quỹ đều mở màn Thêm điền sẵn (`AddRoute` có `edit`, `bill`, `income`, `debtId`, `goal`); chip "Chưa trả" và chip thu nhập dự kiến; bỏ bảng Sửa giao dịch, "Đã trả", "Đã nhận"; Tổng quan có "Còn lại để tiêu" và "Cần làm" (`src/domain/todo.ts`); nút lưu trong hàng ghi chú | N3, N4, N5, N9, N10 | Đang kiểm tra |
| 23 | Thêm, đổi tên, ẩn ví (nhiều ngân hàng, nhiều ví điện tử): `settings.wallets`, `addWallet`/`renameWallet`/`setWalletArchived`, `useWallets`, trang Ví có "+ Thêm ví", bút sửa, "Ví đã ẩn"; màn Thêm chọn ví bằng danh sách chip khi hơn 3 ví; Chào mừng tải riêng | Góp ý người dùng | Xong |

Sprint 20 và 21 phát hành chung thành v0.5.0. Lượt kiểm tra đầy đủ của Sprint 20 đạt 62/62 e2e, nhưng lượt chạy lặp 2 lần bị hỏng: tôi build mã Sprint 21 trong lúc nó đang chạy, mà e2e đọc thư mục build trong suốt lượt chạy. Mã hai sprint đã lẫn trong cùng file, nên tôi kiểm tra lại cả hai cùng lúc thay vì tách riêng.

Rà soát đối kháng Sprint 21 (màn Thêm mới, ví, ngày, Vay nợ, thông báo): 15 phát hiện, 14 đứng vững (11 khác nhau), đã sửa cả 11 (D-57). Nặng nhất: chip ghi nhanh lấy ví theo danh mục đang sáng nên trừ nhầm ví; sang Chuyển ví sau khi chọn Lương thì ví đi và ví đến trùng nhau, nút lưu khóa mà không nói vì sao; đang thu nợ khoản đang mở mà "Cho vay" vẫn sáng và "Hẹn trả" bấm được nhưng không lưu gì. Các lỗi khác: Nhập bằng câu dùng ví theo danh mục; bảng Chia đổi ví mặc định dù không ai đổi ví; thu nhập bỏ qua ví nhận của Kế hoạch tháng; mở cho hôm nay từ Tổng quan vẫn giữ ngày ghi bù cũ cho lần sau; hạn trả trước ngày cho vay; ghi chú của khoản góp quỹ và trả nợ bị bỏ; thông báo hiện lại che bàn phím khi màn Thêm đang mở; đổi Chi từ quỹ làm mất danh mục đã chọn. Một phát hiện bị bác: thu nợ nhiều hơn số còn nợ (đã có quy tắc trả dư D-46). Hàng "Khoản mới" gộp nhãn và Cho vay/Đi vay làm một để Vay nợ vừa một màn.

Lỗi người dùng báo "không thể thêm mục tiêu tiết kiệm" sửa trong cùng bản (D-56).

Kiểm tra Sprint 20 + 21: typecheck, 371 unit test, build (gói chính 161,43 kB gzip; 4 bảng ít dùng tải sau), 66 e2e, e2e lặp 2 lần 132/132 đạt. Lượt đầu có một test hỏng thật: chia một dòng trong Nhập bằng câu thì thông báo "Hoàn tác" bị ẩn vì màn Thêm còn mở; đã sửa (D-57). Không đổi lời gọi OpenAI nào nên không chạy lại smoke test API thật.

## Phát hành v0.5.0 (01/12/2026)

Kết quả: xong Sprint 20 (gõ là thay, màu dịu, giao diện gọn) và Sprint 21 (màn Thêm 5 loại luôn thấy), cùng lỗi người dùng báo "không thể thêm mục tiêu tiết kiệm". Gỡ N1, N2, N6 (một phần), N8 của [SPEC-v0.5](SPEC-v0.5.md). Vì hai sprint phát hành chung, các bản sau dời lên một số: Sprint 22 là v0.5.1, Sprint 23 là v0.5.2. App: https://nekloyh.github.io/orbit/

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 371 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812, tai thỏ 50pt, thanh Home 34pt; OpenAI giả lập bằng `page.route`) | 66 | Đạt |
| Giao diện lặp 2 lần (`--repeat-each 2`) | 132 | Đạt |
| Gói JS chính | 161,43 kB gzip (v0.4.0: 161,25 kB; giới hạn 162,8 kB) | Đạt |

Test giao diện mới của v0.5: gõ là thay ở bảng số tiền và màn Thêm; màu kem, thanh điều hướng sáng, cỡ chip và tiêu đề; 5 loại vừa một hàng, "Hôm qua" một chạm, nhớ ngày ghi bù, ví chạm để đổi và theo danh mục; quỹ mới và người mới gõ tên tại chỗ, hoàn tác xóa cả quỹ, chip khoản đang mở thay số điền sẵn; tạo quỹ không cần số mục tiêu, ô chữ mất tiêu điểm khi mở bảng số; Vay nợ không sáng nhầm, ghi chú được giữ, đổi loại giữ danh mục, Chuyển ví không trùng ví.

Quyết định chính (đủ ở [DECISIONS](DECISIONS.md) D-53–D-57): bảng màu kem #FFF0BF và mật ong #F2C94C, giao diện nhỏ lại mà vùng chạm vẫn 44pt (D-53); số điền sẵn đang được chọn, gõ là thay (D-54); màn Thêm 5 loại, ngày ghi bù được nhớ, ví theo danh mục (D-55); ô số tiền bỏ tiêu điểm ô chữ, số mục tiêu quỹ không bắt buộc (D-56); cái đang sáng trên màn Thêm phải đúng là cái sẽ được lưu (D-57).

### Cần thử trên iPhone (v0.5.0)

1. Mở app, nhận bản cập nhật. Cài đặt → Phiên bản là 0.5.0. Màu Vàng đổi thành kem nhạt, thanh điều hướng dưới nền trắng.
2. Ngân sách → "Tạo quỹ" (hoặc "+ Quỹ" nếu đã có quỹ): gõ tên, chạm "Số mục tiêu" → bàn phím iOS phải đóng, bàn phím số hiện đủ. Bỏ trống số mục tiêu vẫn tạo được.
3. Nút + → 5 loại ở hàng trên: Chi · Thu · Chuyển ví · Quỹ · Vay nợ. Chạm "Hôm qua" → đầu màn ghi "Ghi bù". Lưu, mở lại: vẫn là hôm qua; chạm "Hôm nay" để về.
4. Chạm ô ví (góc phải hàng ngày) để đổi ví, không có bảng nào mở ra.
5. Quỹ → gõ số → "+ Quỹ mới" → gõ tên → Lưu: quỹ mới có tiền góp, thử Hoàn tác.
6. Vay nợ → "+ Người mới" → gõ tên → Lưu. Mở lại Vay nợ → chạm chip "Thu · tên còn …": số còn nợ điền sẵn, gõ số khác là thay ngay.
7. Giao dịch → chạm một dòng → chạm Số tiền → gõ một số: số cũ bị thay, không nối vào sau.

Rà soát đối kháng Sprint 22: 17 phát hiện, 16 đứng vững (11 khác nhau), đã sửa cả 11 (D-58): gợi ý ghi chú và "Điền" thay số đã lưu khi sửa; "Điền" đổi khoản cố định thành thu nhập; mất chip danh mục đã lưu trữ; liên kết hóa đơn/thu nhập giữ nguyên khi đổi sang tháng khác; Chia làm hóa đơn bị trừ hai lần; chip thu nhập bỏ qua ngày bắt đầu dùng và mất cảnh báo đã ghi thu; hóa đơn trước ngày bắt đầu hiện ở Cần làm; "Còn N việc" trỏ tới chỗ không có; thông báo mở màn Thêm khi đang có bảng khác hoặc đang soạn dở. Một phát hiện bị bác.

Kiểm tra Sprint 22: typecheck, 376 unit test, build (gói chính 162,44 kB gzip, giới hạn 162,8 kB), 71 e2e, e2e lặp 2 lần 142/142 đạt. Không đổi lời gọi OpenAI nào.

## Phát hành v0.5.1 (01/12/2026)

Một màn ghi cho mọi khoản tiền (D-58). App: https://nekloyh.github.io/orbit/

### Cần thử trên iPhone (v0.5.1)

1. Cài đặt → Phiên bản là 0.5.1.
2. Tổng quan: số chính là "Còn lại để tiêu"; khối "Cần làm" hiện hóa đơn, lương, khoản vay tới hạn trong 3 ngày. Chạm một việc → màn Thêm điền sẵn → Lưu.
3. Giao dịch → chạm một dòng: mở màn Thêm ở chế độ sửa; gõ số là thay; có Xóa, Nhân bản.
4. Nút + → ô Ghi chú: gõ chữ, nút "Lưu … · danh mục" nằm cùng hàng, ngay trên bàn phím iOS.
5. Ngân sách → Quỹ → Góp quỹ, hoặc Vay nợ → Ghi khoản thu nợ: mở màn Thêm đã điền sẵn.

## Phát hành v0.5.2 (01/12/2026): nhiều ví

Người dùng thêm, đổi tên, ẩn ví (D-59). Kiểm tra: typecheck, 381 unit test, build (gói chính 161,56 kB gzip), 73 e2e, e2e lặp 2 lần 146/146 đạt. Câu hỏi AI chỉ gửi tên ba ví có sẵn.

### Cần thử trên iPhone (v0.5.2)

1. Cài đặt → Phiên bản là 0.5.2.
2. Ngân sách → Ví → "+ Thêm ví": gõ "Vietcombank", nhập số tiền đang có → Thêm ví. Thêm tiếp "MoMo".
3. Chạm biểu tượng bút ở "Ngân hàng": đổi tên thành tên ngân hàng của bạn.
4. Nút + → chạm ô ví góc phải hàng ngày: hiện danh sách chip các ví. Chọn ví, ghi một khoản chi.
5. Tab Chuyển ví: chuyển từ Vietcombank sang MoMo.
6. Ví MoMo số dư 0 → bút → "Ẩn ví"; ví còn tiền thì nút Ẩn bị khóa.
7. Cài đặt → Sao lưu: tải file mới, danh sách ví nằm trong đó.



# Orbit v0.6 — Nhật ký sprint

Phạm vi theo [SPEC-v0.6](SPEC-v0.6.md): góp ý của người thử sau v0.5.2. Quyết định D-60.

| Sprint | Nội dung | Trạng thái |
|---|---|---|
| 24 | Gập mục ở Ngân sách (`Fold` trong `src/ui/controls.tsx`, khối có việc tự mở, nhớ trong phiên, tiêu đề vẫn là heading); cắt chú thích ở Ngân sách, Kế hoạch, Ví, Chia tiền, Tổng quan, màn Thêm, Vay nợ; đi vay không tô xanh (`GAIN_KINDS`), khối Ví có "Đang nợ" và "Thực có", tổng vay nợ tính chia tiền theo số ròng (`debtNetTotals`); màn đầu cho Android và máy tính; sửa 11 lỗi rà soát D-59 | Xong |

Rà soát đối kháng Sprint 23 + 24 (nhiều ví và gập mục, 3 hướng đọc mã, mỗi phát hiện có người kiểm lại): 15 phát hiện, cả 15 đứng vững (11 khác nhau), đã sửa cả 11. Nặng nhất: khoản mới vẫn rơi vào ví đã ẩn (theo danh mục, theo ví nhận lương, qua khoản định kỳ và Nhân bản), làm ví đã ẩn âm tiền; tên ví có sẵn đã đổi (ví dụ Techcombank) vẫn được gửi lên OpenAI trong số liệu hỏi đáp; "Đang nợ" ở khối Ví cộng thô các khoản chia tiền nên lệch trang Chia tiền.

Kiểm tra Sprint 24: typecheck, 386 unit test, build (gói chính 162,03 kB gzip, giới hạn 162,8 kB), 75 e2e, e2e lặp 2 lần 150/150 đạt. Lượt đầu (trước khi sửa lỗi rà soát) cũng đạt 75 và 150/150; bản sửa đầu kéo cả `split.ts` vào gói chính (163,72 kB, vượt trần), đã viết lại phép bù trừ gọn trong `ledgers.ts` và có test đối chiếu với trang Chia tiền.

## Phát hành v0.6.0 (02/12/2026): gọn hơn, xổ ra khi cần

App: https://nekloyh.github.io/orbit/

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 386 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812; OpenAI giả lập bằng `page.route`) | 75 | Đạt |
| Giao diện lặp 2 lần (`--repeat-each 2`) | 150 | Đạt |
| Gói JS chính | 162,03 kB gzip (v0.5.2: 161,56 kB; giới hạn 162,8 kB) | Đạt |

Không đổi cách gọi OpenAI; số liệu gửi đi chỉ bớt tên ví nên không chạy lại smoke test API thật.

### Cần thử trên iPhone (v0.6.0)

1. Mở app, nhận bản cập nhật. Cài đặt → Phiên bản là 0.6.0.
2. Ngân sách: mỗi khối chỉ còn một dòng (Hạn mức, Thu nhập, Hóa đơn, Ví, Quỹ, Vay nợ, Kế hoạch). Chạm để xổ ra; sang tab khác rồi quay lại, khối vẫn mở.
3. Có hóa đơn tới hạn trong 3 ngày, hoặc lương chưa ghi: khối đó tự mở sẵn.
4. Nút + → Vay nợ → Đi vay → 20.000.000 → người "MoMo" → Lưu. Dòng ở Tổng quan có dấu + nhưng không xanh; Ngân sách → Ví: "Đang nợ −20.000.000" và "Thực có".
5. Ẩn một ví (số dư 0) rồi ghi khoản chi cùng danh mục từng dùng ví đó: ví mặc định là Tiền mặt, không phải ví đã ẩn.
6. Trên Android hoặc máy tính: mở link, màn đầu có nút "Bắt đầu dùng".



# Orbit v0.7 — Nhật ký sprint

Phạm vi theo [SPEC-v0.7](SPEC-v0.7.md): hệ thiết kế "Quỹ đạo" đã duyệt ngày 03/12/2026. Quyết định D-61, D-62, D-63, D-64.

| Sprint | Nội dung | Trạng thái |
|---|---|---|
| 25 | Chặng Nền: thang chữ sáu bậc và cắt chữ thừa (D-61); nền xám ấm, Kẻ nhạt ấm, không viền đen ở nút phụ, bộ đếm, nhãn, thanh tiến độ, ô nhập (D-62); khối `Paper`, `GroupHeader`, `ListGroup`, `ListRow`, `Glyph` trong `src/ui/List.tsx`, `txGlyph`/`txSub` cho hình đầu dòng; cổng kiểm thang chữ và viền đen; luật chữ trên nút vào layer base | Xong |
| 26 | Chặng Khung: thanh tab kính chỉ icon (icon nét và đặc trong `src/ui/TabIcon.tsx`), giữ 0,5 giây để xem tên; dải Trăng và tờ giấy cho mọi tab (`TabScroll`), cả bốn tab Thói quen; mép cuộn mờ 128 pt và khoảng đệm cuối vùng cuộn; thông báo viên Đêm một dòng nổi trên thanh; lời khuyên sau giao dịch vào mục Lưu ý và dòng lưu ý ở Tổng quan; bộ máy insight tải sau (D-63) | Xong |
| 27 | Chặng Tổng quan: lịch ba mức theo mức ngày (khoản cố định và chi từ quỹ không đẩy ô lên), hai dấu (có tiền vào, hóa đơn tới hạn), ô hôm nay nền Đêm; vòng nhịp tiêu 84 pt (`src/domain/orbit.ts`, `src/ui/OrbitRing.tsx`) với "Đúng quỹ đạo" / "Lệch quỹ đạo" khi chạm; dải Trăng theo bản final (tên tháng, hồ sơ, "Còn để tiêu"); Cần làm và danh sách ngày bằng `ListRow`; đổi tracker vào Cài đặt (D-64) | Xong |
| 28 | Ba tab còn lại trên tờ giấy (D-66): Giao dịch tiêu đề ngày như Tổng quan và dòng 56 có emoji (dòng vuốt dùng chung `RowBody`); Thống kê cột bo tròn, tháng đang xem màu Nắng, danh mục là dòng có thanh mảnh; Ngân sách dải Trăng là số Thực có, tờ giấy chia Sắp tới (dấu hình thoi và chấm như lịch), Ví, Quỹ, Vay nợ, Hạn mức, Kế hoạch tháng; bỏ mục gập (D-60). Trước đó tinh gọn test (D-65): `pnpm gate`, 8 luồng ở máy, 3 trên CI, bỏ chờ cứng | Xong |
| 29 | Ghi và khoảnh khắc (D-67): màn Ghi có tờ giấy bo 28 và chip danh mục có emoji; Hết vòng ở lần mở đầu của tháng mới (vòng lớn vẽ 900 ms, số còn dư ở giữa, ba dòng tóm tắt, "Sang tháng N"); lần mở đầu có vòng trống; icon app nền Đêm, favicon, màn chờ iPhone 12 mini nền Trăng; phát hành v0.7.0 | Xong |

Rà soát đối kháng Sprint 25 (3 hướng đọc mã: logic, trợ năng, cổng thiết kế; mỗi phát hiện có người kiểm lại): 19 phát hiện, 6 đứng vững, đã sửa cả 6. Sửa thêm 3 điểm bị bác vì có từ trước hoặc chưa ai dùng, nhưng vẫn đáng sửa: luật chữ trên nút ngoài layer, nút lồng trong nút ở `ListRow`, `DropButton` đặt độ đậm 500/700.

Lần push đầu (6b70664) hỏng trên CI ở test D-58 N9, cả hai lượt: nút lưu trong hàng ghi chú biến mất dù ô đang gõ. Nguyên nhân là lỗi tranh thời gian có từ D-58. Bấm "Xong" thì hẹn 150 ms sau mới ẩn nút. Quay lại ô trước hạn thì hẹn cũ vẫn chạy và tắt nút. Máy CI chạy nhanh hơn nên lần nào cũng gặp. Đã sửa: hủy hẹn khi ô được chọn lại. Thêm e2e tái hiện lỗi; test này hỏng khi bỏ bản sửa.

Kiểm tra Sprint 25 (sau bản sửa): typecheck, 409 unit test, build (gói chính 161,84 kB gzip, giới hạn 162,8 kB), 78 e2e, e2e lặp 2 lần 156/156 đạt.

Sprint 26: thanh mới và bộ icon làm gói chính lên 163,0 kB, quá trần B-05. Bộ máy insight (`engine`, `afterTx`, `onOpen`) tách thành gói tải sau, gói chính còn 158,1 kB. Lượt e2e đầu có 3 test cũ hỏng vì đúng thay đổi chủ đích: nền trang giờ màu Trăng ở mọi tab, ô Ghi là ô vuông bên trong vùng chạm, và một dòng ở Ngân sách nằm sau thanh tab nổi nên test chạm nhầm dòng đó thay vì dòng trong trang Vay nợ. Đã sửa các test cho khớp D-63.

Rà soát đối kháng Sprint 26 (3 hướng đọc mã: logic, trợ năng và iOS, đúng thiết kế; mỗi phát hiện có người kiểm lại): 8 phát hiện, 7 đứng vững, gộp trùng còn 4, đã sửa cả 4. (1) Lời khuyên sau giao dịch bị ghi là đã hiện nhưng có thể bị lời khuyên sau thay mất trước khi người dùng mở Ngân sách. (2) Thông báo che tên khi giữ ngón tay. (3) Icon đặc trong khung tên mất chi tiết. (4) Tiêu điểm VoiceOver có thể rơi vào dòng sau thanh. Bác 1: chạm hai bên thanh tới nội dung bên dưới là đúng thiết kế thanh nổi.

Kiểm tra Sprint 26: typecheck, 423 unit test, build (gói chính 158,08 kB gzip, giới hạn 162,8 kB; gói `engine` 5,68 kB tải sau), 82 e2e, e2e lặp 2 lần 164/164 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0.

Rà soát đối kháng Sprint 27 (3 hướng đọc mã: logic và số liệu, trợ năng và iOS, đúng thiết kế; mỗi phát hiện có người kiểm lại): 11 phát hiện, 7 đứng vững, gộp trùng còn 5, đã sửa cả 5. (1) Chi từ quỹ bị tính vào màu ô lịch dù vòng và Ngân sách bỏ qua khoản đó. (2) Vòng có thể nói "Lệch quỹ đạo" kèm hai số phần trăm bằng nhau do làm tròn. (3) Nhãn VoiceOver của ô lịch không đọc mức, và đọc tổng chi gồm cả tiền nhà trong khi màu ô tính phần linh hoạt. (4) Hai dấu ở góc ô đè số ngày từ 20 trở đi. (5) Tiêu đề ngày cũ đậm cả dòng thay vì chỉ tên thứ. Bác 4: vòng ở tháng sau ghi 0%, hóa đơn trước ngày bắt đầu dùng app vẫn có dấu, vòng chỉ đọc bằng màu (đã có nhãn đọc đủ chữ), nút trong ô ngày trống đã tràn từ trước.

Kiểm tra Sprint 27: typecheck, 430 unit test, build (gói chính 160,34 kB gzip, giới hạn 162,8 kB), 83 e2e, e2e lặp 2 lần 166/166 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0.


Tinh gọn test (D-65, trước Sprint 28): cổng cuối chặng từ khoảng 10,5 phút còn 5 phút 10 giây (`pnpm gate`: unit → build gồm typecheck → một lượt e2e lặp 2 lần); CI từ 357 s còn 267 s (e2e 294 → 189 s). Không bỏ khẳng định nào; lượt chế độ tối đi mọi màn thay bằng cổng tĩnh `lightOnly.test.ts` và lượt tối ba màn.

Rà soát đối kháng Sprint 28 (5 hướng: logic Ngân sách, Giao dịch và cuộn ảo, Thống kê, trợ năng và iOS, chất lượng test D-65/D-66; mỗi phát hiện có người cố bác): 13 phát hiện, 8 đứng vững, đã sửa cả 8 (xem D-66). Bác 5: quỹ đã đủ chỉ còn "Đã đủ", ba dòng Kế hoạch trừ không khớp khi để tiêu âm, số VoiceOver đọc ở cột khác số hiện, vùng chạm nút chữ trong tiêu đề nhóm, cổng tĩnh chế độ tối bỏ sót cách viết hiếm.

Kiểm tra Sprint 28 (`pnpm gate`, 5 phút 5 giây): 436 unit test, build (gói chính 159,90 kB gzip, giới hạn 162,8 kB), e2e lặp 2 lần 170/170 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0.

Rà soát đối kháng Sprint 29 (mỗi phát hiện có người cố bác): 9 phát hiện, 4 đứng vững, đã sửa cả 4 (xem D-67).

Kiểm tra Sprint 29 (`pnpm gate`, 3 phút 31 giây): 453 unit test, build (gói chính 160,53 kB gzip, giới hạn 162,8 kB; gói `RoundScreen` 1,42 kB tải sau), e2e lặp 2 lần 176/176 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0.

## Phát hành v0.7.0 (03/12/2026): Quỹ đạo

App: https://nekloyh.github.io/orbit/

Toàn bộ bản final thiết kế v0.7 đã được code (D-61 đến D-67): lịch là trung tâm, một vòng quỹ đạo, thanh tab kính chỉ icon, bốn tab trên tờ giấy, Hết vòng, icon và màn chờ mới.

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 453 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812; OpenAI giả lập bằng `page.route`) | 88 | Đạt |
| Giao diện lặp 2 lần (`--repeat-each 2`) | 176/176 | Đạt |
| Gói JS chính | 160,53 kB gzip (v0.6.0: 162,03 kB; giới hạn 162,8 kB) | Đạt |

Không đổi cách gọi OpenAI nên không chạy lại smoke test API thật.

### Cần thử trên iPhone (v0.7.0)

1. Mở app, nhận bản cập nhật. Cài đặt → Phiên bản là 0.7.0.
2. Không xóa app để lấy icon mới: icon và màn chờ mới chỉ có ở lần cài sau, app đang dùng giữ icon cũ mà vẫn nhận mọi thay đổi khác. (Bản đầu của danh sách này khuyên xóa rồi cài lại; người dùng làm theo và bị kẹt vì màn chào không có chỗ khôi phục, xem D-68.)
3. Thanh tab chỉ có icon; giữ một icon 0,5 giây để xem tên. Thông báo là viên Đêm một dòng nổi trên thanh.
4. Tổng quan: ô lịch đậm dần theo mức ngày, ô hôm nay nền Đêm; chạm vòng nhịp tiêu để xem "Đúng quỹ đạo" / "Lệch quỹ đạo".
5. Giao dịch, Thống kê, Ngân sách nằm trên tờ giấy. Ngân sách: số lớn là Thực có, phần Sắp tới có nút "Đã nhận" / "Đã trả", không còn mục gập.
6. Nút + : tờ giấy bo tròn, chip danh mục có emoji. Ghi một khoản rồi hoàn tác được.
7. Ngày 01/01/2027, nếu đã lập ngân sách tháng 12: lần mở đầu hiện Hết vòng tháng 12 (vòng vẽ ra, số còn dư, ba dòng), bấm "Sang tháng 1" để vào app. Màn này chỉ hiện một lần.

## Phát hành v0.7.1 (03/12/2026): khôi phục ngay ở màn chào (D-68)

Sau v0.7.0, người dùng xóa app để cài lại lấy icon mới (theo danh sách thử ở trên). App mới mở vào màn chào 4 bước, không có chỗ đưa file sao lưu vào, nên dữ liệu như mất hết dù file vẫn còn. Đã thêm "Khôi phục từ file" ngay đầu tờ giấy của màn chào; e2e F-32 giờ khôi phục từ màn chào sau khi xóa sạch.



# Orbit v0.8 — Nhật ký sprint

Phạm vi theo [SPEC-v0.8](SPEC-v0.8.md): hướng soft đã duyệt ngày 03/12/2026 (nổi là chạm được, lõm là đang ở đây). Quyết định từ D-69.

| Sprint | Nội dung | Trạng thái |
|---|---|---|
| 30 | Nền và khung (D-69): nền đất thay tờ giấy trắng ở mọi tab và màn chào; khối Trăng bo đáy 36; năm lớp `hero`, `card`, `knob`, `well`, `ink`; nút chính Đêm, nút phụ là núm; hình danh mục là núm 40 với icon nét vẽ, dòng không kẻ; thanh tab trắng nổi, tab đang chọn trong hốc; số chính 64; bàn phím có kiểu nền đất | Xong |
| 31 | Tổng quan (D-70): vòng lớn phẳng tràn bề ngang khối Trăng, số "Còn để tiêu" ở giữa vòng, một dòng "Hôm nay còn tiêu được" (chạm vòng thì thành câu nhịp tiêu); lịch mặc định là hàng tuần có hôm nay, chạm tên tháng mở cả tháng tại chỗ, ô tròn 44 hai màu; bánh răng thay ảnh đại diện; bỏ dòng lời khuyên ở khối Trăng | Xong |
| 32 | Ghi (D-71): màn một việc; "Chi ⌄" mở thẻ 5 loại và Chia tiền; số 64 căn trái; dòng "Hôm nay · Tiền mặt" chạm được (thẻ ngày, đổi ví); ghi chú một dòng trên khối Trăng; bốn núm danh mục hay dùng và "Tất cả" (bảng tải sau có hóa đơn chưa trả, ghi nhanh, mọi danh mục); bàn phím nền đất; một nút Lưu Đêm. Bảng chọn tháng tải sau | Xong |
| 33 | Màn chào và Hết vòng (D-72): màn chào một bước mỗi lúc trên vòng bốn điểm, một viên Đêm, "Để sau", khôi phục từ file; Hết vòng còn vòng phẳng, số còn dư, "Tiêu X trên Y", một nút; phát hành v0.8.0 | Xong |

Sprint 30: lượt e2e đầu có 11 test hỏng, đều vì đúng thay đổi chủ đích (nền đất thay trắng, số 64, hình danh mục 40 thay 36, dòng không kẻ, nút phụ là núm, tab đang chọn là hốc thay icon đặc, thanh tab trắng thay kính 74%, Mua sắm là icon túi thay emoji); đã sửa test theo D-69. Lượt cổng đầu bắt được một lỗi thật: màn chào dùng `Paper`, mà `Paper` đã bỏ nền trắng, nên phần dưới màn chào trong suốt và lộ nền vùng cuộn. Đã đặt màn chào và trang hướng dẫn cài lên khối Trăng và nền đất như các tab.

Kiểm tra Sprint 30 (`pnpm gate`, 3,8 phút e2e): 453 unit test, build (gói chính 161,51 kB gzip, giới hạn 162,8 kB), e2e lặp 2 lần 176/176 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0.

Sprint 31: lượt e2e đầu có 1 test cũ hỏng ngoài các test đã sửa theo D-70: test Thói quen tìm nút "Chọn tháng" ở Tổng quan sau khi đổi tracker, nay là nút tên tháng. Test D-64 (Tổng quan v0.7) thay bằng test D-70 mới trong `e2e/v080.spec.ts`.

Kiểm tra Sprint 31 (`pnpm gate`, 4,2 phút e2e): 457 unit test, build (gói chính 161,41 kB gzip, giới hạn 162,8 kB), e2e lặp 2 lần 176/176 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0.

Sprint 32: lượt e2e đầu có 5 test hỏng ngoài các test đã sửa theo D-71; một trong số đó lộ lỗi thiết kế thật: chọn danh mục ngoài bốn núm thì núm thứ năm thành danh mục đó và mất lối mở lại "Tất cả". Đã sửa: danh mục đó thay chỗ núm thứ tư, "Tất cả" luôn ở cuối. Ảnh chụp bắt thêm hai lỗi: ở tab Thu nhãn dưới núm bị khuất (khối Trăng rút gọn 24 pt, vùng chạm vẫn 44), và "Chia tiền" hiện cả ở tab Thu (nay chỉ ở tab Chi). Cổng thang chữ bắt đường gạch chấm dưới ngày và ví vẽ bằng viền Đêm (luật D-62); đổi sang gạch chân chữ. Gói chính lên 162,58 kB, sát trần; tách bảng "Tất cả danh mục" và bảng chọn tháng ra gói tải sau (tải sẵn khi app rảnh) còn 162,25 kB.

Kiểm tra Sprint 32 (`pnpm gate`, 4,9 phút e2e): 457 unit test, build (gói chính 162,25 kB gzip, giới hạn 162,8 kB), e2e lặp 2 lần 176/176 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0.

Sprint 33: không có test cũ hỏng ngoài các test màn chào và Hết vòng đã sửa theo D-72 (hàm chung `onboardingStep` bỏ qua các bước đứng trước bằng "Để sau").

Kiểm tra Sprint 33 (`pnpm gate`, 5,9 phút e2e): 457 unit test, build (gói chính 162,25 kB gzip, giới hạn 162,8 kB; `Onboarding` 2,40 kB và `RoundScreen` 1,20 kB tải sau), e2e lặp 2 lần 176/176 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0.

Rà soát đối kháng v0.8 (3 hướng đọc mã: Tổng quan và màn chào, màn Ghi, khung và CSS; mỗi phát hiện tôi kiểm lại trong mã và đo lại màu): 15 phát hiện, cả 15 đứng vững, đã sửa cả 15 (xem D-73). Nặng nhất: phần chia mỗi ngày dưới 10k làm dòng hôm nay báo "đã tiêu hết" khi chưa tiêu gì; thẻ chọn ví (hơn 3 ví) tràn mép phải khoảng 100 pt, ví thứ ba có thể không chạm được; gợi ý ghi chú mở xuống dưới vào chỗ bàn phím iOS che. Các lỗi khác: về tháng này thì lịch tự thu lại và nút ẩn "Tháng sau" biến mất dưới tiêu điểm VoiceOver; hai chữ "mức ngày" khác số trên cùng một màn; ngày đang xem và câu nhịp tiêu giữ qua ngày mới; màn chào lóe bước 3 khi đang đọc kế hoạch; "Khôi phục từ file sao lưu" chạm 36 pt; "Chia tiền" không báo tắt với VoiceOver và hiện "(gõ số trước)" khi đang trả hóa đơn; ví tên ngắn chạm hẹp; VoiceOver mất "AI đoán", ngày đang chọn, đơn vị "đồng"; nút chính bị tắt gần như mất trên nền đất (1,06:1); chữ đỏ 13 trên nền đất 4,44:1; mức 1 của lịch thói quen sáng hơn ngày trống; vệt sáng khối Trăng chạm mép trên tạo vệt nối với dải trên. Vệt nối khi cuộn vẫn còn nhẹ vì khối Trăng không phẳng màu; đã ghi ở D-73.

Kiểm tra sau rà soát (`pnpm gate`, 5,9 phút e2e): 458 unit test, build (gói chính 162,54 kB gzip, giới hạn 162,8 kB), e2e lặp 2 lần 176/176 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0.

## Phát hành v0.8.0 (03/12/2026): soft

App: https://nekloyh.github.io/orbit/

Toàn bộ hướng soft đã duyệt được code (D-69 đến D-73): nền đất và khối Trăng bo đáy, nổi là chạm được, lõm là đang ở đây; Tổng quan còn vòng, một dòng, tuần này, hôm nay; màn Ghi một việc; màn chào một bước mỗi lúc; Hết vòng một kết quả một nút.

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 458 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812; OpenAI giả lập bằng `page.route`) | 88 | Đạt |
| Giao diện lặp 2 lần (`--repeat-each 2`) | 176/176 | Đạt |
| Gói JS chính | 162,56 kB gzip (v0.7.0: 160,53 kB; giới hạn 162,8 kB) | Đạt |

Không đổi cách gọi OpenAI nên không chạy lại smoke test API thật. Gói chính còn cách trần 0,24 kB: bản sau muốn thêm vào gói chính thì phải tách bớt ra gói tải sau trước.

### Cần thử trên iPhone (v0.8.0)

1. Mở app. Bánh răng ở góc phải Tổng quan có chấm đỏ thì chạm vào, bấm "Cập nhật" (nên sao lưu trước). Cài đặt → Phiên bản là 0.8.0. Không cần cài lại app: mọi thay đổi đến qua bản cập nhật.
2. Tổng quan: số "Còn để tiêu" nằm giữa vòng, không có ₫. Dòng dưới vòng là "Hôm nay còn tiêu được …"; chạm vòng thì dòng đó nói nhịp tiêu, chạm lần nữa thì về lại.
3. Lịch chỉ có hàng tuần này. Chạm "Tháng 12 ⌄" để mở cả tháng, vuốt ngang để sang tháng trước, chạm tên tháng lần nữa để thu về tuần này.
4. Cuộn chậm Tổng quan và Ngân sách: dưới dải vàng trên cùng có thể thấy một vệt nối nhẹ khi khối Trăng trôi lên. Ghi lại nếu thấy khó chịu.
5. Nút +: số lớn ở khối Trăng, bốn núm danh mục và "Tất cả". Chạm "Chi ⌄" để đổi loại khoản hoặc chia tiền, chạm "Hôm nay" để chọn ngày, chạm tên ví để đổi ví. Nút Lưu còn tắt (nền xám nhạt) cho tới khi có số.
6. Gõ vài chữ vào Ghi chú (ví dụ chữ đầu của một ghi chú cũ): gợi ý mở phía trên ô ghi chú. Xem có dòng gợi ý nào bị bàn phím che không.
7. Ngày 01/01/2027, nếu đã lập ngân sách tháng 12: lần mở đầu hiện Hết vòng tháng 12 (vòng phẳng, số còn dư ở giữa, "Tiêu … trên …"), bấm "Sang tháng 1" để vào app.

Kiểm tra phát hành (`pnpm gate`, 6 phút e2e): 458 unit test, build (gói chính 162,56 kB gzip), e2e lặp 2 lần 176/176 đạt. Kiểm rò rỉ key: 0.

# Orbit v0.9 — Nhật ký sprint

Phạm vi theo [SPEC-v0.9](SPEC-v0.9.md): Ngân sách hướng B đã duyệt ngày 03/12/2026, và Galaxy S9+ là máy thứ hai. Quyết định từ D-74.

| Sprint | Nội dung | Trạng thái |
|---|---|---|
| 34 | Ngân sách hướng B (D-74): Thực có và ba núm Ví · Quỹ · Đang nợ; Sắp tới gồm cả hẹn trả nợ, việc xong gom một dòng; Hạn mức là vòng nhỏ; Kế hoạch một dòng; mục gập được; trang Quỹ | Xong |
| 35 | Android (D-75): nút Quay lại, e2e Chromium 412 × 774, khổ màn ở Chẩn đoán; phát hành v0.9.0 | Xong |

Sprint 34: 16 test cũ dựa vào nhóm Ví, Quỹ, Vay nợ và các dòng đã bỏ của Ngân sách; đã chuyển sang núm và trang chi tiết (hàm chung `expectWallets` kiểm số dư từng ví ở trang Ví). Lượt đầu bắt được một lỗi trong test mới: Ngân sách và trang Kế hoạch cùng dùng mã `plan-flex`, nên khi trang Kế hoạch mở thì có hai phần tử; mã của Ngân sách đổi thành `budget-plan-flex`. Test mới ở `e2e/v090.spec.ts`: thứ tự Sắp tới, dòng Đã xong, gập và nhớ sau khi tải lại, vòng Hạn mức đổi màu.

Kiểm tra Sprint 34 (`pnpm gate`, 5,6 phút e2e): 458 unit test, build (gói chính 162,46 kB gzip, giới hạn 162,8 kB; trang Quỹ 0,88 kB tải sau), e2e lặp 2 lần 180/180 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0.

Sprint 35: nút Quay lại của Android ở `src/app/backStack.ts`, gắn vào Trang, Bảng, Thẻ chọn, màn Ghi và tab khác Tổng quan; iPhone tắt hẳn. Nhóm e2e `galaxy-s9plus` (Chromium 412 × 774) chạy `e2e/android.spec.ts`: bố cục bốn tab và màn Ghi, Quay lại lùi từng lớp, lịch sử về 0 khi đóng bằng nút trong app. Lượt đầu cả hai test Android hết giờ ở màn chào: hàm `onboardWithPlan` xét nút "Để sau" lúc trang Kế hoạch đã đóng mà kho chưa báo có kế hoạch, bấm trúng nút đang biến mất; WebKit chậm hơn nên chưa từng lộ. Sửa bằng cách chờ "Bước 4". Ảnh chụp khổ S9+ ở `test-results/screens/galaxy-s9plus-*.png`.

Kiểm tra Sprint 35 (`pnpm gate`, 5,7 phút e2e): 458 unit test, build (gói chính 162,78 kB gzip, giới hạn 162,8 kB), e2e lặp 2 lần 184/184 đạt (180 trên iPhone 12 mini, 4 trên Galaxy S9+). Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0. Gói chính chỉ còn 0,02 kB trước trần (nút Quay lại thêm 0,32 kB): sprint sau muốn thêm gì vào gói chính thì phải tách bớt phần khác ra gói tải sau trước.

## Phát hành v0.9.0 (03/12/2026): Ngân sách ba việc, chạy cả trên Galaxy S9+

App: https://nekloyh.github.io/orbit/

Ngân sách hướng B (D-74): khối Trăng có số Thực có và ba núm Ví · Quỹ · Đang nợ; nền đất còn Sắp tới (xếp theo ngày, gồm hẹn trả nợ, việc xong gom một dòng), Hạn mức (vòng nhỏ) và một dòng Kế hoạch; mục nào cũng gập được. Galaxy S9+ (D-75): nút Quay lại của Android đóng lớp trên cùng, bố cục kiểm ở khổ 412 × 774.

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 458 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812; OpenAI giả lập bằng `page.route`) | 90 | Đạt |
| Giao diện (Playwright Chromium, Galaxy S9+ 412×774) | 2 | Đạt |
| Giao diện lặp 2 lần (`--repeat-each 2`) | 184/184 | Đạt |
| Gói JS chính | 162,77 kB gzip (v0.8.0: 162,56 kB; giới hạn 162,8 kB) | Đạt |

Không đổi cách gọi OpenAI nên không chạy lại smoke test API thật. Gói chính chỉ còn cách trần 0,02 kB: bản sau muốn thêm vào gói chính thì phải tách bớt ra gói tải sau trước.

### Cần thử trên iPhone (v0.9.0)

1. Mở app. Bánh răng ở góc phải Tổng quan có chấm đỏ thì chạm vào, bấm "Cập nhật" (nên sao lưu trước). Cài đặt → Phiên bản là 0.9.0. Không cần cài lại app: mọi thay đổi đến qua bản cập nhật.
2. Tab Ngân sách: số "Thực có" lớn trên khối Trăng, dưới là ba núm Ví · Quỹ · Đang nợ. Chạm từng núm: mở trang Ví, Quỹ, Vay nợ; nút quay lại về Ngân sách.
3. Sắp tới: các việc xếp theo ngày (hẹn trả nợ, hóa đơn, thu nhập). Bấm "Đã trả" hoặc "Đã nhận": việc đó vào dòng "Đã xong: …" ở cuối nhóm.
4. Chạm chữ "Sắp tới": nhóm gập lại chỉ còn "Sắp tới · còn N việc". Đóng app rồi mở lại: vẫn gập. Chạm lần nữa để mở. Hạn mức và Kế hoạch gập được y như vậy.
5. Hạn mức: mỗi danh mục một vòng nhỏ, vàng khi còn nhiều, cam khi gần hết, đỏ khi vượt; bên phải là "còn …" hoặc "vượt …".
6. Dòng "Để tiêu …" là lối vào trang Kế hoạch. "Hôm nay nên tiêu" và "Còn lại" không còn ở Ngân sách vì đã có ở Tổng quan.

### Cần thử trên Galaxy S9+ (v0.9.0)

1. Mở https://nekloyh.github.io/orbit/ bằng Chrome. Cài trước khi ghi: menu ⋮ → "Thêm vào màn hình chính" (hoặc "Cài đặt ứng dụng") → "Cài đặt". Mở Orbit từ biểu tượng trên màn hình chính.
2. Muốn có dữ liệu như trên iPhone: trên iPhone vào Cài đặt → Sao lưu và khôi phục, lưu file rồi chuyển sang máy S9+; trên S9+ bấm "Khôi phục từ file sao lưu" ở màn chào. Không thì đi màn chào như bình thường. Hai máy không tự đồng bộ: mỗi máy giữ dữ liệu riêng.
3. Cài đặt → Kiểm tra thiết bị: dòng "Khổ màn … × … điểm · tỷ lệ điểm ảnh …". Bề ngang khoảng 411–412 là đúng như đã kiểm; gửi lại số này nếu khác nhiều.
4. Nút Quay lại của Android (phím dưới màn hình hoặc vuốt lùi): mở nút +, chạm "Chi ⌄"; Quay lại đóng thẻ, Quay lại lần nữa đóng màn Ghi. Ở tab Ngân sách mở trang Ví rồi "Thêm ví": mỗi lần Quay lại đóng một lớp, tiếp theo về Tổng quan. Ở Tổng quan, Quay lại thoát app.
5. Bốn tab và màn Ghi: không có gì bị cắt hay tràn ngang, thanh tab nằm trên ba nút Android, nút Lưu của màn Ghi thấy ngay không cần cuộn.

Kiểm tra phát hành (`pnpm gate`, 5,8 phút e2e): 458 unit test, build (gói chính 162,77 kB gzip), e2e lặp 2 lần 184/184 đạt. Kiểm rò rỉ key: 0.


# Orbit v0.10 – v0.12 — Nhật ký sprint

Phạm vi theo [SPEC-v0.10](SPEC-v0.10.md): số liệu biết nói và AI, duyệt ngày 04/12/2026 trên [trang nghiên cứu](https://claude.ai/artifact/HjzZEVjk2yYbtqD24FZGDt). Quyết định từ D-76.

| Sprint | Nội dung | Trạng thái |
|---|---|---|
| 36 | `src/domain/forecast.ts`: nhịp một ngày, dự báo cuối tháng, ngày hết tiền, câu dự báo, dòng thử; 21 unit test | Xong |
| 37 | Điểm hạ cánh và cung chấm trên vòng, câu dự báo khi chạm vòng, viền ngày hết tiền trên lịch; dòng thử ở màn Ghi (D-76) | Xong |
| 38 | Nhập nhanh: ảnh và giọng nói, đổi số nói thành số viết; model nhỏ mặc định `gpt-5.4-mini` (D-77) | Xong |
| 39 | Giọng của Orbit: Dịu, Thẳng, Cà khịa cho Nhận xét AI và Hỏi Orbit (D-78) | Xong |
| 40 | Phát hiện P-01 đến P-05 ở đầu Xem lại tuần (D-79) | Xong |
| 41 | Kỷ lục K-01 đến K-03 (D-80); phát hành v0.12.0 | Xong |

Sprint 36–37: thêm dự báo làm gói chính lên 164,23 kB gzip, vượt trần B-05 (162,8 kB). Tab Giao dịch và Thống kê chuyển sang gói tải sau (vẫn dựng ngay lúc mở app, nằm trong bộ nhớ offline); gói chính còn 148,53 kB. Ba lượt cổng đầu mỗi lượt hỏng một ca khác nhau: lượt 1 ba ca Hỏi Orbit báo "Đang mất mạng" (`navigator.onLine` sai trong lúc chạy; chạy lại riêng 3 lần đều đạt); lượt 2 và 3 là hai ca dài hết giờ (v051 D-58 hạn 45 giây, v070 D-63/D-69 hạn 60 giây). Đo một lượt e2e đầy đủ: bản 0.9.0 mất 3,2 phút, ca v070 43,2 giây; mã mới 3,4 phút, ca v070 44,6 giây. Hai ca vốn đã sát hạn từ trước, không phải do thay đổi của sprint này; đã nới lên 90 giây kèm số đo.

Kiểm tra Sprint 36–37 (`pnpm gate`, 6,7 phút e2e): 479 unit test, build (gói chính 148,53 kB gzip, giới hạn 162,8 kB; Giao dịch 14,55 kB và Thống kê 2,41 kB tải sau), e2e lặp 2 lần 186/186 đạt. Không đổi lời gọi OpenAI nào; kiểm rò rỉ key: 0. Chưa phát hành: chờ thử trên máy hoặc gộp vào v0.10.0 cùng các chỉnh sau khi chủ dự án xem.

Sprint 38: đo bằng key thật trước khi viết mã (2 ảnh mẫu tự tạo, 1 câu nói tổng hợp; tổng chưa tới 10.000 token). Ảnh: ba model nhỏ đều đọc đúng tổng tiền, 1.100–1.300 token, 1,3–3,5 giây; chọn `gpt-5.4-mini`. Giọng nói: `gpt-4o-mini-transcribe` 1–2 giây, khoảng 120 token; một lần trả số bằng chữ nên thêm `src/domain/spokenAmount.ts`. Test giao diện mới giả lập micro (MediaRecorder) và OpenAI; đạt ngay lượt đầu. Ảnh chụp lượt đầu cho thấy ba nút xuống hai hàng và chữ "Tách lại" bị bẻ dòng; đã sửa thành một hàng Nói · Chụp · Ảnh.

Kiểm tra Sprint 38 (`pnpm gate`, 6,9 phút e2e): 492 unit test, build (gói chính 148,71 kB gzip; bảng Nhập nhanh 6,91 kB tải sau), e2e lặp 2 lần 188/188 đạt. Kiểm rò rỉ key: 0.

Sprint 39: đo thật ba giọng trên cùng bộ số trước khi viết test (D-78). Lượt cổng đầu: unit và build đạt, e2e hỏng ba ca, cả ba hết hạn 45 giây cùng lúc khi máy tải load average 43 (Firefox và phần mềm bảo mật của máy công ty chạy cùng). Ba ca đó ở bản 0.9.0 đã chạy 33–42 giây. Nâng hạn mặc định của e2e lên 90 giây (`playwright.config.ts`) thay vì nới từng ca; bỏ phần nới riêng của ca v051.

Kiểm tra Sprint 39: 494 unit test và build (gói chính 148,72 kB gzip) đạt trong `pnpm gate`; e2e lặp 2 lần chạy lại trên cùng bản build 190/190 đạt (7,3 phút, ca chậm nhất 55 giây). Kiểm rò rỉ key: 0.

Sprint 40: Phát hiện tính trên máy, không gọi OpenAI. Ca e2e đầu dùng mẫu P-01 bị luật không lặp 4 tuần chặn (đúng thiết kế), nên đổi dữ liệu thử sang P-04. Câu phát hiện để cỡ 15 đậm cho đúng thang chữ D-61. Cùng lượt: lời hỏi bật đọc ảnh nói rõ OpenAI có thể dùng ảnh để huấn luyện khi tài khoản đang chia sẻ dữ liệu để nhận token miễn phí; lời hỏi bật giọng nói và Cài đặt → AI nói rõ model chuyển giọng nói tính phí riêng (không nằm trong phần miễn phí, ảnh chụp hạn mức ngày 04/12/2026).

Kiểm tra Sprint 40 (`pnpm gate`, 7,0 phút e2e): 502 unit test, build (gói chính 148,71 kB gzip), e2e lặp 2 lần 192/192 đạt. Kiểm rò rỉ key: 0.

Sprint 41: Kỷ lục tính trên máy, không gọi OpenAI. Bản đầu báo "Kỷ lục mới" lại mỗi ngày khi chuỗi kéo dài thêm; sửa trước khi chạy cổng: ghi nhớ cả ngày đầu của chuỗi và tháng giữ kỷ lục, mỗi chuỗi, mỗi tháng báo một lần. Báo kỷ lục bỏ qua khi Hết vòng đang chờ hiện (checkRound trả về kết quả, không đọc trạng thái giao diện cũ).

Kiểm tra Sprint 41 (`pnpm gate`, 6,9 phút e2e): 513 unit test, build (gói chính 148,93 kB gzip; Kỷ lục 1,31 kB tải sau), e2e lặp 2 lần 194/194 đạt. Kiểm rò rỉ key: 0.

## Phát hành v0.12.0 (04/12/2026): số liệu biết nói và AI

App: https://nekloyh.github.io/orbit/

Gộp v0.10, v0.11, v0.12 thành một lần cập nhật:
- dự báo cuối tháng trên vòng Tổng quan, dòng thử ở màn Ghi (D-76);
- Nhập nhanh bằng ảnh và giọng nói (D-77);
- ba giọng cho Nhận xét AI và Hỏi Orbit (D-78);
- Phát hiện ở Xem lại tuần (D-79);
- Kỷ lục ở Thống kê (D-80).

| Bộ test | Số ca | Kết quả |
|---|---|---|
| Unit (Vitest) | 513 | Đạt |
| Giao diện (Playwright WebKit, iPhone 12 mini 375×812; OpenAI giả lập bằng `page.route`) | 95 | Đạt |
| Giao diện (Playwright Chromium, Galaxy S9+ 412×774) | 2 | Đạt |
| Giao diện lặp 2 lần (`--repeat-each 2`) | 194/194 | Đạt |
| Gói JS chính | 148,93 kB gzip (v0.9.0: 162,77 kB; giới hạn 162,8 kB) | Đạt |

Đã gọi OpenAI thật khi làm Sprint 38–39 (đọc ảnh, chuyển giọng nói, ba giọng). Model nhỏ, lớn mặc định nằm trong phần token miễn phí; model chuyển giọng nói tính phí riêng.

### Cần thử trên iPhone (v0.12.0)

1. Cập nhật như mọi lần: chấm đỏ ở bánh răng → "Cập nhật" (nên sao lưu trước). Cài đặt → Phiên bản là 0.12.0. Không cài lại app.
2. Tổng quan: chạm vòng. Có từ 5 ngày ghi trong 2 tuần gần nhất thì hiện cung chấm và vòng tròn rỗng chỗ cuối tháng sẽ dừng, kèm câu "Với nhịp này, cuối tháng …". Chạm lần nữa về câu "Hôm nay còn tiêu được".
3. Màn Ghi: gõ số tiền khoản chi hôm nay, dưới các núm hiện câu "Lưu xong, hôm nay còn …" trước khi bấm lưu.
4. Màn Ghi → "Nhập nhanh" → Nói: lần đầu bật quyền, nói "sáng ăn phở bốn mươi lăm nghìn, đi grab sáu chục", bấm dừng: hai dòng tách đúng số. Đóng hẳn app, mở lại, thử Nói lần nữa (chỗ dễ lỗi micro của app đã cài trên iPhone).
5. "Nhập nhanh" → Chụp: chụp một hóa đơn thật; số tiền tổng, ngày, danh mục điền sẵn để sửa trước khi lưu.
6. Cài đặt → AI → Giọng nhận xét: đổi sang Cà khịa, mở Hỏi Orbit hỏi một câu.
7. Ngân sách → thẻ Xem lại tuần: đầu trang có khối "Phát hiện" (nếu tuần đó có mẫu đạt ngưỡng).
8. Thống kê → cuối trang: mục "Kỷ lục" gập sẵn, chạm để mở. Mở app vào ngày sau khi chuỗi dài hơn kỷ lục cũ thì có thông báo "Kỷ lục mới" một lần.

### Cần thử trên Galaxy S9+ (v0.12.0)

1. Cập nhật như trên iPhone. Mục 4 (Nói) và 8 (Kỷ lục) thử lại trên Chrome; nút Quay lại đóng bảng Nhập nhanh.

Kiểm tra phát hành (`pnpm gate`, 7,0 phút e2e): 513 unit test, build (gói chính 148,93 kB gzip), e2e lặp 2 lần 194/194 đạt. Kiểm rò rỉ key: 0.


# Orbit v0.13 — Nhập nhanh trên màn Ghi

Thiết kế duyệt ngày 04/12/2026 trên [trang nghiên cứu lần 3](https://claude.ai/artifact/A9KysaZYHh1DicXr6z6s9X), kèm một chỉnh: đang nghe chỉ là một vòng tròn, không đếm giây. Quyết định D-81.

| Sprint | Nội dung | Trạng thái |
|---|---|---|
| 42 | Sửa 4 lỗi bộ tách câu trên máy; 30 câu có đáp án thành test; khoản chưa chắc, tổng, nhóm theo ngày (`src/domain/quick.ts`) | Xong |
| 43 | Màn Ghi: Nói và Ảnh ở chỗ nút Lưu, vòng tròn lúc nghe, Gõ câu; một khoản điền vào màn Ghi; trang Kiểm tra N khoản, sửa khoản bằng màn Ghi; tối đa 5 ảnh; bỏ bảng Nhập nhanh | Xong |
| 44 | Soát trên iPhone 12 mini và Galaxy S9+ (ảnh chụp từng màn), nút Quay lại Android; phát hành v0.13.0 khi được duyệt | Xong |

Sprint 42: cả 30 câu đạt ngay sau khi sửa (37 unit test mới). Hai khoản viết liền chỉ cắt khi cả hai số có đơn vị và giữa hai số có chữ, nên "xem phim 2 vé 180 nghìn" vẫn là một khoản. "N hôm trước" chỉ nhận tới 31 ngày.

Kiểm tra Sprint 42 (`pnpm gate`, 10,8 phút e2e): 550 unit test và build (gói chính 148,93 kB gzip) đạt; e2e 189/194, 5 ca hết giờ khi máy tải load average 42 (layout đi qua mọi màn, D-41, D-63 thông báo, Hết vòng). Chạy lại riêng 5 ca đó trên cùng bản build, lặp 2 lần: 8/8 đạt. Sprint này không đổi giao diện, chỉ đổi bộ tách câu.

Sprint 43: bảng Nhập nhanh (`SentenceSheet.tsx`) bỏ hẳn. Phần đọc câu, giọng nói, ảnh nằm ở `src/features/add/quickRead.ts`; trang Kiểm tra (`ReviewPage.tsx`) và Gõ câu (`TypePage.tsx`) là gói tải sau, tải sẵn lúc app rảnh như phần AI cũ. Màn Ghi mang phần ghi âm (nút Nói phải bắt đầu ghi ngay trong lần chạm) và chế độ sửa một khoản của trang Kiểm tra. Dòng vuốt của tab Giao dịch tách ra `src/ui/SwipeRow.tsx` để trang Kiểm tra vuốt xóa giống hệt. Bản nháp trên máy có từ hai khoản thì mở trang Kiểm tra ngay (mờ, chưa lưu được); một khoản thì nằm trên khối Trăng cho tới khi AI trả lời, để câu một khoản không nhảy qua lại hai màn. "Nghe được: …" chỉ hiện cho câu nói. Ảnh chụp lượt đầu: viền cam không hiện vì lớp nổi `knob` có bóng đổ riêng đè mất `ring`, đổi sang `outline`.

Lượt cổng đầu của Sprint 43 hỏng 6 ca ở `e2e/ai-features.spec.ts` (A-03, A-05, A-06): file này mở bảng cũ bằng tên nút "Nhập nhanh" nên lần dò các ca dùng bảng cũ đã sót. Viết lại theo luồng mới. Cùng lúc: câu một khoản chỉ tách được trên máy (vay nợ, AI lỗi, hết token) vẫn điền vào màn Ghi, lý do hiện dưới các núm; câu báo lỗi gọn lại thành "… đã dùng cách trên máy. Kiểm lại từng khoản."

Kiểm tra Sprint 43 (`pnpm gate`, 6,5 phút e2e): 550 unit test, build (gói chính 153,33 kB gzip, giới hạn 162,8 kB; Kiểm tra 3,45 kB, phần đọc 3,26 kB, Gõ câu 1,07 kB tải sau), e2e lặp 2 lần 198/198 đạt. Kiểm rò rỉ key: 0.

Sprint 44: ca e2e Galaxy S9+ mới cho Nhập nhanh: Nói, Ảnh nằm trong khung nhìn khổ 412; Quay lại lúc đang nghe thì hủy nghe, màn Ghi vẫn mở; sửa khoản → Kiểm tra → màn Ghi → đóng, mỗi lần Quay lại một lớp, lịch sử về 0. Đạt ngay lượt đầu. Ảnh chụp hai khổ máy: không tràn ngang, viền cam hiện đúng.

## Phát hành v0.13.0 (04/12/2026): Nhập nhanh trên màn Ghi

App: https://nekloyh.github.io/orbit/

### Cần thử trên iPhone (v0.13.0)

1. Cập nhật như mọi lần: chấm đỏ ở bánh răng → "Cập nhật" (nên sao lưu trước). Cài đặt → Phiên bản là 0.13.0. Không cài lại app.
2. Bấm +: lúc chưa gõ số, chỗ nút Lưu là nút Nói, núm máy ảnh bên trái, "Gõ câu" ở góc trên. Gõ một chữ số: về "Lưu khoản chi".
3. Nói "cà phê ba mươi lăm nghìn", bấm Xong: số, danh mục, ghi chú điền sẵn ngay trên màn Ghi, có nhãn "AI điền" và "Nghe được: …". Bấm Lưu.
4. Nói "sáng ăn phở bốn mươi lăm nghìn, hôm qua đi grab sáu chục": mở trang Kiểm tra 2 khoản, chia Hôm nay, Hôm qua. Chạm núm đổi danh mục; chạm dòng sửa bằng màn Ghi (‹ để quay lại); vuốt trái để xóa. Lưu, có Hoàn tác.
5. Đang nghe chỉ có vòng tròn, không đếm giây. ✕ hủy. Đóng hẳn app, mở lại, thử Nói lần nữa (chỗ dễ lỗi micro của app đã cài).
6. Núm máy ảnh: chụp một hóa đơn thật → điền vào màn Ghi. Chọn 2–3 ảnh trong Thư viện một lượt → trang Kiểm tra, mỗi ảnh một khoản.
7. "Gõ câu": gõ "phở 45, grab 60" → trang Kiểm tra.

### Cần thử trên Galaxy S9+ (v0.13.0)

1. Cập nhật như trên iPhone. Thử mục 3–4; nút Quay lại: trang Kiểm tra → màn Ghi → đóng, từng lớp một.

Kiểm tra phát hành (`pnpm gate`, 13,2 phút e2e): 550 unit test, build (gói chính 153,35 kB gzip, giới hạn 162,8 kB) đạt; e2e 190/200, hỏng 10 lượt của 6 ca chạy lâu (layout đi qua mọi màn, D-41, D-63 hai ca, Hết vòng, D-70), cùng nhóm đã hỏng vì hết giờ ở cổng Sprint 42. Mã app từ Sprint 43 (198/198 đạt) tới đây chỉ đổi số phiên bản. Chạy lại riêng 6 ca với 8 luồng vẫn hỏng (ca D-63 mất 23,8 giây); chạy một ca với 1 luồng đạt trong 3,6 giây; chạy 6 ca lặp 2 lần với 2 luồng: 12/12 đạt. Kết luận: tranh tài nguyên khi 8 trình duyệt WebKit chạy cùng lúc trên máy công ty, không phải lỗi mã. Kiểm rò rỉ key: 0.

