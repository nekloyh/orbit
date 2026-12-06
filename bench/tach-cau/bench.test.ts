/**
 * Cổng của v0.14 (SPEC-v0.14 mục 6): bộ tách câu trên máy đúng trên 95% câu, khoản sai ngầm không quá 1%.
 * bo-3 do người chưa xem bộ tách viết (nửa dùng để chỉnh); ngưỡng thấp hơn một nấc so với kết quả lúc thêm (100%, 0 sai ngầm): đúng trên 97,5% (sai tối đa 2 câu), sai ngầm không quá 1%.
 * bo-5 (v0.16.3): 158 câu của đợt soát 05/12/2026 và 30 câu thêm về "chục", nhân sau số tiền, đơn giá, chữ chỉ khoảng ngày,
 * chiều thu/chi; lúc thêm đúng 187/188, 0 sai ngầm; ngưỡng thấp hơn một nấc: đúng trên 97,5%, sai ngầm không quá 1%.
 * bo-6 (v0.16.3): 115 câu của bộ niêm phong bo-6 do người không đọc mã viết (đo lần đầu 109/120, sai ngầm 6,8%), chuyển
 * thành bộ chỉnh sau khi trưởng nhóm xem câu trượt: "hoàn tiền" là thu (D-97); 4 câu "chia" và "Tuấn trả nợ" chuyển thành
 * test (splitSentence.test.ts, parseV014.test.ts); thêm 24 câu chiều thu/chi (ai đưa tiền cho ai). Lúc thêm đúng 139/139,
 * 0 sai ngầm; ngưỡng: đúng trên 97,5%, sai ngầm không quá 1%.
 * bo-7 (v0.16.3): bộ niêm phong vòng 2 (150 câu, người không đọc mã viết; đo trên mã đợt 3b: đúng 138/150, sai ngầm 3/183),
 * chuyển thành bộ chỉnh ở gói C3 mà không đổi đáp án nào; thêm 26 câu cùng các lớp lỗi đã sửa ("lít", số nói không dấu,
 * "mỗi cái", vế "mỗi …" sau dấu phẩy, "3kg x", người cho + "gửi tiền", từ khóa danh mục thu đúng dấu). Lúc thêm đúng 175/176,
 * 0 sai ngầm; ngưỡng ngay dưới mức đó: đúng trên 99%, sai ngầm không quá 0,5% (một khoản).
 *
 * Mọi file `*-niem-phong.jsonl` là bộ niêm phong (D-100): tự nhận, chỉ in số câu, không in câu hỏng, không sửa luật theo nó.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { score, type GoldSentence } from './score';

const load = (name: string): GoldSentence[] =>
  readFileSync(new URL(name, import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as GoldSentence);

const sealed = readdirSync(new URL('.', import.meta.url))
  .filter((f) => f.endsWith('-niem-phong.jsonl'))
  .sort();

/**
 * Ngưỡng chặn tụt lùi của bộ niêm phong, đặt dưới mức đo được. bo-4: đo ngày 06/12/2026 trước đợt v0.16.3 là 91%, sai ngầm
 * 2,5%; sau đợt là 96%, sai ngầm 0,8% (luật không chỉnh theo bộ này). Bộ niêm phong mới chưa có dòng ở đây thì chỉ in số đo;
 * người thêm bộ ghi ngưỡng sau lần đo đầu.
 */
const SEALED_MIN: Record<string, { exact: number; silent: number }> = {
  'bo-4-niem-phong.jsonl': { exact: 0.94, silent: 0.02 },
};

describe('Bộ tách câu trên máy', () => {
  // [bộ, tỉ lệ câu đúng phải vượt, tỉ lệ khoản sai ngầm tối đa]
  const gates: [string, number, number][] = [
    ['bo-1.jsonl', 0.95, 0.01],
    ['bo-2.jsonl', 0.95, 0.01],
    ['bo-3.jsonl', 0.975, 0.01],
    ['bo-5.jsonl', 0.975, 0.01],
    ['bo-6.jsonl', 0.975, 0.01],
    ['bo-7.jsonl', 0.99, 0.005],
  ];
  for (const [name, minExact, maxSilent] of gates) {
    it(name, () => {
      const s = score(load(name));
      const exact = s.exact / s.sentences;
      const silent = s.silentWrongItems / Math.max(s.predItems, 1);
      const lines = s.fails.map((f) => `${f.silent ? 'NGẦM ' : 'cờ   '}${f.text}  ||  đáp án: ${f.gold}  ||  máy: ${f.pred}`);
      console.log(`${name}: đúng ${s.exact}/${s.sentences} (${(exact * 100).toFixed(1)}%), khoản sai ngầm ${s.silentWrongItems}/${s.predItems} (${(silent * 100).toFixed(1)}%)\n${lines.join('\n')}`);
      expect(exact).toBeGreaterThan(minExact);
      expect(silent).toBeLessThanOrEqual(maxSilent);
    });
  }

  // Bộ niêm phong: câu do người viết không đọc mã viết, CHƯA TỪNG dùng để chỉnh luật. Đây là con số trung thực của bộ tách
  // câu (D-100). Không in câu hỏng và không sửa luật theo câu hỏng của bộ này; muốn chỉnh luật thì viết bộ câu mới.
  for (const name of sealed) {
    it(name, () => {
      const s = score(load(name));
      const exact = s.exact / s.sentences;
      const silent = s.silentWrongItems / Math.max(s.predItems, 1);
      console.log(`${name}: đúng ${s.exact}/${s.sentences} (${(exact * 100).toFixed(1)}%), khoản sai ngầm ${s.silentWrongItems}/${s.predItems} (${(silent * 100).toFixed(1)}%)`);
      expect(s.sentences).toBeGreaterThan(0);
      const min = SEALED_MIN[name];
      if (min) {
        expect(exact).toBeGreaterThanOrEqual(min.exact);
        expect(silent).toBeLessThanOrEqual(min.silent);
      }
    });
  }
});
