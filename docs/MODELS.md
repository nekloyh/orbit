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

## Đã loại

| Model | Giấy phép | Lý do loại |
|---|---|---|
| Zipformer tiếng Việt 30M (`hynt/Zipformer-30M-RNNT-6000h`, bản sherpa-onnx `zipformer-vi-30M-int8-2026-02-09`) | CC-BY-NC-ND 4.0 | Cấm thương mại và cấm sửa đổi. Bản phát hành trên sherpa-onnx không có tệp giấy phép riêng, chỉ dẫn về model gốc. |
| Moonshine-base-vi | Moonshine Community Licence | Không thuộc ba giấy phép cho phép; dùng thương mại phải đăng ký. |
| Whisper tiny / base (bản đa ngữ gốc) | MIT | Giấy phép ổn nhưng tiếng Việt quá kém: 0–10% khoản ra đúng trên giọng tổng hợp. |
| ViSoBERT | Chỉ cho nghiên cứu | Không phát hành kèm app được. |
| multilingual-e5-small và các model embedding khoảng 470 MB | Chưa đọc | Không tốt hơn model 179 KB trên ghi chú tiếng Việt ngắn không dấu. |

## Tài sản dựng sẵn (không phải model)

Không phải model học máy, ghi ở đây để biết nguồn gốc mọi tài sản nhị phân đi kèm app.

| Tài sản | Nguồn gốc | Giấy phép | Trạng thái |
|---|---|---|---|
| Lưới tượng cơ thể `public/suc-khoe/tuong.json` (278 kB, 9.622 đỉnh, 10 nhóm cơ) | Của dự án: sinh bằng `scripts/tuong/body.py` từ hàm khoảng cách viết tay, không dùng mô hình 3D, ảnh hay dữ liệu quét của bên thứ ba. Thư viện chỉ dùng lúc sinh, không đi kèm app: numpy, scipy, scikit-image (BSD-3-Clause), fast_simplification (MIT) | Của dự án | Đang dùng ở Tiến bộ của Sức khỏe từ v0.17.8 (D-130); là bản tạm, chủ dự án sẽ thay (PRODUCT.md mục 8, "Thay tượng cơ thể") |
