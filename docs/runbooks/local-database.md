# PostgreSQL cục bộ và migration

Khởi động PostgreSQL theo [hướng dẫn hạ tầng](local-infrastructure.md). Các lệnh dưới đây đọc `.env` ở gốc repo và kết nối tới database `elearn` tại `127.0.0.1` qua `LOCAL_POSTGRES_PORT`. `db:migrate`, `db:status` và `db:generate` dùng tài khoản quản trị local. `db:seed` dùng tài khoản ứng dụng. Giữ mật khẩu chỉ trong cấu hình local.

```sh
pnpm db:status
pnpm db:migrate
pnpm db:status
pnpm db:generate
pnpm db:seed
pnpm db:test
```

| Lệnh          | Kết quả                                                                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db:status`   | Hiển thị migration đã áp dụng và migration đang chờ                                                                                                   |
| `db:migrate`  | Áp dụng theo phiên bản. Kysely giữ khóa để tuần tự hóa các lượt chạy và ghi lịch sử trong `public.kysely_migration`.                                  |
| `db:generate` | Đọc schema `elearn` trên PostgreSQL để tạo `schema.generated.ts`. Review diff và lưu tệp cùng migration.                                              |
| `db:seed`     | Thêm danh mục mẫu `local-demo` có thể chạy lặp. Năm vai trò nghiệp vụ được tạo bởi migration Phase 5.                                                 |
| `db:test`     | Dựng PostgreSQL 17.12 tạm với cổng ngẫu nhiên trên loopback, mật khẩu riêng và dữ liệu trong tmpfs. Bộ test dừng container của chính nó khi kết thúc. |

## Quyền và pool

`0001_phase5` giữ nguyên 29 bảng, khóa, domain, chỉ mục và dữ liệu vai trò của Phase 5. Kysely quản lý transaction bên ngoài DDL. `0002_local_access` chuyển chủ database local sang `postgres`, cấp quyền cho `elearn_app` trên schema `elearn` và giữ hai bảng lịch sử chỉ thêm đối với ứng dụng. `elearn_reporting` là role không đăng nhập, chỉ đọc một số cột về khóa học và ghi danh. Database Keycloak có tài khoản và schema riêng.

Kysely dùng pool `pg` mặc định tối đa 8 kết nối, kết nối mới chờ tối đa 5 giây, timeout câu lệnh 15 giây. Tiến trình tạo pool chịu trách nhiệm gọi `db.destroy()`. Giới hạn pool có thể chỉnh theo tổng kết nối khi bổ sung các dịch vụ. Kiểu sinh tự động giữ cách `pg` đọc `bigint` dưới dạng chuỗi. Hai cột identity luôn sinh tại database và có kiểu chỉ đọc khi truy vấn.

## Kiểm chứng và phục hồi

- `pnpm check` đối chiếu migration đầu tiên với DDL Phase 5 và kiểm code. Chạy riêng `pnpm db:test` cho rollback DDL khi lỗi, khóa migration, kiểm tra SQL Phase 5, quyền, tranh chấp nhiều kết nối và sai lệch kiểu dữ liệu.
- Khi migration lỗi, xem `db:status` và chẩn đoán trước khi thử lại. DDL lỗi được kiểm tra rollback trên PostgreSQL thật. Migration đã áp dụng được giữ nguyên, sửa tiếp bằng migration mới.
- Với dữ liệu có giá trị, kiểm chứng backup và khả năng phục hồi trước thay đổi. Trước staging, cần tài khoản migration riêng, chính sách phân quyền cho từng tiến trình và diễn tập restore trên database tách biệt.

Migration `0003_authentication` thêm hai bảng kỹ thuật `auth_login_flows` và `auth_session_credentials` cùng chỉ mục tìm phiên theo `oidc_sid`. Áp dụng trước khi chạy API mới, kể cả khi tắt đăng nhập. Xem [vòng đời phiên](local-authentication.md).
