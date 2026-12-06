/**
 * Cổng của Hỏi Orbit trên máy: mọi file `*.json` trong thư mục này là một bộ câu hỏi có đáp án (định dạng ở score.ts).
 * Không bộ nào được có câu sai chắc nịch: trả lời sai một cách chắc chắn tệ hơn nói chưa hiểu (D-106).
 * File có tên chứa `niem-phong` là bộ niêm phong (như D-100): chỉ in số câu, không in câu trượt, không chỉnh luật theo nó.
 */
import 'fake-indexeddb/auto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Bo, type Row, runBo, zeroForUnnamedCategory } from './score';

/**
 * Tỉ lệ đúng tối thiểu của bộ chỉnh, đặt bằng mức đạt được sau khi sửa (bo-1: đo ngày 06/12/2026). bo-2: bộ niêm phong do
 * người không đọc mã viết, đo lần đầu đúng 83,2%, sai chắc nịch 13 câu; chuyển thành bộ chỉnh ngày 06/12/2026 (v0.16.3).
 * bo-3: bộ niêm phong vòng 2 (150 câu, người không đọc mã viết), đo trên mã đợt 3b đúng 94,7%, chưa hiểu 4, sai chắc nịch 4;
 * chuyển thành bộ chỉnh ở gói C3 (v0.16.3), thêm 15 câu cùng các lớp lỗi đã sửa; lúc thêm đúng 165/165.
 */
const MIN_DUNG: Record<string, number> = { 'bo-1.json': 0.928, 'bo-2.json': 1, 'bo-3.json': 1 };

const dir = new URL('.', import.meta.url);
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .sort();

const pct = (n: number, all: number) => `${((n / Math.max(all, 1)) * 100).toFixed(1)}%`;

function table(name: string, rows: Row[], sealed: boolean): string {
  const n = (v: Row['verdict']) => rows.filter((r) => r.verdict === v).length;
  const head = `${name}: ${rows.length} câu · đúng ${n('dung')} (${pct(n('dung'), rows.length)}) · chưa hiểu ${n('chua_hieu')} (${pct(n('chua_hieu'), rows.length)}) · sai chắc nịch ${n('sai')} (${pct(n('sai'), rows.length)})`;
  if (sealed) return head;
  const lines = rows
    .filter((r) => r.verdict !== 'dung')
    .map((r) => `${r.verdict === 'sai' ? 'SAI ' : 'chưa'} #${r.cau.id} ${r.cau.q}  ||  đáp án: ${JSON.stringify(r.cau.dap)}  ||  app: ${r.text}`);
  return [head, ...lines].join('\n');
}

describe('Hỏi Orbit trên máy', () => {
  it('có ít nhất một bộ câu hỏi', () => expect(files.length).toBeGreaterThan(0));
  for (const name of files) {
    it(name, () => {
      const bo = JSON.parse(readFileSync(new URL(name, dir), 'utf8')) as Bo;
      const sealed = name.includes('niem-phong');
      const rows = runBo(bo);
      console.log(table(name, rows, sealed));
      expect(rows.filter((r) => r.verdict === 'sai').length).toBe(0);
      const min = MIN_DUNG[name];
      if (min !== undefined) expect(rows.filter((r) => r.verdict === 'dung').length / rows.length).toBeGreaterThanOrEqual(min);
      // Lớp lỗi khớp nhầm danh mục: số 0 của một danh mục mà câu không nêu rõ (kiểm cả câu đáp án là "chưa hiểu").
      const categories = (bo.data as { data: { categories: { id: string; name: string }[] } }).data.categories;
      const wrongZero = rows.flatMap((r) => {
        const cat = zeroForUnnamedCategory(r, categories);
        return cat ? [sealed ? cat : `#${r.cau.id} ${r.cau.q} → ${cat}`] : [];
      });
      expect(wrongZero).toEqual([]);
    });
  }

  it('câu không nêu rõ danh mục thì không trả số 0 của một danh mục (khớp nhầm theo chữ ngắn)', () => {
    const bo = JSON.parse(readFileSync(new URL('bo-2.json', dir), 'utf8')) as Bo;
    const tricky = [
      'hum qua tieu bn',
      'hom qua qua bao nhieu',
      'thang nay qua bao nhieu',
      'qua thang nay het bao nhieu',
      'tuan qua tang bao nhieu',
      'tang thang nay het bao nhieu',
      'tuần qua tiêu bao nhiêu',
      'đi qua tháng này hết bao nhiêu',
    ];
    const rows = runBo({ ...bo, cau: tricky.map((q, i) => ({ id: i + 1, q, dap: { chua_hieu: true } })) });
    const categories = (bo.data as { data: { categories: { id: string; name: string }[] } }).data.categories;
    expect(rows.flatMap((r) => (zeroForUnnamedCategory(r, categories) ? [`${r.cau.q} → ${r.text}`] : []))).toEqual([]);
  });
});
