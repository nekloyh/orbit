/**
 * G-10 trang "Chia tiền": số ròng theo từng người (gộp mọi lần chia, cả hai chiều) kèm danh sách khoản lẻ.
 * "Đã nhận đủ" / "Trả hết" ghi khoản thu, trả vào ví đã chọn, hoàn tác được. "Nhắc" soạn tin nhắn và gửi qua Web Share.
 * Nhóm hay đi cùng: gợi ý từ 2 lần chia chung, đặt tên, sửa, xóa.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useLayoutEffect, useRef, useState } from 'react';
import { useDebts, useLinkedTxs, useSettings, useWallets } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { formatDM } from '../../domain/dates';
import { formatNumber, formatVND } from '../../domain/money';
import {
  type PersonNet,
  defaultGroupName,
  groupKey,
  reminderText,
  settleLines,
  splitNets,
  splitTotals,
  suggestedGroups,
} from '../../domain/split';
import type { SplitGroup } from '../../domain/types';
import { usableWallet, walletName } from '../../domain/wallets';
import { deleteTransactions } from '../../db/repo';
import { db } from '../../db/schema';
import { deleteSplitGroup, restoreSplitGroup, saveSplitGroup, settleSplitPerson } from '../../db/splits';
import { Button, Chip, EmptyState, FIELD, TextAction } from '../../ui/controls';
import { Group, PANEL } from '../../ui/Group';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';
import { useChanged } from '../../ui/useChanged';

export function SplitPage({ onBack }: { onBack: () => void }) {
  const debts = useDebts();
  const linked = useLinkedTxs();
  const splits = useLiveQuery(() => db.splits.toArray(), [], []);
  const groups = useLiveQuery(() => db.splitGroups.toArray().then((gs) => gs.sort((a, b) => a.createdAt - b.createdAt)), [], []);
  const nets = splitNets(debts, linked);
  const totals = splitTotals(nets);
  const suggested = suggestedGroups(splits, groups);
  const [settling, setSettling] = useState<PersonNet | null>(null);
  const [reminding, setReminding] = useState<PersonNet | null>(null);
  const [editing, setEditing] = useState<SplitGroup | { members: string[] } | null>(null);

  return (
    <Page title="Chia tiền" onBack={onBack}>
      {/* D-133: hai tổng chung một thẻ; mỗi người một thẻ; nhóm là một nhóm dòng. Không kẻ ngang; không nút Đêm nào (mỗi người
          một nút "Đã nhận đủ" là núm, vì không có một việc chính duy nhất cho cả trang). */}
      <section className="card grid grid-cols-2 gap-3 rounded-[20px] p-4">
        <div>
          <div className="text-[13px] text-chu-phu">Người khác nợ mình</div>
          <div className="ten-muc tabular" data-testid="split-owed-to-me">
            {formatVND(totals.owedToMe)}
          </div>
        </div>
        <div>
          <div className="text-[13px] text-chu-phu">Mình nợ người khác</div>
          <div className="ten-muc tabular" data-testid="split-i-owe">
            {formatVND(totals.iOwe)}
          </div>
        </div>
      </section>
      <p className="chu-thich mt-2 mb-4 px-4 text-chu-phu">Đã bù trừ hai chiều.</p>

      {nets.length === 0 ? (
        // Chưa chia lần nào (trang Vay nợ luôn có lối vào đây, v0.16.3): nói cách chia, cùng lời với hàng "Chia tiền".
        splits.length ? (
          <EmptyState title="Không ai nợ ai" text="Các khoản chia đã trả đủ." />
        ) : (
          <EmptyState title="Chưa có lần chia nào" text="Ghi khoản chung rồi bấm Chia ở màn Ghi. Số ròng theo từng người hiện ở đây." />
        )
      ) : (
        nets.map((p) => <PersonBlock key={p.person} p={p} onSettle={() => setSettling(p)} onRemind={() => setReminding(p)} />)
      )}

      <Group title="Nhóm" action={<TextAction onClick={() => setEditing({ members: [] })}>+ Nhóm</TextAction>} className="mt-2">
        {groups.length === 0 && suggested.length === 0 && <p className="chu-thich my-2.5 px-4 text-chu-phu">Nhóm hay đi cùng hiện ở đây sau 2 lần chia chung.</p>}
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setEditing(g)}
            className="flex min-h-[52px] w-full items-center gap-2 py-1.5 pr-3.5 pl-4 text-left text-muc active:bg-muc/[0.05]"
            data-testid="split-group"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">{g.name}</span>
              <span className="block truncate text-[13px] leading-4 text-chu-phu">{g.members.join(', ')}</span>
            </span>
            <Icon name="edit" size={18} />
          </button>
        ))}
        {suggested.map((m) => (
          <div key={groupKey(m)} className="flex min-h-[52px] items-center gap-2 py-1.5 pr-3 pl-4" data-testid="split-group-suggestion">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">{m.join(', ')}</span>
              <span className="block text-[13px] leading-4 text-chu-phu">Hay chia chung, chưa đặt tên</span>
            </span>
            <Button variant="secondary" size="md" onClick={() => setEditing({ members: m })}>
              Đặt tên
            </Button>
          </div>
        ))}
      </Group>

      {settling && <SettleSheet p={settling} onClose={() => setSettling(null)} />}
      {reminding && <RemindSheet p={reminding} onClose={() => setReminding(null)} />}
      {editing && <GroupSheet group={editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}

function PersonBlock({ p, onSettle, onRemind }: { p: PersonNet; onSettle: () => void; onRemind: () => void }) {
  const status = p.net > 0 ? `nợ mình ${formatVND(p.net)}` : p.net < 0 ? `mình nợ ${formatVND(-p.net)}` : 'bù trừ hết';
  return (
    <section className={`${PANEL} mb-3`} data-testid="split-person" aria-label={p.person}>
      <div className="flex items-baseline justify-between gap-2 pb-1">
        <h2 className="m-0 min-w-0 truncate text-[15px] font-semibold">{p.person}</h2>
        <span className={`shrink-0 text-[15px] font-semibold tabular ${p.net < 0 ? 'text-vuot' : ''}`} data-testid="split-net">
          {status}
        </span>
      </div>
      <ul className="m-0 list-none p-0">
        {p.items.map((i) => (
          <li key={i.txId} className="flex min-h-10 items-center gap-2 py-1 text-[15px]" data-testid="split-item">
            <span className="w-11 shrink-0 text-chu-phu tabular">{formatDM(i.date)}</span>
            <span className="min-w-0 flex-1 truncate">
              {i.note.trim() || 'Chia tiền'}
              {i.direction === 'borrowed' && !i.credit && <span className="text-chu-phu"> · {p.person} trả</span>}
              {i.remaining < i.amount && <span className="text-chu-phu"> · còn lại của {formatNumber(i.amount)}</span>}
            </span>
            <span className={`shrink-0 font-semibold tabular ${i.direction === 'borrowed' ? 'text-vuot' : ''}`}>
              {i.direction === 'lent' ? '+' : '−'}
              {formatNumber(i.remaining)}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2.5 flex gap-2">
        <Button variant="secondary" size="md" onClick={onSettle} className="flex-1" data-testid="split-settle">
          {p.net > 0 ? 'Đã nhận đủ' : p.net < 0 ? 'Trả hết' : 'Ghi bù trừ'}
        </Button>
        {p.net > 0 && (
          <Button variant="secondary" size="md" onClick={onRemind} className="inline-flex items-center gap-1.5" data-testid="split-remind">
            <Icon name="share" size={16} stroke={2} />
            Nhắc
          </Button>
        )}
      </div>
    </section>
  );
}

function SettleSheet({ p, onClose }: { p: PersonNet; onClose: () => void }) {
  const ui = useUI();
  const settings = useSettings();
  const wallets = useWallets();
  const [walletId, setWalletId] = useState<string | null>(null);
  const wallet = walletId ?? usableWallet(settings?.lastWalletId);
  const [busy, setBusy] = useState(false);
  const title = p.net > 0 ? `${p.person} đã trả đủ` : p.net < 0 ? `Trả hết cho ${p.person}` : `Bù trừ với ${p.person}`;
  const save = async () => {
    if (busy) return;
    setBusy(true);
    const txs = await settleSplitPerson(settleLines(p), ui.today, wallet);
    onClose();
    const text =
      p.net > 0
        ? `Đã nhận ${formatVND(p.net)} của ${p.person} vào ${walletName(wallet)}`
        : p.net < 0
          ? `Đã trả ${p.person} ${formatVND(-p.net)} từ ${walletName(wallet)}`
          : `Đã bù trừ hết với ${p.person}`;
    ui.showToast({ text, undo: () => deleteTransactions(txs.map((t) => t.id)) });
  };
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <Button block disabled={busy} onClick={() => void save()} data-testid="split-settle-save">
          {p.net > 0 ? `Ghi đã nhận ${formatVND(p.net)}` : p.net < 0 ? `Ghi đã trả ${formatVND(-p.net)}` : 'Ghi bù trừ'}
        </Button>
      }
    >
      {/* D-133: các dòng tính và ví nhận/trả nằm chung một thẻ trắng trên nền bảng. */}
      <div className={`${PANEL} pt-2`}>
        <ul className="m-0 list-none p-0 text-[15px]">
          {p.owedToMe > 0 && (
            <li className="flex h-10 items-center justify-between">
              <span>{p.person} nợ mình</span>
              <span className="font-semibold tabular">{formatVND(p.owedToMe)}</span>
            </li>
          )}
          {p.iOwe > 0 && (
            <li className="flex h-10 items-center justify-between">
              <span>Mình nợ {p.person}</span>
              <span className="font-semibold tabular">−{formatVND(p.iOwe)}</span>
            </li>
          )}
          <li className="flex h-10 items-center justify-between font-semibold">
            <span>{p.net >= 0 ? 'Tiền vào ví' : 'Tiền ra khỏi ví'}</span>
            <span className="tabular">{formatVND(Math.abs(p.net))}</span>
          </li>
        </ul>
        {p.owedToMe > 0 && p.iOwe > 0 && (
          <p className="chu-thich mt-2 mb-0 text-chu-phu">Ghi một khoản thu nợ và một khoản trả nợ cùng ví để bù trừ; ví chỉ đổi đúng số ròng. Hoàn tác thì xóa cả hai.</p>
        )}
        {p.net !== 0 && (
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Ví">
            {wallets.active.map((w) => (
              <Chip key={w.id} selected={w.id === wallet} onClick={() => setWalletId(w.id)}>
                {w.name}
              </Chip>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Gửi qua Web Share; máy không hỗ trợ thì chép vào bộ nhớ tạm. */
async function shareText(text: string): Promise<'shared' | 'copied' | 'cancel' | 'failed'> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return 'cancel';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}

function RemindSheet({ p, onClose }: { p: PersonNet; onClose: () => void }) {
  const ui = useUI();
  const [text, setText] = useState(() => reminderText(p));
  const [failed, setFailed] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  // Ô tin nhắn cao theo nội dung (kể cả dòng tự xuống hàng), không cuộn bên trong.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  const canShare = typeof navigator.share === 'function';
  return (
    <Sheet
      title={`Nhắc ${p.person}`}
      onClose={onClose}
      footer={
        <Button
          block
          data-testid="split-share"
          onClick={async () => {
            const r = await shareText(text);
            if (r === 'failed') return setFailed(true);
            if (r === 'cancel') return;
            onClose();
            ui.showToast({ text: r === 'copied' ? 'Đã chép tin nhắn, dán vào Zalo hoặc Messenger để gửi' : 'Đã mở bảng gửi tin nhắn' });
          }}
        >
          {canShare ? 'Gửi tin nhắn' : 'Chép tin nhắn'}
        </Button>
      }
    >
      <label className="flex flex-col gap-1">
        <span className="text-[13px] leading-[18px] font-semibold">Tin nhắn, sửa được trước khi gửi</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          ref={area}
          rows={3}
          data-testid="split-reminder"
          className="well w-full resize-none rounded-[14px] border border-chu-phu/70 px-3.5 py-2.5 text-[15px] leading-[22px] text-muc outline-none focus:border-muc"
        />
      </label>
      {failed && <p className="chu-thich mt-2 mb-0 text-vuot">Máy chưa cho gửi hay chép tự động. Chạm giữ vào tin nhắn để chép.</p>}
    </Sheet>
  );
}

function GroupSheet({ group, onClose }: { group: SplitGroup | { members: string[] }; onClose: () => void }) {
  const ui = useUI();
  const saved = 'id' in group ? group : null;
  const [busy, setBusy] = useState(false); // chạm hai lần không lưu hai nhóm, không xóa hai lần
  const [name, setName] = useState(saved?.name ?? defaultGroupName(group.members));
  const [members, setMembers] = useState<string[]>(group.members.length ? [...group.members, ''] : ['', '']);
  const dirty = useChanged({ name, members });
  const filled = members.map((m) => m.trim()).filter(Boolean);
  const setAt = (i: number, v: string) => {
    const next = members.map((m, j) => (j === i ? v : m));
    // Luôn có một ô trống ở cuối để thêm người.
    setMembers(next[next.length - 1]!.trim() ? [...next, ''] : next);
  };
  return (
    <Sheet
      title={saved ? 'Sửa nhóm' : 'Lưu nhóm'}
      onClose={onClose}
      dirty={dirty}
      footer={
        <Button
          block
          disabled={filled.length < 2 || busy}
          data-testid="split-group-save"
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            await saveSplitGroup({ id: saved?.id, name, members: filled });
            onClose();
            ui.showToast({ text: `Đã lưu nhóm "${name.trim() || defaultGroupName(filled)}"` });
          }}
        >
          Lưu nhóm
        </Button>
      }
    >
      <label className="flex flex-col gap-1">
        <span className="text-[13px] leading-[18px] font-semibold">Tên nhóm</span>
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Tên nhóm" className={FIELD} />
      </label>
      <h3 className="mt-4 mb-0 pb-1 text-[13px] leading-[18px] font-semibold">Người trong nhóm</h3>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {members.map((m, i) => (
          <li key={i} className="flex items-center gap-1">
            <input
              value={m}
              onChange={(e) => setAt(i, e.target.value)}
              placeholder="Tên người"
              aria-label={`Người ${i + 1} trong nhóm`}
              className="well h-11 min-w-0 flex-1 appearance-none rounded-[14px] border border-chu-phu/70 px-3.5 text-[16px] font-semibold text-muc outline-none placeholder:font-normal placeholder:text-chu-phu focus:border-muc"
            />
            {m.trim() && (
              <button type="button" aria-label={`Bỏ ${m.trim()} khỏi nhóm`} onClick={() => setMembers(members.filter((_, j) => j !== i))} className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center">
                <Icon name="close" size={18} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {saved && (
        <Button
          variant="ghost"
          className="mt-3 -ml-1 text-vuot"
          disabled={busy}
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            const removed = await deleteSplitGroup(saved.id);
            onClose();
            if (!removed) return;
            ui.showToast({ text: `Đã xóa nhóm "${saved.name}"`, undo: () => restoreSplitGroup(removed) });
          }}
        >
          Xóa nhóm
        </Button>
      )}
    </Sheet>
  );
}
