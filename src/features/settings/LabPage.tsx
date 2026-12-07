/**
 * Màn "Phép thử máy" (bộ thử v0.17, C7): đo những số quyết định bọc Capacitor hay viết lại (SPEC-v0.14 mục 3) ngay
 * trên điện thoại. Gói riêng; chỉ hiện trong vỏ native hoặc khi localStorage['orbit.lab'] = '1'.
 * Hướng dẫn từng bước cho chủ dự án: docs/PHEP-THU-v0.17.md.
 */
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import sentencesRaw from '../../../bench/tach-cau/bo-1.jsonl?raw';
import { APP_VERSION, isNative } from '../../app/env';
import { installSaveProbe } from '../../app/labProbe';
import { type DataInfo, readDataInfo } from '../../app/labData';
import { clearResults, loadResults, updateResults } from '../../app/labStore';
import { useUI } from '../../app/ui';
import {
  COLD_START_GATE_MS,
  type LabResults,
  SMOOTH_MAX_FRAME_MS,
  SMOOTH_MAX_LATE_RATIO,
  type Verdict,
  VERDICT_TEXT,
  coldSettledText,
  coldStartSummary,
  formatResults,
  keepRecent,
  median,
  ms,
  pct,
  scrollVerdict,
} from '../../domain/lab';
import { Button, Card } from '../../ui/controls';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';
import { deviceInfo, listenOnce, measureScroll, recognizeText, seedTestData, speechSetup, wipeTestData } from './labActions';

/** 10 câu mẫu để đọc (C7e): mỗi câu thứ 25 của bench/tach-cau/bo-1.jsonl. */
const SENTENCES: string[] = sentencesRaw
  .split('\n')
  .filter(Boolean)
  .map((l) => (JSON.parse(l) as { text: string }).text)
  .filter((_, i) => i % 25 === 0)
  .slice(0, 10);

function Section({ title, verdict, children }: { title: string; verdict?: Verdict; children: ReactNode }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {verdict && (
          <span className={`shrink-0 text-[13px] font-semibold ${verdict === 'none' ? 'text-muted' : verdict === 'pass' ? 'text-good' : 'text-bad'}`} data-testid="lab-verdict">
            {VERDICT_TEXT[verdict]}
          </span>
        )}
      </div>
      <div className="mt-1.5 space-y-2 text-[13px] text-muted">{children}</div>
    </Card>
  );
}

const NATIVE_ONLY = <p>Chỉ có trong APK (vỏ Capacitor).</p>;

type Confirm = { kind: 'seed'; total: 2000 | 20000 } | { kind: 'wipe' };

export function LabPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const native = isNative();
  const [r, setR] = useState<LabResults>(loadResults);
  // Đếm nội dung cơ sở dữ liệu (không dựa vào nhãn): null = đang đếm, các nút xóa / nạp chưa bấm được.
  const [data, setData] = useState<DataInfo | null>(null);
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [typed, setTyped] = useState('');
  const [speech, setSpeech] = useState<string>('');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [copied, setCopied] = useState<string>('');
  const refresh = useCallback(() => setR(loadResults()), []);

  useEffect(() => {
    installSaveProbe();
    void readDataInfo().then(setData);
    void deviceInfo().then((device) => setR(updateResults((x) => ({ ...x, device }))));
    const onVis = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [refresh]);

  const realData = data?.kind.real ?? false;
  const s = data?.stats;
  const real = data?.kind.set === 'thật';
  // Mô tả dữ liệu thật đang có, để người dùng biết sẽ mất gì.
  const realParts = s
    ? [
        real && s.tx ? `${s.tx} khoản` : '',
        s.habits ? `${s.habits} thói quen` : '',
        s.splits ? `${s.splits} lần chia tiền` : '',
        real && s.goals ? `${s.goals} quỹ` : '',
        real && s.debts ? `${s.debts} khoản vay` : '',
        real && s.plans ? `${s.plans} kế hoạch tháng` : '',
        s.hasKey ? 'key OpenAI' : '',
      ].filter(Boolean)
    : [];
  const cold = coldStartSummary(r.cold);
  const scroll = scrollVerdict(r.scroll);
  const d = r.device ?? {};

  const runScroll = async () => {
    // Đóng các trang chồng, sang tab Giao dịch, đo, rồi mở lại màn này.
    ui.popAll();
    ui.setTab('transactions');
    try {
      const run = await measureScroll();
      updateResults((x) => ({ ...x, scroll: keepRecent(x.scroll, run) }));
    } catch (e) {
      ui.showToast({ text: `Đo cuộn lỗi: ${e instanceof Error ? e.message : String(e)}` });
    }
    ui.push({ name: 'lab' });
  };

  const setTrial = (i: number, patch: { heard?: string; ok?: boolean | null }) =>
    setR(
      updateResults((x) => {
        const speechList = SENTENCES.map((sentence) => x.speech.find((s) => s.sentence === sentence) ?? { sentence, heard: '', ok: null as boolean | null });
        speechList[i] = { ...speechList[i]!, ...patch };
        return { ...x, speech: speechList };
      }),
    );
  const trial = (i: number) => r.speech.find((s) => s.sentence === SENTENCES[i]);

  const copy = async () => {
    const text = formatResults(loadResults(), { version: APP_VERSION, now: new Date() });
    try {
      await navigator.clipboard.writeText(text);
      setCopied('Đã chép. Dán vào tin nhắn hoặc ghi chú.');
    } catch {
      setCopied(text);
    }
  };

  return (
    <Page title="Phép thử máy" onBack={onBack}>
      <div className="space-y-3" data-testid="lab-page">
        <p className="text-[13px] text-muted">
          Orbit {APP_VERSION} · {native ? 'vỏ native (APK)' : 'trình duyệt'} · dữ liệu: {data ? `${data.label} (${data.kind.set})` : 'đang đếm…'}. Làm theo docs/PHEP-THU-v0.17.md.
        </p>

        <Section title="Cổng của spec (mục 3)">
          <p>
            Khởi động nguội &lt; {ms(COLD_START_GATE_MS)} (trung vị tới lúc yên): <b className={cold.verdict === 'fail' ? 'text-bad' : 'text-ink'}>{VERDICT_TEXT[cold.verdict]}</b>
          </p>
          <p>
            Cuộn mượt (khung trễ ≤ {pct(SMOOTH_MAX_LATE_RATIO)}, khung dài nhất ≤ {ms(SMOOTH_MAX_FRAME_MS)}): <b className={scroll === 'fail' ? 'text-bad' : 'text-ink'}>{VERDICT_TEXT[scroll]}</b>
          </p>
        </Section>

        <Section title="1. Dữ liệu thử">
          <p>Nạp dữ liệu thử sẽ XÓA mọi dữ liệu đang có trên máy rồi thay bằng giao dịch giả. Xong app tự tải lại. Luôn phải gõ DELETE để xác nhận.</p>
          {realData && (
            <p className="font-semibold text-bad" data-testid="lab-real-data">
              Máy đang có dữ liệu thật: {realParts.join(', ')}. Xuất file sao lưu trước (Cài đặt → Sao lưu và khôi phục).
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="md" disabled={!!busy || !data} onClick={() => setConfirm({ kind: 'seed', total: 2000 })} data-testid="lab-seed-2000">
              Nạp 2.000 khoản
            </Button>
            <Button variant="secondary" size="md" disabled={!!busy || !data} onClick={() => setConfirm({ kind: 'seed', total: 20000 })} data-testid="lab-seed-20000">
              Nạp 20.000 khoản
            </Button>
          </div>
          <Button variant="ghost" disabled={!!busy || !data} onClick={() => setConfirm({ kind: 'wipe' })} data-testid="lab-wipe">
            Xóa sạch dữ liệu thử (xóa toàn bộ dữ liệu trên máy)
          </Button>
          {busy && <p data-testid="lab-busy">{busy}</p>}
        </Section>

        <Section title="2. Khởi động nguội" verdict={cold.verdict}>
          {native ? (
            <>
              <p>
                Đóng hẳn app (nút đa nhiệm → vuốt Orbit thử đi), mở lại từ biểu tượng, KHÔNG chạm màn hình trong 5 giây rồi vào lại đây. Làm 10 lần. Chạm
                trước khi app yên thì lần đó chỉ có số "hiện".
              </p>
              <p data-testid="lab-cold-summary">
                Trung vị {cold.n} lần cùng bộ dữ liệu "{cold.set ?? '—'}": Tổng quan hiện {ms(cold.shownMs)}, yên {ms(cold.settledMs)} ({cold.n - cold.touched} lần có số yên
                {cold.touched > 0 && `, ${cold.touched} lần chạm trước khi yên không tính`}
                {cold.skipped > 0 && `, ${cold.skipped} lần không tính vì tiến trình chạy sẵn`}).
                {cold.first && ` Lần đầu sau khi cài: ${cold.first.screen === 'overview' ? 'Tổng quan' : 'màn chào'} hiện ${ms(cold.first.shownMs)}, ${coldSettledText(cold.first)}.`}
              </p>
              <ol className="list-decimal pl-5" data-testid="lab-cold">
                {r.cold.map((x) => (
                  <li key={x.at}>
                    {x.screen === 'overview' ? 'Tổng quan' : 'màn chào'} {ms(x.shownMs)} · {coldSettledText(x)} · {x.dataset}
                    {x.firstAfterInstall && ' · lần đầu sau khi cài'}
                    {x.skip && ` · không tính: ${x.skip}`}
                  </li>
                ))}
              </ol>
            </>
          ) : (
            NATIVE_ONLY
          )}
        </Section>

        <Section title="3. Lưu → thông báo">
          <p>Bấm nút + vàng, gõ 35, chọn Ăn uống, Lưu. Làm 10 lần (sau mỗi lần có thể xóa khoản vừa ghi).</p>
          <p data-testid="lab-save">
            Trung vị {r.save.length} lần: {ms(median(r.save.map((x) => x.ms)))} · {r.save.map((x) => Math.round(x.ms)).join(', ') || 'chưa có'}
          </p>
        </Section>

        <Section title="4. Cuộn tab Giao dịch" verdict={scroll}>
          <p>App sang tab Giao dịch, tự cuộn 5 giây rồi quay lại đây. Đừng chạm màn hình khi đang đo.</p>
          <Button variant="secondary" size="md" onClick={() => void runScroll()} data-testid="lab-scroll">
            Đo cuộn
          </Button>
          <ol className="list-decimal pl-5" data-testid="lab-scroll-runs">
            {r.scroll.map((s) => (
              <li key={s.at}>
                {s.rows} khoản · {s.hz.toFixed(0)} Hz · trung vị {s.medianMs.toFixed(1)} ms · p95 {s.p95Ms.toFixed(1)} ms · dài nhất {s.maxMs.toFixed(0)} ms · trễ {pct(s.lateRatio)}
              </li>
            ))}
          </ol>
        </Section>

        <Section title="5. Giọng nói của máy (vi-VN)">
          {native ? (
            <>
              <p>
                Bấm "Nói" rồi đọc câu. Chấm Đúng nếu chữ ra khớp số tiền và món. API của Android không cho biết nhận dạng chạy trên máy hay qua mạng: đọc lại
                một câu khi bật chế độ máy bay để biết.
              </p>
              <Button
                variant="secondary"
                size="md"
                onClick={async () => {
                  try {
                    const s = await speechSetup();
                    const note = `có sẵn: ${s.available ? 'có' : 'không'} · quyền micro: ${s.permission} · vi-VN trong danh sách: ${s.languages === null ? 'máy không trả danh sách' : s.languages.some((l) => /^vi/i.test(l)) ? 'có' : 'không'}`;
                    setSpeech(note);
                    setR(updateResults((x) => ({ ...x, speechNote: note })));
                  } catch (e) {
                    setSpeech(`Lỗi: ${e instanceof Error ? e.message : String(e)}`);
                  }
                }}
                data-testid="lab-speech-setup"
              >
                Kiểm tra và xin quyền micro
              </Button>
              {(speech || r.speechNote) && <p>{speech || r.speechNote}</p>}
              <ol className="list-decimal space-y-2 pl-5">
                {SENTENCES.map((s, i) => {
                  const t = trial(i);
                  return (
                    <li key={s}>
                      <span className="text-ink">"{s}"</span>
                      {t?.heard && <span className="block">→ "{t.heard}"</span>}
                      <span className="mt-1 flex gap-2">
                        <Button
                          size="md"
                          variant="secondary"
                          onClick={async () => {
                            try {
                              setTrial(i, { heard: '…' });
                              setTrial(i, { heard: (await listenOnce()) || '(không nghe được)', ok: null });
                            } catch (e) {
                              setTrial(i, { heard: `(lỗi: ${e instanceof Error ? e.message : String(e)})` });
                            }
                          }}
                        >
                          Nói
                        </Button>
                        <Button size="md" variant={t?.ok === true ? 'primary' : 'secondary'} onClick={() => setTrial(i, { ok: true })}>
                          Đúng
                        </Button>
                        <Button size="md" variant={t?.ok === false ? 'primary' : 'secondary'} onClick={() => setTrial(i, { ok: false })}>
                          Sai
                        </Button>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            NATIVE_ONLY
          )}
        </Section>

        <Section title="6. Đọc chữ (ML Kit, bộ Latin)">
          {native ? (
            <>
              <p>Chọn một ảnh chụp màn hình chuyển khoản (đã che thông tin riêng). Chạy hoàn toàn trên máy.</p>
              <label className="press inline-flex h-11 cursor-pointer items-center rounded-full bg-muc/[0.06] px-[18px] text-[15px] font-semibold text-muc">
                {ocrBusy ? 'Đang đọc…' : 'Chọn ảnh'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    setOcrBusy(true);
                    try {
                      const o = await recognizeText(f);
                      setR(updateResults((x) => ({ ...x, ocr: keepRecent(x.ocr, { at: Date.now(), ms: o.ms, chars: o.text.length, text: o.text }) })));
                    } catch (err) {
                      ui.showToast({ text: `Đọc chữ lỗi: ${err instanceof Error ? err.message : String(err)}` });
                    } finally {
                      setOcrBusy(false);
                    }
                  }}
                />
              </label>
              {r.ocr.map((o) => (
                <p key={o.at} className="break-words whitespace-pre-wrap">
                  {ms(o.ms)} · {o.chars} ký tự{'\n'}
                  <span className="text-ink">{o.text}</span>
                </p>
              ))}
            </>
          ) : (
            NATIVE_ONLY
          )}
        </Section>

        <Section title="7. Thông tin máy">
          <p data-testid="lab-device">
            {d.model ?? '—'} · Android {d.android ?? '—'} (SDK {d.sdk ?? '—'}) · WebView {d.webView ?? '—'}
            <br />
            RAM {d.totalRam ? `${(d.totalRam / 1024 ** 3).toFixed(2)} GB` : '—'} · deviceMemory {d.deviceMemory ?? '—'} GB · lưu trữ đã dùng{' '}
            {d.storageUsed !== undefined ? `${(d.storageUsed / 1024 ** 2).toFixed(1)} MB` : '—'}
            <br />
            Màn hình {d.displayHz?.toFixed(0) ?? '—'} Hz, đo được {d.measuredHz?.toFixed(1) ?? '—'} Hz · cỡ chữ hệ thống {d.fontScale ?? '—'} · textZoom {d.textZoom ?? '—'}%
          </p>
        </Section>

        <Section title="8. Chép kết quả">
          <p>Chép mọi số trên thành một khối chữ để gửi lại.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="md" onClick={() => void copy()} data-testid="lab-copy">
              Chép kết quả
            </Button>
            <Button
              size="md"
              variant="ghost"
              onClick={() => {
                clearResults();
                setR(loadResults());
              }}
            >
              Xóa kết quả đo
            </Button>
          </div>
          {copied && (
            <textarea readOnly value={copied} className="h-40 w-full border border-ke-nhat p-2 font-mono text-[13px]" onFocus={(e) => e.currentTarget.select()} data-testid="lab-copied" />
          )}
        </Section>
      </div>

      {confirm && (
        <Sheet
          title={confirm.kind === 'seed' ? `Nạp ${confirm.total.toLocaleString('vi-VN')} khoản thử?` : 'Xóa sạch dữ liệu?'}
          onClose={() => {
            setConfirm(null);
            setTyped('');
          }}
          footer={
            <Button
              block
              variant="danger"
              disabled={typed.trim().toUpperCase() !== 'DELETE'}
              data-testid="lab-confirm"
              onClick={async () => {
                const c = confirm;
                setConfirm(null);
                setTyped('');
                setBusy(c.kind === 'seed' ? `Đang nạp ${c.total.toLocaleString('vi-VN')} khoản…` : 'Đang xóa…');
                try {
                  if (c.kind === 'seed') await seedTestData(c.total);
                  else await wipeTestData();
                } catch (e) {
                  setBusy(`Lỗi: ${e instanceof Error ? e.message : String(e)}`);
                }
              }}
            >
              {confirm.kind === 'seed' ? 'Xóa dữ liệu hiện có và nạp' : 'Xóa vĩnh viễn'}
            </Button>
          }
        >
          <p className="m-0 text-[15px] leading-[22px]">
            Mọi giao dịch, kế hoạch, quỹ, khoản vay, thói quen, chia tiền và key OpenAI trên máy này sẽ bị xóa
            {confirm.kind === 'seed' ? ' rồi thay bằng dữ liệu giả' : ''}. Không lấy lại được nếu chưa xuất file sao lưu.
          </p>
          {realData && (
            <>
              <p className="m-0 mt-3 text-[15px] leading-[22px] font-semibold text-bad">Máy đang có dữ liệu thật: {realParts.join(', ')}.</p>
              <Button
                variant="secondary"
                size="md"
                className="mt-2"
                onClick={() => {
                  setConfirm(null);
                  ui.push({ name: 'backup' });
                }}
              >
                Xuất sao lưu trước
              </Button>
            </>
          )}
          <label className="mt-4 flex flex-col gap-0.5">
            <span className="text-[13px] leading-[18px] font-semibold">Gõ DELETE để xác nhận</span>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              placeholder="DELETE"
              aria-label="Gõ DELETE để xác nhận"
              className="h-11 w-full rounded-none border-0 border-b border-ke-nhat bg-transparent px-0 text-[16px] outline-none focus:border-b-2 focus:border-muc"
            />
          </label>
        </Sheet>
      )}
    </Page>
  );
}
