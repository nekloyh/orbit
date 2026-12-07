# Sổ model

Mọi model dự án dùng hoặc đã xét, kèm giấy phép và nguồn gốc. Quy tắc (D-87): chỉ dùng model có giấy phép Apache, MIT hoặc BSD. Cập nhật mỗi khi thêm hoặc loại model.

Giấy phép dưới đây đọc ngày 05/12/2026 từ trang model hoặc tệp trong bản phát hành. Đọc lại trước khi đóng gói vào app.

## Đang dùng

Chưa có model nào trong app.

## Dự kiến

| Việc | Model | Giấy phép | Nguồn gốc dữ liệu | Trạng thái |
|---|---|---|---|---|
| Phân loại danh mục | Tự huấn luyện: n-gram ký tự băm, 179 KB | Của dự án, sẽ công khai | Dữ liệu tổng hợp do model viết; thay bằng ghi chú thật khi có | Bản thử đã chạy, chưa vào app |
| Giọng nói (nền để tinh chỉnh) | PhoWhisper tiny / base (`vinai/PhoWhisper-*`) | BSD-3-Clause | Tinh chỉnh từ Whisper trên 844 giờ tiếng Việt | Đã đo bản gốc; chờ ghi âm thật |

## Chờ xác nhận

| Model | Giấy phép ghi trên trang | Vướng | Việc cần làm |
|---|---|---|---|
| Zipformer tiếng Việt 70k giờ (`zzasdf/viet_iter3_pseudo_label`, bản sherpa-onnx `zipformer-vi-int8-2025-04-20`) | Apache-2.0 | Trang mô tả trống: không ghi tác giả, dữ liệu huấn luyện. Con số 70k giờ chỉ có trong tài liệu sherpa-onnx. | Chủ dự án gửi câu hỏi cho tác giả; trợ lý soạn nội dung |
| `coflar-ai/viet-asr` (Zipformer2, 85,8M tham số) | Apache-2.0 | Không ghi dữ liệu huấn luyện. Trên giọng tổng hợp kém rõ so với Zipformer 70k giờ. | Đo lại trên ghi âm thật trước khi quyết |
| ML Kit Text Recognition, bộ Latin đóng kèm (`com.google.mlkit:text-recognition` 16.0.1, qua plugin `@capacitor-mlkit/text-recognition` 8.2.2 Apache-2.0) | ML Kit Terms of Service của Google (không phải Apache, MIT hay BSD) | Chỉ nằm trong APK thử v0.17 (màn Phép thử máy, nhánh `feat/v0.17-phep-thu`), không vào bản phát hành. Theo tài liệu của Google, ML Kit gửi về Google thông tin máy, tên gói và số đo hiệu năng. Plugin kéo theo cả bốn bộ chữ khác (Trung, Devanagari, Nhật, Hàn), APK nặng thêm. | Chủ dự án quyết trước v0.19: nhận ngoại lệ giấy phép cho ML Kit, hay tìm bộ đọc chữ khác |

## Đã loại

| Model | Giấy phép | Lý do loại |
|---|---|---|
| Zipformer tiếng Việt 30M (`hynt/Zipformer-30M-RNNT-6000h`, bản sherpa-onnx `zipformer-vi-30M-int8-2026-02-09`) | CC-BY-NC-ND 4.0 | Cấm thương mại và cấm sửa đổi. Bản phát hành trên sherpa-onnx không có tệp giấy phép riêng, chỉ dẫn về model gốc. |
| Moonshine-base-vi | Moonshine Community Licence | Không thuộc ba giấy phép cho phép; dùng thương mại phải đăng ký. |
| Whisper tiny / base (bản đa ngữ gốc) | MIT | Giấy phép ổn nhưng tiếng Việt quá kém: 0–10% khoản ra đúng trên giọng tổng hợp. |
| ViSoBERT | Chỉ cho nghiên cứu | Không phát hành kèm app được. |
| multilingual-e5-small và các model embedding khoảng 470 MB | Chưa đọc | Không tốt hơn model 179 KB trên ghi chú tiếng Việt ngắn không dấu. |
