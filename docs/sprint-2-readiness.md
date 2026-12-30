# S2-01 · Chuẩn bị môi trường và dữ liệu

Mốc rà soát là `698e332`. [Roadmap](07-implementation-roadmap-testing.md) giao Sprint 2 các tính năng F01–08, F10, F36. Xem [đối chiếu 26 API](sprint-2-api-readiness.md) và [SMTP thử nghiệm](runbooks/local-mailpit.md). Giữ nguyên hợp đồng, schema, migration và dữ liệu dev. Các mục chưa kiểm chứng ở [bàn giao Sprint 1](sprint-1-handover.md) vẫn giữ trạng thái cũ.

## Chạy lại trên máy riêng

Dùng Node, pnpm và Docker theo [hướng dẫn CI](runbooks/ci.md), Chrome cho bài thử đăng nhập. Chạy tuần tự từ gốc repo sau khi cài bằng lockfile. Không cần khởi động stack dev.

```sh
pnpm db:test
pnpm api:test:db
pnpm ci:auth
pnpm check
```

- `db:test` tạo PostgreSQL 17 tạm trên cổng loopback do Docker cấp. Mỗi bộ test có container riêng. Test dùng quyền quản trị để chạy migration, sau đó dùng `elearn_app` để tạo dữ liệu và kiểm tra nghiệp vụ. Container được dừng sau test.
- [Fixture S2](../packages/persistence/test/sprint2-fixture.mjs) có hai admin, hai giảng viên, hai học viên hoạt động, một học viên bị khóa, ba danh mục, hai nháp khác chủ và một bản công khai có chương và bài. Dữ liệu chỉ dùng trong PostgreSQL thử. Đây là danh tính giả, chưa cấp tài khoản đăng nhập tương ứng trên Keycloak. Mẫu catalog chưa có video hay lịch sử duyệt.
- Gọi lại fixture trên cùng dữ liệu giữ nguyên UUID. Nếu ID admin thuộc subject khác, giao dịch bị từ chối và dữ liệu có sẵn được giữ nguyên. Khi cần trạng thái ban đầu, chạy lại bộ test để tạo DB mới. Lệnh `pnpm db:seed` của dev vẫn giữ hành vi cũ.
- `ci:auth` dùng project Compose riêng với PostgreSQL, Keycloak và Mailpit. Kiểm tra SMTP dùng tài khoản giả trên realm tạm, độc lập với fixture DB. Script thu dọn trong finally. Nếu tiến trình bị ngắt, đối chiếu tên project và container với log đã lọc trước khi xử lý theo [runbook CI](runbooks/ci.md). Không reset volume dev.

## Kết quả rà soát PostgreSQL

Đối chiếu [Phase 5](05-database-api.md) với [ba migration](../packages/persistence/migrations/), [test nền tảng](../packages/persistence/test/database.integration.mjs) và [test S2](../packages/persistence/test/sprint2-readiness.mjs). Migration đầu giữ 29 bảng của Phase 5. Migration thứ hai phân quyền. Migration thứ ba thêm hai bảng giao dịch OIDC và thông tin phiên. Chưa cần thêm migration cho S2-01.

| Phạm vi          | Bảo đảm hiện có                                                                                                                                                                        | Phần cần kiểm chứng ở task sau                                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Danh tính        | UNIQUE theo issuer và subject. Email có index tìm kiếm. Khóa ghép của user_roles ngăn gán trùng. Phiên có index theo người dùng, sid và hạn.                                           | S2-02/03 · Identity kiểm tra email đã xác minh, chống trùng tại Keycloak, reset hai phiên và đối chiếu khi mất sự kiện. Email không phải khóa nối danh tính. |
| Quyền quản trị   | users giới hạn trạng thái. app có thể thêm audit nhưng không thể sửa hoặc xóa. Khi thao tác bị từ chối, rollback cả thay đổi trạng thái và audit trong cùng transaction.               | S2-04/06 · API kiểm tra quyền hiện tại, MFA, lý do, khóa admin cuối khi ghi đồng thời và thu hồi phiên. DB chưa tự thực thi các quy tắc này.                 |
| Danh mục và khóa | FK tới chủ và danh mục. Index owner_courses, catalog và published_feed phục vụ truy vấn. Hai index duy nhất có điều kiện giới hạn một bản làm việc và một bản công khai trên mỗi khóa. | S2-07/11 · Nội dung thử ngừng danh mục đồng thời với tạo khóa, lọc bản công khai, khóa bị gỡ và kiểm tra kế hoạch truy vấn trên dữ liệu đại diện.            |
| Phiên bản        | UNIQUE theo khóa và revision. Hai kết nối đọc cùng lock_version, UPDATE có điều kiện chỉ ghi một lần. api_requests có khóa ghép theo người gọi, thao tác và mã yêu cầu.                | S2-08/10 · API khóa theo thứ tự đã duyệt, tăng phiên bản toàn bản nháp, kiểm tra quyền và idempotency, trả 428 hoặc 412 ở tầng HTTP.                         |
| Chương và bài    | Vị trí dương, duy nhất theo cha, có thể hoãn kiểm tra trong transaction. FK ghép giữ đúng khóa, phiên bản, chương, bài và nguồn. Gắn bài của khóa khác bị PostgreSQL từ chối.          | S2-09/10 · Nội dung thử đổi thứ tự, giữ lesson ID khi di chuyển, yêu cầu xác nhận xóa và từ chối liên kết video trái quyền.                                  |

Kiểm tra trạng thái sẵn sàng của 12 index trên DB thật. Dữ liệu nhỏ phục vụ kiểm tra tính đúng đắn. Chưa có số đo hiệu năng trên tải pilot. B1 và B2 do QA nghiệm thu tại S2-12, giữ nguyên [sổ tính năng](07-feature-acceptance.csv) và [sổ API](07-api-acceptance.csv) cho đến khi chạy từng ca.

## Bằng chứng local

Ngày 30/12/2026 UTC, bản làm việc trên `698e332`, macOS ARM64, Node 26.10.0 và pnpm 12.25.1. PostgreSQL đạt 16/16 test, gồm 8 test nền tảng và 8 test của bộ S2. Hồi quy API với PostgreSQL đạt 3/3. Keycloak gửi được thư thử vào Mailpit và 5/5 test HTTP, Keycloak, Chrome đạt. Chưa thử email đăng ký, khôi phục mật khẩu hay đăng nhập bằng bảy danh tính giả của fixture.
