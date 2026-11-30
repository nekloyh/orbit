/**
 * Trang Ví (B-02): số dư từng ví và số dư đầu. Chạm một ví để nhập số tiền đang có thật,
 * Orbit tự suy ra số dư đầu (DECISIONS D-12). Nút chuyển tiền mở màn Thêm ở chế độ Chuyển ví (B-03).
 */
import { useState } from 'react';
import { useSettings, useWalletBalances } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { formatNumber } from '../../domain/money';
import { WALLETS } from '../../domain/wallets';
import { setWalletActual, updateSettings } from '../../db/repo';
import { AmountSheet } from '../../ui/AmountField';
import { Balance, Button, SectionTitle } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';

export function WalletsPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const balances = useWalletBalances();
  const settings = useSettings();
  const [editing, setEditing] = useState<string | null>(null);
  const opening = settings?.walletOpening ?? {};
  const total = balances ? WALLETS.reduce((s, w) => s + (balances[w.id] ?? 0), 0) : 0;
  const current = WALLETS.find((w) => w.id === editing);

  return (
    <Page title="Ví" onBack={onBack}>
      <section className="flex flex-col">
        <SectionTitle>Số dư</SectionTitle>
        {WALLETS.map((w) => (
          <button
            key={w.id}
            type="button"
            onClick={() => setEditing(w.id)}
            className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-ke-nhat py-1.5 text-left active:bg-nen-phim"
            data-testid={`wallet-row-${w.id}`}
          >
            <span className="min-w-0">
              <span className="block text-[15px] leading-5 font-semibold">{w.name}</span>
              <span className="block text-[12px] leading-4 text-chu-phu tabular">Số dư đầu {formatNumber(opening[w.id] ?? 0)} ₫</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-[16px] font-bold">
              {balances && <Balance value={balances[w.id] ?? 0} />}
              <Icon name="forward" size={18} />
            </span>
          </button>
        ))}
        <div className="flex h-11 items-center justify-between text-[15px] font-bold">
          <span>Tổng ba ví</span>
          <Balance value={total} />
        </div>
      </section>

      <p className="chu-thich mt-2 mb-0 text-chu-phu">
        Số dư = số dư đầu + tiền vào − tiền ra. Góp quỹ không trừ ví vì tiền quỹ vẫn nằm trong ví; chi từ quỹ thì trừ. Chạm một ví để nhập số tiền đang có
        thật, Orbit tự tính lại số dư đầu.
      </p>

      <Button variant="secondary" block className="mt-5" onClick={() => ui.openAdd({ kind: 'transfer' })}>
        Chuyển tiền giữa ví
      </Button>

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
