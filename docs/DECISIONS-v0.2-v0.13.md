# Quyết định D-01 đến D-81 (v0.2 – v0.13), bản rút gọn

Mỗi quyết định một dòng, để tra khi chú thích mã nhắc `D-xx`. Bản đầy đủ, kèm các sửa sau rà soát và số đo: `git show v0.13.0:docs/DECISIONS.md`. Quyết định mới ghi ở [DECISIONS.md](DECISIONS.md).

Ngày: D-01 – D-59 là 01/12/2026; D-60, D-61 là 02/12; D-62 – D-75 là 03/12; D-76 – D-81 là 04/12.

## v0.2: AI và ví

| # | Quyết định | Lý do |
|---|---|---|
| D-01 | Thêm 44 pt dưới vùng an toàn trên cùng của mọi màn, chỉ khi vùng an toàn lớn hơn 0. | iOS phủ lớp mờ khoảng 45 pt dưới thanh trạng thái. |
| D-02 | Thanh điều hướng 78 pt, đệm dưới = vùng an toàn dưới − 14 pt. Kích thước thanh đã thay bởi D-63, D-69. | Bù khoảng đã thêm ở trên. |
| D-03 | Model nhỏ mặc định `gpt-5-mini`. Mặc định đã thay bởi D-77. | Đúng 4/4 danh mục khi thử; các model nano sai. |
| D-04 | Key nằm trong bảng IndexedDB riêng (`secrets`); app gọi thẳng api.openai.com. | Sao lưu và khôi phục không đụng tới key. |
| D-05 | Công tắc AI khóa khi chưa có key; lưu key lần đầu thì bật sẵn. | Đã dán key là muốn dùng. |
| D-06 | Giới hạn mặc định: model nhỏ 300.000 token/ngày, model lớn 50.000. | Để key còn dùng cho việc khác. |
| D-07 | Số bốn chữ số có nút "Hay là 2.500 ₫?", không thêm phím. | Chỉ 1.000–9.999 có hai cách hiểu. |
| D-08 | Góp quỹ không đổi số dư ví; chi từ quỹ có trừ ví. | Quỹ là tiền để riêng trong ví. |
| D-09 | Chuyển tiền là một giao dịch `transfer` có `walletId` và `toWalletId`. | Một bản ghi thì hoàn tác, sửa, xóa trọn vẹn. |
| D-10 | Tách số version IndexedDB khỏi số version file sao lưu. | Bảng chỉ có trên máy không cần tăng version file. |
| D-11 | Nhập bằng câu tách trên máy trước, có AI thì thay bằng kết quả AI; ghi rõ nguồn. | Luôn có kết quả khi AI chậm hay lỗi. |
| D-12 | Trang Ví nhập "số tiền đang có thật"; app tự suy ra số dư đầu. | Tự tính số dư đầu dễ sai. |
| D-13 | Trang ít dùng tách thành gói riêng, tải sẵn khi app rảnh 1,5 giây; gói Sao lưu chỉ tải khi mở. | Giữ gói chính dưới trần B-05. |
| D-14 | Dòng "Chi vào đâu" cao 36 pt khi thành nút. Đã thay bởi D-66. | Theo thiết kế lúc đó. |
| D-15 | Ví đi của lần chuyển ví không thành ví mặc định; màn Ghi nằm trên các trang. | Chuyển tiền không nói gì về khoản chi sau. |
| D-16 | Bảng trượt cao tối đa tới mép dưới vùng mờ. | Tiêu đề bảng không lọt vào vùng mờ. |
| D-17 | Đường ghi không có ô chọn ví dùng ví lần trước; không có thì Tiền mặt. | Ghi cứng Tiền mặt làm lệch số dư ví. |
| D-18 | Gói trang tải lỗi thì hiện "Chưa mở được trang" với nút tải lại. | Không làm trắng app khi mất mạng. |
| D-19 | Thanh báo hiện bằng mờ dần và trượt 8 px. | Trượt từ dưới lên che nút Ghi. |
| D-20 | Model lớn mặc định `gpt-5`; mọi việc dùng mức suy luận thấp nhất; `store: false`. | "minimal" 3,3 giây so với "low" 13–15 giây, nội dung tương đương. |
| D-21 | Lời gọi bị hủy vì quá 20 giây vẫn cộng token ước lượng. | OpenAI vẫn tính token. |
| D-22 | Khôi phục file không có cài đặt AI thì giữ cài đặt AI của máy; xóa key có Hoàn tác. | Key chỉ hiện một lần khi tạo. |
| D-23 | Câu có chữ vay, mượn, nợ chỉ tách trên máy, không gửi AI. | Câu vay nợ chắc chắn có tên người. |
| D-24 | Mã AI tải sau, không nằm trong gói chính. | Trần B-05. |
| D-25 | Tổng kết tháng và Xem lại tuần viết lại theo cùng hệ thiết kế. | Hai trang còn dùng thẻ nổi cũ. |
| D-26 | Nhận biết vay nợ theo chữ có dấu; chỉ so chữ bỏ dấu khi cả câu gõ không dấu. Câu có tên người trong sổ nợ cũng không gửi AI. | Bỏ dấu làm "váy", "muốn", "nó" thành vay, mượn, nợ. |
| D-27 | Khoản vay nợ trong câu không vào danh sách lưu; chỉ sang chỗ ghi vay nợ. | Lưu thành khoản chi làm lệch ví và không tạo khoản nợ. |
| D-28 | Dấu phẩy giữa hai chữ số là dấu thập phân; "1tr200" và "1 triệu 2" là 1,2 triệu. | Cách viết tiền phổ biến. |
| D-38 | Cập nhật lên bản có tính năng AI mới: máy đã có key và đang bật ít nhất một tính năng thì tính năng mới bật sẵn. | Người đã tắt hết AI không bị bật lại. |

## v0.3: Hỏi Orbit và Thói quen

| # | Quyết định | Lý do |
|---|---|---|
| D-29 | Check-in bù trước ngày bắt đầu thì lùi ngày bắt đầu; bỏ check-in đó thì tiến lại. | Người dùng hay tạo thói quen sau khi đã làm vài hôm. |
| D-30 | Ẩn thói quen giữ nguyên lịch sử. Thói quen N ngày/tuần: tuần đủ N lần thì ngày nghỉ vẫn đạt; tuần thuộc tháng chứa thứ Năm của nó. | Ẩn không phải viết lại lịch sử. |
| D-31 | Đổi mục tiêu áp dụng cho cả lịch sử; bảng sửa nói rõ. | Giữ lịch sử mục tiêu phức tạp hơn lợi ích. |
| D-32 | Hỏi Orbit có AI dùng hai lời gọi model nhỏ: chọn hàm, rồi diễn đạt. Câu có tên người trong sổ nợ chỉ trả lời trên máy; loại câu chưa hỗ trợ thì nói rõ, không gọi AI. | App tự tính mọi số. |
| D-33 | Câu AI chỉ chứa số có trong số liệu đã gửi, đúng dấu, đúng chiều so sánh, không đổi đơn vị; sai thì dùng câu trên máy. | Số phải khớp tuyệt đối. |
| D-34 | "So với kỳ trước" của kỳ đang chạy so cùng số ngày. "Tháng N" lớn hơn tháng hiện tại là năm trước. | So nửa tháng với cả tháng luôn ra "ít hơn". |
| D-35 | Gợi ý thói quen bằng AI chỉ gọi khi bấm; lưu đệm theo tuần và danh sách thói quen. | Hạn mức model lớn nhỏ. |
| D-36 | Hiểu câu hỏi trên máy: câu có dấu thì chỉ nhận đúng dạng có dấu; còn chữ không khớp thì trả lời "chưa hiểu". | Sai mà tự tin tệ hơn nói chưa hiểu. |
| D-37 | Chỉ so một kỳ với kỳ liền trước; so hai kỳ không liền thì nói rõ không so được. | Hàm so sánh có một tham số kỳ. |
| D-39 | Mọi tab có dải đứng yên 94 pt cùng màu phần đầu màn; nội dung bị cắt ngay dưới dải. | iOS làm mờ một màu phẳng thì không thấy gì. |
| D-40 | Thu nhập dự kiến có ngày nhận và ví nhận; tới ngày mà chưa ghi thì nhắc, không tự cộng tiền. | Lương có thể trễ hoặc khác số. |
| D-41 | Màn chào thêm bước "Tiền đang có", không bắt buộc. | Người mới cần số dư thật làm điểm xuất phát. |
| D-42 | Ngày nhận, ví nhận, dấu "Đã nhận" là trường không bắt buộc; file sao lưu không tăng version. | Bản cũ và mới nhập được file của nhau. |

## v0.4: Chia tiền

| # | Quyết định | Lý do |
|---|---|---|
| D-43 | Làm tròn tới 1.000 ₫, phần lẻ mình chịu ở cả hai chiều; mỗi phần dưới 1.000 ₫ thì chia tới đồng. | Không ghi người khác nợ nhiều hơn phần thật. |
| D-44 | "Theo phần" là bộ đếm số phần của từng người. Người khác trả thì chỉ cần tên người trả. | Một chạm, đủ cho "người này ăn gấp đôi". |
| D-45 | Nợ của chia tiền nằm trong sổ Vay nợ, nhãn "Chia tiền": mỗi người mỗi chiều một khoản, không gộp với khoản vay thường. | Một khoản vay cho mỗi ly trà sữa làm sổ dài vô ích. |
| D-46 | Trang Chia tiền tính số ròng theo người. "Trả hết" ghi một khoản; hai chiều cùng còn thì ghi một thu một trả cùng ví. Tiền trả dư tính sang chiều ngược lại. | Hai khoản hai chiều phải cùng về 0. |
| D-47 | Gợi ý nhóm: cùng tập người đã chia chung từ 2 lần. | Không cần bảng đếm riêng. |
| D-48 | Câu có chữ "chia" đứng riêng, hoặc có tên người trong các lần chia và nhóm, không gửi AI ở mọi chỗ. Người trả phải trông như tên. | Câu có tên người không gửi lên AI. |
| D-49 | IndexedDB version 4, file sao lưu version 3. Mã chia tiền tải sau. | Bảng mới nằm trong file sao lưu. |
| D-50 | Sửa giao dịch thuộc một lần chia có "Xóa cả lần chia". Màn Ghi có lối vào Chia tiền khi đang ghi khoản chi. | Hoàn tác chỉ sống 5 giây. |
| D-51 | Chỉ phần đọc được thành câu chia tiền mới là dòng Chia tiền ("tiệc chia tay 500" là khoản thường). Đã lưu một phần câu thì khóa "Tách lại". | Rà soát tìm ra ba cách lưu trùng hoặc mất khoản. |

## v0.5 – v0.6: Một màn ghi, gọn và dịu

| # | Quyết định | Lý do |
|---|---|---|
| D-52 | Nền trang đổi theo màu dải trên của màn đang mở; `overscroll-behavior: none` trên html. | iOS 26 lấy màu vùng thanh trạng thái từ nền trang. |
| D-53 | Hệ thống nhìn "gọn và dịu": kem #FFF0BF cho khối lớn, mật ong #F2C94C cho điểm nhấn; chữ, nút, hàng nhỏ lại; thanh điều hướng sáng. Thang chữ đã thay bởi D-61. | Vàng #FFD23F quá gắt. |
| D-54 | "Gõ là thay": số điền sẵn hiện như đang được chọn; phím đầu tiên thay số đó. | Trước đây gõ nối vào số cũ (30.000 gõ 5 thành 300.005). |
| D-55 | Màn Ghi có 5 loại luôn thấy: Chi · Thu · Chuyển ví · Quỹ · Vay nợ. Người mới, quỹ mới gõ ngay trong màn. Ví chạm là đổi; ví mặc định theo danh mục, thu nhập mặc định Ngân hàng. Ngày ghi bù nhớ trong phiên. | Việc ngoài khoản chi thường bị giấu trong ô cuộn. |
| D-56 | Chạm ô số tiền thì bỏ tiêu điểm ô chữ trước; số mục tiêu của quỹ không bắt buộc. | Bàn phím iOS che bàn phím số nên không tạo được quỹ. |
| D-57 | Ví mặc định tính theo đúng việc đang ghi; đổi loại cùng nhóm thì giữ danh mục; cái đang sáng trên màn phải là cái sẽ lưu. | Rà soát: 14 lỗi, nặng nhất là ghi nhanh trừ nhầm ví. |
| D-58 | Một màn ghi cho mọi khoản: sửa giao dịch, trả khoản cố định, nhận thu nhập, thu trả nợ, góp chi quỹ đều mở màn Ghi có điền sẵn. Tổng quan có "Cần làm" và số chính là tiền còn để tiêu. Nút lưu nằm trong hàng ghi chú khi đang gõ. | Bảy luồng phụ mỗi luồng một bảng; trả tiền nhà qua nút + bị trừ hai lần. |
| D-59 | Thêm, đổi tên, ẩn ví (tối đa 12). Ba ví có sẵn giữ id `cash`, `bank`, `ewallet`. Chỉ ẩn được khi số dư 0; Tiền mặt không ẩn được. Tên ví tự đặt không gửi AI. | Người có nhiều tài khoản không phân biệt được với ba ví cố định. |
| D-60 | Sau góp ý "nhiều chữ, rối": cắt chú thích lặp. Đi vay vẫn cộng ví nhưng không tô xanh; thêm "Đang nợ" và "Thực có". Android và máy tính có "Bắt đầu dùng". Mục gập ở Ngân sách đã thay bởi D-66, D-74. | Ghi âm khoản vay thì số dư ví sai; người dùng muốn thấy mình đang nợ. |

## v0.7: Quỹ đạo

| # | Quyết định | Lý do |
|---|---|---|
| D-61 | Thang chữ sáu bậc: 56 (thay bằng 64 ở D-69), 28, 20, 15, 13, 11; ô nhập 16. Be Vietnam Pro chỉ 400 và 600. Có cổng kiểm. | v0.6 có 19 cỡ chữ và 36 đường kẻ đen. |
| D-62 | Nền xám ấm, không viền đen; nút phụ nền Đêm 6%; khối danh sách dùng chung trong `src/ui/List.tsx`. Bụi sao #55566B. Nút phụ bị tắt thì mờ 40%. | Viền đen dày làm màn "thô"; #55566B đạt 6,3 : 1. |
| D-63 | Thanh tab nổi chỉ có icon, giữ ngón tay để xem tên. Thông báo là viên Đêm một dòng; lời khuyên sau giao dịch vào mục Lưu ý của Ngân sách. Bộ máy insight tải sau. Thông điệp mới không thay thông điệp đang chờ quan trọng hơn (`outranks`). | Thông báo hai tầng che lịch và nút Ghi. |
| D-64 | Lịch tô theo "mức ngày" (tiền để tiêu ÷ số ngày của tháng), so phần tiêu linh hoạt; khoản cố định và chi từ quỹ không đẩy ô lên. Vòng nhịp tiêu (`src/domain/orbit.ts`). Đổi tracker vào Cài đặt. | Trả lời "hôm đó tiêu có quá không" theo kế hoạch của chính người dùng. |
| D-65 | `pnpm gate` = unit, build, một lượt e2e lặp 2 lần. Bỏ chờ cứng trong e2e. Cổng tĩnh `lightOnly.test.ts` thay cho lượt tối đi qua mọi màn. | Cổng từ 10,5 phút còn khoảng 5 phút. |
| D-66 | Giao dịch, Thống kê, Ngân sách dùng chung khối danh sách. Ngân sách: khối đầu là số Thực có. Cuộn ảo ở Giao dịch khóa theo danh tính dòng. Số trong danh sách không kèm ₫. | Theo bản thiết kế đã duyệt. |
| D-67 | Hết vòng ở lần mở đầu của tháng mới khi tháng trước có kế hoạch (`Settings.roundSeen`). Icon app nền Đêm, vòng Trăng, chấm Nắng. "Ngày không chi" chỉ đếm từ ngày bắt đầu dùng. | Khoảnh khắc khép một tháng. |
| D-68 | Màn chào có "Khôi phục từ file". Không bao giờ hướng dẫn xóa app để đổi icon. | Trên iOS xóa app web là xóa dữ liệu; người dùng tưởng mất hết. |

## v0.8 – v0.9: Soft, Ngân sách, Android

| # | Quyết định | Lý do |
|---|---|---|
| D-69 | Nổi là chạm được, lõm là đang ở đây. Nền đất #ECEAE4; lớp `hero`, `card`, `knob`, `well`, `ink`. Hình danh mục là núm 40 có icon nét. Số chính 64. Trang chồng giữ nền trắng. | Chủ dự án muốn độ hoàn thiện cao hơn v0.7. |
| D-70 | Tổng quan: vòng lớn phẳng (`HeroOrbit`), số "Còn để tiêu" ở giữa, một dòng về hôm nay (`todayLeft`), chạm vòng đổi câu. Lịch mặc định là dải tuần. Ô lịch một tín hiệu màu, bỏ số tiền và hai dấu trong ô. | "Vòng, một dòng, tuần này, hôm nay." |
| D-71 | Màn Ghi một việc: loại khoản là thẻ chọn, dòng ngày · ví, ghi chú luôn thấy, năm núm (bốn hay dùng và "Tất cả"), một nút Đêm. | Gõ số, chạm danh mục, Lưu. |
| D-72 | Màn chào chỉ hiện bước đang làm trên vòng bốn điểm, có "Để sau". Hết vòng còn một kết quả, một câu, một nút. | Màn một việc. |
| D-73 | Chỉnh sau rà soát v0.8: Sao Hỏa #B33029; dòng hôm nay không dùng chữ "mức ngày"; gợi ý ghi chú mở lên trên; nút chính bị tắt nền Đêm 10%. | Chữ 13 trên nền đất phải đạt 4,5 : 1. |
| D-74 | Ngân sách hướng B: số Thực có và ba núm Ví · Quỹ · Đang nợ; Sắp tới; Hạn mức bằng vòng nhỏ; một dòng Kế hoạch tháng; mục gập nhớ trong localStorage. | Trang từ 2,3 còn 1,6 màn. |
| D-75 | Galaxy S9+ là máy thứ hai. Nút Quay lại Android đóng từng lớp (`backStack.ts`); iPhone tắt hẳn. Không đổi cỡ chữ theo bề ngang. e2e Chromium chỉ chạy `android.spec.ts`. | Máy rộng hơn 12 mini, chỉ cần không tràn. |

## v0.10 – v0.13: Dự báo, Nhập nhanh, Phát hiện

| # | Quyết định | Lý do |
|---|---|---|
| D-76 | Dự báo cuối tháng (`forecast.ts`): nhịp 14 ngày, cần 5 ngày có ghi, ngày tiêu hơn 3 lần trung vị chỉ tính 3 lần. Điểm hạ cánh vẽ trên vòng. Dòng thử ở màn Ghi. Tab Giao dịch và Thống kê tách khỏi gói chính. | Trả lời "cứ thế này thì cuối tháng ra sao" mà không thêm kiểu biểu đồ. |
| D-77 | Nhập bằng ảnh và giọng nói. Model nhỏ mặc định `gpt-5.4-mini`. Ảnh thu về cạnh dài 1.024 trên máy. Giọng nói ghi bằng MediaRecorder rồi gửi `gpt-4o-mini-transcribe`, tối đa 30 giây; số nói bằng chữ đổi trên máy (`normalizeSpokenAmounts`). Hai công tắc tắt sẵn. | Nhận dạng giọng nói của trình duyệt không chạy trong web app đã cài trên iPhone. |
| D-78 | Giọng của Orbit: Dịu, Thẳng, Cà khịa (`settings.ai.tone`); chỉ đổi một dòng trong lời nhắc; bước kiểm số D-33 giữ nguyên. | Cùng phân tích, đổi cách nói, không tốn thêm token. |
| D-79 | Phát hiện (`findings.ts`): mỗi tuần chọn mẫu lệch nhất chưa nói trong 4 tuần; không lưu đã nói gì, tính lại các tuần trước. Câu nói rõ tên tháng. | Kết quả ổn định, khôi phục từ file vẫn ra như cũ. |
| D-80 | Kỷ lục (`records.ts`): K-01 chuỗi ngày trong mức, K-02 tuần nhẹ nhất, K-03 ngày không chi đếm như Hết vòng. Mỗi kỷ lục báo một lần; không huy hiệu; đứt chuỗi không báo. | Không biến ghi chép thành trò chơi. |
| D-81 | Nhập nhanh nằm trên màn Ghi: một khoản điền vào màn Ghi, từ hai khoản mở trang Kiểm tra; Nói ở chỗ nút Lưu, núm Ảnh bên trái, tối đa 5 ảnh. AI vẫn tách mọi câu; khoản chưa chắc có viền cam. | Đo 30 câu: AI 30/30, bộ tách trên máy 26/30 và sai ngầm 3 câu. |
