# Quản lý hồ sơ cơ bản cục bộ (S2-05 · F05)

Runbook này ghi lại thay đổi, cách kiểm chứng và giới hạn của **S2-05 (F05 — Quản lý hồ sơ cơ bản)** trên môi trường macOS local. Không sửa hồ sơ Phase 1–7 gốc.

## Hợp đồng và phạm vi

| Hợp đồng                    | Trạng thái sau S2-05                                                                                                                                                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API-07 · `GET /api/v1/me`   | Giữ nguyên: trả `200 { id, displayName, email, roles }`, `Cache-Control: no-store`, `401 SESSION_EXPIRED` khi thiếu/hết hạn/thu hồi phiên                                                                                                |
| API-08 · `PATCH /api/v1/me` | Mới: chỉ nhận `{ displayName }` (strict object, trim, 1–120 ký tự), trả `200 { id, displayName }`, `Cache-Control: no-store`, kiểm tra `Origin`, cookie phiên và `X-CSRF-Token`, từ chối trường thừa/tên trống với `422 INVALID_PROFILE` |

Không có dependency mới, không cần migration DB (cột `users.display_name` đã có `CHECK (btrim(display_name) <> '')`).

## Thay đổi chính

- **API (`apps/api`)**:
  - `src/http/problem.ts`: thêm `INVALID_PROFILE` (`422`).
  - `src/identity/profile.service.ts`: use case `updateDisplayName` đối soát `PasswordEvents` (khi bật auth), kiểm tra phiên hoạt động và khóa dòng người dùng (`forUpdate('user')`) trong transaction trước khi cập nhật `users.display_name`.
  - `src/identity/profile.controller.ts`: bổ sung `@Patch('me')` với OpenAPI đầy đủ (`400`, `401`, `403`, `422`, `429`, `500`, `503`) và thứ tự xác thực `Origin` → session cookie → CSRF → Zod strict schema.
  - `src/app.ts`: đăng ký `ProfileService` và mở `PATCH` trong CORS `methods`.
- **Web (`apps/web`)**:
  - `src/shared/api.ts`: thêm `method` cho `request()`, gắn `X-CSRF-Token` cho mọi thao tác ghi (`POST`, `PATCH`, `PUT`, `DELETE`) kể cả khi không có body, lưu `code` trên `ApiError` và bổ sung thông báo tiếng Việt cho `422` / `INVALID_PROFILE`.
  - `src/features/identity/session.ts`: thêm `displayNameMaxLength = 120`, `formatRoles`, `updateDisplayName`, bỏ export thừa `labels`.
  - `src/features/identity/Profile.tsx`: form sửa tên hiển thị (React Hook Form + Zod), hiển thị `Email` và `Vai trò` chỉ đọc, trạng thái đang lưu, thành công (`role="status"`), lỗi trường (`aria-invalid` + `aria-describedby`), lỗi mạng (`role="alert"`), hỗ trợ bàn phím và màn hình nhỏ (`375x812`).
  - `src/app/Layout.tsx` & `src/main.tsx`: tái sử dụng `formatRoles`, bỏ `Account` thừa, cập nhật trực tiếp cache `['me']` của `session` QueryClient khi lưu thành công để đồng bộ `/profile`, sidebar và lời chào Dashboard.

## Lệnh và kết quả kiểm chứng

- `pnpm check` (format, kiểm tra comment, Oxlint, dependency-cruiser, type-check, unit test, build, Knip): **ĐẠT** (exit code 0, không lỗi, `Knip found no issues`).
- `pnpm --filter @elearn/api type-check && pnpm --filter @elearn/api build && pnpm --filter @elearn/api test`: **12/12 đạt** (gồm kiểm tra OpenAPI `PATCH /api/v1/me`, CORS preflight `PATCH`, sai `Origin`, thiếu phiên, sai CSRF, query thừa, tên trống/khoảng trắng, >120 ký tự và trường thừa).
- `pnpm api:test:db`: **26/26 đạt** (gồm 2 tài khoản A/B, trim khoảng trắng, từ chối kèm đối chiếu snapshot DB `users`, `user_roles`, `courses`, tài khoản `LOCKED`, phiên hết hạn/thu hồi và gửi lại).
- `pnpm --filter @elearn/web test`: **12/12 đạt** (`src/shared/api.test.ts` 4/4, `src/app/navigation.test.ts` 8/8).
- `pnpm --filter @elearn/web test:browser`: **15/15 đạt** (gồm 5 kịch bản mới trong `test/profile.spec.ts`: hiển thị chỉ đọc + trim + đồng bộ 3 vị trí, chặn tên trống/>120 ký tự, lỗi `422 INVALID_PROFILE`/mạng và thử lại, trạng thái đang lưu, gửi bằng bàn phím ở `375x812` không tràn ngang).
- `pnpm ci:auth`: **ĐẠT** (exit code 0), gồm bài kiểm thử mới `profile display name persists across Keycloak logout and re-login` trong `apps/api/test/keycloak.integration.mjs`.
- Chạy lại `pnpm build` sau `pnpm ci:auth` để khôi phục `dist` local không gắn issuer tạm.

## Giới hạn và lưu ý

- `oxlint` còn cảnh báo `max-lines` / `max-lines-per-function` ở một số tệp test và `Profile.tsx` / `ProfileService`; không có lỗi lint nào chặn `pnpm check`.
- Chưa kiểm chứng trên môi trường Linux CI hoặc production; kết quả trên chỉ là xác nhận local macOS.
- Chưa commit, chưa push và chưa chuyển sang S2-06 — chờ chủ dự án review.
