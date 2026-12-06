# Phép thử máy v0.17: hướng dẫn cho chủ dự án

Tờ này là ngoại lệ có chủ đích với quy ước "không file kế hoạch": đây là hướng dẫn từng bước để đo trên Galaxy S9+ những số
quyết định bọc bằng Capacitor hay viết lại (SPEC-v0.14 mục 3: M-01, M-06, M-09, M-10, M-12). Không phải nhật ký.

Bạn cần: file `orbit-thu-<mã commit>.apk` (trợ lý để ở `~/Projects/orbit-research/apk/`), Galaxy S9+, cáp USB hoặc cách
chép file bất kỳ, khoảng 30 phút.

## 0. Trước khi cài

- "Orbit thử" là một app riêng (tên gói `app.orbit.thu`, chỉ để thử, KHÔNG phải tên gói phát hành, M-14). Nó có kho dữ liệu
  riêng, không đụng tới Orbit đang dùng trong Chrome. Nạp dữ liệu thử ở bước 2 chỉ xóa dữ liệu của Orbit thử.
- Máy cần Android 8 trở lên (Capacitor 9) và Android System WebView bản 111 trở lên (Tailwind 4). Mở CH Play, tìm
  "Android System WebView" và "Chrome", bấm Cập nhật nếu có. WebView quá cũ thì app hiện trang "WebView của máy quá cũ".
- Cỡ chữ của máy để mặc định cho các bước đo (bước 9 mới đổi).
- Sạc trên 50%, tắt chế độ tiết kiệm pin (Samsung hạ xung CPU khi tiết kiệm pin, số đo sẽ chậm hơn thật).

## 1. Cài APK

1. Chép file APK vào máy (thư mục Download).
2. Mở app **Tệp của tôi** → Download → bấm file APK.
3. Máy hỏi quyền "Cài ứng dụng không rõ nguồn" cho Tệp của tôi: bật, quay lại, bấm **Cài đặt**.
4. Play Protect có thể cảnh báo app lạ: chọn **Vẫn cài đặt** (bản debug, không ký phát hành).
5. Mở **Orbit thử**. Màn chào hiện ra; lần mở này được ghi là "lần đầu sau khi cài".

Cài bản mới hơn đè lên bản cũ được (cùng khóa ký debug của máy dựng). Nếu máy báo "xung đột gói", gỡ Orbit thử rồi cài lại.

## 2. Mở màn Phép thử máy và nạp dữ liệu

1. Ở màn chào bấm **Để sau** hai lần rồi **Bắt đầu**.
2. Bấm bánh răng (góc trên phải Tổng quan) → **Kiểm tra thiết bị** → nút **Phép thử máy (v0.17)**.
3. Mục 7 "Thông tin máy" phải có Android, WebView, RAM. Chụp màn hình mục này.
4. Mục 1: bấm **Nạp 20.000 khoản**, gõ **DELETE** (luôn phải gõ, kể cả khi máy trống) → **Xóa dữ liệu hiện có và nạp**. Chờ vài
   giây, app tự tải lại về Tổng quan. App tự nhận máy đang có dữ liệu thật hay dữ liệu thử bằng cách đếm nội dung (giao dịch
   tự ghi, kế hoạch, quỹ, khoản vay, thói quen, key OpenAI); có dữ liệu thật thì hiện dòng đỏ kê những gì sẽ mất và nút
   **Xuất sao lưu trước**. Trong lúc đang đếm, các nút nạp và xóa chưa bấm được.
5. Dòng đầu màn Phép thử máy phải ghi "19999 khoản thử (20000)". Nếu bạn ghi thêm khoản nào (bước 4), app coi là dữ liệu thật
   và số đo sau đó ghi bộ dữ liệu "thật"; cổng chỉ trộn các lần cùng bộ dữ liệu.

## 3. Khởi động nguội (cổng: dưới 2,5 giây)

Làm 10 lần:

1. Bấm nút đa nhiệm (nút trái của ba nút) → vuốt Orbit thử lên để đóng hẳn.
2. Mở Orbit thử từ biểu tượng. **Không chạm màn hình trong 5 giây.**

Rồi vào lại Phép thử máy (bánh răng → Kiểm tra thiết bị → Phép thử máy). Mục 2 có 10 dòng; app tự đo từ lúc tiến trình bắt
đầu tới lúc số ở Tổng quan hiện, và tới lúc "yên" (cùng định nghĩa với `e2e/perf.spec.ts`: không còn đọc cơ sở dữ liệu,
1,2 giây không có việc nặng). Cổng xét **trung vị tới lúc yên**, chỉ các lần cùng bộ dữ liệu với lần gần nhất, bỏ lần đầu
sau khi cài (lần đó báo riêng).

Chạm hay gõ phím sau khi Tổng quan hiện mà trước khi app yên thì lần đó ghi "chạm trước khi yên": chỉ giữ số "hiện", không vào
trung vị tới lúc yên; dòng tóm tắt ghi bao nhiêu lần bị loại như vậy. Lần nào hệ thống đã khởi động sẵn tiến trình từ trước
(chạy nền) thì ghi "không tính" kèm lý do. Đủ 10 lần có số yên mới đọc cổng.

Lần mở đầu tiên trong ngày đọc cả bảng một lần để tính Kỷ lục, nên lần đầu sau khi nạp dữ liệu thường chậm hơn.

## 4. Lưu → thông báo

Làm 10 lần: bấm nút **+** vàng → gõ **35** → chọn **Ăn uống** → **Lưu**. App đo từ lúc bấm Lưu tới lúc thông báo hiện.
Xem mục 3 của màn Phép thử máy.

## 5. Cuộn tab Giao dịch (cổng: cuộn mượt)

Bấm **Đo cuộn** ở mục 4, không chạm màn hình. App sang tab Giao dịch, đo chu kỳ màn hình 1 giây, tự cuộn 5 giây (3.000
điểm ảnh mỗi giây), rồi quay lại. Làm 3 lần. Khung trễ xét theo chu kỳ nhỏ hơn giữa chu kỳ đo lúc rảnh và trung vị khung
lúc cuộn (màn hình tần số thích ứng). Số "khoản" ở mỗi dòng là số khoản trong máy lúc đo.

Spec không định lượng "mượt"; bộ thử tạm dùng: khung trễ (dài hơn 1,5 chu kỳ màn hình) không quá 5% và không khung nào dài
quá 100 ms. Cổng xét lần đo gần nhất. Chép cả số thô (trung vị, p95, dài nhất, tỉ lệ trễ) để tự quyết.

## 6. Giọng nói của máy (M-09)

1. Mục 5: bấm **Kiểm tra và xin quyền micro** → cho phép.
2. Với từng câu trong 10 câu mẫu: bấm **Nói**, đọc câu bình thường, chờ chữ hiện, bấm **Đúng** nếu chữ ra khớp số tiền và
   món, ngược lại **Sai**.
3. Bật **chế độ máy bay**, đọc lại một câu. Ra chữ thì nhận dạng chạy trên máy; báo lỗi mạng thì máy gửi âm thanh lên Google.
   API của Android không tự cho biết điều này. Ghi kết quả vào tin nhắn gửi lại.

Không có kết quả sau 15 giây thì app tự dừng và ghi "(hết 15 giây, không có kết quả)". Câu nghe được lưu trong số đo trên
máy cho tới khi bạn xóa.

## 7. Đọc chữ (M-10)

Mục 6: **Chọn ảnh** → chọn một ảnh chụp màn hình chuyển khoản (che số tài khoản, tên người). App chép ảnh vào một file tạm,
chạy ML Kit (bộ Latin, đóng kèm, trên máy), rồi xóa file tạm; chữ đọc được và thời gian hiện trên màn. Làm với 2–3 ảnh.

## 8. Nút Quay lại, sao lưu, chính sách quyền riêng tư

- Mở Cài đặt → Kiểm tra thiết bị → Phép thử máy, rồi bấm Quay lại của Android: phải đóng từng trang (Phép thử máy → Kiểm tra
  thiết bị → Cài đặt → Tổng quan), lần cuối mới thoát app. Bấm Quay lại ngay khi vừa mở app (chưa mở gì) cũng phải thoát.
- Cài đặt → Sao lưu và khôi phục → **Sao lưu ngay**: bảng chia sẻ của Android hiện ra với 2 file. Chọn Drive hoặc Tệp của tôi.
  Rồi **Chọn file sao lưu** → chọn file JSON vừa lưu: app hiện bảng "Khôi phục từ file?" (bấm X nếu không muốn khôi phục).
  Nếu bảng chia sẻ không mở được, app hiện thông báo lỗi thay vì im lặng.
- Cài đặt → **Chính sách quyền riêng tư**: trang hiện trong app; bấm "English below" rồi Quay lại: phải về Cài đặt ngay.

## 9. Cỡ chữ lớn

Cài đặt Android → Màn hình → **Cỡ và kiểu chữ** → kéo cỡ chữ lên lớn nhất. Mở lại Orbit thử (đóng hẳn trước), chụp Tổng quan,
màn Ghi (nút +), tab Giao dịch. App giữ theo cỡ chữ của máy (trợ năng, không ép về 100%); mục 7 của Phép thử máy ghi
`fontScale` và `textZoom`. Trên máy ảo, cỡ chữ 130% làm số lớn ở Tổng quan chạm vào vòng tròn. Trả cỡ chữ về như cũ sau khi
chụp.

## 10. Gửi lại

Mục 8: **Chép kết quả** → dán vào tin nhắn. Gửi kèm các ảnh chụp ở bước 2, 9 và kết quả chế độ máy bay ở bước 6.

Xong thì gỡ Orbit thử (giữ biểu tượng → Gỡ cài đặt). Muốn giữ app mà xóa hết dấu vết: Cài đặt → Xóa toàn bộ dữ liệu (xóa cả
số đo, chữ đọc từ ảnh, câu nghe được và file sao lưu tạm trong bộ nhớ đệm của app).

## Đọc số thế nào

| Số | Cổng | Nếu trượt |
|---|---|---|
| Khởi động nguội, trung vị tới lúc yên, 20.000 khoản | Dưới 2,5 s | Xem lần đầu sau khi cài và số "hiện" để biết chậm ở WebView hay ở app |
| Cuộn Giao dịch | Khung trễ ≤ 5%, dài nhất ≤ 100 ms (tạm) | Xem p95: một khung dài lẻ loi khác với trễ đều |
| Lưu → thông báo | Không có cổng (spec mục 2 đặt dưới 150 ms ở máy bàn) | |
| Giọng nói, đọc chữ | Không có cổng; số câu đúng và độ đúng của chữ cho M-09, M-10 | |

Số đo trên máy ảo Android 15 x86_64 của máy dựng (06/12/2026, chỉ để biết bộ đo chạy, không đại diện cho S9+): khởi động
nguội 20.000 khoản hiện 0,6–1,5 s, yên 0,7–1,5 s; Lưu → thông báo 8–18 ms; cuộn 60 Hz, khung trễ 0,3%, một khung dài 133 ms;
đọc chữ một ảnh chụp màn hình 0,9 s.

## Dựng lại APK (cho trợ lý)

Máy chính không cần Java hay Android SDK: mọi thứ chạy trong container.

```sh
pnpm install
bash scripts/android-docker.sh apk     # build:native + cap sync + gradlew assembleDebug → orbit-thu-<commit>.apk
bash scripts/android-emu.sh start      # máy ảo Android 15 không màn hình (cần /dev/kvm)
bash scripts/android-emu.sh install orbit-thu-<commit>.apk
bash scripts/android-emu.sh shot man-hinh.png
bash scripts/android-emu.sh stop
```

Khóa ký debug nằm trong volume Docker `orbit-gradle` (`android-user/debug.keystore`): dựng trên máy khác thì khóa khác, phải gỡ
bản cũ trước khi cài.
