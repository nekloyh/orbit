/**
 * Cổng của Hỏi Orbit trên máy: mọi file `*.json` trong thư mục này là một bộ câu hỏi có đáp án (định dạng ở score.ts).
 * Không bộ nào được có câu sai chắc nịch: trả lời sai một cách chắc chắn tệ hơn nói chưa hiểu (D-106).
 * File có tên chứa `niem-phong` là bộ niêm phong (như D-100): chỉ in số câu, không in câu trượt, không chỉnh luật theo nó.
 */
import 'fake-indexeddb/auto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Bo, type Row, runBo } from './score';

/** Tỉ lệ đúng tối thiểu của bộ chỉnh, đặt bằng mức đạt được sau khi sửa (bo-1: đo ngày 06/12/2026). */
const MIN_DUNG: Record<string, number> = { 'bo-1.json': 0.92 };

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
    });
  }
});
