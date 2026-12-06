import { useState } from 'react';

/**
 * Bảng có ô nhập (v0.16.3): giá trị đã khác lúc mở chưa, so theo JSON. Dùng cho cờ `dirty` của Sheet và Page: gõ rồi xóa
 * về như cũ thì không hỏi. `ready` tắt khi giá trị ban đầu còn đang đọc; bản chụp lấy ở lần đầu `ready`.
 * File riêng để chỉ các gói tải sau mang nó.
 */
export function useChanged(value: unknown, ready = true): boolean {
  const now = JSON.stringify(value);
  const [first, setFirst] = useState(ready ? now : null);
  if (ready && first === null) setFirst(now);
  return first !== null && now !== first;
}
