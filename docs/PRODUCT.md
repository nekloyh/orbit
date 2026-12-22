# Orbit — sản phẩm hiện tại (v0.16.3)

App làm gì và theo quy tắc nào, tính tới bản 0.16.3. Hướng đi tiếp theo: [SPEC-v0.14.md](SPEC-v0.14.md). Lý do của từng lựa chọn: [DECISIONS-v0.2-v0.13.md](DECISIONS-v0.2-v0.13.md).

Tài liệu này thay cho SPEC-v0.1 đến SPEC-v0.10, PLAN.md và SPRINTS.md. Chú thích mã còn ghi `SPEC-v0.x §n` là chỉ các file đó; đọc bản gốc bằng `git show v0.13.0:docs/SPEC-v0.x.md`. Mã nguồn và test là nguồn đúng nhất; chỗ nào tài liệu này lệch với mã thì sửa tài liệu.

## 1. Nguyên tắc

- Ghi một khoản chi trong 3 lần chạm, 5 giây. Trường không bắt buộc luôn có mặc định.
- Không mất dữ liệu: dữ liệu chỉ nằm trên máy, không tài khoản, chạy khi mất mạng, sao lưu bằng file.
- Nhập tay, không liên kết ngân hàng, không đọc tin nhắn hay thông báo.
- Mọi con số do app tính trên máy. AI chỉ tách câu, đoán danh mục và diễn đạt; app chạy đủ khi không có AI.
- Gửi AI ít dữ liệu nhất: không gửi tên người, tên ví tự đặt, cả sổ giao dịch.
- Lời nhắc trung tính, có số, giải thích được ("Vì sao?"), tắt được từng loại.
- Một màn ghi cho mọi khoản tiền; không bảng chồng bảng; mọi lần ghi hoàn tác được.
- Một sự thật ở một chỗ: số đã có ở khối đầu màn thì bên dưới không nhắc lại.
- Một thứ một tên (v0.16.3): "Ngân sách" chỉ là tên tab; trang lập thu nhập, khoản cố định và hạn mức của một tháng là "Kế hoạch tháng N"; giới hạn chi của một danh mục là "hạn mức" (cả trong lưu ý W-02); trang trong Cài đặt là "Khoản định kỳ".
- Chạm nhầm không làm mất chữ đang nhập (v0.16.3): bảng và trang có ô nhập (Chia tiền, Quỹ mới, Sửa quỹ, danh mục, nút ghi nhanh, khoản định kỳ, Thói quen, Hồ sơ, ví, nhóm chia tiền, Kế hoạch tháng) đã khác lúc mở thì chạm nền, kéo xuống, vuốt mép, ✕, Esc hay Quay lại đều hỏi "Bỏ thay đổi?" (Tiếp tục sửa · Bỏ); Quay lại khi đang hỏi là Tiếp tục sửa. Trang Kiểm tra hỏi "Bỏ N khoản chưa lưu?" (`useAskClose` trong `src/ui/Sheet.tsx`).
- Ghi xong mới đóng màn (v0.16.3). Ghi lỗi (ổ đầy, iOS mất kết nối IndexedDB khi app quay lại từ nền) thì màn và số đã nhập giữ nguyên, thông báo "Chưa lưu được. Thử lại." giữ lâu hơn thông báo thường. Trong lúc ghi, nút ghi tắt: chạm hai lần không ra hai bản (`src/app/once.ts`).
- Lỗi khi vẽ giao diện hiện màn "Orbit gặp lỗi" có Tải lại và Sao lưu dữ liệu; "Kiểm tra mạng" chỉ dành cho lỗi tải gói. Lỗi không ai bắt báo một câu chung "Có lỗi, việc vừa làm chưa xong", tối đa một lần mỗi 10 giây (`src/app/errors.ts`).

## 2. Nền tảng

- PWA, một người dùng. Máy thử: iPhone 12 mini (Safari, app đã cài, 375 × 812), iPhone 15 Plus (430 × 932, D-137; mới thử giả lập) và Galaxy S9+ (Chrome, 412 × 774).
- Không chạy nền, không thông báo đẩy. Việc định kỳ chạy lúc khởi động, lúc app quay lại tiền cảnh và lúc sang ngày mới.
- iPhone: app đã cài và tab Safari là hai kho dữ liệu riêng; xóa app là xóa dữ liệu. Bàn phím số vẽ trong app. Ô nhập chữ cỡ 16 để Safari không phóng to.
- Android: nút Quay lại đóng lớp trên cùng (`src/app/backStack.ts`); tải lại trang thì Quay lại như lúc mở app; Hết vòng cũng đóng bằng Quay lại.
- Lời chỉ chỗ lưu file theo máy: iPhone nói Tệp/iCloud Drive, máy khác nói Drive.
- Chỉ giao diện sáng (`src/ui/lightOnly.test.ts` chặn mã theo chế độ tối).
- Dữ liệu gắn với địa chỉ của app: đổi địa chỉ thì phải sao lưu rồi khôi phục.

## 3. Màn hình

Bốn tab và nút Ghi ở giữa thanh tab: Tổng quan, Giao dịch, Ghi, Thống kê, Ngân sách.

Hàng đầu chung của mọi tab ở cả ba tracker (D-129): bên trái ba vòng nhỏ trong một rãnh lõm, mỗi vòng một tracker (Tài chính: phần tiền để tiêu đã tiêu; Thói quen: số đã tích hôm nay; Sức khỏe: số buổi đã tập của chu kỳ). Chạm một vòng là sang tracker đó. Vòng của tracker đang đóng có chấm báo khi tracker đó còn việc hôm nay (tiêu nhanh hơn ngày, đã vượt, khoản cố định tới hạn hôm nay; thói quen chưa tích; buổi tập chưa tập). Bên phải: điều khiển của màn (tên tháng) và nút tài khoản mở Cài đặt. Mỗi tracker ghi một dòng trạng thái vào localStorage (`orbit.status.*`), dòng của ngày khác coi như trống (`src/domain/trackerStatus.ts`); dòng Thói quen, Sức khỏe còn thiếu cho hôm nay thì vỏ app tính lúc rảnh từ IndexedDB bằng gói tải sau (`src/app/statusRefresh.ts`), nên vòng có số mà không phải mở tracker.

| Màn | Nội dung |
|---|---|
| Tổng quan | Vòng quỹ đạo với số "Còn để tiêu"; một dòng về hôm nay, mở đầu bằng tên nhịp "Đúng quỹ đạo" hay "Lệch quỹ đạo" (D-131; chạm vòng đổi sang câu dự báo cuối tháng); dải tuần, chạm tên tháng ở hàng đầu mở lịch cả tháng; danh sách của ngày đang chọn; "Cần làm". Tháng chưa có kế hoạch: số là thu trừ chi, màu Đêm (không đỏ), câu dưới "Chưa có kế hoạch tháng". |
| Ghi | Số tiền, loại (Chi · Thu · Chuyển ví · Quỹ · Vay nợ), ngày, ví, ghi chú; năm núm danh mục (bốn hay dùng và "Tất cả"); bàn phím số; một nút Lưu. Đã có số tiền mà nút Lưu còn xám thì dòng chữ ngay trên nút nói thiếu gì: chọn danh mục, chọn quỹ, chọn người, chọn ví nhận, hay chỗ tạo quỹ, thêm ví (`src/domain/addSave.ts`). Danh mục vừa thêm từ bảng "Tất cả" được chọn sẵn. Có key AI: lúc chưa gõ số, chỗ nút Lưu là nút Nói, bên trái là núm Ảnh, góc trên là "Gõ câu". Một khoản thì điền vào màn Ghi; từ hai khoản thì mở trang Kiểm tra (vuốt trái để xóa một khoản, có Hoàn tác). Sửa giao dịch dùng chính màn này. |
| Giao dịch | Danh sách theo ngày, tìm và lọc, vuốt để nhân bản hoặc xóa. Ô tìm đang mở thì Quay lại của Android đóng ô tìm trước. Khoản gắn khoản vay hay lần chia không nhân bản được. Xóa khoản của lần chia là xóa cả lần chia; xóa khoản gốc của khoản vay là xóa cả khoản vay cùng mọi lần trả. Hai việc này hỏi lại, nêu số giao dịch sẽ xóa, có Hoàn tác (`src/domain/txLinks.ts`). |
| Thống kê | Cột sáu tháng, chi theo danh mục (chạm mở Giao dịch đã lọc), Hỏi Orbit, Nhìn lại, Kỷ lục. Nhìn lại có hai hàng: "Tuần trước" (khoảng ngày, kèm "trong kế hoạch" hay "vượt kế hoạch" khi trang Tuần so với kế hoạch; mở trang Tuần) và "Tháng trước" (mở Tổng kết tháng). Kỳ kết thúc trước ngày bắt đầu dùng thì không có hàng đó (`src/domain/lookBack.ts`). |
| Ngân sách | Số Thực có; ba núm Ví · Quỹ · Vay nợ (số chính là tiền mình nợ; có người nợ mình thì thêm dòng "được nợ X"); Lưu ý; Sắp tới; Hạn mức; Kế hoạch tháng; Tổng kết tháng trước. Tháng chưa có kế hoạch thì có nút "Lập kế hoạch tháng N". |
| Trang chồng | Cài đặt, AI, Sao lưu, Kiểm tra thiết bị, Ví, Quỹ, Vay nợ, Chia tiền, Kế hoạch tháng, Tổng kết, Khoản định kỳ. Vay nợ có "+ Khoản vay" (mở màn Ghi ở loại Vay nợ ngay trên trang) và hàng "Chia tiền" luôn ở đầu danh sách: số người còn khoản chia và số ròng như trang Chia tiền (`splitRowText`), chưa chia lần nào thì chỉ cách ghi. |
| Khoảnh khắc | Màn chào bốn bước; Hết vòng ở lần mở đầu của tháng mới; Hết vòng chu kỳ của Sức khỏe (D-131). |

Tracker thứ hai là Thói quen (Hôm nay, Lịch, Thống kê, danh sách), đổi bằng vòng nhỏ ở hàng đầu hoặc dòng Tracker trong Cài đặt. Dữ liệu các tracker độc lập. Màu trời Hoàng hôn nhạt, không dùng Trăng, Nắng (D-129). Từ D-131 khối đầu của Hôm nay là vòng ngày: tới 8 thói quen thì mỗi thói quen một điểm trên vòng, xong là điểm xanh có dấu tích và khúc của nó sáng; hơn 8 thì một cung và một chấm. Chấm cam đứng ở thói quen kế tiếp và trượt khi tích hay Hoàn tác; giữa vòng "Đã xong 1/3", dưới vòng "Còn 2 thói quen · kế tiếp Tập gym"; đủ hết thì vòng khép xanh và "Đủ vòng hôm nay". Lịch và Thống kê đưa câu trả lời lên khối đầu: nhãn, một số 64, một câu ("Hôm nay đã xong 1/3 · Còn 2 thói quen"; "Hoàn thành 67% · 3 ngày đạt hết mọi thói quen"). Ô tick chưa làm là rãnh lõm, đã làm là hình đặc xanh.

Tracker thứ ba là Sức khỏe (v0.17, D-120): Hôm nay, Lịch, Tiến bộ, Kế hoạch, nút + ghi cân nặng. Lịch tập do Claude web soạn từ lời nhắc mẫu của app, nhập bằng cách dán; màn Đang tập mỗi bài một màn, số lần điền sẵn theo buổi trước (xám là gợi ý, đen là đã ghi, −/+ ở hiệp hiện tại); năm luật tự chỉnh buổi sau, mỗi thay đổi một dòng lý do, kèm luật bước lớn và thẻ đau lặp lại. Hôm nay có ba trạng thái Bắt đầu, Đã xong, Nghỉ (v0.17.2, D-123). Hết chu kỳ thì chép nhật ký cho Claude qua một bảng ba câu hỏi; giữa chu kỳ thì "Nhờ Claude sửa lịch". Màu riêng Cực quang. Chi tiết ở SPEC-v0.14 mục 6.2; dữ liệu nằm trong Dexie và trong file sao lưu từ v0.17.5 (D-126). Từ v0.17.6 (D-127) màn Đang tập cho thêm bớt hiệp, nhớ giờ nghỉ và ghi chú theo bài, báo kỷ lục khi tích, đổi sang bài bất kỳ trong kho; buổi đã lưu sửa được bằng chính màn đó. Từ v0.17.7 (D-128) mức tạ và từng buổi của mỗi bài nối qua mọi chu kỳ (mở được cả từ ⋯ lúc đang tập), và vòng eo ghi cùng cân nặng. Từ v0.17.8 (D-130) khối đầu của Tiến bộ là tượng cơ thể: cơ còn mệt thì đậm màu, kéo ngang để xoay, chạm một nhóm (hay nút ‹ ›, từ mệt nhất tới khỏe nhất) để xem % hồi phục, lúc đủ sức và chấm hiệp tuần này của nhóm đó; chạm số mở bảng "cách tính" (các buổi đang tính, tuần trước, công thức). Hôm nay có một dòng "Vai mới hồi 45%" khi một nhóm chính của buổi sắp tập dưới 60%, chạm là sang Tiến bộ ở nhóm đó. Chỉ để xem: không đổi mức tạ hay lịch. Máy không có WebGL thì thay tượng bằng danh sách mười nhóm. Từ D-131 khối đầu của Lịch là vòng chu kỳ (một cung là số buổi đã tập, một chấm ở buổi kế tiếp, "4/18" ở giữa), dưới vòng "Tuần 2/6 · Đúng quỹ đạo · tuần 6 tập nhẹ"; lưu buổi cuối của chu kỳ thì hiện "Hết vòng chu kỳ" một lần (vòng khép, "Đã tập 18/18", bài tăng mức nhiều nhất, nút "Gửi nhật ký cho Claude" mở bảng Chép nhật ký), chạm vòng ở Lịch mở lại. Chưa có lịch thì Hôm nay, Lịch, Tiến bộ dùng màn trống chung với Thói quen: vòng chưa có chấm vẽ một lần, một câu, một nút Đêm. Từ D-132 màn Đang tập đọc được ở tầm tay: mức và số lần chữ số 20, không chữ nào dưới 13; lý do của mức, số chỉnh máy, khởi động, cách làm và khối ghim gập thành một dòng cao 44 dưới tên bài, chạm mở đủ (dòng Máy có nút sửa) và ô hình thu nhỏ; hiệp hiện tại là thẻ trắng hai tầng (mức trong rãnh, bộ đếm − số lần +), vùng tích là một phần ba bên phải của mỗi hàng, một chạm một hiệp, vòng tích thẳng một cột; nền Nền đất, ✕ và ⋯ là núm, viên nghỉ và nút chính ở chân màn.

## 4. Mã tính năng

Chú thích mã và tên test dùng các mã này. Tiêu chí chi tiết nằm ở test cùng tên.

### Ghi và xem (v0.1)

| Mã | Tính năng |
|---|---|
| F-01 | Nút Ghi ở mọi tab, bàn phím số hiện sẵn |
| F-02 | Lưu được khi chỉ có số tiền và danh mục |
| F-03, F-04 | Nhập số kiểu Việt (mục 5); luôn thấy số đầy đủ trước khi lưu |
| F-05 | Chọn danh mục bằng núm |
| F-06 | Hoàn tác trong 5 giây |
| F-07, F-44 | Loại giao dịch; màn Ghi luôn mở ở Chi |
| F-08, N-09 | Hôm nay, Hôm qua, Ngày khác; ngày ghi bù được nhớ trong phiên |
| F-10, F-11, F-12 | Danh sách theo ngày có tổng; sửa, xóa có hoàn tác (hoàn tác lần sửa trả lại đúng bản trước, đủ mọi trường); lọc theo tháng |
| N-01, N-02 | Tìm theo ghi chú, lọc danh mục; quản lý danh mục (ẩn, không xóa thật) |
| F-40 | Danh mục xếp theo số lần dùng trong 30 ngày |
| F-41, F-42 | Nút ghi nhanh; nhân bản giao dịch |
| F-43 | Gợi ý số tiền và danh mục khi gõ ghi chú, lấy từ lịch sử |
| F-63 | Đọc một dòng "trà sữa 45" (`src/domain/parseLine.ts`) |
| N-08 | "Hôm nay không tiêu gì". Có khoản chi vào ngày đó (ghi mới, sửa thành khoản chi, dời ngày) thì bỏ dấu; khoản chi đó rời ngày (xóa, hoàn tác) mà ngày không còn khoản chi nào thì dấu trở lại |
| N-10 | File `.ics` nhắc ghi lúc 21:00. Dòng "Nhắc ghi chép" ở Cài đặt ghi "thêm vào Lịch" và có icon chia sẻ, không phải mũi tên, vì nó mở bảng chia sẻ file chứ không mở trang con |

### Kế hoạch, quỹ, vay nợ (v0.1)

| Mã | Tính năng |
|---|---|
| F-20, F-25 | Kế hoạch tháng: thu nhập dự kiến, khoản cố định, mục tiêu tiết kiệm; sửa giữa tháng |
| F-21, F-22, F-23 | Tiền để tiêu, hạn mức ngày, nhịp chi (mục 5) |
| F-24 | Tổng thu, tổng chi tháng |
| F-50 | Khoản cố định chưa trả; trả thì khoản chi gắn `fixedItemId` |
| F-60, F-61 | Khoản định kỳ; phát hiện khoản lặp lại để đề xuất |
| F-62, N-12 | Hạn mức danh mục; gợi ý chuyển hạn mức khi vượt |
| F-64 | Cho vay, đi vay, trả từng phần |
| F-65, N-03 | Quỹ mục tiêu; chi từ quỹ không trừ tiền để tiêu |
| F-66, N-13 | Tổng kết tháng; Xem lại tuần |

### Dữ liệu và vỏ app (v0.1)

| Mã | Tính năng |
|---|---|
| F-30, F-34 | Lưu offline, xin lưu trữ bền; vỏ PWA. Có bản mới: chỉ cửa sổ bấm Cập nhật tự tải lại, cửa sổ khác báo "tải lại khi xong việc" |
| F-31, F-32, F-33 | Xuất JSON và CSV; nhập lại khớp 100%, nhận file bản cũ; nhắc khi 7 ngày chưa sao lưu |
| N-04 | Sao lưu qua bảng chia sẻ; máy không chia sẻ được file .json (Chrome Android) thì tải file về thư mục Tải xuống, lời hướng dẫn nói đúng đường đó |
| N-05 | iPhone mở bằng tab Safari chỉ thấy hướng dẫn cài; Android và máy tính có "Bắt đầu dùng" |
| N-06, N-07, N-11 | Điều hướng; màn chào; bố cục theo vùng an toàn |

### Lời nhắc (E-01)

Bộ máy ở `src/domain/insights/`; tên, ưu tiên, thời gian chờ từng quy tắc ở `rules.ts`. Tối đa một thông điệp sau mỗi giao dịch và một ở mục Lưu ý mỗi lần mở app.

| Lúc chạy | Quy tắc |
|---|---|
| Sau giao dịch | W-03 khoản lớn bất thường · N-12 chuyển hạn mức · W-02 sắp vượt hạn mức danh mục · W-05 vượt hạn mức hôm nay · W-01 nhịp chi nhanh · S-08 gợi ý ghi nhanh · S-02 gợi ý định kỳ · S-03 trả cho mình trước |
| Mở app | W-08 chưa sao lưu · W-04 hóa đơn sắp tới hạn · W-10 tới ngày nhận thu nhập · W-06 khoản vay quá hạn · W-07 hai ngày chưa ghi · W-09 thu thấp hơn dự kiến · N-13 Xem lại tuần · S-04 tiền dư vào quỹ · S-09 dời tiền dư · S-05 so với tháng trước · S-07 quỹ khẩn cấp · S-01 khoản nhỏ tích lũy |

### Từ v0.2 trở đi

| Mã | Bản | Tính năng |
|---|---|---|
| UI-01, UI-02 | 0.2 | Tránh vùng mờ dưới thanh trạng thái iOS; thanh điều hướng gọn |
| B-01 | 0.2 | Số bốn chữ số có nút "Hay là 2.500 ₫?" |
| B-02, B-03 | 0.2 | Số dư theo ví; chuyển tiền giữa ví |
| B-04 | 0.2 | Thống kê mở Giao dịch đã lọc |
| B-05 | 0.2 | JavaScript khởi đầu tối đa 160 kB gzip; `pnpm build` kiểm (D-103) |
| A-01 | 0.2 | Cài đặt → AI: key, model, giới hạn token, công tắc từng tính năng |
| A-02 | 0.2 | Một cổng gọi AI (`src/ai/client.ts`) |
| A-03 | 0.2 | Nhập bằng câu, nay là Nhập nhanh trên màn Ghi |
| A-04 | 0.2 | AI đoán danh mục khi lịch sử và từ khóa không khớp |
| A-05 | 0.2 | Nhận xét AI cho tổng kết tuần, tháng |
| A-06 | 0.2 | AI lỗi thì quay về cách trên máy, không mất khoản đang nhập |
| Q-01 – Q-04 | 0.3 | Hỏi Orbit: hàm truy vấn trên máy, hiểu câu hỏi bằng quy tắc, trang hỏi, AI chọn hàm và diễn đạt |
| H-01 – H-07 | 0.3 | Thói quen: chọn tracker, tạo thói quen, Hôm nay, chuỗi ngày, lịch, thống kê, gợi ý tuần |
| DL-01, DL-02 | 0.3 | Nâng cấp IndexedDB và file sao lưu không mất dữ liệu cũ |
| G-10 | 0.4 | Chia tiền: chia đều hoặc theo phần, ai trả, nhớ nhóm, số ròng theo người, tin nhắn nhắc |
| P-01 – P-05 | 0.12 | Phát hiện: mỗi tuần một câu có số (`src/domain/findings.ts`) |
| K-01 – K-03 | 0.12 | Kỷ lục: chuỗi ngày trong mức, tuần tiêu nhẹ nhất, số ngày không chi (`src/domain/records.ts`) |

## 5. Công thức

Nguồn đúng là `src/domain` và test của nó. Tóm tắt:

- **Số tiền** là số nguyên đồng, lớn hơn 0. Gõ dưới 10.000 thì nhân 1.000 (`35` là 35.000 ₫); từ 10.000 là đồng; phím `000` gõ đúng số đồng. Mọi đường ghi tiền của `src/db/repo.ts` kiểm số (`src/domain/amountCheck.ts`): số tiền giao dịch, nút ghi nhanh, khoản định kỳ là số nguyên dương; số dư đầu của ví, kế hoạch, mục tiêu quỹ là số nguyên (được âm). Sai thì ném `InvalidAmountError`, không ghi gì, nên file sao lưu xuất ra luôn đọc lại được. Khi hiện số (`formatNumber`, `formatCompact`), dấu trừ theo số đã làm tròn (−0,4 là "0", không phải "−0"); số không hữu hạn hiện "—".
- **Tiền để tiêu của tháng** = thu nhập dự kiến + tiền dư tháng trước − tổng khoản cố định − mục tiêu tiết kiệm.
- **Chi linh hoạt** (`isFlexSpend`, một luật cho mọi nơi: tháng, tuần, ô lịch, Kỷ lục, Hết vòng, nhịp dự báo, Phát hiện, khoản lớn nhất của nhận xét) = chi − hoàn tiền, bỏ chi từ quỹ và khoản trả cho khoản cố định còn trong kế hoạch của tháng chứa giao dịch. Khoản gắn một khoản cố định đã bỏ khỏi kế hoạch là chi linh hoạt. Nơi không có kế hoạch của tháng đó (thường là tháng trước, trong nhịp 14 ngày) thì tin dấu gắn.
- **Đã tiêu** (của tháng) = chi linh hoạt trong tháng + phần khoản cố định + phần góp quỹ vượt mục tiêu tiết kiệm. Hai phần sau chỉ tính vào tháng, không chia vào ngày hay tuần (D-107): đã tiêu của tháng = tổng chi linh hoạt từng ngày + hai phần đó.
- **Phần khoản cố định** (`fixedOverOf`): tháng chưa kết thúc chỉ tính phần trả vượt kế hoạch, phần chưa trả vẫn giữ chỗ (trả trước 1tr tiền nhà 5tr không làm "Còn để tiêu" tăng). Tháng đã qua (tiền dư dời sang tháng sau, xem lại tháng cũ) hoặc khoản đã chốt "Đủ rồi" thì tính thực trả − kế hoạch, nên phần trả thiếu được trả lại. Khoản chưa có khoản trả nào luôn giữ chỗ.
- **Hóa đơn** (`billsOf`): chưa trả; trả một phần (đã trả hơn 0, chưa đủ; còn lại = kế hoạch − đã trả); đã trả (trả đủ, hoặc đã trả hơn 0 và chốt "Đủ rồi"). Hóa đơn trả một phần vẫn hiện ở Cần làm, W-04, dấu trên lịch, chip ở màn Ghi và Sắp tới với số còn lại; Sắp tới có "Trả tiếp" (điền sẵn số còn lại) và "Đủ rồi" (chốt cho riêng tháng đó, hoàn tác được, không chép sang tháng sau).
- **Hạn mức ngày**: cận trên = làm tròn xuống 10k của (còn lại + đã tiêu hôm nay) ÷ số ngày còn lại kể cả hôm nay; cận dưới = 90% cận trên. Cố định theo số dư đầu ngày.
- **Phần của hôm nay** (`todayShare`, `todayLeft`): cận trên; phần chia dưới 10k thì cận trên thành 0 nên dùng phần chia chưa làm tròn, làm tròn về đồng. Tiêu linh hoạt hôm nay ít hơn là "còn", bằng là "hết phần", hơn là "quá". Dòng "hôm nay" ở Tổng quan, W-05 và dòng thử ở màn Ghi cùng dùng luật này: Tổng quan nói "còn dưới 10k" thì không có W-05, màn Ghi nói điều Tổng quan sẽ nói sau khi lưu. Các ngày còn lại (W-05) có cận trên dưới 10k thì nói "dưới 10k".
- **Tổng thu, chi**: thu = `income`; chi = `expense` − `refund`. Vay nợ, góp quỹ, chuyển ví không tính.
- **Số dư ví** = số dư đầu + thu, hoàn tiền, đi vay, thu nợ − chi, cho vay, trả nợ. Góp quỹ không đổi ví. Chuyển ví trừ ví đi, cộng ví đến.
- **Thực có** = tổng ví − tiền mình nợ (số chính của núm Vay nợ). Tiền người khác nợ mình không cộng vào.
- **Số dư quỹ** = tổng góp − tổng chi từ quỹ.
- **Dự báo cuối tháng** (`forecast.ts`): nhịp = trung bình tối đa 14 ngày trước hôm nay, cần 5 ngày có ghi; ngày tiêu hơn 3 lần trung vị chỉ tính 3 lần; dự báo = đã tiêu tới hôm qua + max(hôm nay, nhịp) + nhịp × số ngày còn lại.
- **Chi linh hoạt của tuần** (`flexSpendIn`) = chi linh hoạt của 7 ngày. Kế hoạch 7 ngày (`planWeeklyOf`) = tổng phần mỗi ngày (tiền để tiêu ÷ số ngày của tháng) theo kế hoạch của tháng chứa ngày đó, nên tuần vắt hai tháng lấy đúng kế hoạch mỗi tháng; một ngày mà tháng chưa có kế hoạch thì không so với kế hoạch. Trang Tuần, N-13 và nhận xét so chi linh hoạt với kế hoạch 7 ngày; tổng chi tuần vẫn hiện tổng thật (D-107).
- **Tuần so với gì** (`weeklyReview`, `weekCompare`, dùng chung cho trang Tuần và N-13): lịch sử tính từ ngày bắt đầu dùng tới hết tuần chưa đủ 3 tuần (`weekUsesPlan`) và có kế hoạch thì so với kế hoạch 7 ngày; không thì so tổng chi với tuần trước nếu tuần trước dùng được; không nữa thì không so.
- **So với kỳ trước** (`prevPeriodUsable`): chỉ khi kỳ trước có chi và ngày bắt đầu dùng (ngày cài hoặc khoản sớm nhất) không sau ngày đầu kỳ trước. Trang Tháng, trang Tuần, nhận xét, N-13 và S-05 dùng chung luật này (D-107); S-05 không so được với tháng trước nữa thì so với kế hoạch.
- **Chia tiền**: làm tròn tới 1.000 ₫, phần lẻ mình chịu.
- **Ngày** là chuỗi `YYYY-MM-DD` theo giờ máy.
- **Nhịp của chu kỳ tập** (Sức khỏe, D-131, `src/domain/health/cycle.ts`): mỗi tuần trọn đã qua kể từ ngày bắt đầu chu kỳ (ngày sớm hơn của `startDate` và buổi đầu đã tập) đòi đủ số buổi mỗi tuần của lịch, không quá tổng buổi; tuần đang chạy chưa đòi. Đã tập ít nhất bằng số đó là "Đúng quỹ đạo", ít hơn là "Lệch quỹ đạo · thiếu N buổi". Câu của "Hết vòng chu kỳ": bài tăng mức nhiều nhất từ buổi đầu tới buổi cuối của chu kỳ, xét bài đo bằng kg trước (nhiều kg nhất), rồi nấc, rồi số lần hay giây (nhiều phần trăm nhất); không bài nào tăng thì nói số bài giữ nguyên mức.
- **% hồi phục của nhóm cơ** (Sức khỏe, D-130, `src/domain/health/recovery.ts`): mỗi hiệp đã tích, không phải khởi động (kể cả hiệp thêm), trừ 20% của nhóm chính của bài đã tập thật và 10% của mỗi nhóm phụ (`muscleSecondary.ts`), thấp nhất 10%. Sau buổi, nhóm hồi tuyến tính về 100% trong 48 giờ kể từ lúc xong buổi; 72 giờ khi một bài chạm nhóm đó được trả lời "hết sức", hay nhóm có từ 6 hiệp chính trong buổi. Buổi sau trừ tiếp vào giá trị đã hồi tới lúc tập; 48/72 giờ tính từ buổi gần nhất chạm nhóm. Bài ngoài kho hình không biết nhóm nên không tính (bảng "cách tính" nói số hiệp đó). Số hiện làm tròn tới 5; ngưỡng tính trên số đã làm tròn: dưới 90% là còn cần nghỉ, dưới 60% thì Hôm nay có dòng nhắc. Từ 48 giờ còn lại nói theo ngày, làm tròn lên. Nhóm chọn sẵn: nhóm chính thấp nhất của buổi sắp tập nếu dưới 90%, không thì nhóm thấp nhất cả người, mọi nhóm từ 90% thì "Đủ sức".

Trạng thái "đã trả" của khoản cố định, số gốc khoản vay, số dư quỹ, số lần dùng danh mục đều tính từ giao dịch, không lưu trường riêng; riêng dấu "Đủ rồi" của khoản cố định lưu trong kế hoạch tháng (`settledFixedIds`, có trong file sao lưu).

## 6. Dữ liệu

- Kiểu dữ liệu: `src/domain/types.ts`. Bảng và các bước nâng cấp: `src/db/schema.ts` (IndexedDB version 6). File sao lưu: `src/db/backup.ts` (version 4, có Sức khỏe; nhập được file version 1, 2 và 3, các file này không đụng dữ liệu Sức khỏe; mẫu ở `src/db/fixtures`).
- Bảng `ledgerSums` (version 5, D-101) giữ sẵn số liệu suy ra: tổng theo ví, số dư quỹ, gốc và đã trả của khoản vay, số dòng, bộ đếm sửa đổi. Một middleware của Dexie cập nhật nó trong cùng giao dịch với mọi lần ghi; app tự kiểm và sửa mỗi ngày một lần. Bảng không vào file sao lưu.
- Lúc mở app và lúc lưu, app chỉ đọc giao dịch theo khoảng ngày (D-102): số dòng đọc không tăng theo độ dài lịch sử.
- Số version của IndexedDB và của file sao lưu tách nhau. Thêm trường không bắt buộc thì không tăng version file.
- Không nằm trong file sao lưu: key (`secrets`), bộ đếm token (`aiUsage`), kết quả AI lưu đệm (`aiCache`), ảnh, ghi âm, và phần nhớ trong localStorage (mục gập, kỷ lục đã báo).
- Khôi phục thay toàn bộ dữ liệu trong một giao dịch IndexedDB; file lỗi bị từ chối và dữ liệu hiện tại giữ nguyên. Khôi phục không xóa key; "Xóa toàn bộ dữ liệu" xóa cả key; xác nhận bằng cách gõ "xóa dữ liệu" (có dấu hay không, hoa hay thường).
- Kiểm file trước khi xóa bất cứ gì (`checkBackup`): kiểu từng trường, ngày có thật, mã trùng trong mọi bảng, khoản chuyển tiền có ví đến khác ví đi, ví, quỹ, khoản vay mà giao dịch trỏ tới phải có. Danh mục không có thì vẫn nhận (app hiện "Danh mục đã xóa"). Lỗi báo bằng tiếng Việt kèm bảng và số dòng; chi tiết kỹ thuật chỉ ghi console. File trên 50 MB bị từ chối trước khi đọc.
- Số tiền lẻ từ 1 đồng được làm tròn về đồng khi nhập, bảng xác nhận nói bao nhiêu số; dưới 1 đồng thì từ chối. Trường bản này chưa biết (file của bản mới hơn) được báo ở bảng xác nhận. Kiểu `BackupData` và lược đồ file được kiểm khớp nhau lúc biên dịch.
- Bảng "Khôi phục từ file?" so số giao dịch và ngày khoản mới nhất trong file với trên máy; file cũ hơn thì cảnh báo số khoản ghi sau lúc xuất file sẽ mất.
- Trước khi khôi phục, app chụp dữ liệu đang có và giữ trong bộ nhớ tới khi đóng app: trang Sao lưu có "Hoàn tác" (nguyên tử như khôi phục) và "Tải bản trước khi khôi phục". Màn chào chưa có dữ liệu nên không có Hoàn tác.
- Khôi phục ghi lần sao lưu gần nhất là lúc xuất file (nếu file mang giá trị cũ hơn), để W-08 không nhắc ngay sau đó. Lúc sao lưu, app chạy đúng phần kiểm của khôi phục trên file vừa xuất và báo ngay nếu có dòng lỗi.
- Hai cửa sổ cùng mở (app đã cài và thẻ trình duyệt): cửa sổ khác giữ bản cũ và chặn bước nâng cấp thì màn hình báo đóng cửa sổ đó; cửa sổ khác mở bản mới hơn thì kho ở cửa sổ này đóng hẳn và màn hình báo tải lại.
- Việc ghi nhiều bảng chạy trong một giao dịch IndexedDB, lỗi giữa chừng thì không sót gì: tạo khoản định kỳ từ các khoản đã ghi ("Tạo định kỳ"), tạo quỹ và góp ngay ("Góp quỹ mới"), xóa và hoàn tác khoản vay, lần chia. Hoàn tác xóa lần chia mà trong lúc đó đã chia lần mới với cùng người, cùng chiều thì gộp vào khoản chia tiền đang có (D-45: mỗi người mỗi chiều một khoản).

## 7. AI: hai tầng (D-85)

Tầng trên máy là mặc định và chạy đủ khi không có key (v0.16): tách câu (D-97, D-100), gợi ý ghi chú và danh mục từ lịch sử (chỉ mục ghi chú, D-104), nhận xét tháng, tuần và mẹo thói quen theo ba giọng (D-105), Hỏi Orbit bằng luật (D-106). Tầng API gọi thẳng OpenAI bằng key của người dùng; key chỉ nằm trong IndexedDB của máy. Đọc ảnh và giọng nói hiện chỉ có ở tầng API.

- Mọi lời gọi qua `src/ai/client.ts`: kiểm công tắc, key, mạng, hạn mức ngày; cộng token; hủy sau 20 giây (tính cả lúc đọc phần thân, kể cả chuyển giọng nói); lỗi thì màn hình dùng cách trên máy. Lỗi đọc theo `error.code` của OpenAI: hết tiền hoặc chạm hạn mức tài khoản, model không dùng được với key, key sai, gọi quá dày; mỗi loại một câu riêng. Hỏi Orbit có nút Hủy khi đang chờ AI; đọc dữ liệu lỗi thì báo lỗi, nút không kẹt.
- Model nhỏ mặc định `gpt-5.4-mini`, model lớn `gpt-5`, mức suy luận thấp nhất, `store: false`. Giọng nói dùng `gpt-4o-mini-transcribe`.
- Công tắc Đọc ảnh và Giọng nói tắt sẵn kể cả khi đã có key. Các công tắc khác bật sẵn khi lưu key lần đầu.
- Không gửi lên AI: câu có chữ vay, mượn, nợ; câu có chữ "chia"; câu có tên người trong sổ vay nợ hoặc trong các lần chia; tên ví tự đặt.
- Câu trả lời của Hỏi Orbit phải khớp số app tính (số, dấu, chiều so sánh kể cả "bớt", "đỡ tốn", đơn vị) và nêu đúng danh mục của số chính; số lấy từ ngày của kỳ không dùng làm số đếm ("12 khoản"). Sai thì dùng câu trên máy. Nhận xét tháng, tuần và gợi ý thói quen bằng AI chỉ được dùng số có trong số liệu đã gửi (số tiền viết gọn được làm tròn; số của lời khuyên như "10 phút" bỏ qua); sai thì dùng bản trên máy.
- Ghi chú "chỉ trả lời trên máy" của Hỏi Orbit nói đúng lý do: có tên người trong sổ, có chữ "chia", hay nói về vay nợ.
- Hỏi Orbit trên máy hiểu: tổng chi, tổng thu (một hay hai danh mục), danh mục lớn nhất, ngày và tháng chi nhiều nhất, khoản chi lớn nhất ("khoản nào tốn nhất"), trung bình ngày ("trung bình ngày", "một ngày"), so hai kỳ chi hoặc thu, theo danh mục được (nêu cả số chênh; kỳ nói trước là kỳ sau thì so kỳ sau với kỳ trước), số dư ví (các ví, mỗi ví, từng ví thì nêu từng ví rồi tổng), hỏi theo ghi chú và đếm lần ("mấy ly", "mấy lần"; bỏ động từ đầu cụm như "trả", "đóng", "đi"; khoản trả cho khoản cố định khớp cả theo tên khoản cố định), còn tiêu được bao nhiêu, có vượt hạn mức không, số dư quỹ (các quỹ thì nêu từng quỹ rồi tổng; tên quỹ khớp theo từ có trong tên: "quỹ Đà Lạt" là quỹ "Đi Đà Lạt"; "du" trong "quỹ du lịch", "quỹ du học" là tên quỹ, không phải "dư"), quỹ đã góp được bao nhiêu khi câu nêu cả tên hay hai từ liền nhau của tên, có hay không chữ "quỹ" ("Đà Lạt đã góp được bao nhiêu": số đã góp, kèm số đã chi từ quỹ và số còn khi khác nhau; góp theo kỳ thì chưa), ai nợ ai và vay nợ với một người trong sổ ("Tuấn còn nợ bao nhiêu"; nêu tên kèm số từng người, nói theo sổ). Kỳ: hôm nay, hôm qua, hôm kia, N ngày qua, tuần này, tuần trước, tháng này, tháng trước, tháng N, năm nay, năm ngoái. Loại câu hỏi thêm ở v0.16 và câu hỏi theo ghi chú không gọi AI.
- Cổng ý định (v0.16.3, `intentGate`): chỉ trả số khi câu có dấu hiệu hỏi số liệu ("bao nhiêu", "mấy", "tổng", "hết", "nhất", "so với", "hơn", "trung bình", "số dư", "còn", "nào", "ai", "không"…) hoặc là câu gọn nêu kỳ ("cafe tháng này"; "tiền thuê xe tháng 11" tìm trong ghi chú, không thấy thì nói không thấy). Câu ra lệnh (ghi, xóa, sửa, thêm…), câu hỏi về người khác ("hàng xóm tôi tiêu", "vợ tôi tiêu"), "bao giờ", "khi nào", mật khẩu và số tài khoản, trung bình theo giờ, tuần, tháng, tháng ngoài 1–12, ngày "d/m" thì nói chưa hiểu kèm lý do, không gọi AI.
- Không trả lời một câu khác câu đã hỏi (v0.16.3): ghi chú không có thì nói "không thấy", không cộng cả danh mục; câu gõ không dấu có chữ ngắn hai nghĩa ("con", "ca") thì hỏi lại, và "qua", "tang" không phải tên danh mục; "tiền nhà", "tiền điện" không thu thành "nhà", "điện"; từ thời gian lạ ("quý này", "tuần trước nữa"), "nên", "giá" thì nói chưa hiểu. Gõ sai hay gặp "hum qua", "hôm wa" được sửa; chữ viết tắt "bn", "trc", "hnay", "thg" (tháng), "tb" (trung bình), "dc", "đc" (được) được mở. Bộ câu hỏi có đáp án ở `bench/hoi-dap` (mục 9); bộ chấm kiểm thêm lớp lỗi "số 0 của một danh mục mà câu không nêu rõ".
- Nhận xét trên máy ở trang Tháng và trang Tuần luôn hiện; nút "Nhận xét bằng AI" chỉ có khi có key và công tắc bật. Giọng (Dịu, Thẳng, Cà khịa) chọn ở Cài đặt → AI, dùng được khi chưa có key.
- Nhập nhanh: AI tách mọi câu; bản nháp trên máy hiện lúc chờ và dùng khi mất mạng. Khoản chưa chắc có viền cam: khoản AI đọc chưa chắc khi máy cũng chưa chắc ở khoản đó, hoặc AI đọc khác loại thu/chi hay khác ngày với máy; AI đọc ngày ngoài 31 ngày qua, ảnh mà loại thu/chi lệch với chữ trên ảnh cũng chưa chắc. 30 câu có đáp án là test cố định ở `src/domain/quick.test.ts`.
- Bộ tách câu trên máy (v0.14, D-97, D-100): số có dấu chấm hoặc dấu phẩy nhóm là số đồng đầy đủ; đọc "chục", "rưỡi", "củ", và "cành", "xị" khi đứng cuối vế; nhân số lượng với đơn giá khi cùng danh từ ("3 ly mỗi ly 30k", "3 cái x 12k"); ngày ở đầu, giữa, cuối vế có chữ dẫn ("thứ 7 tuần trước", "hôm 25/11", "tối chủ nhật"); khoản thu ("mẹ cho 500k", "nhận lương", "bán …"); cắt ở số trần khi cả câu không có đơn vị ("phở 40 cf 20"). Khoản đoán, ngày tương lai, số tiền dưới 1.000 ₫ có viền cam. Từ v0.16.3: "1 chục trứng 35k" là số lượng; nhân sau số tiền ("30k x 2", "45k/tô" với "2 tô", "10k 1 cái" với "4 bánh"); "85 nghìn 500" là 85.500 ₫; "nửa triệu", "trăm rưỡi"; chữ chỉ khoảng ngày đổi ngày theo quy ước và có viền cam ("tuần trước" lùi 7 ngày, "tháng trước" cùng ngày tháng trước, "đầu tháng" mùng 1, "cuối tuần" thứ Bảy hay Chủ nhật gần nhất); khoản thu "lazada hoàn", "bạn trả tiền ăn", "trúng số", "thu hồi cọc", "tiền tăng ca"; số tiền mà ngay sau là số trơn hay số lượng ("phở 45k 2") có viền cam. Chiều thu/chi xét ai đưa tiền cho ai (`givesOut`): động từ đưa tiền đứng đầu ("trả lương giúp việc", "biếu mẹ", "lì xì cháu", "thưởng cho con") hay "cho" + người nhận ("thuốc bổ cho mẹ") là chi, kể cả khi có chữ của danh mục thu; người cho đứng đầu ("mẹ cho con", "anh trai cho em", "sếp thưởng") hay "được …" là thu. Câu không dấu "ban … duoc" là thu, có viền cam; "ban" không dấu đứng một mình chưa đoán là bán (có thể là bàn, bạn) nên vẫn là chi có viền cam. Người cho đứng đầu + "gửi tiền", "chuyển tiền" ("bố gửi tiền 2 triệu") là thu. Từ khóa của danh mục thu phải đúng dấu khi ghi chú gõ có dấu ("Lý Thường Kiệt", "năng lượng" không phải thưởng, lương); "lương khô" là món ăn; ghi chú bắt đầu bằng "mua" không lấy chiều thu từ từ khóa. Từ v0.16.3 (bo-7): "lít" ở cuối vế là 100 nghìn như "xị" ("karaoke 1 lít", "đi chợ hai lít"; "sữa 1 lít 35k" thì lít là thể tích; có chữ xăng, dầu, sữa, nước, nhớt, bia, rượu thì có viền cam); câu không dấu đọc cụm số kết bằng "chuc", "tram", "tram ruoi" ở cuối vế ("mi cay hai chuc"); "mỗi cái", "mỗi chiếc" nhân với số lượng của món đứng trước ("2 áo thun mỗi cái 120k"); vế "mỗi …" sau dấu phẩy là đơn giá của vế trước ("mua 5 cái bánh bao, mỗi cái 12k"); số lượng viết liền đơn vị trước dấu nhân ("táo 3kg x 60k"). Ghi chú có vay, mượn, nợ ("Tuấn trả nợ") luôn có viền cam. Câu chia tiền "ăn trưa 4 người 480k chia đều" lấy "4 người" làm số người. Cờ này cũng hiện ở bảng Chia tiền và dòng "Điền" của ô ghi chú ("lẩu 1.200 chia 4"); sửa số tiền thì cờ tắt.
- Test e2e giả lập OpenAI bằng `page.route`. Chỉ `pnpm ai:smoke` gọi API thật. Test kiểm `dist` không chứa chuỗi giống key.

## 8. Hệ thiết kế

Token màu, cỡ chữ và lớp dùng chung ở `src/index.css`; màu dải trên ở `src/ui/theme.ts`.

| Màu | Hex | Nghĩa |
|---|---|---|
| Đêm | #17172B | Chữ, nút chính, ô hôm nay |
| Trăng | #FFF0BF | Khối đầu mỗi màn của Tài chính |
| Hoàng hôn nhạt | #FDEBDC | Khối đầu mỗi màn của Thói quen (D-129); Sức khỏe dùng Cực quang nền #E3F4EC |
| Nắng | #F2C94C | Tiền đã tiêu đang ổn, nút Ghi |
| Hoàng hôn | #F28A1C | Tiêu nhanh hơn ngày |
| Sao Hỏa | #B33029 | Vượt, xóa |
| Cực quang | #0F7553 | Tiền vào |
| Bụi sao | #55566B | Chữ phụ |
| Nền đất | #ECEAE4 | Nền dưới khối Trăng, nền trang chồng và bảng (D-133) |
| Rãnh | #DFDCD4 | Đáy hốc |

- **Chữ**: sáu bậc 64 (số chính, một lần mỗi màn), 28 (tên màn), 20 (số phụ), 15, 13, 11. Big Shoulders chỉ cho số và tên màn; Be Vietnam Pro hai độ đậm 400 và 600. `src/ui/typeScale.test.ts` chặn cỡ ngoài thang.
- **Lớp**: `hero` (khối Trăng), `knob` (nổi, chạm được), `well` (lõm: "đang ở đây", ô nhập), `ink` (nút Đêm, nhiều nhất một cái mỗi màn), `card` (thẻ trắng bo 20).
- **Trang chồng và bảng** (D-133): nền Nền đất, nút Quay lại và Đóng là núm tròn 40. Hàng gom trong thẻ trắng (`Group` ở `src/ui/Group.tsx`), tiêu đề nhóm 13/600 ngoài thẻ; hàng cao từ 52, cách nhau bằng khoảng trống, không kẻ: [núm icon 40] tên, dòng phụ … số hay ›. Ô nhập là rãnh lõm cao 44 bo 14, viền 1px chữ phụ 70% (đang nhập thì Đêm), nhãn 13/600 ở trên; không ô gạch chân, không chữ chạm gạch chân (nút chữ 13/600, vùng chạm 44). Nút chính của trang dài (Kế hoạch tháng, Nhập lịch) ghim dưới đáy, ngoài vùng cuộn (`footer` của `Page`).
- **Hình dữ liệu**: chỉ vòng quỹ đạo và chấm, vẽ phẳng. Một ngoại lệ (D-130): tượng cơ thể ở Tiến bộ của Sức khỏe. Nắng và Hoàng hôn không tô chữ. Mỗi màu một nghĩa trong mỗi tracker: ở Tài chính màu xanh chỉ cho tiền kiếm được; ở Sức khỏe Cực quang là sức đã bỏ ra (buổi đã tập, cơ đã dùng), mệt là đậm hơn trên một dải Cực quang (sứ #F6F4EE → #3C9A78 ở 60% → #0B5A40 ở 10%), không đỏ, không vàng.
- **Tượng cơ thể** (D-130): lưới WebGL tự vẽ, không thư viện; chỉ vẽ lại khi có thay đổi (lúc đứng yên không có vòng `requestAnimationFrame`), mất ngữ cảnh WebGL thì dựng lại khi trình duyệt trả. Canvas `touch-action: pan-y` để kéo dọc vẫn cuộn trang. Lần đầu mở xoay một vòng 1,6 giây; sau mỗi buổi mới, các nhóm lên màu một lần trong 900 ms; Giảm chuyển động thì không cả hai, đổi mặt tức thì kèm mờ 150 ms. Nhãn đọc do dữ liệu sinh, kèm danh sách ẩn đủ mười nhóm.
- Vùng chạm tối thiểu 44; nút nhỏ hơn 44 có vùng chạm 48 × 48 bằng lớp `hit` mà không đổi hình (D-108). Hiệu ứng có hồi kết; tôn trọng Giảm chuyển động.
- Thành phần giao diện tương phản ít nhất 3:1 với nền (WCAG 1.4.11). Công tắc lúc tắt có viền trong 2px màu chữ phụ 60%, vì rãnh Kẻ nhạt chỉ đạt 1,28:1 (v0.16.3).

### Thay tượng cơ thể

Tượng là thành phần `src/features/health/figure/BodyFigure.tsx`; màn Tiến bộ chỉ biết hợp đồng props của nó (`values` mười số 0,1–1 theo thứ tự `MUSCLES`, `selected`, `onSelect`, `reducedMotion`, `intro`, `colorIn`, `label`, `hint`, `onReady`, `onUnsupported`), ghi ở đầu file. Mười mã nhóm, theo `MUSCLES` của `src/domain/health/types.ts`: 0 ngực, 1 lưng, 2 vai, 3 tay trước, 4 tay sau, 5 đùi trước, 6 đùi sau, 7 mông, 8 bắp chân, 9 bụng. Mặt chính của mỗi nhóm (để tự quay khi chọn) ở `SIDE` của `renderer.ts`.

- **Lưới khác, cùng bộ vẽ**: thay `public/suc-khoe/tuong.json`, không đổi mã. JSON `{ nv, nf, sc: [3], off: [3], c: [10 × [x, y, z, nx, ny, nz]], b }`; `b` là base64 của, theo thứ tự: vị trí nv × 3 uint16 little-endian (giá trị = q / 65535 × sc + off, đơn vị cm, y lên, z ra trước, chỉ nửa x ≥ 0, nửa kia là gương), pháp tuyến nv × 3 int8 (/127), mã nhóm nv uint8 (0–9, 255 là thân không thuộc nhóm nào), trọng số nhóm nv uint8 (trên 127 mới tô màu nhóm), che khuất nv uint8, mặt nf × 3 uint16 little-endian. Giới hạn: nv ≤ 65.535, nf ≤ 20.000, file dưới 300 kB. Lưới hiện tại (9.622 đỉnh, 15.488 mặt, 278 kB) sinh bằng `scripts/tuong/body.py`.
- **SVG thay WebGL**: viết lại `BodyFigure.tsx` giữ nguyên props; hai hình mặt trước và mặt sau, mỗi nhóm một vùng có tên (ví dụ `data-group="2"` cho vai) tô bằng `recoveryColor(r)` của `src/domain/health/recovery.ts`; chạm vùng gọi `onSelect(mã)`; dấu chọn là chấm Đêm 6 pt viền trắng và vòng 22 pt. Không cần lưới, nên xóa `renderer.ts`, file lưới và dòng `suc-khoe/*.json` của `vite.config.ts`.
- Dù cách nào: test ở `src/features/health/figure/figure.test.ts` (không màu ấm, bộ vẽ chỉ nạp động) và e2e `e2e/suc-khoe-tuong.spec.ts` phải qua; tọa độ chạm trong e2e (ngực ở (86, 81), lưng ở (114, 94) của khung 200 × 340…) theo lưới hiện tại, đổi hình thì sửa theo. Ảnh mẫu `suc-khoe-tien-bo.png` chụp chính tượng WebGL (chờ `data-figure="ready"` và `data-moving="false"` của khung tượng), nên đổi tượng thì chạy `pnpm e2e:screens:update` và xem lại ảnh này.

## 9. Kiểm thử

- Unit (Vitest) cho `src/domain`, `src/db`, `src/ai` và các cổng tĩnh trong `src/ui`.
- e2e (Playwright): WebKit giả lập iPhone 12 mini chạy cả bộ; WebKit khổ iPhone 15 Plus (vùng an toàn trên 59) chạy `e2e/layout.spec.ts`, `e2e/hang-dau.spec.ts` và các file `*a11y.spec.ts`; Chromium 412 × 774 chạy `e2e/android.spec.ts`, `e2e/a11y.spec.ts`, `e2e/hang-dau.spec.ts` và các file `e2e/suc-khoe*.spec.ts`.
- Benchmark tách câu ở `bench/tach-cau`, chạy cùng `pnpm test`, đáp án do model viết và model khác soát (D-99), chưa có người soát. `bo-1`, `bo-2`, `bo-3` (445 câu) đã dùng để chỉnh luật: ngưỡng đúng trên 95% câu, sai ngầm không quá 1%. `bo-5` (188 câu, v0.16.3) là câu của đợt soát 05/12/2026 và câu về "chục", nhân, đơn giá, khoảng ngày, chiều thu/chi. `bo-6` (139 câu, v0.16.3) là bộ niêm phong cũ đã mở thành bộ chỉnh, thêm câu biếu, tặng, mừng, lì xì theo chiều ai đưa tiền cho ai; ngưỡng đúng trên 97,5%. `bo-7` (176 câu, v0.16.3) là bộ niêm phong vòng 2 (150 câu, người không đọc mã viết; đo lần đầu 92,0% câu đúng, 1,6% khoản sai ngầm) đã mở thành bộ chỉnh, không đổi đáp án nào, thêm 26 câu cùng các lớp lỗi đã sửa; ngưỡng đúng trên 99%, sai ngầm không quá 0,5%. Mọi file `*-niem-phong.jsonl` là bộ niêm phong, bộ chấm tự nhận: không được dùng để chỉnh luật và là con số báo cáo. `bo-4-niem-phong` (100 câu): 91% câu đúng, 2,5% sai ngầm (D-100); sau v0.16.3: 96%, 0,8%.
- Bộ câu hỏi Hỏi Orbit ở `bench/hoi-dap`, chạy cùng `pnpm test`: mỗi file `<tên>.json` có dữ liệu sao lưu, ngày hôm nay và câu hỏi có đáp án; bộ chấm nạp dữ liệu như trang Hỏi Orbit, trả lời trên máy, xếp mỗi câu vào đúng, chưa hiểu, sai chắc nịch. Cổng: không có câu sai chắc nịch ở mọi bộ; `bo-1` (211 câu trên 3 tháng dữ liệu, đáp án tính bằng script Python độc lập `tao-bo-1.py`) đúng từ 92,8%; `bo-2` (155 câu, bộ niêm phong cũ do người không đọc mã viết, mở thành bộ chỉnh ở v0.16.3) đúng 100%; `bo-3` (165 câu: 150 câu của bộ niêm phong vòng 2, đo lần đầu đúng 94,7%, sai chắc nịch 2,7%, cộng 15 câu cùng các lớp lỗi đã sửa) đúng 100%. Không bộ nào được trả số 0 của một danh mục mà câu không nêu rõ (`zeroForUnnamedCategory`). File có `niem-phong` trong tên chỉ in số câu.
- Cổng hiệu năng (D-103): `e2e/perf.spec.ts` đếm số dòng đọc từ IndexedDB lúc mở và lúc lưu ở hai lịch sử dài ngắn khác nhau; `pnpm build` hỏng khi JavaScript khởi đầu vượt 160 kB gzip; `pnpm perf` in bảng số đo.
- `pnpm lint` (ESLint: typescript-eslint và quy tắc hook của React, không lỗi, không cảnh báo) chạy đầu `pnpm gate` và trong CI.
- So ảnh chụp (D-116): `e2e/anh-chup.spec.ts` chụp 37 ảnh: 17 màn trên iPhone 12 mini và cũng 17 màn đó trên iPhone 15 Plus (gồm năm màn Sức khỏe, Hôm nay và Lịch của Thói quen) và 3 trên Galaxy S9+ với dữ liệu và giờ cố định, rồi so với ảnh mẫu ở `e2e/anh-mau/`. Bộ này chạy trong container Playwright chính thức (`pnpm e2e:screens`), vì máy dev khác font. Ngưỡng: lệch màu 0,04, tối đa 0,1% điểm ảnh. Đổi giao diện có chủ ý thì chạy `pnpm e2e:screens:update`, xem từng ảnh đổi rồi mới commit.
- `pnpm gate` = lint, unit, build, e2e lặp hai lần, so ảnh chụp. Máy đang tải nặng thì các ca e2e dài có thể hết giờ; chạy lại với ít luồng hơn trước khi kết luận là lỗi.
- Đổi schema: tăng version Dexie, thêm bước nâng cấp file sao lưu, thêm file mẫu của version cũ vào test.

## 10. Việc còn treo từ trước v0.14

- Dự báo cuối tháng: cuối tháng 12/2026 chạy lại công thức trên dữ liệu thật. Từ ngày 8, lệch không quá 15% tiền để tiêu ở ít nhất 8 trên 10 ngày; không đạt thì chỉnh.
- Nhịp tiêu riêng cho từng thứ trong tuần: cần 4 tuần dữ liệu.
- Hai dấu trên ô lịch (tiền vào, hóa đơn tới hạn) đã bỏ khỏi dải tuần, chưa có chỗ mới.
- Micro trong app đã cài trên iOS sau khi đóng mở lại app: cần thử trên máy thật.
- Chưa làm: giao diện tối, trả một phần khoản chia tiền, lọc Giao dịch theo thứ trong tuần, đồng bộ nhiều máy.
