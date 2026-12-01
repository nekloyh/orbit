/**
 * Trang Ví (B-02): số dư từng ví và số dư đầu. Chạm một ví để nhập số tiền đang có thật,
 * Orbit tự suy ra số dư đầu (DECISIONS D-12). Nút chuyển tiền mở màn Thêm ở chế độ Chuyển ví (B-03).
 */
import { useState } from 'react';
import { useSettings, useWalletBalances, useWallets } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { formatNumber } from '../../domain/money';
import { MAX_WALLETS, MAX_WALLET_NAME, type Wallet, walletNameProblem } from '../../domain/wallets';
import { addWallet, renameWallet, setWalletActual, setWalletArchived, updateSettings } from '../../db/repo';
import { AmountField, AmountSheet } from '../../ui/AmountField';
import { Balance, Button, SectionTitle, TextField } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';

/**
 * Thêm hoặc sửa một ví (D-59): tên, số tiền đang có (khi thêm), ẩn/hiện lại. Ví đã có giao dịch chỉ ẩn được khi số dư bằng 0,
 * để tiền không biến mất khỏi tổng; giao dịch cũ vẫn giữ tên ví.
 */
function WalletSheet({ wallet, balance, list, onClose }: { wallet: Wallet | null; balance: number; list: Wallet[]; onClose: () => void }) {
  const ui = useUI();
  const [name, setName] = useState(wallet?.name ?? '');
  const [actual, setActual] = useState(0);
  const [busy, setBusy] = useState(false);
  const problem = name.trim() === '' ? null : walletNameProblem(name, list, wallet?.id);
  const canHide = !!wallet && wallet.id !== 'cash' && !wallet.archived && balance === 0;
  const save = async () => {
    if (busy || walletNameProblem(name, list, wallet?.id)) return;
    setBusy(true);
    try {
      if (wallet) {
        await renameWallet(wallet.id, name);
        ui.showToast({ text: `Đã đổi tên ví thành ${name.trim()}` });
      } else {
        const id = await addWallet(name);
        if (actual > 0) await setWalletActual(id, actual);
        ui.showToast({ text: `Đã thêm ví ${name.trim()}` });
      }
      onClose();
    } catch (e) {
      setBusy(false);
      ui.showToast({ text: e instanceof Error ? e.message : 'Chưa lưu được, thử lại.', keep: true });
    }
  };
  return (
    <Sheet
      title={wallet ? 'Sửa ví' : 'Thêm ví'}
      onClose={onClose}
      footer={
        <Button block disabled={busy || !name.trim() || !!problem} onClick={() => void save()}>
          {wallet ? 'Lưu' : 'Thêm ví'}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <TextField label="Tên ví" value={name} onChange={(v) => setName(v.slice(0, MAX_WALLET_NAME))} placeholder="Ví dụ: Techcombank, MoMo" error={problem ?? undefined} autoFocus={!wallet} />
        {!wallet && <AmountField label="Số tiền đang có (không bắt buộc)" value={actual} onChange={setActual} allowZero testId="wallet-new-amount" />}
        {wallet && wallet.id !== 'cash' && (
          <div className="border-t border-ke-nhat pt-3">
            <Button
              variant="ghost"
              className="text-vuot"
              disabled={!canHide && !wallet.archived}
              onClick={async () => {
                await setWalletArchived(wallet.id, !wallet.archived).then(
                  () => {
                    ui.showToast({ text: wallet.archived ? `Đã hiện lại ví ${wallet.name}` : `Đã ẩn ví ${wallet.name}`, undo: () => setWalletArchived(wallet.id, !!wallet.archived) });
                    onClose();
                  },
                  (e: unknown) => ui.showToast({ text: e instanceof Error ? e.message : 'Chưa làm được', keep: true }),
                );
              }}
            >
              {wallet.archived ? 'Hiện lại ví' : 'Ẩn ví'}
            </Button>
            <p className="chu-thich m-0 text-chu-phu">
              {wallet.archived
                ? 'Ví đang ẩn: không hiện ở chỗ chọn ví, giao dịch cũ vẫn giữ.'
                : canHide
                  ? 'Ẩn ví không xóa giao dịch cũ; hiện lại được bất cứ lúc nào.'
                  : 'Ví còn tiền thì chưa ẩn được. Chuyển tiền sang ví khác hoặc đặt số dư về 0 trước.'}
            </p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

export function WalletsPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const balances = useWalletBalances();
  const settings = useSettings();
  const wallets = useWallets();
  const [editing, setEditing] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | 'new' | string>(null); // 'new' hoặc id ví đang sửa tên
  const opening = settings?.walletOpening ?? {};
  // Ví đã ẩn chỉ hiện khi còn số dư khác 0, và ở mục riêng bên dưới.
  const shown = wallets.all.filter((w) => !w.archived);
  const hidden = wallets.all.filter((w) => w.archived);
  const total = balances ? wallets.all.reduce((s, w) => s + (balances[w.id] ?? 0), 0) : 0;
  const current = wallets.all.find((w) => w.id === editing);
  const sheetWallet = sheet && sheet !== 'new' ? (wallets.all.find((w) => w.id === sheet) ?? null) : null;

  return (
    <Page title="Ví" onBack={onBack}>
      <section className="flex flex-col">
        <SectionTitle>Số dư</SectionTitle>
        {[...shown, ...hidden.filter((w) => (balances?.[w.id] ?? 0) !== 0)].map((w) => (
          <div key={w.id} className="flex items-stretch border-b border-ke-nhat">
            <button
              type="button"
              onClick={() => setEditing(w.id)}
              className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 py-1.5 text-left active:bg-nen-phim"
              data-testid={`wallet-row-${w.id}`}
            >
              <span className="min-w-0">
                <span className="block truncate text-[15px] leading-5 font-semibold">
                  {w.name}
                  {w.archived ? ' (đã ẩn)' : ''}
                </span>
                <span className="block text-[12px] leading-4 text-chu-phu tabular">Số dư đầu {formatNumber(opening[w.id] ?? 0)} ₫</span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[16px] font-bold">{balances && <Balance value={balances[w.id] ?? 0} />}</span>
            </button>
            <button type="button" aria-label={`Sửa ví ${w.name}`} onClick={() => setSheet(w.id)} className="press flex w-11 shrink-0 items-center justify-center text-chu-phu" data-testid={`wallet-edit-${w.id}`}>
              <Icon name="pen" size={18} />
            </button>
          </div>
        ))}
        <div className="flex h-11 items-center justify-between text-[15px] font-bold">
          <span>Tổng {shown.length} ví</span>
          <Balance value={total} />
        </div>
      </section>

      {shown.length < MAX_WALLETS && (
        <Button variant="secondary" size="md" className="mt-3" onClick={() => setSheet('new')} data-testid="wallet-add">
          + Thêm ví
        </Button>
      )}
      {hidden.length > 0 && (
        <section className="mt-5 flex flex-col">
          <SectionTitle>Ví đã ẩn</SectionTitle>
          {hidden.map((w) => (
            <button key={w.id} type="button" onClick={() => setSheet(w.id)} className="flex h-11 items-center justify-between border-b border-ke-nhat text-left text-[14px] text-chu-phu" data-testid={`wallet-hidden-${w.id}`}>
              <span>{w.name}</span>
              <span className="font-semibold text-muc">Hiện lại</span>
            </button>
          ))}
        </section>
      )}

      <p className="chu-thich mt-2 mb-0 text-chu-phu">
        Số dư = số dư đầu + tiền vào − tiền ra. Góp quỹ không trừ ví vì tiền quỹ vẫn nằm trong ví; chi từ quỹ thì trừ. Chạm một ví để nhập số tiền đang có
        thật, Orbit tự tính lại số dư đầu.
      </p>

      <Button variant="secondary" block className="mt-5" onClick={() => ui.openAdd({ kind: 'transfer' })}>
        Chuyển tiền giữa ví
      </Button>

      {sheet && (sheet === 'new' || sheetWallet) && (
        <WalletSheet wallet={sheetWallet} balance={sheetWallet ? (balances?.[sheetWallet.id] ?? 0) : 0} list={wallets.all} onClose={() => setSheet(null)} />
      )}

      {current && balances && (
        <AmountSheet
          title={`${current.name} bây giờ`}
          initial={Math.max(0, balances[current.id] ?? 0)}
          allowZero
          confirmLabel="Lưu số dư"
          onClose={() => setEditing(null)}
          onDone={async (v) => {
            const before = settings?.walletOpening;
            setEditing(null);
            await setWalletActual(current.id, v);
            ui.showToast({
              text: `Đã đặt số dư ${current.name}: ${formatNumber(v)} ₫`,
              undo: () => updateSettings({ walletOpening: before }),
            });
          }}
        >
          <p className="chu-thich mt-0 mb-3 text-chu-phu">Nhập số tiền đang có thật trong {current.name.toLowerCase()}.</p>
        </AmountSheet>
      )}
    </Page>
  );
}
