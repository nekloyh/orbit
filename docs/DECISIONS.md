# Nhật ký quyết định

Những điểm chưa rõ được tự quyết khi làm v0.2 và v0.3, kèm lý do. Mới nhất ở cuối.

| # | Ngày | Quyết định | Lý do |
|---|---|---|---|
| D-01 | 01/12/2026 | Thêm 44pt dưới vùng an toàn trên cùng của mọi màn (chỉ khi vùng an toàn > 0). | Ảnh chụp iPhone cho thấy iOS phủ một lớp mờ kéo dài khoảng 45pt dưới thanh trạng thái; hàng "Tài chính" và avatar nằm trong lớp đó. 44pt là một hàng chạm, đủ ra khỏi vùng mờ. |
| D-02 | 01/12/2026 | Thanh điều hướng còn 78pt: đệm dưới = vùng an toàn dưới − 14pt (20pt trên 12 mini). | Bù lại khoảng đã thêm ở trên. 20pt vẫn đủ xa thanh Home (thanh Home nằm trong 13pt cuối). |
| D-03 | 01/12/2026 | Model nhỏ mặc định `gpt-5-mini`; cho chọn `gpt-4.1-mini`, `gpt-5.4-mini`, `gpt-5-nano`. | Thử cùng một câu 4 khoản: gpt-5-mini, gpt-4.1-mini, gpt-5.4-mini đúng 4/4 danh mục; gpt-5-nano và gpt-5.4-nano sai. gpt-5-mini thuộc nhóm model nhỏ của chương trình chia sẻ dữ liệu (hạn mức lớn); gpt-5.4-mini nhanh nhất (1,3s) nhưng chưa chắc nằm trong hạn mức miễn phí nên chỉ để lựa chọn. |
| D-04 | 01/12/2026 | Key lưu trong bảng IndexedDB riêng (`secrets`), app gọi thẳng api.openai.com. | Theo yêu cầu. Bảng riêng giúp file sao lưu và thao tác khôi phục không đụng tới key. |
| D-05 | 01/12/2026 | Công tắc AI khóa khi chưa có key; lưu key lần đầu thì bật sẵn mọi tính năng. | Đã dán key là muốn dùng AI; nếu bật sẵn thì không phải vào bật từng cái. Vẫn tắt riêng được. |
| D-06 | 01/12/2026 | Hai giới hạn mặc định: model nhỏ 300.000 token/ngày, model lớn 50.000 token/ngày. | Thấp hơn nhiều so với hạn mức 2M và 200k để key còn dùng cho việc khác; một ngày ghi bình thường chỉ tốn vài nghìn token. |
| D-07 | 01/12/2026 | Số lẻ dưới 10.000 dùng nút "Hay là 2.500 ₫?" dưới số tiền, không thêm phím. | Giữ đúng bàn phím 12 phím của thiết kế. Chỉ số 4 chữ số (1.000–9.999) mới có hai cách hiểu nên nút chỉ hiện ở đó. |
| D-08 | 01/12/2026 | Góp quỹ không đổi số dư ví; chi từ quỹ có trừ ví. | Quỹ là phần tiền để riêng trong ví/tài khoản; tiền chỉ ra khỏi ví khi thật sự tiêu. |
| D-09 | 01/12/2026 | Chuyển tiền là một giao dịch loại `transfer` có `walletId` (đi) và `toWalletId` (đến). | Một bản ghi thì hoàn tác, sửa, xóa đều trọn vẹn; tách hai bản ghi dễ lệch. |
| D-10 | 01/12/2026 | v0.2 giữ file sao lưu version 1; tách số version IndexedDB khỏi số version file sao lưu. | v0.2 chỉ thêm trường tùy chọn và bảng chỉ có trên máy. Tăng version file để dành cho v0.3 (thói quen) như yêu cầu. |
| D-11 | 01/12/2026 | Nhập bằng câu luôn tách offline trước, có AI thì dùng kết quả AI thay vào; bảng xem lại ghi rõ "Tách bằng AI" hay "Tách trên máy". | Người dùng luôn thấy kết quả ngay cả khi AI chậm hay lỗi, và biết nguồn để kiểm tra kỹ hơn. |
| D-12 | 01/12/2026 | Trang Ví sửa số dư bằng cách nhập "số tiền đang có thật"; app tự lưu số dư đầu = số thật − tổng thay đổi đã ghi. | Người dùng nhìn số dư ngân hàng hay ví tiền mặt rồi gõ lại là khớp ngay; tự tính số dư đầu dễ sai. Trang vẫn hiện số dư đầu của từng ví. |
| D-13 | 01/12/2026 | Tách các trang ít dùng (Cài đặt, Sao lưu, Kiểm tra thiết bị, Kế hoạch, Tổng kết, Vay nợ, Quỹ, Ví) thành gói riêng; app rảnh 1,5 giây thì tải sẵn các gói nhỏ, trừ gói Sao lưu (Zod). | Gói chính 155,4 kB gzip (v0.1: 191,6 kB, giảm 18,9%). Tải sẵn để lần mở trang đầu không chờ; gói Sao lưu lớn nhất và ít dùng nhất nên chỉ tải khi mở trang. Mọi gói vẫn nằm trong bộ nhớ offline. |
| D-14 | 01/12/2026 | Dòng "Chi vào đâu" ở Thống kê giữ cao 36pt khi thành nút. | Đúng kích thước thiết kế; dòng chạy hết bề ngang nên dễ chạm, và có nền nhấn khi chạm. |
| D-15 | 01/12/2026 | Ví đi của lần chuyển ví không thành ví mặc định cho khoản chi sau; màn Thêm nằm trên các trang (z 35). | Chuyển từ ngân hàng sang tiền mặt không có nghĩa khoản chi sau trả bằng ngân hàng. Màn Thêm phải hiện được khi mở từ trang Ví. |
| D-16 | 01/12/2026 | Bảng trượt cao tối đa tới mép dưới vùng mờ (100dvh − 94pt trên 12 mini), không còn 92%. | 92% của 812pt đặt tiêu đề bảng ở khoảng 95pt, sát vùng mờ; giới hạn mới giữ tiêu đề rõ như các màn khác (UI-01). |
| D-17 | 01/12/2026 | Mọi đường ghi không có ô chọn ví (Đã trả hóa đơn, định kỳ, thu/trả nợ ở trang Vay nợ, chi từ quỹ, vay người mới) dùng ví lần trước như màn Thêm; không có thì Tiền mặt. | Trước v0.2 ví chỉ là nhãn; từ khi có số dư ví (B-02), ghi cứng Tiền mặt làm lệch số dư của người hay trả bằng ngân hàng. Sửa ví từng khoản vẫn làm được ở Sửa giao dịch. |
| D-18 | 01/12/2026 | Gói trang tải lỗi thì hiện bảng "Chưa mở được trang" với nút Tải lại app, không làm trắng app. | Lần mở đầu sau khi cài, service worker chưa điều khiển trang; mất mạng lúc đó thì gói trang không tải được. |
| D-19 | 01/12/2026 | Thanh báo hiện ra bằng mờ dần và trượt 8px, không trượt từ dưới thanh điều hướng lên. | Test lặp bắt được: trong 0,2 giây đầu thanh báo che nút +, nên chạm + ngay sau khi lưu bị nuốt mất. |
