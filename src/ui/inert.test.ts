/**
 * Ngăn lớp và phần trơ (M-34, src/ui/inert.ts): phần thuần chạy trên cây giả (vitest chạy môi trường node, không có DOM).
 * Phần gắn với DOM thật (tiêu điểm, MutationObserver) kiểm bằng e2e/a11y-sheet.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import { outside, syncInert, topOf } from './inert';

/** Nút giả có `children`, `contains` (tính cả chính nó, như DOM) và `inert`. */
class N {
  children: N[] = [];
  parent: N | null = null;
  inert = false;
  constructor(
    readonly name: string,
    kids: N[] = [],
  ) {
    for (const k of kids) {
      k.parent = this;
      this.children.push(k);
    }
  }
  contains(other: N | null): boolean {
    for (let n = other; n; n = n.parent) if (n === this) return true;
    return false;
  }
  remove() {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
}

const names = (xs: N[]) => xs.map((x) => x.name);

/** Cây giống app: #root (khung nền, màn Ghi), trang chồng có vùng đọc giờ nghỉ, hai bảng ở cổng, thông báo, thẻ script. */
function app() {
  const bg = new N('nen');
  const add = new N('man-ghi');
  const main = new N('main', [bg, add]);
  const root = new N('root', [main]);
  const live = new N('vung-doc');
  const pill = new N('vien-nghi');
  const header = new N('dau-trang');
  const footer = new N('chan-trang', [live, pill]);
  const page = new N('trang', [header, footer]);
  const sheetA = new N('bang-a');
  const sheetB = new N('bang-b');
  const toast = new N('thong-bao');
  const script = new N('script');
  const body = new N('body', [root, page, sheetA, sheetB, toast, script]);
  return { body, root, main, bg, add, page, header, footer, live, pill, sheetA, sheetB, toast, script };
}

describe('topOf: lớp trên cùng', () => {
  it('tầng cao nhất thắng, cùng tầng thì lớp đăng ký sau', () => {
    expect(topOf([])).toBeUndefined();
    const ghi = { id: 'ghi', level: 35 };
    const a = { id: 'a', level: 40 };
    const b = { id: 'b', level: 40 };
    const vong = { id: 'vong', level: 45 };
    expect(topOf([ghi, a, b])?.id).toBe('b');
    // Màn Ghi mở sau bảng (hiếm) vẫn nằm dưới bảng, như z-index.
    expect(topOf([a, ghi])?.id).toBe('a');
    // Hết vòng (z 45) hiện khi đang có bảng: Hết vòng ở trên.
    expect(topOf([a, vong, b])?.id).toBe('vong');
  });
});

describe('outside: phần phải trơ', () => {
  it('bảng trên cùng ở cổng: #root, trang và bảng dưới trơ cả khối; thông báo (vùng giữ) và script để yên', () => {
    const t = app();
    const skip = (n: N) => n.name === 'script';
    expect(names(outside(t.body, t.sheetB, [t.toast], skip))).toEqual(['root', 'trang', 'bang-a']);
  });

  it('vùng giữ nằm trong trang: không trơ cả trang mà đi vào trong, chỉ vùng đọc và nhánh chứa nó hết trơ', () => {
    const t = app();
    const out = outside(t.body, t.sheetA, [t.toast, t.live], (n) => n.name === 'script');
    expect(names(out)).toEqual(['root', 'dau-trang', 'vien-nghi', 'bang-b']);
    expect(out).not.toContain(t.page);
    expect(out).not.toContain(t.footer);
  });

  it('lớp trên cùng nằm sâu (màn Ghi trong #root): anh em ở mỗi tầng đều trơ, các tầng chứa nó thì không', () => {
    const t = app();
    t.sheetA.remove();
    t.sheetB.remove();
    expect(names(outside(t.body, t.add, [t.toast], (n) => n.name === 'script'))).toEqual(['nen', 'trang']);
  });

  it('nút bỏ qua (đã trơ từ trước, hay đã có trong tập nền) không lấy và không đi vào', () => {
    const t = app();
    expect(names(outside(t.body, t.sheetB, [t.live], (n) => n === t.page || n === t.script))).toEqual(['root', 'bang-a', 'thong-bao']);
  });
});

describe('syncInert: đặt và gỡ đúng phần của mình', () => {
  it('chỉ gỡ phần tử chính mình đã đặt; phần tử đã trơ từ trước để yên', () => {
    const [a, b, c] = [new N('a'), new N('b'), new N('c')];
    c.inert = true;
    const ours = new Set<N>();
    syncInert(new Set([a, b, c]), ours);
    expect([a.inert, b.inert, c.inert]).toEqual([true, true, true]);
    expect(ours).toEqual(new Set([a, b]));
    syncInert(new Set([b]), ours);
    expect([a.inert, b.inert, c.inert]).toEqual([false, true, true]);
    syncInert(new Set<N>(), ours);
    expect([a.inert, b.inert, c.inert]).toEqual([false, false, true]);
    expect(ours.size).toBe(0);
  });

  it('ngăn lớp: hai bảng chồng nhau đóng không theo thứ tự mở vẫn trả đúng trạng thái cũ', () => {
    const t = app();
    t.header.inert = true; // trơ sẵn từ trước, không phải của ngăn lớp
    const ours = new Set<N>();
    const layers: { el: N; level: number }[] = [];
    const apply = () => {
      const top = topOf(layers)?.el;
      syncInert(new Set(top ? outside(t.body, top, [t.toast, t.live], (n) => n.name === 'script' || (n.inert && !ours.has(n))) : []), ours);
    };
    const inertNames = () => {
      const all: N[] = [];
      const walk = (n: N) => {
        for (const k of n.children) {
          all.push(k);
          walk(k);
        }
      };
      walk(t.body);
      return names(all.filter((n) => n.inert));
    };

    layers.push({ el: t.sheetA, level: 40 });
    apply();
    expect(inertNames()).toEqual(['root', 'dau-trang', 'vien-nghi', 'bang-b']);
    layers.push({ el: t.sheetB, level: 40 });
    apply();
    expect(inertNames()).toEqual(['root', 'dau-trang', 'vien-nghi', 'bang-a']);

    // Bảng A (bên dưới) đóng trước: B vẫn trên cùng, A ra khỏi cây.
    layers.splice(0, 1);
    t.sheetA.remove();
    apply();
    expect(inertNames()).toEqual(['root', 'dau-trang', 'vien-nghi']);
    layers.splice(0, 1);
    apply();
    // Hết lớp: chỉ còn phần tử trơ từ trước.
    expect(inertNames()).toEqual(['dau-trang']);
    expect(ours.size).toBe(0);
  });
});
