/**
 * Kết quả của màn Phép thử máy (bộ thử v0.17, C7) nằm trong localStorage, không trong IndexedDB: nạp hay xóa dữ liệu thử
 * không làm mất số đo, và số đo không vào file sao lưu.
 */
import { type LabResults, emptyResults } from '../domain/lab';
import { isNative } from './env';

const RESULTS = 'orbit.lab.results';
const DATASET = 'orbit.lab.dataset';
/** Mở màn Phép thử máy trên trình duyệt (để thử trên máy tính): localStorage['orbit.lab'] = '1'. */
const ENABLE = 'orbit.lab';

export function labEnabled(): boolean {
  if (isNative()) return true;
  try {
    return localStorage.getItem(ENABLE) === '1';
  } catch {
    return false;
  }
}

export function loadResults(): LabResults {
  try {
    const raw = localStorage.getItem(RESULTS);
    return raw ? { ...emptyResults(), ...(JSON.parse(raw) as Partial<LabResults>) } : emptyResults();
  } catch {
    return emptyResults();
  }
}

export function updateResults(change: (r: LabResults) => LabResults): LabResults {
  const next = change(loadResults());
  try {
    localStorage.setItem(RESULTS, JSON.stringify(next));
  } catch {
    /* hết chỗ: bỏ qua, số đo vẫn hiện trong phiên này */
  }
  return next;
}

export function clearResults(): void {
  localStorage.removeItem(RESULTS);
}

/** Bộ dữ liệu đang có trên máy: "thật" (mặc định), "2000", "20000" (đã nạp dữ liệu thử), "trống" (đã xóa dữ liệu thử). */
export function currentDataset(): string {
  try {
    return localStorage.getItem(DATASET) ?? 'thật';
  } catch {
    return 'thật';
  }
}

export function setDataset(label: string): void {
  localStorage.setItem(DATASET, label);
}

/** Nhãn bộ dữ liệu ghi kèm mỗi số đo: số khoản lúc đo, thêm "thử" nếu là dữ liệu do màn này nạp. */
export function datasetLabel(count: number): string {
  const d = currentDataset();
  return d === '2000' || d === '20000' ? `${count} khoản thử` : `${count} khoản`;
}
