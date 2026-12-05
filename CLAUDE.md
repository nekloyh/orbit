# Orbit

App ghi thu chi cá nhân tiếng Việt: React, TypeScript, Vite, Dexie (IndexedDB), PWA. Không có máy chủ. Mục đích và hướng đi: [docs/SPEC-v0.14.md](docs/SPEC-v0.14.md). Quyết định, mới nhất ở cuối: [docs/DECISIONS.md](docs/DECISIONS.md).

## Lệnh

```sh
pnpm install
pnpm dev          # http://localhost:5173/orbit/
pnpm test         # unit test
pnpm build        # kiểm tra kiểu + build
pnpm e2e          # test giao diện, cần build trước
pnpm gate         # unit + build + e2e chạy hai lần; chạy trước khi gắn tag
```

Chạy `pnpm test` và `pnpm build` trước mỗi lần đẩy lên.

## Hai máy (đề xuất ngày 05/12/2026)

GitHub là nguồn duy nhất. Hai máy chỉ trao đổi qua `git push` và `git pull`; không đồng bộ thư mục repo bằng công cụ khác.

| | Máy chính (Legion, hostname `nekcomp`) | Máy phụ |
|---|---|---|
| Việc | Model, backend, schema, sao lưu, CI, phát hành | Giao diện, sửa lỗi nhỏ |
| Thư mục thường đụng | `src/domain`, `src/ai`, `src/db`, `.github` | `src/features`, `src/ui`, `e2e` |
| `.env` và bí mật | Có | Không bao giờ |
| Đổi thư viện phụ thuộc, lockfile | Có | Không |
| Gắn tag phát hành | Có | Không |

Trên máy phụ: không tạo `.env`, không sửa `src/db/schema.ts` hay `src/db/backup.ts`, không gắn tag. Việc cần những thứ đó thì ghi lại và để máy chính làm.

Quy tắc đồng bộ:

- Mỗi nhánh chỉ thuộc một máy tại một thời điểm. Đổi máy giữa chừng thì đẩy lên rồi kéo về.
- Hết buổi làm là đẩy lên, kể cả commit dở trên nhánh riêng.
- Kéo về bằng `git pull --rebase`.

## Nhánh (D-95)

- `main` luôn phát hành được.
- Nhánh ngắn ngày: `feat/…`, `fix/…`.
- Pull request bắt buộc khi đổi schema, đổi định dạng sao lưu, hoặc việc dài hơn một ngày. Thay đổi nhỏ được đẩy thẳng lên `main`.
- Sửa gấp một bản đã phát hành: tách nhánh từ tag, sửa, gắn tag PATCH.
- Không dùng nhánh dài ngày cho nghiên cứu model.

## Phiên bản và phát hành (D-94)

- App: `0.MINOR.PATCH`. MINOR là một bản trong lộ trình của spec, PATCH là sửa lỗi. `1.0.0` là bản chính thức đầu tiên trên Google Play.
- Push lên `main` và pull request chỉ chạy test. Chỉ tag `vX.Y.Z` có chú thích mới phát hành lên GitHub Pages; tag phải khớp `version` trong `package.json`, và chủ dự án phải bấm duyệt trên GitHub.
- Chỉ commit, đẩy lên hay gắn tag khi chủ dự án yêu cầu.
- Schema (`src/db/schema.ts`) và file sao lưu (`src/db/backup.ts`) có số phiên bản riêng. Đổi thì kèm bước nâng cấp và test nâng cấp từ bản cũ.

## Quy ước

- Tài liệu, chú thích mã và thông điệp commit viết bằng tiếng Việt.
- Quyết định mới ghi thành một dòng `D-xx` ở cuối `docs/DECISIONS.md`, có lý do.
- Logic thuần nằm trong `src/domain`, không đụng React, Dexie hay DOM, và có unit test.
- AI có hai tầng (D-85): trên máy là mặc định, API bằng key riêng của người dùng là lựa chọn. Không thêm máy chủ của dự án.
- Model: chỉ dùng giấy phép Apache, MIT hoặc BSD; ghi vào [docs/MODELS.md](docs/MODELS.md) khi thêm hoặc loại.
- Không đặt tiền tố `VITE_` cho key bí mật; không commit `.env`.
