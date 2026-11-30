/** Số dư theo ví (B-02) và chuyển tiền giữa ví (B-03). Quy tắc: SPEC-v0.2 §4. */
import type { Transaction, TxKind } from './types';

/** Ví cố định (thiết kế: Tiền mặt, Ngân hàng, Ví điện tử). Thêm, đổi tên, xóa ví: ngoài phạm vi v0.2. */
export const WALLETS = [
  { id: 'cash', name: 'Tiền mặt' },
  { id: 'bank', name: 'Ngân hàng' },
  { id: 'ewallet', name: 'Ví điện tử' },
] as const;

export const DEFAULT_WALLET_ID = 'cash';

export function walletName(id: string | undefined): string {
  return WALLETS.find((w) => w.id === id)?.name ?? 'Tiền mặt';
}

const PLUS = new Set<TxKind>(['income', 'refund', 'borrow', 'collect']);
const MINUS = new Set<TxKind>(['expense', 'lend', 'repay']);

/** Thay đổi số dư mà một giao dịch gây ra, theo từng ví. Góp quỹ không đổi ví nào: tiền quỹ vẫn nằm trong ví. */
export function walletDelta(t: Transaction): [string, number][] {
  if (PLUS.has(t.kind)) return [[t.walletId, t.amount]];
  if (MINUS.has(t.kind)) return [[t.walletId, -t.amount]];
  if (t.kind === 'transfer' && t.toWalletId && t.toWalletId !== t.walletId) {
    return [
      [t.walletId, -t.amount],
      [t.toWalletId, t.amount],
    ];
  }
  return [];
}

/** Số dư = số dư đầu + tiền vào − tiền ra. Ba ví cố định luôn có mặt; ví lạ (từ file sao lưu) vẫn được tính. */
export function walletBalances(txs: Transaction[], opening: Record<string, number> = {}): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of WALLETS) out[w.id] = opening[w.id] ?? 0;
  for (const [id, v] of Object.entries(opening)) out[id] ??= v;
  for (const t of txs) for (const [id, v] of walletDelta(t)) out[id] = (out[id] ?? 0) + v;
  return out;
}

/** Tổng thay đổi của một ví qua mọi giao dịch (chưa cộng số dư đầu). */
export function walletNet(txs: Transaction[], walletId: string): number {
  let sum = 0;
  for (const t of txs) for (const [id, v] of walletDelta(t)) if (id === walletId) sum += v;
  return sum;
}

/** Người dùng nhập số tiền đang có thật trong ví; suy ra số dư đầu để số dư tính ra khớp đúng số đó. */
export function openingFromActual(txs: Transaction[], walletId: string, actual: number): number {
  return actual - walletNet(txs, walletId);
}
