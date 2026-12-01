# Orbit v0.4: Chia tiền nhanh (G-10)

Yêu cầu từ người dùng (01/12/2026). Cách hiểu chi tiết và các điểm tự quyết ở [DECISIONS](DECISIONS.md) D-43 đến D-50.

| Mục | Yêu cầu | Cách làm |
|---|---|---|
| G-10.1 | Màn Thêm có nút "Chia": chọn người (nhóm hay đi cùng, người trong sổ vay nợ, hoặc nhập mới), chia đều hoặc theo phần, làm tròn tới 1.000 ₫ (phần lẻ mình chịu). | Nút "Chia" cạnh nút lưu khi ghi khoản chi, mở bảng Chia với số tiền, danh mục, ghi chú, ngày, ví đang nhập. Chip nhóm, nhóm gợi ý, người quen; "+ Người mới". Chia đều / Theo phần (bộ đếm số phần). Làm tròn theo D-43. |
| G-10.2 | Chọn ai trả. Mình trả: khoản chi phần mình và khoản cho vay cho từng người. Người khác trả: khoản chi phần mình và khoản đi vay với người đó. Một lần hoàn tác xóa cả. | `createSplit` ghi tất cả trong một giao dịch Dexie, gắn `splitId`; hoàn tác gọi `deleteSplit`. |
| G-10.3 | Nhớ nhóm: tự gợi ý nhóm đã dùng từ 2 lần trở lên, đặt tên và sửa được. | D-47. Đặt tên ở bảng Chia ("Lưu thành nhóm") hoặc trang Chia tiền (mục Nhóm). |
| G-10.4 | Tách câu trên máy: "trà sữa 120 chia 3", "grab 90 chia với Minh", "Lan trả cơm 150 chia 3". Câu có tên người không gửi lên AI. | Ô "Gõ nhanh" trong bảng Chia; "Nhập bằng câu" tách phần chia tiền thành dòng riêng có nút Chia. D-48. |
| G-10.5 | Trang "Chia tiền": số ròng theo từng người kèm danh sách khoản lẻ. "Trả hết" / "Đã nhận đủ" ghi một khoản, chọn ví, hoàn tác được. | Mở từ tab Ngân sách (mục Vay nợ, dòng "Chia tiền") hoặc trang Vay nợ. D-46. |
| G-10.6 | Tin nhắn nhắc khéo qua Web Share, có tổng và các khoản lẻ của người đó. | Nút "Nhắc" mở bảng xem và sửa tin nhắn, gửi bằng Web Share; máy không có Web Share thì chép vào bộ nhớ tạm. |
| G-10.7 | Chỉ phần của mình tính vào chi tiêu, ngân sách và thống kê. | Chỉ khoản chi phần mình là `expense`; phần người khác là cho vay/đi vay, vốn không tính vào chi tiêu. |
| G-10.8 | Unit test chia lẻ và làm tròn, gộp ròng nhiều lần chia hai chiều. E2E: chia 3, người khác trả, trả hết, hoàn tác. | `src/domain/split.test.ts`, `src/db/db.test.ts` (G-10), `e2e/split.spec.ts`. |

Dữ liệu: IndexedDB version 4 (`splits`, `splitGroups`, chỉ mục `transactions.splitId`), `Debt.split`, file sao lưu version 3 (D-49).
