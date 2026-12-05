/** Cổng của v0.14 (SPEC-v0.14 mục 6): bộ tách câu trên máy đúng trên 95% câu, khoản sai ngầm không quá 1%. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { score, type GoldSentence } from './score';

const load = (name: string): GoldSentence[] =>
  readFileSync(new URL(name, import.meta.url), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as GoldSentence);

describe('Bộ tách câu trên máy', () => {
  for (const name of ['bo-1.jsonl', 'bo-2.jsonl']) {
    it(name, () => {
      const s = score(load(name));
      const exact = s.exact / s.sentences;
      const silent = s.silentWrongItems / Math.max(s.predItems, 1);
      const lines = s.fails.map((f) => `${f.silent ? 'NGẦM ' : 'cờ   '}${f.text}  ||  đáp án: ${f.gold}  ||  máy: ${f.pred}`);
      console.log(`${name}: đúng ${s.exact}/${s.sentences} (${(exact * 100).toFixed(1)}%), khoản sai ngầm ${s.silentWrongItems}/${s.predItems} (${(silent * 100).toFixed(1)}%)\n${lines.join('\n')}`);
      expect(exact).toBeGreaterThan(0.95);
      expect(silent).toBeLessThanOrEqual(0.01);
    });
  }
});
