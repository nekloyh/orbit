/**
 * Cài đặt → AI (A-01): key (chỉ hiện 4 ký tự cuối), kiểm tra key bằng GET /v1/models, chọn model,
 * giới hạn token/ngày và số đã dùng hôm nay, công tắc từng tính năng, xóa key, ghi chú chia sẻ dữ liệu.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { useSettings } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { checkKey, deleteKey, saveKey, usageId } from '../../ai/client';
import { type AiFeature, type AiSettings, DEFAULT_AI, FAIL_TEXT, LARGE_MODELS, SMALL_MODELS, TONES, looksLikeKey, maskKey } from '../../ai/openai';
import { formatNumber } from '../../domain/money';
import { updateSettings } from '../../db/repo';
import { db } from '../../db/schema';
import { isIOS } from '../../app/env';
import { Button, ProgressBar, Row, SelectField, TextField, Toggle } from '../../ui/controls';
import { Group } from '../../ui/Group';
import { Page } from '../../ui/Page';

const FEATURES: { id: AiFeature; label: string; sub: string }[] = [
  { id: 'parse', label: 'Nhập bằng câu', sub: 'Gửi câu bạn gõ và tên danh mục.' },
  { id: 'categorize', label: 'Đoán danh mục', sub: 'Gửi ghi chú và tên danh mục.' },
  { id: 'review', label: 'Nhận xét tổng kết', sub: 'Gửi số tổng hợp, không gửi ghi chú hay tên người.' },
  { id: 'ask', label: 'Hỏi đáp chi tiêu', sub: 'Gửi câu hỏi, tên danh mục và số app đã tính; app tự tính mọi con số.' },
  { id: 'habits', label: 'Gợi ý thói quen', sub: 'Gửi tên thói quen, mục tiêu, số lần làm và chuỗi; không gửi gì của Tài chính.' },
  { id: 'photo', label: 'Đọc ảnh hóa đơn', sub: 'Gửi ảnh bạn chụp hoặc chọn (có thể có tên, số tài khoản trên ảnh). Ảnh không lưu trong Orbit.' },
  { id: 'voice', label: 'Nhập bằng giọng nói', sub: 'Gửi đoạn ghi âm khi bạn bấm Nói; tính phí riêng, không nằm trong phần token miễn phí. Ghi âm không lưu trong Orbit.' },
];

const SMALL_LIMITS = [50_000, 100_000, 300_000, 1_000_000, 2_000_000];
const LARGE_LIMITS = [10_000, 50_000, 100_000, 200_000];

export function AiPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const settings = useSettings();
  const key = useLiveQuery(() => db.secrets.get('openai').then((s) => s?.value ?? null), []);
  const today = ui.today;
  const usage = useLiveQuery(
    () => Promise.all([db.aiUsage.get(usageId(today, 'small')), db.aiUsage.get(usageId(today, 'large'))]).then(([s, l]) => ({ small: s?.tokens ?? 0, large: l?.tokens ?? 0 })),
    [today],
  );
  const [draft, setDraft] = useState('');
  // Kết quả kiểm tra gắn với đúng key đã kiểm tra; key đổi thì kết quả cũ không hiện nữa.
  const [status, setStatus] = useState<{ key: string; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const run = useRef(0);
  const ai: AiSettings = { ...DEFAULT_AI, ...settings?.ai, features: { ...DEFAULT_AI.features, ...settings?.ai?.features } };
  const hasKey = !!key;

  const patch = (p: Partial<AiSettings>) => updateSettings({ ai: { ...ai, ...p } });

  const save = async () => {
    const k = draft.trim();
    await saveKey(k);
    setDraft('');
    // D-05: lưu key mà chưa tính năng nào bật (lần đầu, hoặc sau khi khôi phục) thì bật sẵn tất cả, giữ model và hạn mức đã chọn.
    // Đọc ảnh và giọng nói gửi ảnh, ghi âm nên luôn để người dùng tự bật (D-77).
    if (!Object.values(ai.features).some(Boolean)) await patch({ features: { ...ai.features, parse: true, categorize: true, review: true, ask: true, habits: true } });
    ui.showToast({ text: 'Đã lưu key' });
  };

  const check = async () => {
    if (!key) return;
    const k = key;
    const id = ++run.current;
    setChecking(true);
    const r = await checkKey(k);
    if (id !== run.current) return;
    setChecking(false);
    const text = r.ok
      ? `Key hợp lệ, dùng được ${r.models.length} model.`
      : r.reason === 'auth'
        ? 'Key không hợp lệ hoặc đã bị thu hồi.'
        : FAIL_TEXT[r.reason].replace(', đã dùng cách trên máy', '');
    setStatus({ key: k, text });
  };

  return (
    <Page title="AI" onBack={onBack}>
      {/* D-133: mỗi nhóm một thẻ trắng bo 20 trên Nền đất; nút Đêm duy nhất của trang là "Lưu key". */}
      <Group title="Key OpenAI" pad>
        {hasKey ? (
          <>
            <div className="flex min-h-11 items-center gap-2">
              <span className="flex-1 text-[15px]">Key đã lưu</span>
              <span className="text-[15px] font-semibold tabular" data-testid="ai-key-mask">
                {maskKey(key)}
              </span>
            </div>
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" size="md" className="flex-1" disabled={checking} onClick={check}>
                {checking ? 'Đang kiểm tra…' : 'Kiểm tra key'}
              </Button>
              <Button
                variant="secondary"
                size="md"
                className="flex-1"
                onClick={async () => {
                  const old = key;
                  run.current += 1; // bỏ kết quả kiểm tra đang chờ
                  setChecking(false);
                  setStatus(null);
                  await deleteKey();
                  ui.showToast({ text: 'Đã xóa key', undo: () => saveKey(old) });
                }}
              >
                Xóa key
              </Button>
            </div>
            {status?.key === key && (
              <p className="chu-thich mt-2 mb-0" role="status" data-testid="ai-key-status">
                {status.text}
              </p>
            )}
          </>
        ) : (
          <div className="flex flex-col gap-3">
            <TextField
              label="Dán key (bắt đầu bằng sk-)"
              type="password"
              value={draft}
              onChange={setDraft}
              error={draft && !looksLikeKey(draft) ? 'Key phải bắt đầu bằng sk- và đủ dài.' : undefined}
            />
            <Button block disabled={!looksLikeKey(draft)} onClick={save}>
              Lưu key
            </Button>
            <p className="chu-thich m-0 text-chu-phu" data-testid="ai-key-where">
              Key chỉ nằm trên {isIOS() ? 'iPhone' : 'máy'} này (không vào file sao lưu). App gọi thẳng api.openai.com.
            </p>
          </div>
        )}
      </Group>

      <Group title="Tính năng" className="mt-2">
        {FEATURES.map((f) => (
          <Row key={f.id}>
            <span className="min-w-0 flex-1">
              <span className={`block text-[15px] ${hasKey ? '' : 'text-chu-phu'}`}>{f.label}</span>
              <span className="block text-[13px] leading-4 text-chu-phu">{f.sub}</span>
            </span>
            <Toggle label={f.label} checked={hasKey && ai.features[f.id]} disabled={!hasKey} onChange={(v) => patch({ features: { ...ai.features, [f.id]: v } })} />
          </Row>
        ))}
        {!hasKey && <p className="chu-thich mt-1 mb-2 px-4 text-chu-phu">Lưu key để bật các tính năng AI.</p>}
        {/* D-78: giọng của Nhận xét và Hỏi Orbit; G3 (v0.16): chọn được cả khi chưa có key, vì nhận xét và gợi ý thói quen trên máy cũng theo giọng này. */}
        <div className="mt-1 px-4 pb-3">
          <SelectField label="Giọng nhận xét" value={ai.tone ?? 'diu'} options={TONES.map((t) => ({ value: t.id, label: t.label }))} onChange={(tone) => patch({ tone })} />
          <p className="chu-thich m-0 mt-1 text-chu-phu" data-testid="ai-tone-sample">
            Ví dụ: "{(TONES.find((t) => t.id === ai.tone) ?? TONES[0]).sample}" Số liệu như nhau ở mọi giọng.
          </p>
        </div>
      </Group>

      <Group title="Model và hạn mức" pad className="mt-2">
        <div className="flex flex-col gap-4">
          <SelectField label="Model nhỏ (tách câu, đoán danh mục)" value={ai.smallModel} options={SMALL_MODELS.map((m) => ({ value: m as string, label: m }))} onChange={(smallModel) => patch({ smallModel })} />
          <Usage label="Đã dùng hôm nay" used={usage?.small ?? 0} limit={ai.smallLimit} testId="ai-usage-small" />
          <SelectField label="Giới hạn model nhỏ mỗi ngày" value={ai.smallLimit} options={SMALL_LIMITS.map((n) => ({ value: n, label: `${formatNumber(n)} token` }))} onChange={(smallLimit) => patch({ smallLimit })} />
          <SelectField label="Model lớn (nhận xét tổng kết)" value={ai.largeModel} options={LARGE_MODELS.map((m) => ({ value: m as string, label: m }))} onChange={(largeModel) => patch({ largeModel })} />
          <Usage label="Đã dùng hôm nay" used={usage?.large ?? 0} limit={ai.largeLimit} testId="ai-usage-large" />
          <SelectField label="Giới hạn model lớn mỗi ngày" value={ai.largeLimit} options={LARGE_LIMITS.map((n) => ({ value: n, label: `${formatNumber(n)} token` }))} onChange={(largeLimit) => patch({ largeLimit })} />
        </div>
      </Group>

      <Group title="Dữ liệu gửi đi" pad className="mt-2">
        <p className="chu m-0">
          Chỉ gửi ghi chú, số tiền, tên danh mục hoặc số tổng hợp. Không gửi tên người trong vay nợ, không gửi cả sổ. Key dùng chương trình chia sẻ dữ liệu
          của OpenAI nên dữ liệu gửi đi có thể được dùng để huấn luyện model.
        </p>
      </Group>
    </Page>
  );
}

function Usage({ label, used, limit, testId }: { label: string; used: number; limit: number; testId: string }) {
  const ratio = limit ? used / limit : 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-[13px] leading-[18px]">
        <span className="font-semibold">{label}</span>
        <span className="tabular" data-testid={testId}>
          {formatNumber(used)} / {formatNumber(limit)} token
        </span>
      </div>
      <ProgressBar value={Math.min(1, ratio)} tone={ratio >= 1 ? 'bad' : 'ink'} label={label} />
    </div>
  );
}
