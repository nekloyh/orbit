# Orbit v0.1 — Spec tính năng (đã duyệt 30/11/2026)

App quản lý tài chính cá nhân, một người dùng, chạy dạng PWA trên iPhone.
Kế hoạch triển khai: xem [PLAN.md](PLAN.md).

## 1. Mục tiêu và nguyên tắc

1. Ghi một khoản chi trong ≤ 3 lần chạm, ≤ 5 giây.
2. Không bao giờ mất dữ liệu.
3. Giúp chi tiêu thông minh hơn qua gợi ý và cảnh báo.

Nguyên tắc:
- Mặc định thông minh: trường không bắt buộc luôn có giá trị mặc định.
- Nhập tay nhưng cực nhanh; không liên kết ngân hàng.
- Không hiện con số "còn lại" chính xác; hiện nhịp chi và khoảng giá trị.
- Cảnh báo ngay sau giao dịch, một thông điệp mỗi lần, giọng trung tính, giải thích được, tắt được.
- Offline-first, không tài khoản, dữ liệu chỉ nằm trên máy.

## 2. Ràng buộc nền tảng (PWA trên iOS)

- Cần iOS 16.4 trở lên; cài bằng Safari, "Thêm vào Màn hình chính".
- App đã cài và tab Safari dùng hai kho dữ liệu tách biệt.
- Dữ liệu gắn với địa chỉ (origin) của app: đổi địa chỉ là mất dữ liệu, trừ khi sao lưu rồi khôi phục.
- Không chạy nền, không push (chưa có backend): mọi tác vụ định kỳ chạy khi app được mở hoặc quay lại tiền cảnh.
- iOS không tự bật bàn phím hệ thống khi mở app: bàn phím số phải là bàn phím vẽ trong app.
- Không đọc được SMS/thông báo ngân hàng; không có widget, Siri, Web Share Target.

## 3. Tính năng

Đợt: **0.1.0** (ghi được, có kế hoạch, không mất dữ liệu) · **0.1.1** (nhập nhanh hơn, cảnh báo cốt lõi) · **0.1.2** (định kỳ, hạn mức, vay nợ, quỹ, tổng kết).

### 3.1 Trụ 1 — Quản lý tiền

| ID | Tính năng | Tiêu chí chấp nhận | Đợt |
|---|---|---|---|
| F-02 | Ghi giao dịch | Lưu được khi chỉ có số tiền và danh mục; ngày mặc định hôm nay; ghi chú tùy chọn | 0.1.0 |
| F-07 | Loại giao dịch | 0.1.0: Chi (mặc định), Thu, Hoàn tiền. 0.1.2: thêm Cho vay, Đi vay, Trả nợ, Thu nợ, Góp quỹ | 0.1.0 |
| F-08 | Chọn ngày nhanh | Hôm nay / Hôm qua / Chọn ngày; ghi bù hôm qua bằng 1 chạm | 0.1.0 |
| F-10 | Danh sách giao dịch | Nhóm theo ngày, có tổng mỗi ngày; cuộn mượt với ≥ 1.000 giao dịch | 0.1.0 |
| F-11 | Sửa / xóa | Sửa mọi trường; xóa có hoàn tác | 0.1.0 |
| F-12 | Lọc theo tháng | Chuyển tháng bằng vuốt hoặc nút | 0.1.0 |
| N-01 | Tìm kiếm | Tìm theo ghi chú; lọc theo danh mục | 0.1.1 |
| N-02 | Quản lý danh mục | Thêm, sửa tên/icon, ẩn (`archived`), không xóa thật | 0.1.1 |
| F-20 | Kế hoạch tháng 1 phút | Thu nhập dự kiến, khoản cố định (tên, số tiền, ngày đến hạn), mục tiêu tiết kiệm; xong trong ≤ 60 giây; tháng sau copy tháng trước | 0.1.0 |
| F-21 | Tiền linh hoạt | Tính theo công thức mục 5; tự tính lại khi kế hoạch đổi | 0.1.0 |
| F-22 | Hạn mức ngày dạng khoảng | Tính theo công thức mục 5; ví dụ 180k–200k | 0.1.0 |
| F-23 | Nhịp chi | "Đã chi 45% tiền linh hoạt · Tháng đã qua 30%", có thanh so sánh | 0.1.0 |
| F-24 | Tổng thu, tổng chi tháng | Không tính vay nợ, góp quỹ; hoàn tiền trừ vào chi của danh mục | 0.1.0 |
| F-25 | Chỉnh kế hoạch giữa tháng | Sửa bất kỳ lúc nào, hạn mức tự tính lại | 0.1.0 |
| F-50 | Hóa đơn sắp tới | Danh sách khoản cố định chưa trả, có ngày đến hạn; "Đã trả" tạo giao dịch chi gắn `fixedItemId`, cho sửa số tiền thực trả | 0.1.1 |
| F-60 | Giao dịch định kỳ | Ngày/tuần/tháng/năm; khi mở app hỏi xác nhận từng khoản đến hạn | 0.1.2 |
| F-62 | Hạn mức danh mục | Đặt trong kế hoạch tháng | 0.1.2 |
| F-64 | Cho vay / đi vay | Người, số tiền, ngày hẹn trả, trả từng phần; danh sách khoản đang mở; tổng đang cho vay / đang nợ | 0.1.2 |
| F-65 | Quỹ mục tiêu | Tên, số mục tiêu, hạn; thanh tiến độ; mẫu có sẵn: Quỹ Tết, Quỹ khẩn cấp | 0.1.2 |
| N-03 | Chi từ quỹ | Khoản chi gắn `goalId`: trừ vào quỹ, không trừ tiền linh hoạt, không tính vào trung vị cảnh báo | 0.1.2 |
| F-66 | Tổng kết tháng | Tổng thu/chi, so với kế hoạch, top 3 danh mục, so với tháng trước, tiền dư | 0.1.2 |
| F-30 | Lưu offline | Tắt mạng vẫn ghi, xem, sửa được; gọi `navigator.storage.persist()` | 0.1.0 |
| F-31 | Xuất sao lưu | JSON có `version`, đủ mọi bảng; kèm CSV giao dịch | 0.1.0 |
| F-32 | Nhập sao lưu | Xuất → xóa dữ liệu → nhập lại → khớp 100%; nhập được file của phiên bản cũ | 0.1.0 |
| F-33 | Nhắc sao lưu | Thẻ nhắc khi ≥ 7 ngày chưa xuất file | 0.1.0 |
| F-34 | Vỏ PWA | Manifest, icon, toàn màn hình, chạy offline | 0.1.0 |
| N-04 | Sao lưu 1 chạm | Gửi file qua share sheet vào iCloud Drive/Tệp; nếu máy không hỗ trợ thì tải file | 0.1.0 |
| N-05 | Chặn nhập khi chưa cài | Mở bằng tab Safari chỉ hiện hướng dẫn "Thêm vào Màn hình chính" | 0.1.0 |

### 3.2 Trụ 2 — Tối ưu trải nghiệm

| ID | Tính năng | Tiêu chí chấp nhận | Đợt |
|---|---|---|---|
| F-01 | Ghi nhanh từ mọi tab | Nút + Vàng ở giữa thanh điều hướng mở màn Thêm giao dịch, bàn phím số hiện sẵn (sửa 01/12/2026 theo Master Design; trước đó mở app là màn nhập) | 0.1.2 |
| F-03 | Nhập số kiểu Việt | Theo quy tắc mục 5; bàn phím 1–9, 000, 0, ⌫ (sửa 01/12/2026 theo Master Design, bỏ `k`, `tr`, dấu phẩy) | 0.1.0 |
| F-04 | Xem trước số tiền | Luôn thấy số đầy đủ có dấu chấm trước khi lưu | 0.1.0 |
| F-05 | Lưới danh mục | 8–10 icon, phần còn lại trong "Khác"; chạm là lưu | 0.1.0 |
| F-06 | Hoàn tác 5 giây | Thanh "Đã lưu · Hoàn tác" hiện 5 giây | 0.1.0 |
| N-06 | Điều hướng 4 tab | Tổng quan (mặc định), Giao dịch, Thống kê, Ngân sách và nút + ở giữa; hạn mức hôm nay và tối đa 1 thông điệp nằm ở Ngân sách (sửa 01/12/2026 theo Master Design) | 0.1.0 |
| N-07 | Onboarding 3 bước | Cài vào màn hình chính → kế hoạch 1 phút → ghi khoản đầu tiên | 0.1.0 |
| N-11 | Giao diện | Dùng tốt ở rộng 375px; sáng và tối theo hệ thống; tôn trọng vùng an toàn (tai thỏ, thanh home) | 0.1.0 |
| F-40 | Danh mục theo tần suất | Chip sắp theo số lần dùng trong 30 ngày gần nhất, tính một lần khi mở màn Thêm giao dịch; danh mục đầu được chọn sẵn | 0.1.2 |
| F-41 | Quick Add | Nút cho khoản lặp ("Cà phê 30k"); chạm 1 lần là lưu; sửa, xóa, sắp xếp được | 0.1.1 |
| F-42 | Nhân bản giao dịch | Vuốt trong tab Giao dịch để tạo bản sao với ngày hôm nay | 0.1.1 |
| F-43 | Gợi ý khi gõ ghi chú | "phở" → Ăn uống, 40k; lấy từ lịch sử; chọn bằng 1 chạm. Đã gõ số tiền thì hiện hàng "Lưu … vào" với danh mục đoán sẵn, lưu được khi bàn phím iOS còn mở | 0.1.1 |
| F-44 | Luôn về Chi | Màn Thêm giao dịch luôn mở ở Chi tiêu | 0.1.2 |
| N-08 | "Hôm nay không tiêu gì" | 1 chạm; đánh dấu ngày là đã ghi | 0.1.1 |
| N-09 | Chế độ ghi bù | Ngày đã chọn được giữ cho các khoản tiếp theo đến khi đổi lại | 0.1.1 |
| N-10 | Nhắc ghi bằng Lịch | Tải file `.ics` lặp 21:00 hằng ngày để thêm vào Lịch của iPhone | 0.1.1 |
| F-61 | Phát hiện khoản định kỳ | Cùng số tiền và ghi chú, cách ~30 ngày, xuất hiện 2 lần → đề xuất | 0.1.2 |
| F-63 | Nhập 1 dòng | `trà sữa 45` → số là tiền, từ khóa là danh mục; hiện kết quả để xác nhận | 0.1.2 |

### 3.3 Trụ 3 — Gợi ý và cảnh báo

**E-01 Bộ máy insight (0.1.1).** Quy tắc chung:
1. Tối đa 1 thông điệp sau mỗi giao dịch, hiện dưới thanh "Đã lưu · Hoàn tác".
2. Tối đa 1 thông điệp ở mục Lưu ý (Ngân sách) mỗi lần mở app.
3. Không lặp cùng một quy tắc trong 24 giờ.
4. Mỗi thông điệp có "Vì sao?" ghi rõ con số so sánh.
5. Tắt được từng loại.
6. 3 tuần đầu (chưa đủ lịch sử): so với kế hoạch tháng thay vì trung bình.
7. Ưu tiên khi trùng: lỗi nhập (W-03) > vượt ngân sách (W-02, W-05) > nhịp chi (W-01) > gợi ý (S-xx).
8. Giọng trung tính: "Ăn uống tuần này cao hơn thường lệ", không trách móc.

| ID | Tên | Điều kiện | Ví dụ thông điệp | Lúc chạy | Đợt |
|---|---|---|---|---|---|
| W-08 | Chưa sao lưu | ≥ 7 ngày chưa xuất file | "Đã 7 ngày chưa sao lưu dữ liệu" | Mở app | 0.1.0 |
| W-01 | Nhịp chi nhanh | % tiền linh hoạt đã chi > % ngày đã qua + 15 điểm | "Tháng mới qua 30% nhưng đã chi 50% tiền linh hoạt" | Sau giao dịch | 0.1.1 |
| W-03 | Khoản lớn bất thường | Số tiền > 3 × trung vị danh mục (cần ≥ 5 giao dịch) | "350.000đ cao gấp 8 lần mức thường cho Cà phê. Đúng chưa?" | Sau giao dịch | 0.1.1 |
| W-04 | Hóa đơn sắp đến hạn | Còn ≤ 3 ngày, chưa trả | "Tiền điện khoảng 600k đến hạn thứ Sáu" | Mở app | 0.1.1 |
| W-05 | Vượt hạn mức hôm nay | Chi linh hoạt hôm nay > cận trên hạn mức ngày | "Hôm nay vượt 120k, các ngày còn lại khoảng 160k–180k/ngày" | Sau giao dịch | 0.1.1 |
| W-07 | Thiếu dữ liệu | 2 ngày liền không có giao dịch và không đánh dấu N-08 | "2 ngày chưa ghi gì, ghi bù nhanh?" | Mở app | 0.1.1 |
| S-08 | Đề xuất Quick Add | Cặp (ghi chú, số tiền) lặp ≥ 3 lần/tuần | "Thêm 'Gửi xe 5k' vào nút ghi nhanh?" | Sau giao dịch | 0.1.1 |
| N-13 | Xem lại tuần | Chủ nhật (hoặc lần mở đầu tiên sau đó) | Tổng chi, so tuần trước, danh mục tăng mạnh nhất, số ngày đã ghi/7 | Mở app | 0.1.1 |
| W-02 | Sắp vượt hạn mức danh mục | Đạt 80% và 100% | "Ăn uống đã dùng 82% kế hoạch tháng" | Sau giao dịch | 0.1.2 |
| N-12 | Chuyển hạn mức | Danh mục vượt 100% và có danh mục khác còn dư | "Ăn uống vượt 150k. Lấy từ Giải trí (còn 400k)?" | Sau giao dịch | 0.1.2 |
| W-06 | Khoản vay quá hạn | Quá ngày hẹn trả | "Minh hẹn trả 500k từ 3 ngày trước" | Mở app | 0.1.2 |
| W-09 | Thu thấp hơn dự kiến | Đến ngày 25, tổng thu < 80% dự kiến | "Thu tháng này đang thấp hơn kế hoạch 20%" | Mở app | 0.1.2 |
| S-01 | Khoản nhỏ tích lũy | Một ghi chú/danh mục nhỏ lặp ≥ 8 lần/tháng | "Cà phê 22 lần = 660k/tháng, khoảng 7,9 triệu/năm" | Mở app | 0.1.2 |
| S-02 | Đề xuất tạo định kỳ | Theo F-61 | "Netflix 260k có vẻ là khoản hằng tháng, tạo định kỳ?" | Sau giao dịch | 0.1.2 |
| S-03 | Trả cho mình trước | Vừa ghi khoản thu ≥ 50% thu nhập dự kiến | "Vừa nhận 15 triệu. Chuyển 10% (1,5tr) vào quỹ khẩn cấp?" | Sau giao dịch | 0.1.2 |
| S-04 | Tiền dư cuối tháng | Ngày cuối tháng còn tiền linh hoạt và có quỹ | "Tháng này dư 1,2 triệu. Chuyển vào quỹ Tết?" | Mở app | 0.1.2 |
| S-05 | So với tháng trước | Ngày đầu tháng mới | "Tháng 12 chi Đi lại ít hơn 18% so với tháng 11" | Mở app | 0.1.2 |
| S-07 | Quỹ khẩn cấp | Quỹ khẩn cấp < 3 tháng chi cố định | "Quỹ khẩn cấp đủ dùng 1,2 tháng, mục tiêu là 3–6 tháng" | Mở app | 0.1.2 |
| S-09 | Dời tiền dư sang tháng sau | Cuối tháng còn dư và không có quỹ | "Số dư 800k sẽ được cộng vào tháng 1" | Mở app | 0.1.2 |

## 4. Danh mục mặc định

- Chi: Ăn uống, Cà phê/Đồ uống, Đi lại, Mua sắm, Hóa đơn & Nhà ở, Sức khỏe, Giải trí, Học tập, Hiếu hỉ/Quà, Khác
- Thu: Lương, Thưởng, Thu nhập phụ, Được cho/tặng, Khác

## 5. Công thức và quy tắc tính

**Nhập số (F-03).** Giá trị gõ < 10.000 thì nhân 1.000 (`35` → 35.000 ₫, `1500` → 1.500.000 ₫). Giá trị ≥ 10.000 hiểu là đồng (`35000` → 35.000 ₫). Bấm phím `000` thì gõ đúng số đồng (`65` + `000` → 65.000 ₫, `15` + `000` + `000` → 15.000.000 ₫). Số tiền lưu là số nguyên đồng.

**Tiền linh hoạt (F-21).**

```
linhHoatThang  = thuNhapDuKien + tienDuThangTruoc − tổng(khoanCoDinh.soTien) − mucTieuTietKiem
linhHoatDaChi  = tổng(chi không gắn fixedItemId, không gắn goalId)
               − tổng(hoàn tiền của các khoản đó)
               + tổng(thucTra − keHoach) của các khoản cố định đã trả
               + max(0, tổng(góp quỹ trong tháng) − mucTieuTietKiem)
linhHoatConLai = linhHoatThang − linhHoatDaChi
```

Vì toàn bộ khoản cố định đã bị trừ từ đầu tháng, hóa đơn chưa trả không bao giờ làm tiền linh hoạt trông nhiều hơn thực tế.

**Hạn mức ngày (F-22).**

```
soNgayConLai = số ngày còn lại của tháng, tính cả hôm nay
canTren = làm tròn xuống 10k((linhHoatConLai + chiLinhHoatHomNay) ÷ soNgayConLai)
canDuoi = làm tròn xuống 10k(canTren × 0,9)
```

Hạn mức của hôm nay cố định theo số dư đầu ngày. Khi `linhHoatConLai` ≤ 0: hiện "Đã vượt kế hoạch tháng" thay cho khoảng.

**Nhịp chi (F-23).** `%chi = linhHoatDaChi ÷ linhHoatThang`; `%thoiGian = ngày hiện tại ÷ số ngày của tháng`.

**Tổng thu/chi (F-24).** Thu = tổng `income`. Chi = tổng `expense` − tổng `refund`. Không tính `lend`, `borrow`, `repay`, `collect`, `save`.

**Quỹ (F-65).** Số dư quỹ = tổng `save` gắn quỹ − tổng `expense` gắn quỹ.

**Trung vị cho cảnh báo.** Tính trên 90 ngày gần nhất của danh mục, bỏ các khoản gắn `goalId`.

**Ngày.** Chuỗi `YYYY-MM-DD` theo giờ máy. "Mở app" gồm cả lúc app quay lại tiền cảnh và lúc sang ngày mới khi app đang mở.

## 6. Mô hình dữ liệu

```ts
Transaction {
  id: string
  kind: "expense" | "income" | "refund" | "save" | "lend" | "borrow" | "repay" | "collect"
  amount: number            // số nguyên đồng
  categoryId: string | null // null với save/lend/borrow/repay/collect
  walletId: string          // luôn "cash" trong v0.1, chưa có giao diện
  fixedItemId?: string      // khoản chi trả cho một khoản cố định
  goalId?: string           // save: góp vào quỹ; expense: chi từ quỹ
  debtId?: string
  recurringId?: string
  note: string
  date: string              // YYYY-MM-DD
  createdAt: number
  updatedAt: number
}

Category { id, name, icon, type: "expense" | "income", order, archived }

MonthPlan {
  month: string             // YYYY-MM
  expectedIncome: number
  fixedItems: { id, name, amount, dueDay, categoryId }[]   // đã trả = có giao dịch gắn fixedItemId trong tháng
  savingTarget: number
  categoryLimits: Record<categoryId, number>
  carryOver: number         // tiền dư dời từ tháng trước (S-09)
}

DayMark   { date: string, noSpend: true }
QuickAdd  { id, label, amount, categoryId, note, order }
Recurring { id, template: Partial<Transaction>, rule: "daily" | "weekly" | "monthly" | "yearly", dayOfMonth?, nextDate, active }
Debt      { id, person, direction: "lent" | "borrowed", dueDate?, note }   // gốc = tổng lend/borrow, đã trả = tổng repay/collect
Goal      { id, name, target, deadline?, template?: "tet" | "emergency", archived, createdAt }   // số dư tính từ giao dịch
InsightLog { id, ruleId, subject, txId?, shownAt, dismissed }   // subject: đối tượng của thông điệp (ngày, tháng, giao dịch, danh mục…)
Settings  { installedAt, lastBackupAt?, mutedRules: string[], onboardingDone, lastKind, schemaVersion, persisted?, diagMarker? }
BackupFile { app: "orbit", version: number, exportedAt: number, data: { ...mọi bảng } }
```

Số lần dùng danh mục (F-40) tính từ giao dịch 30 ngày gần nhất, không lưu thành trường riêng.

## 7. Ngoài phạm vi v0.1

Nhiều ví và chuyển ví; nhãn Cần/Muốn; nhãn sự kiện; chuỗi ngày; biểu đồ xu hướng; giọng nói; OCR; AI; push; đồng bộ, đăng nhập; phím tắt Shortcuts; khóa app; widget, Siri, đọc thông báo ngân hàng (cần app native).

## 8. Tiêu chí kiểm tra tổng thể

| Hạng mục | Tiêu chí |
|---|---|
| Tốc độ nhập | Chạm icon → lưu xong một khoản chi: ≤ 3 lần chạm, ≤ 5 giây |
| Offline | Bật chế độ máy bay vẫn ghi, xem, sửa được |
| Toàn vẹn dữ liệu | Xuất → xóa → nhập lại → khớp 100% |
| Tính đúng | Tổng thu/chi không tính vay nợ và góp quỹ |
| Cảnh báo | ≤ 1 thông điệp sau mỗi giao dịch; không lặp trong 24 giờ |
| Hiệu năng | Tab Giao dịch mượt với ≥ 1.000 giao dịch |
| Hiển thị | iPhone 12 mini, iOS 27, app đã cài (375×812, có tai thỏ và thanh Home), sáng và tối |

## 9. Làm rõ khi triển khai (cập nhật 01/12/2026)

Các điểm dưới đây được chốt trong lúc làm, đã phản ánh vào mục 5, 6 ở trên và vào test.

| # | Điểm | Chốt |
|---|---|---|
| 1 | Tiền dư tháng trước (S-09) | Cộng vào `linhHoatThang`. Lập kế hoạch tháng mới thì tự điền tiền dư của tháng trước, sửa được. |
| 2 | Trạng thái đã trả của khoản cố định, số gốc khoản vay | Tính từ giao dịch, không lưu trường riêng, nên hoàn tác hay xóa giao dịch không làm lệch số. |
| 3 | E-01 quy tắc 3 "không lặp" | Chặn lặp theo cặp (quy tắc, đối tượng) với thời gian chờ riêng từng quy tắc. Ví dụ W-05 một lần mỗi ngày, W-03 một lần mỗi giao dịch, S-01 30 ngày. Bảng đầy đủ ở `src/domain/insights/engine.ts`. |
| 4 | "Vì sao?" và chỗ hiện thông điệp | Thông điệp sau giao dịch hiện trong thanh báo "Đã lưu" và nằm lại ở mục Lưu ý của Ngân sách (tab có chấm đỏ). "Vì sao?" mở bảng trượt có nút tắt loại thông báo. |
| 5 | Khi đã vượt hạn mức hôm nay | Dải nhịp chi và thẻ "Hôm nay có thể chi" ghi "vượt X" (màu cảnh báo) cạnh hạn mức. |
| 6 | F-44 loại giao dịch | Thanh Chi tiêu/Thu nhập; góp quỹ, cho vay, trả nợ (bên Chi) và hoàn tiền, đi vay, thu nợ (bên Thu) là chip có mũi tên. Không nhớ loại lần trước vì 95% khoản là Chi. |
| 7 | S-04 số tiền đề xuất | Tiền linh hoạt còn lại + phần mục tiêu tiết kiệm tháng chưa góp. |
| 8 | Khôi phục sao lưu | Thay toàn bộ dữ liệu trong một giao dịch IndexedDB; file lỗi hoặc không phải của Orbit bị từ chối, dữ liệu hiện tại giữ nguyên. |
| 10 | Cử chỉ iOS | Kéo tay nắm/tiêu đề bảng trượt xuống để đóng; vuốt từ mép trái trang con để quay lại. |
| 11 | Xác nhận xóa toàn bộ dữ liệu | Gõ DELETE (không phân biệt hoa thường). Không dùng "XÓA" vì bàn phím tiếng Việt iOS bỏ dấu kiểu "XOÁ" nên không khớp. |
| 9 | Ngoài phạm vi v0.1 | Dời phần chi vượt sang tháng sau; xem trước ảnh hưởng tới hạn mức ngay khi đang gõ số; số dư theo từng ví. |
| 12 | F-03 phím 000 | Bàn phím theo thiết kế (1–9, 000, 0, ⌫). Số dưới 10.000 vẫn nhân 1.000 (35 → 35.000 ₫); bấm 000 thì gõ đúng số đồng (65 + 000 = 65.000 ₫). Giữ ⌫ để xóa hết. |
| 13 | Giao diện | Theo Master Design: chỉ giao diện sáng; ô nhập chữ 16px (iOS phóng to trang khi ô dưới 16px); emoji danh mục không hiện; ký hiệu tiền "₫". |

