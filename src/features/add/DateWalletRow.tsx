/**
 * Màn Ghi: dòng "Hôm nay · Tiền mặt", luôn hiện và chạm được để không lưu sai mà không ai biết (D-71). Ngày mở thẻ
 * Hôm nay / Hôm qua / Ngày khác; ví chạm là đổi sang ví kế tiếp, hơn 3 ví thì mở thẻ chọn ví (D-55, D-59).
 */
import type { Dispatch, SetStateAction } from 'react';
import type { AddAction } from '../../domain/addForm';
import { addDays, formatDayShort } from '../../domain/dates';
import type { Wallet } from '../../domain/wallets';
import { walletName } from '../../db/repo';
import { Icon } from '../../ui/Icon';
import { Popover, PopoverItem } from '../../ui/Popover';

const UNDERLINE = 'underline decoration-muc/45 decoration-dotted decoration-[1.5px] underline-offset-[5px]';

export function DateWalletRow({
  date,
  today,
  dateMenu,
  setDateMenu,
  onDate,
  wallets,
  wallet,
  walletMenu,
  act,
}: {
  date: string;
  today: string;
  dateMenu: boolean;
  setDateMenu: Dispatch<SetStateAction<boolean>>;
  onDate: (d: string) => void;
  /** Ví chọn được; null khi Chuyển ví (hai ví nằm ở bảng Từ / Đến). */
  wallets: Wallet[] | null;
  /** Ví đi. */
  wallet: string;
  walletMenu: boolean;
  act: Dispatch<AddAction>;
}) {
  const yesterday = addDays(today, -1);
  const label = formatDayShort(date, today);
  const pick = (d: string) => {
    onDate(d);
    setDateMenu(false);
  };
  // Mở thẻ chọn ngày thì đóng thẻ chọn ví.
  const toggleDate = () => {
    act({ type: 'walletMenu', open: false });
    setDateMenu((v) => !v);
  };
  const many = !!wallets && wallets.length > 3;
  // Đến 3 ví thì chạm là đổi sang ví kế tiếp; nhiều hơn thì mở thẻ chọn ví (D-59).
  const tapWallet = () =>
    act(wallets && !many ? { type: 'wallet', id: wallets[(wallets.findIndex((w) => w.id === wallet) + 1) % wallets.length]!.id } : { type: 'walletMenu' });
  return (
    <div className="relative flex h-11 min-w-0 items-center gap-1.5 text-[15px]">
      <button type="button" onClick={toggleDate} aria-expanded={dateMenu} aria-label={`Ngày: ${label}, chạm để đổi`} className="press flex h-11 shrink-0 items-center font-semibold">
        <span className={UNDERLINE} data-testid="add-date">
          {label}
        </span>
      </button>
      {dateMenu && (
        <Popover onClose={() => setDateMenu(false)} className="top-full left-0" testId="date-menu">
          <div role="radiogroup" aria-label="Ngày">
            <PopoverItem role="radio" checked={date === today} onClick={() => pick(today)}>
              Hôm nay
            </PopoverItem>
            <PopoverItem role="radio" checked={date === yesterday} onClick={() => pick(yesterday)}>
              Hôm qua
            </PopoverItem>
          </div>
          <label className="press relative flex h-11 w-full items-center justify-between gap-3 rounded-xl px-3 text-[15px] active:bg-muc/[0.05]">
            <span className={date !== today && date !== yesterday ? 'font-semibold' : ''}>Ngày khác</span>
            {date !== today && date !== yesterday && <Icon name="check" size={18} stroke={2.4} className="shrink-0" />}
            <input
              type="date"
              aria-label="Chọn ngày"
              value={date}
              max={today}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker();
                } catch {
                  /* Safari cũ: chạm vào ô là mở */
                }
              }}
              onChange={(e) => pick(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
        </Popover>
      )}
      {wallets && (
        <>
          <span aria-hidden="true" className="text-chu-phu">
            ·
          </span>
          <button
            type="button"
            onClick={tapWallet}
            aria-label={`Ví: ${walletName(wallet)}, chạm để đổi ví`}
            aria-expanded={many ? walletMenu : undefined}
            className="press flex h-11 min-w-11 shrink items-center font-semibold whitespace-nowrap"
            data-testid="add-wallet"
          >
            <span className={`truncate ${UNDERLINE}`}>{walletName(wallet)}</span>
          </button>
        </>
      )}
      {/* Hơn 3 ví: thẻ chọn ví neo vào cả dòng ngày · ví để không tràn mép phải. */}
      {many && walletMenu && (
        <Popover onClose={() => act({ type: 'walletMenu', open: false })} className="top-full left-0" testId="wallet-menu">
          <div role="radiogroup" aria-label="Chọn ví">
            {wallets.map((w) => (
              <PopoverItem key={w.id} role="radio" checked={w.id === wallet} onClick={() => act({ type: 'wallet', id: w.id })}>
                {w.name}
              </PopoverItem>
            ))}
          </div>
        </Popover>
      )}
    </div>
  );
}
