/** Số dư theo ví (B-02) và chuyển tiền giữa ví (B-03). Quy tắc: SPEC-v0.2 §4. */
import type { Transaction, TxKind } from './types';

export interface Wallet {
  id: string;
  name: string;
  /** Ví đã ẩn: không hiện ở chỗ chọn, vẫn giữ tên cho giao dịch cũ. */
  archived?: boolean;
}

/** Ba ví có sẵn (thiết kế: Tiền mặt, Ngân hàng, Ví điện tử). Người dùng thêm, đổi tên, ẩn ví ở trang Ví (D-59). */
export const DEFAULT_WALLETS: readonly Wallet[] = [
  { id: 'cash', name: 'Tiền mặt' },
  { id: 'bank', name: 'Ngân hàng' },
  { id: 'ewallet', name: 'Ví điện tử' },
];
/** Giữ tên cũ cho chỗ chỉ cần ba ví có sẵn (câu hỏi AI không gửi tên ví tự đặt lên OpenAI). */
export const WALLETS = DEFAULT_WALLETS;

export const DEFAULT_WALLET_ID = 'cash';
export const MAX_WALLETS = 12;
export const MAX_WALLET_NAME = 24;

/** Danh sách ví của người dùng; chưa sửa gì thì là ba ví có sẵn. */
export function walletListOf(custom: readonly Wallet[] | undefined): Wallet[] {
  return custom && custom.length > 0 ? [...custom] : [...DEFAULT_WALLETS];
}

// Danh sách đang dùng, cập nhật từ cài đặt ở gốc app (useWallets) để walletName gọi được ở mọi nơi.
let registry: Wallet[] = [...DEFAULT_WALLETS];
export function setWalletRegistry(list: readonly Wallet[] | undefined): void {
  registry = walletListOf(list);
}
/** Mọi ví kể cả ví đã ẩn. */
export function allWallets(): Wallet[] {
  return registry;
}
/** Ví còn dùng (chưa ẩn), theo thứ tự người dùng xếp. */
export function activeWallets(list: readonly Wallet[] = registry): Wallet[] {
  return list.filter((w) => !w.archived);
}

export function walletName(id: string | undefined): string {
  if (!id) return 'Tiền mặt';
  return registry.find((w) => w.id === id)?.name ?? 'Ví đã xóa';
}

/** Ví dùng được cho giao dịch mới: ví chưa ẩn, không thì Tiền mặt (ví luôn còn). */
export function usableWallet(id: string | undefined, list: readonly Wallet[] = registry): string {
  return id && list.some((w) => w.id === id && !w.archived) ? id : DEFAULT_WALLET_ID;
}

/** Tên ví hợp lệ: không rỗng, không quá dài, không trùng ví khác chưa ẩn. Trả lý do lỗi hoặc null. */
export function walletNameProblem(name: string, list: readonly Wallet[], selfId?: string): string | null {
  const n = name.trim();
  if (!n) return 'Chưa đặt tên ví';
  if (n.length > MAX_WALLET_NAME) return `Tên ví tối đa ${MAX_WALLET_NAME} ký tự`;
  if (list.some((w) => w.id !== selfId && !w.archived && w.name.trim().toLowerCase() === n.toLowerCase())) return 'Đã có ví tên này';
  return null;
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

/** Số dư = số dư đầu + tiền vào − tiền ra. Mọi ví (kể cả đã ẩn) luôn có mặt; ví lạ (từ file sao lưu) vẫn được tính. */
export function walletBalances(txs: Transaction[], opening: Record<string, number> = {}, list: readonly Wallet[] = registry): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of [...DEFAULT_WALLETS, ...list]) out[w.id] = opening[w.id] ?? 0;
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

/** Tổng thay đổi theo từng ví qua mọi giao dịch (chưa cộng số dư đầu). Ví bị chạm tới đều có mặt, kể cả khi tổng bằng 0. */
export function walletNets(txs: readonly Transaction[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of txs) for (const [id, v] of walletDelta(t)) out[id] = (out[id] ?? 0) + v;
  return out;
}

/**
 * Như `walletBalances` nhưng nhận tổng thay đổi đã cộng sẵn của từng ví (bảng ledgerSums, v0.15) thay vì cả danh sách
 * giao dịch: `balancesFromNets(walletNets(txs), opening, list)` bằng đúng `walletBalances(txs, opening, list)`.
 */
export function balancesFromNets(nets: Record<string, number>, opening: Record<string, number> = {}, list: readonly Wallet[] = registry): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of [...DEFAULT_WALLETS, ...list]) out[w.id] = opening[w.id] ?? 0;
  for (const [id, v] of Object.entries(opening)) out[id] ??= v;
  for (const [id, v] of Object.entries(nets)) out[id] = (out[id] ?? 0) + v;
  return out;
}
