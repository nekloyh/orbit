# Orbit v0.14 – v0.20 — Lên store, AI hai tầng, model trên máy

Ngày 05/12/2026. Trang nghiên cứu đã duyệt: [Nghiên cứu Orbit v0.14](https://claude.ai/artifact/CaZ7uq3vUMy11P3KU72Anx). Quyết định từ D-82 đến D-90. Sổ model: [MODELS.md](MODELS.md).

Gốc: chủ dự án đánh giá phần sườn đã dùng được và hỏi có nên làm startup. Kết luận là không gọi vốn; Orbit thành dự án miễn phí trên store để lấy kinh nghiệm và làm hồ sơ. Sau đó chủ dự án đặt ba yêu cầu: chạy được trên máy người dùng, nâng kiến trúc, và có model nhỏ tự build. Một đợt nghiên cứu mười nhóm (bốn nhóm đọc tài liệu, hai nhóm phản biện, bốn nhóm đo đạc) cho ra tài liệu này.

Kết quả thô, script và bộ thử nằm ngoài repo, ở `~/Projects/orbit-research/` (`perf`, `tagger`, `clf`, `asr`).

## 1. Mục đích và phạm vi (D-82, D-83)

- Dự án miễn phí, không gọi vốn. Phần AI, ML và backend nhắm vào công việc mới; mobile và frontend làm đẹp cho freelance và startup.
- Đích: Google Play trước, App Store sau.
- Sàn thiết bị: tầm trung trở lên. Máy thử: Galaxy S9+ và iPhone 12 mini.
- Không có máy chủ của dự án, không có dịch vụ trả phí. Ngoại lệ duy nhất: máy chủ thử nghiệm của chủ dự án cho Sức khỏe (D-135, mục 7.1), tắt mặc định.

## 2. Hiệu năng (D-84)

Đo trên máy phát triển, Chromium, bản build thật, khung hình Galaxy S9+, CPU giảm tốc 6 lần:

| Số giao dịch | Bấm Lưu đến khi hiện thông báo | Khởi động đến khi yên |
|---|---|---|
| 0 | 63 ms | không đáng kể |
| 2.000 | 284 ms | không đáng kể |
| 20.000 | 1.989 ms | khoảng 3,4 s |

- Nguyên nhân: đọc toàn bảng `transactions` 3 lần lúc khởi động (`loadInsightContext`, `checkNewRecord`, và truy vấn chung của Giao dịch, Ngân sách, Thống kê) và 2 lần sau mỗi lần lưu.
- `useRecorder` ghi xong còn chờ `loadInsightContext` rồi mới hiện thông báo.
- Bốn tab tài chính đều được dựng lúc khởi động. Tab Giao dịch nạp toàn bộ giao dịch vào bộ nhớ dù danh sách đã ảo hóa.
- Gợi ý ghi chú và tìm kiếm quét toàn bộ lịch sử ở mỗi phím.
- Các số tổng của tháng mất 0,003–0,07 ms: không cần tối ưu.
- Bundle khởi đầu 153 KB gzip; eruda ở chunk riêng.

Không làm vì số đo không ủng hộ: SQLite hay vỏ native vì tốc độ, Web Worker, thêm chỉ mục, Preact.

Giữ trong CI: (1) đếm số dòng đọc từ cơ sở dữ liệu lúc khởi động và lúc lưu ở 20.000 khoản, có ngưỡng; (2) tỉ số thời gian 20.000 / 2.000 của mỗi việc không vượt 3; (3) chunk khởi đầu không vượt 160 KB gzip.

Sau v0.15 (đo lại cùng cách, D-103): Lưu ở 0 / 2.000 / 20.000 khoản mất 35 / 39 / 41 ms; mở app tới khi yên 194 / 259 / 311 ms, riêng lần mở đầu tiên của ngày 209 / 412 / 1.202 ms. Ba phép đo trên đã ở trong CI.

## 3. Kiến trúc (D-84)

Bọc bằng Capacitor hay viết lại bằng React Native chốt bằng phép thử 2–3 ngày trên hai máy thử:

1. Bọc bản hiện tại bằng Capacitor, nạp 20.000 giao dịch.
2. Trên Galaxy S9+: đo khởi động nguội, độ mượt khi cuộn Giao dịch, thời gian Lưu.
3. Thử plugin nhận dạng giọng nói và đọc chữ của máy với tiếng Việt trên cả hai máy.

Cổng: khởi động nguội dưới 2,5 giây và cuộn mượt. Đạt thì bọc. Trượt sau khi đã sửa hiệu năng (mục 2), hoặc App Store từ chối bản bọc, thì xét viết lại; `src/domain` không phụ thuộc React, Dexie hay DOM nên mang sang được.

## 4. AI hai tầng (D-85)

| Tính năng | Tầng trên máy (mặc định) | Tầng API (key riêng) |
|---|---|---|
| Tách câu thành khoản | Luật đã sửa | Như hiện nay |
| Gợi ý danh mục | Lịch sử, model 179 KB, từ khóa | Như hiện nay |
| Hỏi đáp trên dữ liệu | Luật | Như hiện nay |
| Nhận xét, mẹo thói quen | Mẫu câu theo ba giọng | Như hiện nay |
| Giọng nói | Chưa có; chờ cổng v0.21 | Như hiện nay |
| Ảnh chuyển khoản | Chưa có; chờ cổng v0.21 | Như hiện nay |
| Hóa đơn giấy | Không làm | Như hiện nay |

Thứ tự đánh đổi khi chọn model: độ chính xác, độ phủ thiết bị, tốc độ. App tự chọn theo máy; chọn tay nằm trong cài đặt nâng cao.

## 5. Model và benchmark (D-86, D-87, D-88)

Số đo dưới đây chạy trên dữ liệu do model viết; con số tuyệt đối đều lạc quan.

**Tách câu** (250 câu và 95 câu niêm phong):

| Phương án | Đúng cả câu | Lỗi im lặng | Cần xem lại |
|---|---|---|---|
| Luật hiện tại | 77–79% | 9–10% | 14–17% |
| Luật + khoảng 120 dòng sửa | 98–99% | 0–0,3% | 12–14% |
| Model gắn nhãn 0,4–1,4 MB | 86–90% | 1,4–2,9% | 18–29% |

**Danh mục** (421 ghi chú, lúc mới cài): từ khóa hiện tại đúng 59%; thêm model ước 66% (xấu nhất) đến 76% (thận trọng).

**Giọng nói** (81 câu, giọng tổng hợp): Zipformer 70k giờ ra đúng 68% số khoản sau chuẩn hóa, 58% khi có tạp âm; PhoWhisper-base 34% và 23%. Trần của bộ tách câu với văn bản đúng là 89,3%.

Việc với model:

- Mọi phương án chấm trên cùng benchmark trong repo. Benchmark ghi rõ là dữ liệu tổng hợp.
- Bộ phân loại danh mục: n-gram ký tự 3–5, 16.384 ô, 8 chiều, int8, 179 KB; suy luận TypeScript thuần 2,3 KB, 22 micro giây mỗi ghi chú.
- Giọng nói: tinh chỉnh PhoWhisper cỡ nhỏ khi có ghi âm thật. Dù dùng model nào, app cần chèn dấu ngắt giữa các khoản, bảng tiếng lóng, và danh sách từ gợi ý lấy từ danh mục của người dùng.
- Giấy phép: chỉ Apache, MIT, BSD. Xem [MODELS.md](MODELS.md).

### 5.1 Ngân sách dung lượng và điều kiện máy (D-91, D-93)

| Mức | Dung lượng | RAM lúc chạy | Cách đến máy | Dành cho |
|---|---|---|---|---|
| Đóng kèm | Tổng dưới 5 MB | Không đáng kể | Nằm trong app | Mọi máy: phân loại danh mục, bảng từ, luật |
| Gói chuẩn | Tới 100 MB mỗi gói | Dưới khoảng 600 MB | Tải khi bật tính năng, hỏi trước, mặc định chờ Wi-Fi | Máy từ 4 GB RAM: giọng nói cỡ tiny, base hoặc Zipformer |
| Gói chính xác cao | Tới 300 MB | Trên 1 GB | Tải khi người dùng chọn | Máy từ 8 GB RAM: giọng nói cỡ small trở lên |

- Thứ tự ưu tiên là độ chính xác: nếu máy đủ điều kiện, app đề xuất gói chính xác cao trước.
- Mỗi tính năng AI khai báo điều kiện máy (phiên bản hệ điều hành, RAM). Máy không đủ thì tính năng đó ẩn đi hoặc chỉ còn tầng API; app không hạ chất lượng để chạy cho bằng được.
- Các con số trên là nhận định từ số đo trên máy bàn (Zipformer 70k giờ 77 MB, PhoWhisper-base 80 MB), chưa đo trên điện thoại.

## 6. Lộ trình (D-89)

| Bản | Cải tiến đo được | Việc | Cổng |
|---|---|---|---|
| v0.14 | Tách câu đúng từ khoảng 78% lên trên 95% trên benchmark; Lưu ở 20.000 khoản từ 1.989 ms xuống dưới 150 ms | Sửa luật tách câu (mục 6.1), đưa benchmark vào CI, hiện thông báo trước khi chạy nhận xét, dựng tab Giao dịch và Thống kê khi mở lần đầu | 30 câu của Sprint 42 vẫn 30/30 |
| v0.15 | Khởi động ở 20.000 khoản yên trong dưới 0,6 s | Số dư ví lưu sẵn và cập nhật cùng lần ghi; kỷ lục tính một lần mỗi ngày; nhận xét và danh sách nạp theo khoảng ngày; ba phép đo CI của mục 2 | Số dòng đọc lúc mở và lúc lưu không còn tăng theo lịch sử |
| v0.16 | Mọi tính năng chữ chạy khi không có key | Mẫu câu cho nhận xét và mẹo, hỏi đáp bằng luật, chỉ mục ghi chú | Mỗi phím dưới 2 ms ở 50.000 khoản |
| v0.17 | Tracker Sức khỏe: nhập được lịch tập do Claude soạn và tập trọn một buổi 5 bài × 3 hiệp trong không quá 22 chạm | Mục 6.2: định dạng `orbit.workout`, bộ đọc và kiểm, kho hình 30 bài, năm luật tự chỉnh, bốn tab, cân nặng; schema v6 và sao lưu làm trên máy chính | 30 file mẫu bắt đủ 20 kiểu lỗi; bộ SVG độc bị loại hết; 6 lần soạn thử nhập được từ 5; chủ dự án tập thật 2 tuần |
| v0.19 | Có mặt trên Google Play | Phép thử mục 3, đóng gói, chuyển dữ liệu qua file sao lưu, chính sách quyền riêng tư, khai mục tính năng tài chính | Cổng mục 3 |
| v0.20 | Gợi ý danh mục cho ghi chú mới | Đưa model 179 KB vào app, ngưỡng tự tin cao; đường ống model (mục 7) | Khi có dữ liệu thật: bỏ nếu ghi chú mới dưới 10% số lần nhập hoặc model đúng dưới 90% khi trả lời |
| v0.21 | Giọng nói và ảnh chuyển khoản trên máy | Tinh chỉnh model giọng nói; đọc chữ bằng ML Kit rồi tách bằng luật | Giọng nói: 100 câu thật từ ít nhất 10 người, trên 85% khoản đúng và trên 95% đúng số tiền. Ảnh: 40 ảnh thật, đúng số tiền từ 90% |

v0.14 đã xong (D-97 – D-100): tách câu đúng 98% trên các bộ đã dùng để chỉnh luật; trên 100 câu niêm phong chưa từng dùng để chỉnh là 91% câu đúng, 2,5% khoản sai ngầm (luật cũ: 76% và 9,7%). Lưu ở 20.000 khoản còn 34 ms.

v0.15 đã xong (D-101 – D-103): ở 20.000 khoản, mở app yên trong 311 ms; số dòng đọc lúc mở và lúc lưu không tăng theo lịch sử (676 dòng ở lịch sử 1 năm, 675 ở 10 năm). Cổng nằm trong CI (`e2e/perf.spec.ts`).

v0.16 đã xong (D-104 – D-106): nhận xét tháng, tuần và mẹo thói quen có bản trên máy theo ba giọng; Hỏi Orbit trả lời thêm bảy loại câu hỏi không cần key; mỗi phím ở 50.000 khoản mất 0,01–0,4 ms (cổng 2 ms). Bản 0.16.1 (D-107) sửa ba lỗi M-21 – M-23: trang Tuần so chi linh hoạt với kế hoạch tuần, trang Tháng và trang Tuần không so với kỳ trước dùng một phần, bảng Chia tiền và nút "Điền" hiện cờ chưa chắc.

Chặng làm vững v0.16.3 (D-109 – D-119), chèn trước v0.17, theo rà soát "đủ và đảm bảo" ngày 06/12/2026. Rà soát trên bản 0.16.2 tìm ra 4 lỗi nghiêm trọng:
- lưu lỗi thì mất khoản vừa ghi;
- trả một phần khoản cố định làm "Còn để tiêu" tăng;
- Hỏi Orbit đọc "con" thành "còn";
- Hỏi Orbit không thấy ghi chú thì trả tổng cả danh mục.

Chặng làm 6 đợt:
1. Không mất tiền, không sai tiền.
2. Một con số, một cách tính.
3. Chữ và Hỏi Orbit nói đúng.
4. Sao lưu không làm mất dữ liệu.
5. Đường đi không vướng.
6. Máy giữ chất lượng.

Kết quả đo sau chặng:
- **Hỏi Orbit** có bộ hỏi đáp riêng. Cổng: 0 câu sai chắc nịch.
- **Hai vòng niêm phong** (D-118), mỗi vòng do một người không đọc mã viết:
  - tách câu: đúng 90,8% rồi 92,0%; khoản sai ngầm 6,8% rồi 1,6%;
  - Hỏi Orbit: đúng 83,2% rồi 94,7%; sai chắc nịch 8,4% rồi 2,7%.
  - Sau mỗi vòng, các lớp lỗi lộ ra đã được sửa.
- **Unit test:** 857 lên 1073.
- **e2e:** 122 lên 150 ca, chạy trên hai máy giả lập.
- **Cổng mới:** lint có quy tắc hook, so ảnh chụp 13 màn trong container (16 màn từ v0.17.2), kiểm lỗ hổng thư viện trong CI.

Còn lại của đề xuất: đợt 7 (M-29), thử trên máy thật (M-30), xếp e2e theo tính năng (M-31).

Đợt thử kín trên Google Play mở ngay sau v0.14.

### 6.1 Sửa luật tách câu trong v0.14

Bản sửa đã thử trên bản sao: `~/Projects/orbit-research/tagger/rules_fixed/patch.py`.

| Nhóm lỗi | Ví dụ | Cách sửa |
|---|---|---|
| Số nói dưới 10 nghìn bị nhân 1.000 | "gửi xe năm nghìn" thành 5.000.000; gõ "3.300" thành 3,3 triệu | Không đổi thang số đã có dấu chấm nhóm |
| Hai khoản không dấu ngăn, nhất là trên đường giọng nói | "phở 40 cf 20"; số nói đổi thành "45.000" không kèm đơn vị | Coi số có dấu chấm nhóm là số tiền; cắt ở số trần chỉ khi số tiền cuối cũng trần |
| Ngày theo thứ và ngày tuyệt đối | "thứ 7 tuần trước", "3/12", "ngày 2" | Bộ đọc ngày trong bước tách đầu câu |
| Khoản thu bị ghi thành chi | "mẹ cho 500k", "nhận lãi", "bán …" | Thêm dấu hiệu thu nhập; giữ "đi chợ" không bị nhầm thành "dì cho" |
| Tiếng lóng | chục, triệu rưỡi, cành, xị, băm | Bảng từ; còn "băm lăm", "trăm rưởi", "hai lít", "năm mười triệu" chưa sửa được |
| Số lượng × đơn giá | "mỗi ly 30k", "3 cái x 12k" | Nhân lại |
| Sai số tiền không tự bị gắn cờ khi không có mạng | | Thêm dấu hiệu "chưa chắc" theo số tiền, không chỉ theo danh mục "Khác" |

### 6.2 Tracker Sức khỏe trong v0.17 (D-120)

Trang nghiên cứu đã duyệt ngày 09/12/2026: [Orbit Sức khỏe](https://claude.ai/artifact/2UmSzFfH7Q6ULGZA34RYW8). Từ bản này, mọi số phiên bản phía sau lùi một bậc: lên Google Play là v0.18, model danh mục v0.19, giọng nói và ảnh v0.20.

Vòng làm việc: Claude web soạn lịch cho một chu kỳ 4–6 tuần, Orbit nhập, dẫn từng buổi và tự chỉnh, hết chu kỳ Orbit chép nhật ký để Claude soạn chu kỳ sau.

- **Hợp đồng dữ liệu**: `src/domain/health/types.ts`. Lịch đã nhập không bị sửa; đề bài của buổi sau là hàm thuần của lịch, nhật ký và câu trả lời sẵn sàng. Tiến độ tính theo số buổi đã tập ("Buổi 7/18"), không theo ngày.
- **Nhập**: dán chữ là đường chính (iOS không có Share Target cho app web), chọn file là đường phụ. Bộ đọc cắt chữ thừa quanh khối JSON, nối được phần dán sau, báo lỗi bằng tên buổi và tên bài, dựng lại lịch từ danh sách trường cho phép.
- **Hình**: kho 30 bài có sẵn trong app (máy, cáp, tạ đơn, thân người), file trỏ tới bằng `catalog`. Bài ngoài kho mới mang SVG, qua bộ đọc tập con chặt viết bằng TypeScript thuần, chỉ hiện bằng `<img>`.
- **Năm luật** (mặc định ở `RULES`, file không đặt được): tăng một bước khi đủ đỉnh khoảng lần; giảm một bước khi hai buổi liền hụt đáy; hơi mệt thì bớt một hiệp, đau thì đổi bài thay thế hoặc bỏ; tuần nhẹ ghi trong file (`deloadWeeks`) nhân số hiệp với 0,6; nghỉ quá 14 ngày thì giảm tạ còn 90%. Mỗi thay đổi kèm một dòng lý do; sửa tay là một dòng nhật ký và luật chạy tiếp từ số đó.
- **Bài trên máy**: đơn vị `kg`, `nấc` hoặc `thân`; `step` riêng từng máy; `setup` là tên chỗ chỉnh, số do người dùng nhập và app nhớ; bài trên máy phải có bài thay thế, dùng cho nhánh "Máy bận".
- **Giao diện**: bốn tab Hôm nay, Lịch, Tiến bộ, Kế hoạch; màn Đang tập mỗi bài một màn; nút + mở Ghi nhanh (cân nặng, buổi ngoài lịch). Màu riêng Cực quang (xanh ngọc), không dùng Trăng và Nắng. Giao diện đọc ghi qua lớp `HealthStore`.
- **Không làm trong bản này**: bước chân, giấc ngủ, nhịp tim (chờ bọc app), thông báo hết giờ nghỉ khi tắt màn hình, app tự soạn lịch bằng API, ăn uống, hiệp khởi động, bài ghép đôi.

Việc của máy chính (máy phụ không sửa `src/db/schema.ts` và `src/db/backup.ts`): schema v6 với ba bảng `healthPlans`, `workouts`, `bodyMetrics` và bảng `machineSetups`; định dạng sao lưu lên một bậc, có ba bảng mới; bản Dexie của `HealthStore`; test nâng cấp từ v5 và khôi phục file sao lưu cũ; bật `health` trong `TrackerId` và danh sách Chọn tracker. Khi lên Google Play (v0.19), mục Health apps declaration chọn "Activity and fitness".

v0.18.0 (D-134) đóng M-32: bỏ kho localStorage dự phòng, xóa khóa `orbit.health.*` cũ sau khi chép xong và máy đã sao lưu sau lúc chép. Bản này dùng số MINOR mà lộ trình dành cho Google Play, nên từ đây mọi số phiên bản phía sau lùi thêm một bậc: lên Google Play là v0.19, model danh mục v0.20, giọng nói và ảnh v0.21 (bảng trên đã đổi theo).

v0.17.8 (D-130) là chặng 2 "Tượng" của kế hoạch nâng cấp giao diện toàn app (chặng 1 "Khung" ở D-129; chủ dự án duyệt trang phác ngày 16/12, trừ dáng tượng): khối đầu của Tiến bộ là tượng cơ thể tô theo % hồi phục của mười nhóm cơ, bộ đọc số của một nhóm và bảng "cách tính"; Hôm nay có một dòng khi nhóm chính của buổi sắp tập dưới 60%. Tính từ nhật ký sẵn có, không đổi schema hay file sao lưu, không đổi mức tạ. Tượng hiện tại là bản tạm: chủ dự án sẽ thay bằng lưới đẹp hơn hay bằng SVG theo PRODUCT.md mục 8 "Thay tượng cơ thể"; bảng nhóm phụ (`src/domain/health/muscleSecondary.ts`) chờ chủ dự án soát.

Chặng 3 "Vòng" (D-131: vòng ngày của Thói quen, vòng chu kỳ của Sức khỏe, màn trống chung, Hết vòng chu kỳ), chặng 4 "Đang tập" (D-132: chữ đọc ở tầm tay, vùng tích rộng) và chặng 5 "Trang và bảng" (D-133: trang chồng và bảng nền Nền đất, hàng trong thẻ, ô nhập là rãnh lõm, Kế hoạch tháng trả lời trước) chỉ đổi cách trình bày, không đổi dữ liệu hay schema. Chặng 5 là chặng cuối của kế hoạch nâng cấp giao diện toàn app; còn lại cho bản sau: gạch chân và kẻ ngang trong các tab (Tổng quan, Giao dịch, Hôm nay và Thống kê của Thói quen, Hôm nay, Lịch và Tiến bộ của Sức khỏe), màn Gõ câu vẫn nền trắng.

## 7. Backend cho hồ sơ (D-90)

1. **Làm cùng v0.20:** đường ống model. Dữ liệu, huấn luyện, chấm benchmark, đóng gói, phát hành có phiên bản và mã kiểm tra; app tải model theo một tệp kê khai trên hosting tĩnh, có quay lui.
2. **Sau khi có model riêng:** máy chủ suy luận tự dựng, tương thích API của OpenAI; app cho nhập địa chỉ máy chủ.
3. **Chỉ thiết kế:** máy chủ đồng bộ mã hóa đầu cuối.

### 7.1 Máy chủ riêng cho Sức khỏe (D-135, thử nghiệm)

Chỉ chủ dự án dùng, tắt mặc định. Mục đích: Claude tự đọc nhật ký tập và gửi đề xuất chỉnh lịch, thay cho việc chép nhật ký sang Claude rồi dán lịch về; đồng thời là chỗ tập dựng hạ tầng.

Điện thoại giữ bản gốc. App đẩy file `orbit.health` lên VPS sau khi lưu buổi tập và khi mở app. Claude đọc bản sao qua máy chủ MCP và ghi đề xuất; app kéo đề xuất về, hiện phần so sánh, người dùng bấm Áp dụng. Máy chủ đọc được dữ liệu dạng rõ.

- **Thư mục**: `server/` (gói độc lập, lockfile riêng, nhập `src/domain/health`), `infra/` (Docker Compose, Caddy, tên biến môi trường), `src/features/sync/` (phần của app, tải sau, ngoài gói khởi đầu). Không đổi `src/db/schema.ts` và `src/db/backup.ts`.
- **Hai cửa vào**: app dùng mã thiết bị; Claude dùng OAuth qua GitHub, chỉ một tài khoản.
- **Lệch phiên bản**: máy chủ lưu nguyên bản sao kèm số phiên bản, gặp bản lạ vẫn nhận và báo "máy chủ cần cập nhật"; đường `/v1` chỉ thêm, không đổi; cập nhật máy chủ trước, app sau.

| Chặng | Việc | Xong khi |
|---|---|---|
| 0 | Kiểm connector riêng trong app Claude trên iPhone với gói của chủ dự án | Thêm được một connector thử và gọi được từ điện thoại |
| A | Khung `server/` và `infra/`, tách CI | CI của app chạy như cũ; máy chủ chạy được trên máy mình bằng Docker |
| B | VPS, HTTPS, app đẩy bản sao, MCP chỉ đọc | Tập xong trên iPhone thì hỏi Claude "tuần này tôi tập thế nào" có câu trả lời đúng số liệu; dùng thử một tuần |
| C | Claude ghi đề xuất, app so sánh và Áp dụng | Đổi một bài qua Claude rồi Áp dụng trong app; màn so sánh nói rõ phần bị đặt lại; đang tập dở thì app hỏi lại |
| D | Gia cố vận hành: sao lưu, giám sát | Chỉ làm khi có người dùng thứ hai |

Trước chặng C phải tách phần số liệu của `exportLog` khỏi lời yêu cầu "viết chu kỳ kế tiếp", và tách `PlanCompare` khỏi màn Nhập lịch. Khi lên Google Play, mô tả app ("dữ liệu chỉ nằm trên máy") và chính sách quyền riêng tư (M-15) phải khớp với việc này.

## 8. Loại khỏi kế hoạch

- Viết lại bằng Flutter, Kotlin Multiplatform hoặc lõi Rust.
- SQLite, Web Worker, Preact vì lý do tốc độ.
- Bộ gắn nhãn tách khoản, LLM nhỏ và model nhìn-hiểu trên máy.
- Hóa đơn giấy trên máy; dự báo chi tiêu bằng model.
- Đọc thông báo ngân hàng trên Android, cho tới khi rõ chính sách của Google Play.
- Máy chủ của dự án và dịch vụ trả phí, trừ máy chủ thử nghiệm ở mục 7.1.

## 9. Còn mở

### Kỹ thuật

| # | Việc | Chi tiết | Hướng xử lý |
|---|---|---|---|
| M-01 | Bọc hay viết lại | Chưa có số đo nào trong WebView hay trên điện thoại thật | Phép thử mục 3, làm sau v0.15 để không đo nhầm chỗ chậm đã biết |
| M-04 | Tính năng cần máy mới hơn Galaxy S9+ | Đã chốt (D-91): tính năng chạy tốt và chính xác được ưu tiên hơn số người dùng phục vụ được. Còn lại: xác định từng tính năng cần Android nào | Mỗi tính năng AI khai báo điều kiện máy; máy không đủ thì ẩn tính năng đó hoặc chỉ còn tầng API. Xem phiên bản Android của S9+ khi làm phép thử mục 3 |
| M-05 | Tầng trên máy kém API bao nhiêu | Chưa chạy API trên cùng benchmark; chỉ có 30 câu của D-81. Đã duyệt chạy (D-92) | Chạy 345 câu và 421 ghi chú qua API bằng key của chủ dự án, trong hạn mức ngày của tài khoản OpenAI; quá hạn mức thì chạy tiếp hôm sau. Benchmark tách câu đã ở `bench/tach-cau` |
| M-06 | Hiệu năng trên điện thoại thật | Mọi số đo là máy bàn giả lập CPU chậm; lần mở đầu sau khi cài chưa đo | Đo trong phép thử mục 3 |

### Model và dữ liệu

| # | Việc | Chi tiết | Hướng xử lý |
|---|---|---|---|
| M-07 | Dữ liệu thật | Cần khoảng 100 câu ghi âm, 40 ảnh chuyển khoản đã che thông tin, ghi chú thật của 3–5 người | Chủ dự án tìm sau; trong lúc đó các cổng v0.19 và v0.20 đóng băng |
| M-08 | Nguồn gốc Zipformer 70k giờ | Giấy phép ghi Apache-2.0, trang mô tả trống | Trợ lý soạn câu hỏi, chủ dự án gửi tác giả |
| M-09 | Nhận dạng giọng nói có sẵn của iOS và Android cho tiếng Việt | Không tìm được nguồn xác nhận | Thử bằng plugin trong phép thử mục 3 |
| M-10 | Đọc chữ tiếng Việt: Apple Vision, và độ chính xác của ML Kit trên ảnh chuyển khoản | Phần ảnh chưa có thí nghiệm nào | ML Kit: thử khi có ảnh. Apple Vision: để tới khi làm App Store |
| M-11 | Model giọng nói lớn hơn và tinh chỉnh | Mới thử cỡ tiny và base, chưa tinh chỉnh | Luồng nghiên cứu, bắt đầu khi có ghi âm thật |
| M-12 | Ngân sách dung lượng model | Đã chốt ba mức (D-93, mục 5.1). Các con số là nhận định, chưa đo trên điện thoại | Đo RAM và thời gian tải thật trong phép thử mục 3; lệch nhiều thì sửa mức |
| M-20 | Model phục vụ người dùng: chạy trên máy, qua API, hay cả hai, cho từng tính năng | Chủ dự án tự nghiên cứu lại (05/12/2026). Trong lúc chờ, mục 4, mục 5.1 và các bản v0.20, v0.21 là đề xuất, chưa phải kế hoạch chốt. Đề xuất đang treo của trợ lý: giọng nói ở bản phát hành chỉ chạy qua API bằng key riêng, giọng nói trên máy thành luồng nghiên cứu, và hướng dẫn dùng nút micro của bàn phím cho người không có key | Chờ kết quả của chủ dự án. v0.14 đến v0.17 không phụ thuộc việc này |

### Phát hành

Chưa chặn việc nào; chủ dự án để sau (05/12/2026).

| # | Việc | Chi tiết | Hướng xử lý |
|---|---|---|---|
| M-13 | Tài khoản Google Play | Đã tra trang trợ giúp của Google (06/12/2026): phí một lần 25 USD, xác minh danh tính và một thiết bị Android. Tài khoản cá nhân tạo sau 13/11/2023 phải chạy thử kín với ít nhất 12 người tham gia liên tục 14 ngày rồi mới xin được quyền phát hành; Google xét khoảng 7 ngày và có thể đòi thử thêm. App mới phải nhắm API 36 trở lên (bộ thử đang nhắm 37) và hỗ trợ trang nhớ 16 KB (thư viện native duy nhất trong APK thử là của ML Kit, đã canh 16 KB). Mục tính năng tài chính: chọn "không cung cấp tính năng tài chính"; sổ nợ chỉ là ghi chép, không mô tả là cho vay | Chủ dự án tạo tài khoản; tìm từ 15 người thử thật (người quen, cộng đồng), không dùng nhóm đổi lượt thử; nhờ họ mở app nhiều ngày |
| M-14 | Tên gói và khóa ký | Không đổi được sau lần tải lên đầu tiên; giữ nguyên thì đổi nền tảng về sau vẫn là bản cập nhật thường. Bộ thử dùng tên gói thử `app.orbit.thu`, không phải tên phát hành. Play App Signing: khóa ký do Google giữ, khóa tải lên mất thì xin đặt lại được | Chốt tên gói trước lần tải lên đầu; dùng khóa ký do Google quản |
| M-15 | Chính sách quyền riêng tư và địa chỉ web | Google Play bắt buộc có trang chính sách công khai (HTML, HTTPS, không đăng nhập) trên trang store và cả trong app, kể cả khi app không thu thập gì. Bản nháp `public/privacy.html` và trang trong app nằm ở nhánh bộ thử v0.19 (tên nhánh vẫn là `feat/v0.17-phep-thu`), từng câu đã đối chiếu với mã. Biểu mẫu An toàn dữ liệu: dữ liệu chỉ xử lý trên máy thì không phải khai; nội dung gửi tới OpenAI bằng key của người dùng là dữ liệu rời máy, nên khai (mục đích: chức năng app) hoặc dựa vào ngoại lệ "người dùng chủ động"; nếu đóng kèm ML Kit thì phải khai phần chẩn đoán Google thu | Chủ dự án đọc trang chính sách trước khi công bố và quyết có mua tên miền riêng không; đề xuất: khai phần OpenAI cho rõ |
| M-16 | App Store | Đường build không cần máy Mac đã có (D-136, `pnpm ios:ipa`). Còn thiếu: phí hằng năm, tên gói phát hành (M-14), ký và tải lên TestFlight | Chủ dự án xử lý sau |

### Chưa nghiên cứu

| # | Việc | Chi tiết | Hướng xử lý |
|---|---|---|---|
| M-17 | Giao diện cho người lạ và cho Android | App thiết kế cho iPhone 12 mini của chủ dự án. Chưa xét: hướng dẫn đầu tiên cho bản store (bản hiện tại bắt cài vào màn hình chính), cảm giác Android, màn chọn tầng AI và tải model, cỡ chữ lớn và trình đọc màn hình, màn hình rộng, ảnh chụp cho trang store | Đã soát từng màn trên Galaxy S9+ (06/12/2026). Bản 0.16.2 (D-108) sửa: Quay lại sau khi tải lại trang và ở Hết vòng, vùng chạm 48 cho nút nhỏ hơn 44, lời iPhone hiện trên Android, tên đọc có emoji hay dấu phẩy thừa. Còn lại tách thành M-24, M-25, M-26; dòng lịch sử 38,5 ở trang Quỹ và Khoản vay cần đổi chiều cao dòng mới đủ vùng chạm (chủ dự án quyết) |
| M-18 | Marketing và phân phối | Đã tra (06/12/2026). Tên: không thấy app tài chính nào tên đúng "Orbit" trên Google Play (chưa xem được trang store trực tiếp), nhưng có nhiều app "Orbit …" và vài đơn nhãn hiệu "ORBIT" nhóm phần mềm ở Mỹ, một nhãn tài chính ở Canada; tên app trên Play tối đa 30 ký tự, mô tả ngắn 80, mô tả dài 4.000, 2–8 ảnh chụp mỗi cạnh 960–3.840 px. Đối thủ chính: Money Lover và Sổ Thu Chi MISA, đều có quảng cáo hoặc gói trả phí (khoảng 49.000 ₫ mỗi tháng, 599.000 ₫ trọn đời), đồng bộ qua tài khoản, nhập bằng giọng nói và ảnh hóa đơn. Orbit khác ở: miễn phí, không tài khoản, không quảng cáo, dữ liệu trên máy, gõ một câu tiếng Việt khi không có mạng; kém ở: không nối ngân hàng, không đồng bộ nhiều máy, chưa có người dùng. Chưa xem được số lượt cài và đánh giá gần đây trên Play | Chủ dự án quyết tên (đề xuất thêm mô tả, ví dụ "Orbit: Sổ thu chi", và tra nhãn hiệu trước) và câu định vị (đề xuất: "Sổ thu chi miễn phí, không cần tài khoản, không quảng cáo: dữ liệu nằm hết trên máy bạn"). Còn lại: nội dung trang store, ảnh chụp, bài viết kỹ thuật |
| M-19 | Nghiên cứu người dùng | Mới có một người dùng | Dùng nhóm thử kín: hỏi 5 người sau tuần đầu |
| M-24 | Chữ lớn từ 175% | Ở 130% vẫn ổn. Từ khoảng 175%, số lớn "Còn để tiêu" tràn khổ 412; ở 200%, "Thực có" của Ngân sách bị cắt, tiêu đề chồng nhau, dòng giao dịch cao cố định mất dòng danh mục | Đo `textZoom` thật trên máy trước, rồi chọn giữa làm bố cục co giãn và giới hạn cỡ chữ trong vỏ app |
| M-25 | Màn đầu và Cài đặt cho người lạ | Lần mở đầu bắt đầu ở "Bước 2 trên 4" mà chưa nói Orbit là gì; Cài đặt để "Tracker", "token", "sk-", bảng eruda và "Xóa toàn bộ dữ liệu" ngang hàng nhau; "Nhắc ghi chép" trông như trang con nhưng tải về file `.ics`; thông báo hoàn tác tắt sau 5 giây; rãnh công tắc lúc tắt tương phản 1,28:1 | Chủ dự án quyết. Bản 0.16.3 đã sửa: ô xác nhận gõ "xóa dữ liệu" thay cho "DELETE", công tắc lúc tắt có viền đạt 3:1, dòng "Nhắc ghi chép" ghi "thêm vào Lịch" và có icon chia sẻ. Còn chờ chủ dự án: màn đầu, cách nhóm Cài đặt, chữ "Tracker" và "token", thời gian giữ thông báo hoàn tác (F-06 ghi 5 giây; đề xuất 10 giây cho thông báo có Hoàn tác) |
| M-26 | Tiêu điểm và trình đọc màn hình cho lớp chồng | Mở bảng hay trang không chuyển tiêu điểm, phần nền vẫn bị trình đọc màn hình đọc | Bản sửa nằm ở nhánh `feat/a11y-tieu-diem`, chờ thử trên iPhone (bàn phím khi mở bảng lúc đang gõ ghi chú) và TalkBack trước khi gộp |
| M-27 | Bốn lỗ hổng mức trung bình trong lúc build | `pnpm audit`: glob 11.1.0 và minimatch 10.2.6 qua `vite-plugin-pwa > workbox-build`, chỉ dùng lúc build. CI chặn từ mức cao nên vẫn xanh. Lệnh thêm `pnpm.overrides` trên máy phụ bị hệ thống quyền chặn (06/12/2026) | Máy chính: overrides `glob@<14.0.6: ^14.0.7`, `minimatch@>=7.0.0 <11.0.8: ^11.0.10` (pnpm 12 có thể cần đặt trong `pnpm-workspace.yaml`), build lại và kiểm `dist/sw.js` |
| M-28 | Test tự động cho cập nhật app | D-112(7): chỉ cửa sổ bấm Cập nhật tự tải lại, cửa sổ khác hiện lời nhắc. Playwright không chặn được lượt tải `sw.js` khi kiểm bản mới, nên chưa có e2e | Dựng hai bản build khác version trong e2e, hoặc thử tay trên máy thật theo M-30 |
| M-29 | Đợt 7: bù tính năng còn thiếu | Rà soát 06/12/2026: còn thiếu lọc Giao dịch theo ví và theo khoảng ngày, báo cáo cả năm, nhập CSV từ app khác (Money Lover, MISA); khóa app và thông báo nhắc ghi cần vỏ app | Chủ dự án chọn. Đề xuất: ba việc đầu làm trước v0.19; khóa app và thông báo làm cùng v0.19 |
| M-30 | Thử trên hai máy thật theo danh sách | Điều kiện "xong" thứ tư của chặng làm vững: mỗi luồng chính chạy hết trên iPhone 12 mini và Galaxy S9+, gồm mất mạng, đầy bộ nhớ, app vào nền giữa lúc lưu. Chưa làm: mọi kiểm thử của v0.16.3 chạy trên máy giả lập | Chủ dự án thử theo danh sách trước khi gắn tag 0.16.3 |
| M-31 | e2e xếp theo tính năng | Đợt 6 của chặng làm vững có việc này nhưng chưa làm. 17 trong 35 file e2e đặt tên theo phiên bản (`v051`, `v0130`, `v0163-…`), muốn biết tính năng nào có test thì phải đọc từng file. Brief đã viết sẵn ở `.claude/lam-vung/brief-E2E.md` (thư mục git bỏ qua, chỉ có trên máy phụ) | Chuyển nguyên văn từng ca sang khoảng 15–20 file theo tính năng; số ca theo từng project trước và sau phải bằng nhau. Ca mới từ nay vào file của tính năng |
| M-32 | Sức khỏe: đưa dữ liệu vào Dexie và sao lưu | Đã xong ở v0.17.5 (D-126): schema 6, chép một lần từ localStorage có đối chiếu, file sao lưu bản 4. Phần còn lại xong ở v0.18.0 (D-134): bỏ kho localStorage dự phòng; xóa khóa `orbit.health.*` cũ khi dấu là `done` và chính máy đó đã xuất một file sao lưu sau lúc chép | Đã xong. Trên iPhone của chủ dự án: sao lưu một lần sau khi lên v0.18.0, rồi xem Cài đặt → Kiểm tra thiết bị |
| M-33 | Sức khỏe: thử trên hai máy thật | Mọi kiểm thử chạy trên máy giả lập. Chưa kiểm trên iPhone: nút Dán và lời xin quyền bộ nhớ tạm, bảng chữ chọn sẵn khi không chép được, thanh "Dùng lịch này" sát thanh Home, tiếng báo hết giờ nghỉ và giữ màn hình sáng, vuốt mép trái đóng màn Đang tập, bấm Lưu hai lần liền chỉ ra một buổi, ô nhập không phóng to. Số 6/6 lượt nhập được là do model đóng vai Claude web | Chủ dự án soạn một lịch thật trên Claude web, tập ít nhất 6 buổi trong 2 tuần, ghi lại chỗ vướng; sửa rồi mới gắn tag v0.17.0 |
| M-34 | Sức khỏe: việc để sau bản đầu | Đã xong ở v0.17.3 (D-124) và v0.17.4 (D-125): đồng hồ nghỉ giữ qua tải lại trang, hoàn tác khi xóa buổi, tên buổi dài, năm hình vẽ lại, lớp trơ cho bảng trượt và cho trang chồng trang. Chi tiết dùng chung cuối cùng (nút chữ cạnh tên mục cao hơn chữ tên mục 5 px) đã sửa ở `SectionTitle` (`src/ui/controls.tsx`): nút canh giữa trong hộp cao bằng dòng tên mục | Đã xong |
| M-35 | Sức khỏe: chặng 2 và 3 của "ghi buổi tập" (D-127) | Chặng 1 xong ở v0.17.6. Chặng 2, phần "xem" xong ở v0.17.7 (D-128): số hiệp theo nhóm cơ mỗi tuần (từ v0.17.8 nằm trong bộ đọc số của tượng, D-130), lịch sử bài qua mọi chu kỳ, vòng eo. Còn phần "ghi": thêm bài giữa buổi, buổi tự do không theo lịch, loại hiệp (thường, khởi động, giảm tạ; hiện bằng chữ). Chặng 3: siêu hiệp (chỉ khi lịch của Claude yêu cầu). Trường dữ liệu đã dành sẵn ở D-126 | Chủ dự án duyệt ngày 16/12. Chia chặng 2 làm hai bản, không bản nào đổi schema hay file sao lưu. v0.17.7 "xem" đã xong. v0.17.8 là tượng cơ thể (D-130), nên "ghi" sang bản sau: loại hiệp, thêm bài giữa buổi, buổi tự do; làm sau khi chủ dự án tập ít nhất hai buổi bằng v0.17.6 để sửa luôn chỗ vướng của chặng 1. Chặng 3 chỉ làm khi lịch của Claude có siêu hiệp. Chủ dự án sẽ chọn các tính năng tiếp theo sau v0.17.7, nên thứ tự này có thể đổi |
| M-36 | Máy chủ riêng cho Sức khỏe (D-135) | Mới có quyết định và các chặng ở mục 7.1; chưa có VPS, tên miền và dòng mã nào. Chưa kiểm: connector riêng trong app Claude trên iPhone với gói của chủ dự án; Claude API có cho gọi thẳng từ trình duyệt không (phương án không cần máy chủ) | Chủ dự án làm chặng 0, thuê VPS và mua tên miền. Chặng A và phần máy chủ làm trên máy chính; phần giao diện trong app làm ở máy nào cũng được |
