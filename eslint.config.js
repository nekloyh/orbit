// ESLint (đợt 6, v0.16.3): cấu hình phẳng. `recommended` của typescript-eslint và của react-hooks (bản 7: hai quy tắc gốc
// của hook và các quy tắc của React Compiler). rules-of-hooks và exhaustive-deps là lỗi, để CI chặn được một hook gọi sai
// chỗ hay một phụ thuộc bị bỏ sót.
// Chạy: `pnpm lint` (không lỗi, không cảnh báo). Nằm ở đầu `pnpm gate` và là một bước của job build trong CI.
import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist', 'dist-native', 'dev-dist', 'ios', 'bench/**/*.py', '.claude', 'test-results', 'playwright-report'] },
  tseslint.configs.recommended,
  {
    rules: {
      // Như tsc (noUnusedLocals, noUnusedParameters): tên bắt đầu bằng `_` là cố ý bỏ, và bỏ một trường bằng cách tách
      // phần còn lại (`const { a: _, ...rest } = x`) là cách repo dùng để bỏ trường tùy chọn.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
  {
    // Quy tắc của React chỉ cho mã React. e2e và bench là Playwright: hàm `use` của fixture không phải hook của React.
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
    languageOptions: { globals: globals.browser },
  },
  {
    // Giữ giá trị mới nhất trong ref ngay lúc vẽ, để hàm ổn định (trả cho nơi gọi, gọi từ việc chạy sau hay từ sự kiện của
    // trình duyệt) luôn gọi đúng hàm mới nhất. useEffectEvent không thay được vì các hàm này không chỉ được gọi trong hiệu ứng.
    files: ['src/app/once.ts', 'src/app/lifecycle.ts', 'src/app/media.ts'],
    rules: { 'react-hooks/refs': 'off' },
  },
  {
    // Đặt lại trạng thái khi một giá trị đổi (ngày mới, bảng đóng, kế hoạch đọc xong, nạp lại file): chạy một lần mỗi khi
    // giá trị đó đổi, không lặp. Viết lại theo cách React Compiler muốn là đổi cấu trúc các màn này, ngoài đợt 6.
    files: ['src/app/ui.tsx', 'src/features/overview/PlanPage.tsx', 'src/features/settings/BackupPage.tsx', 'src/ui/SwipeRow.tsx'],
    rules: { 'react-hooks/set-state-in-effect': 'off' },
  },
  {
    // useVirtualizer (@tanstack/react-virtual) trả hàm mà React Compiler không ghi nhớ được. App không dùng React Compiler,
    // nên cảnh báo "bỏ qua biên dịch" này không áp dụng.
    files: ['src/features/transactions/TransactionsScreen.tsx'],
    rules: { 'react-hooks/incompatible-library': 'off' },
  },
  {
    files: ['**/*.{js,mjs}', 'scripts/**', 'bench/**', 'e2e/**', '*.config.ts'],
    languageOptions: { globals: globals.node },
  },
);
