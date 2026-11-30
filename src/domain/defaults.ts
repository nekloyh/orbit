/** Danh mục mặc định — SPEC §4. Id cố định để từ khóa nhập 1 dòng và dữ liệu mẫu dùng được. */
import type { Category } from './types';

type Seed = Pick<Category, 'id' | 'name' | 'icon'>;

const EXPENSE: Seed[] = [
  { id: 'an-uong', name: 'Ăn uống', icon: '🍜' },
  { id: 'ca-phe', name: 'Cà phê/Đồ uống', icon: '☕' },
  { id: 'di-lai', name: 'Đi lại', icon: '🛵' },
  { id: 'mua-sam', name: 'Mua sắm', icon: '🛍️' },
  { id: 'hoa-don', name: 'Hóa đơn & Nhà ở', icon: '🏠' },
  { id: 'suc-khoe', name: 'Sức khỏe', icon: '💊' },
  { id: 'giai-tri', name: 'Giải trí', icon: '🎮' },
  { id: 'hoc-tap', name: 'Học tập', icon: '📚' },
  { id: 'hieu-hi', name: 'Hiếu hỉ/Quà', icon: '🎁' },
  { id: 'khac-chi', name: 'Khác', icon: '📦' },
];

const INCOME: Seed[] = [
  { id: 'luong', name: 'Lương', icon: '💼' },
  { id: 'thuong', name: 'Thưởng', icon: '🏆' },
  { id: 'thu-nhap-phu', name: 'Thu nhập phụ', icon: '💰' },
  { id: 'duoc-cho', name: 'Được cho/tặng', icon: '🤝' },
  { id: 'khac-thu', name: 'Khác', icon: '✨' },
];

export const DEFAULT_CATEGORIES: Category[] = [
  ...EXPENSE.map((c, i) => ({ ...c, type: 'expense' as const, order: i, archived: false })),
  ...INCOME.map((c, i) => ({ ...c, type: 'income' as const, order: i, archived: false })),
];

/** Danh mục mặc định cho khoản cố định trong kế hoạch tháng. */
export const BILL_CATEGORY_ID = 'hoa-don';

/** Bộ icon để chọn khi thêm/sửa danh mục (N-02). */
export const ICON_CHOICES = [
  '🍜', '🍚', '🥖', '🍱', '☕', '🧋', '🍺', '🛵', '🚗', '⛽', '🚌', '✈️', '🛍️', '👕', '👟', '💄', '🏠', '💡',
  '💧', '📶', '📱', '💊', '🏥', '🏋️', '🎮', '🎬', '🎵', '🏖️', '📚', '🎓', '🎁', '💐', '🧧', '👶', '🐶', '🧾',
  '💼', '🏆', '💰', '🤝', '✨', '📦', '🔧', '💳', '🏦', '❤️',
];
