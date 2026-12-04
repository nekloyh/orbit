/**
 * Mục gập được (D-74): tiêu đề nhóm là một nút. Gập thì chỉ còn dòng tiêu đề và một con số tóm tắt bên phải
 * ("Sắp tới · còn 5 việc"); mở thì hiện cả nhóm. Trạng thái gập nhớ trên máy (localStorage), không vào file sao lưu:
 * đây là thói quen nhìn của người dùng, không phải dữ liệu.
 * `defaultFolded` (D-80, mục Kỷ lục): gập sẵn; mục đó nhớ việc đã mở ở một danh sách riêng.
 */
import { type ReactNode, useId, useState } from 'react';
import { Icon } from './Icon';

const KEY = 'orbit.folds';
const OPEN_KEY = 'orbit.unfolds';

function readList(key: string): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeList(key: string, id: string, on: boolean) {
  try {
    const set = new Set(readList(key));
    if (on) set.add(id);
    else set.delete(id);
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    /* trình duyệt chặn lưu trữ: vẫn gập được trong phiên này */
  }
}

export function FoldSection({
  id,
  title,
  summary,
  children,
  testId,
  defaultFolded = false,
}: {
  id: string;
  title: string;
  summary?: ReactNode;
  children: ReactNode;
  testId?: string;
  defaultFolded?: boolean;
}) {
  const [folded, setFolded] = useState(() => (defaultFolded ? !readList(OPEN_KEY).includes(id) : readList(KEY).includes(id)));
  const bodyId = useId();
  const toggle = () => {
    if (defaultFolded) writeList(OPEN_KEY, id, folded);
    else writeList(KEY, id, !folded);
    setFolded(!folded);
  };
  return (
    <section className="flex flex-col" data-testid={testId} data-open={!folded}>
      <h2 className="m-0">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!folded}
          aria-controls={bodyId}
          className="press flex h-11 w-full items-end justify-between gap-3 px-5 pb-1.5 text-left text-[13px] leading-[18px] font-normal text-chu-phu tabular"
        >
          <span className="truncate font-semibold text-muc">{title}</span>
          <span className="flex shrink-0 items-center gap-1">
            {summary}
            <Icon name="down" size={16} stroke={2.4} className={folded ? '' : 'rotate-180'} />
          </span>
        </button>
      </h2>
      <div id={bodyId} hidden={folded}>
        {children}
      </div>
    </section>
  );
}
