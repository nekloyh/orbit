/**
 * Đổi số tiền nói bằng chữ thành số viết (Nhập nhanh bằng giọng nói, SPEC-v0.10 mục 3, D-77).
 * Model chuyển giọng nói thành chữ khi thì trả "45 nghìn", khi thì "bốn mươi lăm nghìn"; bộ tách câu trên máy chỉ hiểu số viết.
 *
 * "bốn mươi lăm nghìn" → "45.000", "sáu chục" → "60", "ba trăm hai" → "320", "một triệu hai" → "1.200.000",
 * "hai nghìn rưỡi" → "2.500", "bốn lăm" → "45", "nửa triệu" → "500.000", "trăm rưỡi" → "150". Có chữ hàng nghìn trở lên thì viết đủ số đồng; không có thì giữ số trơn
 * (bộ tách câu hiểu số dưới 10.000 là nghìn đồng). Chỉ đổi cụm có chữ cấu trúc (mươi, trăm, nghìn…): "một ly", "năm nay"
 * giữ nguyên. Dấu phẩy ngay trước số bị bỏ ("phở, bốn mươi lăm nghìn"), để bộ tách câu không cắt món khỏi số tiền của nó.
 */
import { formatNumber } from './money';

const DIGIT: Record<string, number> = {
  không: 0, một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, sáu: 6, bảy: 7, bẩy: 7, tám: 8, chín: 9,
};
const SCALE: Record<string, number> = { nghìn: 1_000, ngàn: 1_000, triệu: 1_000_000, củ: 1_000_000, tỷ: 1_000_000_000, tỉ: 1_000_000_000 };
const STRUCT = new Set(['mười', 'mươi', 'chục', 'trăm', 'linh', 'lẻ', 'rưỡi', 'mốt', 'lăm', 'nửa', ...Object.keys(SCALE)]);
const WORDS = new Set([...Object.keys(DIGIT), ...STRUCT]);

const isDigit = (w: string | undefined): w is string => w !== undefined && w in DIGIT;

/** Số 0..999 từ một cụm chữ không có chữ hàng nghìn. Chữ số lẻ cuối sau "trăm" là hàng chục ("ba trăm hai" = 320). */
function under1000(ts: string[]): number | null {
  if (ts.length === 0) return null;
  // "trăm rưỡi", "trăm hai" (= một trăm rưỡi, một trăm hai mươi). "trăm" một mình và "trăm năm" thì không đọc.
  if (ts.length === 2 && ts[0] === 'trăm' && ts[1] === 'rưỡi') return 150;
  if (ts.length === 2 && ts[0] === 'trăm' && isDigit(ts[1]) && ts[1] !== 'năm' && DIGIT[ts[1]] > 0) return 100 + DIGIT[ts[1]] * 10;
  let v = 0;
  let i = 0;
  if (isDigit(ts[0]) && ts[1] === 'trăm') {
    v = DIGIT[ts[0]] * 100;
    i = 2;
    if (i === ts.length) return v;
    if (ts[i] === 'rưỡi' && i === ts.length - 1) return v + 50;
    if (ts[i] === 'linh' || ts[i] === 'lẻ') return ts.length === i + 2 && isDigit(ts[i + 1]) ? v + DIGIT[ts[i + 1]] : null;
    if (ts.length === i + 1 && isDigit(ts[i])) return v + DIGIT[ts[i]] * 10;
  }
  const r = ts.slice(i);
  if (r[0] === 'mười') {
    if (r.length === 1) return v + 10;
    return r.length === 2 && isDigit(r[1]) ? v + 10 + DIGIT[r[1]] : null;
  }
  if (!isDigit(r[0])) return null;
  const d = DIGIT[r[0]];
  if (r.length === 1) return v + d;
  if (r[1] === 'mươi' || r[1] === 'chục') {
    if (r.length === 2) return v + d * 10;
    return r.length === 3 && isDigit(r[2]) ? v + d * 10 + DIGIT[r[2]] : null;
  }
  // "bốn lăm" = 45, "hai mốt" = 21: hai chữ số liền nhau, chữ đầu từ 2.
  if (r.length === 2 && isDigit(r[1]) && d >= 2) return v + d * 10 + DIGIT[r[1]];
  return null;
}

/** Giá trị của cả cụm; null khi không đọc được. `scaled`: có chữ hàng nghìn trở lên. */
export function spokenNumber(words: string[]): { value: number; scaled: boolean } | null {
  let total = 0;
  let last = 0;
  let buf: string[] = [];
  for (const w of words) {
    if (w in SCALE) {
      // "nửa triệu" = 500 nghìn.
      const n = buf.length === 1 && buf[0] === 'nửa' ? 0.5 : buf.length ? under1000(buf) : null;
      if (n === null || n === 0) return null;
      total += n * SCALE[w];
      last = SCALE[w];
      buf = [];
    } else if (w === 'rưỡi' && buf.length === 0) {
      if (!last) return null;
      total += last / 2;
    } else buf.push(w);
  }
  if (buf.length) {
    if (last) {
      // "một triệu hai" = 1,2 triệu; "một triệu hai trăm" = 1.200.000.
      if (buf.length === 1 && isDigit(buf[0])) total += (DIGIT[buf[0]] * last) / 10;
      else {
        const n = under1000(buf);
        if (n === null) return null;
        total += (n * last) / 1_000;
      }
    } else {
      const n = under1000(buf);
      if (n === null) return null;
      total = n;
    }
  }
  return total > 0 ? { value: Math.round(total), scaled: last > 0 } : null;
}

const WORD = /[\p{L}]+/gu;

/** Chữ số gõ không dấu → chữ có dấu. "muoi", "mot", "lam" tùy chữ đứng trước (xem `accentWord`). */
const PLAIN: Record<string, string> = {
  mot: 'một', hai: 'hai', ba: 'ba', bon: 'bốn', tu: 'tư', nam: 'năm', lam: 'lăm', sau: 'sáu', bay: 'bảy', tam: 'tám', chin: 'chín',
  muoi: 'mươi', tram: 'trăm', linh: 'linh', le: 'lẻ', ruoi: 'rưỡi', chuc: 'chục', nghin: 'nghìn', ngan: 'ngàn', trieu: 'triệu',
};
const PLAIN_SCALE = new Set(['nghin', 'ngan', 'trieu']);
const PLAIN_DIGIT = new Set(['hai', 'ba', 'bon', 'tu', 'nam', 'sau', 'bay', 'tam', 'chin']);

function accentWord(w: string, prev: string | undefined): string {
  if (w === 'muoi') return prev !== undefined && PLAIN_DIGIT.has(prev) ? 'mươi' : 'mười';
  if (w === 'mot') return prev === 'muoi' ? 'mốt' : 'một';
  return PLAIN[w]!;
}

/**
 * Câu gõ hoặc nghe ra không dấu ("do xang tam muoi nghin"): chỉ đọc cụm chữ số kết thúc bằng "nghin", "ngan", "trieu"
 * (sau "trieu" được thêm một chữ số hoặc "ruoi": "mot trieu hai"), hoặc cụm kết bằng "chuc", "tram", "tram ruoi" ở cuối
 * vế ("mi cay hai chuc", "son hai tram ruoi"). Ngoài hai dạng đó thì không đọc, vì "muoi" (muối), "tam" (tạm), "lam"
 * (làm), "ba" (bà) là chữ thường gặp. Câu có dấu thì không đụng tới.
 */
function plainSpokenAmounts(src: string): string {
  if (/[\u0300-\u036f]/.test(src.normalize('NFD')) || /đ/i.test(src)) return src;
  const tokens = [...src.matchAll(/[a-z]+/gi)].map((m) => ({ w: m[0].toLowerCase(), start: m.index!, end: m.index! + m[0].length }));
  let out = '';
  let at = 0;
  let i = 0;
  while (i < tokens.length) {
    if (!(tokens[i]!.w in PLAIN)) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < tokens.length && tokens[j + 1]!.w in PLAIN && /^\s+$/.test(src.slice(tokens[j]!.end, tokens[j + 1]!.start))) j++;
    // Cụm kết thúc ở chữ hàng nghìn cuối cùng, cộng một chữ số hoặc "ruoi" sau "trieu".
    let e = -1;
    for (let k = j; k >= i; k--) if (PLAIN_SCALE.has(tokens[k]!.w)) { e = k; break; }
    if (e >= 0 && e < j && (tokens[e + 1]!.w === 'ruoi' || (tokens[e]!.w === 'trieu' && PLAIN_DIGIT.has(tokens[e + 1]!.w)))) e++;
    // Không có chữ hàng nghìn: cụm kết bằng "chuc", "tram", "tram ruoi" ở cuối vế ("mi cay hai chuc", "son hai tram ruoi")
    // là số tiền nghìn đồng, viết thành số trơn.
    const small = e < 0 && /(?:chuc|tram|tram ruoi)$/.test(tokens.slice(i, j + 1).map((t) => t.w).join(' ')) && /^\s*(?:[,;.]|$)/.test(src.slice(tokens[j]!.end));
    if (small) e = j;
    let done = false;
    for (let s0 = i; e >= 0 && s0 < e && !done; s0++) {
      const words = tokens.slice(s0, e + 1).map((t, n, all) => accentWord(t.w, n > 0 ? all[n - 1]!.w : undefined));
      const n = spokenNumber(words);
      if (!n || n.scaled === small) continue;
      out += src.slice(at, tokens[s0]!.start) + (small ? String(n.value) : formatNumber(n.value));
      at = tokens[e]!.end;
      done = true;
    }
    i = done ? e + 1 : j + 1;
  }
  return out + src.slice(at);
}

export function normalizeSpokenAmounts(text: string): string {
  const src = plainSpokenAmounts(text.normalize('NFC'));
  // "rưởi" là cách gõ sai thường gặp của "rưỡi".
  const tokens = [...src.matchAll(WORD)].map((m) => {
    const w = m[0].toLowerCase();
    return { w: w === 'rưởi' ? 'rưỡi' : w, start: m.index!, end: m.index! + m[0].length };
  });
  let out = '';
  let at = 0;
  let i = 0;
  while (i < tokens.length) {
    // "hai lít", "ba xị": chữ số đứng ngay trước tiếng lóng tiền viết thành số, để bộ tách câu đọc như "2 lít", "3 xị".
    if (DIGIT[tokens[i].w] && /^\s+(?:lít|lit|xị)(?!\p{L})/u.test(src.slice(tokens[i].end))) {
      out += src.slice(at, tokens[i].start) + DIGIT[tokens[i].w];
      at = tokens[i++].end;
      continue;
    }
    // "3 trăm rưỡi" có chữ số đứng trước: bộ tách câu đọc cả cụm ("N trăm M"), không đổi riêng phần chữ.
    if (tokens[i].w === 'trăm' && /\d\s*$/.test(src.slice(0, tokens[i].start))) {
      i++;
      continue;
    }
    if (!WORDS.has(tokens[i].w)) {
      i++;
      continue;
    }
    // Cụm dài nhất các chữ số đứng liền nhau (chỉ cách bằng khoảng trắng).
    let j = i;
    while (j + 1 < tokens.length && WORDS.has(tokens[j + 1].w) && /^\s+$/.test(src.slice(tokens[j].end, tokens[j + 1].start))) j++;
    // Bớt dần từ cuối cho tới khi đọc được ("hai trăm năm nay" → không đọc được cả cụm thì thử ngắn hơn).
    let done = false;
    for (let k = j; k >= i && !done; k--) {
      const words = tokens.slice(i, k + 1).map((t) => t.w);
      if (!words.some((w) => STRUCT.has(w))) continue;
      // "lăm", "mốt" đứng một mình không phải số ("băm lăm" là 35, bộ này chưa đọc được "băm").
      if (words.length === 1 && (words[0] === 'lăm' || words[0] === 'mốt')) continue;
      const n = spokenNumber(words);
      if (!n) continue;
      const before = src.slice(at, tokens[i].start);
      const comma = /,\s*$/.exec(before);
      out += comma ? `${before.slice(0, comma.index)} ` : before;
      out += n.scaled ? formatNumber(n.value) : String(n.value);
      at = tokens[k].end;
      i = k + 1;
      done = true;
    }
    // Không đọc được từ chữ này thì thử từ chữ kế: "cuối năm mười triệu" bỏ "năm", đọc "mười triệu".
    if (!done) i++;
  }
  return out + src.slice(at);
}
