/**
 * Chữ của dòng gập trên bảng hiệp (chặng 4 "Đang tập", D-132): bốn tầng chữ phụ (lý do của mức hôm nay, số chỉnh máy, khởi động,
 * cách làm) cộng ghi chú ghim gập thành một dòng, ví dụ "Giữ 30 kg · Máy tựa lưng 4 · đệm đùi 2 · Khởi động". Chạm dòng thì mở đủ
 * (ExerciseFold). Chỉ ghép chữ để hiện, không tính gì mới: lý do, số chỉnh máy, khởi động lấy nguyên từ đề bài (sessionView).
 * Thứ tự theo việc cần lúc đứng ở máy: mức hôm nay, chỉnh máy, khởi động, rồi ghi chú và cách làm. Dòng dài thì cắt bằng "…",
 * trình đọc màn hình vẫn đọc đủ.
 */

/**
 * Phần đầu của một lý do, trước dấu hai chấm: "Giữ 30 kg: bước 5 kg là bước lớn…" thành "Giữ 30 kg"; 'Đổi từ "Đá đùi máy": máy bận'
 * thành 'Đổi từ "Đá đùi máy"'. Lý do của engine viết theo khuôn "đầu: vì sao" (domain/health/engine.ts); không có dấu hai chấm thì
 * lấy cả câu.
 */
export function reasonHead(text: string): string {
  const at = text.indexOf(': ');
  return (at > 0 ? text.slice(0, at) : text).trim();
}

export interface FoldInput {
  /** Lý do của đề bài hôm nay (Target.reasons), đã viết sẵn. */
  reasons: readonly { text: string }[];
  /** Bài có ô chỉnh máy (Exercise.setup không rỗng). */
  hasSetup: boolean;
  /** "tựa lưng 4 · đệm đùi 2" (setupLine), null khi chưa ghi số nào. */
  setupLine: string | null;
  /** "Khởi động: 1 hiệp 15 kg × 10" hay null. */
  warmup: string | null;
  /** Có ghi chú ghim của người tập. */
  note: boolean;
  /** Có dòng cách làm nhỏ (bài có hình; bài không hình thì cách làm đã nằm cỡ lớn ở ô hình). */
  cues: boolean;
}

/** Dòng gập: `head` là phần đầu lý do (chữ Cực quang đậm), `rest` là các phần sau, nối bằng " · ". Không có gì thì null (không vẽ dòng). */
export function foldSummary(input: FoldInput): { head: string | null; rest: string[] } | null {
  const head = input.reasons.length > 0 ? reasonHead(input.reasons[0].text) : null;
  const rest: string[] = [];
  if (input.hasSetup) rest.push(input.setupLine ? `Máy ${input.setupLine}` : 'Máy chưa ghi số');
  if (input.warmup) rest.push('Khởi động');
  if (input.note) rest.push('Ghi chú');
  if (input.cues) rest.push('Cách làm');
  return head === null && rest.length === 0 ? null : { head, rest };
}
