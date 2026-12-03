/**
 * Mục gập được (D-74): tiêu đề nhóm là một nút. Gập thì chỉ còn dòng tiêu đề và một con số tóm tắt bên phải
 * ("Sắp tới · còn 5 việc"); mở thì hiện cả nhóm. Trạng thái gập nhớ trên máy (localStorage), không vào file sao lưu:
 * đây là thói quen nhìn của người dùng, không phải dữ liệu.
 */
import { type ReactNode, useId, useState } from 'react';
import { Icon } from './Icon';

const KEY = 'orbit.folds';

function readFolded(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeFolded(id: string, folded: boolean) {
  try {
    const set = new Set(readFolded());
    if (folded) set.add(id);
    else set.delete(id);
    localStorage.setItem(KEY, JSON.stringify([...set]));
  } catch {
    /* trình duyệt chặn lưu trữ: vẫn gập được trong phiên này */
  }
}

export function FoldSection({ id, title, summary, children, testId }: { id: string; title: string; summary?: ReactNode; children: ReactNode; testId?: string }) {
  const [folded, setFolded] = useState(() => readFolded().includes(id));
  const bodyId = useId();
  const toggle = () => {
    writeFolded(id, !folded);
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
