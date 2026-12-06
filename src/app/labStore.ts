/**
 * Kết quả của màn Phép thử máy (bộ thử v0.17, C7) nằm trong localStorage, không trong IndexedDB: nạp hay xóa dữ liệu thử
 * không làm mất số đo, và số đo không vào file sao lưu.
 */
import { type LabResults, emptyResults } from '../domain/lab';

const RESULTS = 'orbit.lab.results';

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
