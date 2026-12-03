/**
 * Vòng nhỏ phẳng (D-74): phần đã dùng của hạn mức, phần đã góp của quỹ. Cùng ngôn ngữ với vòng quỹ đạo (D-70), thay cho
 * thanh tiến độ: rãnh Đêm 16% dày 2, cung dày 4 bắt đầu từ đỉnh. Nắng đậm khi ổn, Hoàng hôn từ 90%, Sao Hỏa khi vượt,
 * Cực quang khi quỹ đã đủ. Chỉ để nhìn: con số đọc được nằm trong chữ của dòng.
 */
type Tone = 'on' | 'near' | 'over' | 'done';

const COLOR: Record<Tone, string> = {
  on: 'var(--color-vang-dam)',
  near: 'var(--color-nhiet-4)',
  over: 'var(--color-vuot)',
  done: 'var(--color-thu)',
};

export function MiniRing({ ratio, tone }: { ratio: number; tone?: Tone }) {
  const t: Tone = tone ?? (ratio > 1 ? 'over' : ratio >= 0.9 ? 'near' : 'on');
  const pct = Math.max(0, Math.min(ratio, 1)) * 100;
  return (
    <svg width={28} height={28} viewBox="0 0 28 28" aria-hidden="true" className="shrink-0" data-testid="mini-ring" data-tone={t}>
      <circle cx={14} cy={14} r={10.5} fill="none" stroke="var(--color-muc)" strokeOpacity={0.16} strokeWidth={2} />
      {pct > 0 && (
        <circle
          cx={14}
          cy={14}
          r={10.5}
          fill="none"
          stroke={COLOR[t]}
          strokeWidth={4}
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${Math.max(pct, 1)} 100`}
          transform="rotate(-90 14 14)"
        />
      )}
    </svg>
  );
}
