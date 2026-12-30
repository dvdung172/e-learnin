# S2-01 · Đối chiếu API trước Sprint 2

**5 route đã có mã và test liên quan ở Sprint 1, 21 route chưa có controller.** Tại `698e332`, cả 26 dòng S2 của [sổ API](07-api-acceptance.csv) khớp [Phase 5, mục 18](05-database-api.md) về phương thức, đường dẫn, quyền, đầu vào, kết quả và ngoại lệ. Cả 26 vẫn là **Chưa chạy** trong sổ. Đây là rà soát tĩnh, chưa nghiệm thu Sprint 2.

## Phạm vi kế thừa

- [AuthController](../apps/api/src/identity/auth/auth.controller.ts) và [ProfileController](../apps/api/src/identity/profile.controller.ts) có khai báo OpenAPI cho 5 route. [Test HTTP](../apps/api/test/http.test.mjs) kiểm tra Origin, đường quay về, role tự gửi, thiếu phiên và guard MFA. [Test PostgreSQL](../apps/api/test/postgres.integration.mjs) kiểm tra tài khoản bị khóa. [Test Keycloak](../apps/api/test/keycloak.integration.mjs) dùng tài khoản mẫu đã xác minh, kiểm tra PKCE, callback, hồ sơ, CSRF, thu hồi và thử lại khi SSO lỗi.
- [Web](../apps/web/src/features/identity/session.ts) gọi API-02, 05 và 07. Trình duyệt đi qua API-04, Keycloak gọi API-06. [Test trình duyệt với Keycloak](../apps/web/test/keycloak.integration.mjs) kiểm tra đăng nhập, khôi phục hồ sơ và đăng xuất. [Test giao diện mô phỏng](../apps/web/test/workspace.spec.ts) chỉ chứng minh hành vi phía Web. Xem [bằng chứng Sprint 1](sprint-1-handover.md) và [giới hạn realm thử](runbooks/local-authentication.md).
- [Client Web](../apps/web/src/shared/api.ts) suy ra GET hoặc POST từ body, chỉ miễn bước đọc cookie CSRF cho login, gửi được If-Match và Idempotency-Key nhưng chỉ trả dữ liệu đã parse. S2-02/03 cần xử lý khởi tạo OIDC khi chưa có phiên và kiểm tra đích chuyển hướng. S2-05/08/09 cần bổ sung PATCH, PUT, DELETE, CSRF khi không có body và đọc ETag kể cả khi trả 204. Cần giữ thông tin lỗi theo trường, mã lỗi và số bài để Web xử lý xung đột.

## Ma trận triển khai và kiểm chứng

Đường dẫn có tiền tố chung `/api/v1`. “Có” chỉ phần kế thừa nêu trên. Mỗi dòng “Thiếu” cần API, OpenAPI, tích hợp Web và test tương ứng. Cột cuối nêu điểm phải chứng minh thêm bên cạnh toàn bộ tiêu chí trong sổ API.

| ID     | Tính năng | Phương thức và đường dẫn                 | S1    | Task  | Điều kiện kiểm chứng                                                                      |
| ------ | --------- | ---------------------------------------- | ----- | ----- | ----------------------------------------------------------------------------------------- |
| API-01 | F01       | `POST /auth/register`                    | Thiếu | S2-02 | Chặn BAD_RETURN. Gửi lại xác minh, dùng mã một lần, chỉ tạo một STUDENT sau xác minh.     |
| API-02 | F02       | `POST /auth/login`                       | Có    | S2-03 | Thử giới hạn 429, giao dịch hết hạn và quay về trang đã mất quyền.                        |
| API-03 | F03       | `POST /auth/forgot-password`             | Thiếu | S2-03 | Phản hồi không lộ email, thử 503 và mã cũ. Reset vô hiệu mật khẩu cũ và cả hai phiên.     |
| API-04 | F02       | `GET /auth/callback`                     | Có    | S2-03 | Thử state hết hạn, tài khoản khóa và hai callback đồng thời cùng danh tính.               |
| API-05 | F02       | `POST /auth/logout`                      | Có    | S2-03 | Kiểm tra xóa cookie, 204 khi phiên hết hạn và thu hồi bền vững lúc SSO lỗi.               |
| API-06 | F02       | `POST /auth/backchannel-logout`          | Có    | S2-03 | Thử sai issuer, audience, event, lặp jti, phạm vi sid và subject. Diễn tập mất sự kiện.   |
| API-07 | F05       | `GET /me`                                | Có    | S2-05 | Chỉ trả hồ sơ chính mình, quyền hiện hành và 401 khi hết phiên.                           |
| API-08 | F05       | `PATCH /me`                              | Thiếu | S2-05 | Chuẩn hóa tên, chặn tên trống 422 và sửa quyền. Đăng nhập lại vẫn giữ tên.                |
| API-09 | F10       | `GET /categories`                        | Thiếu | S2-07 | Chỉ hiện danh mục hoạt động, thử cursor sai 400.                                          |
| API-10 | F10       | `POST /admin/categories`                 | Thiếu | S2-07 | Chỉ admin tạo được. Hai lần tạo cùng slug chỉ một lần thành công, còn lại 409.            |
| API-11 | F10       | `PATCH /admin/categories/{id}`           | Thiếu | S2-07 | Bắt buộc lý do. Trả 409 khi ngừng danh mục đang dùng.                                     |
| API-12 | F06       | `POST /courses`                          | Thiếu | S2-08 | Chủ lấy từ phiên có quyền dạy. Cho phép thiếu mô tả, chặn danh mục sai 422.               |
| API-13 | F10       | `GET /courses`                           | Thiếu | S2-11 | Chỉ bản đã xuất bản, chưa gỡ. Kiểm tra phân trang và lọc sai 400.                         |
| API-14 | F10       | `GET /courses/{id}`                      | Thiếu | S2-11 | Chỉ trả đề cương công khai, 404 khi không khả dụng. Không lộ key, URL phát hoặc nháp.     |
| API-15 | F06       | `GET /instructor/courses`                | Thiếu | S2-08 | Chỉ khóa của mình, thử bộ lọc sai 400 và cursor của chủ khác.                             |
| API-16 | F06       | `GET /courses/{id}/versions/{versionId}` | Thiếu | S2-08 | Chủ có quyền dạy hoặc người duyệt được phân công đọc được ETag. Sai bản trả 404.          |
| API-17 | F06       | `POST /courses/{id}/draft`               | Thiếu | S2-08 | Chỉ sao từ nguồn được phép. Hai kết nối tạo nháp, một nhận 409.                           |
| API-18 | F06       | `PUT /courses/{id}`                      | Thiếu | S2-08 | Thay đủ metadata, cho phép categoryId null. Bản đóng băng 409, bản cũ 412.                |
| API-19 | F07       | `POST /courses/{id}/sections`            | Thiếu | S2-09 | Chèn ở đầu và cuối, ngoài khoảng 1 đến n+1 trả 422.                                       |
| API-20 | F07       | `PATCH /sections/{id}`                   | Thiếu | S2-09 | Đổi thứ tự nguyên tử trong cùng bản. Bản đóng băng trả 409.                               |
| API-21 | F07       | `DELETE /sections/{id}`                  | Thiếu | S2-09 | Còn bài trả 409 kèm số bài. Hủy không mất dữ liệu, xác nhận cần ETag hiện hành.           |
| API-22 | F08       | `POST /courses/{id}/lessons`             | Thiếu | S2-10 | Tạo ID bài ổn định. Chương sai bản trả 422.                                               |
| API-23 | F08       | `PATCH /lessons/{id}`                    | Thiếu | S2-10 | Chuyển chương cùng bản, gỡ video bằng null. Sai bài 422, nguồn thay đổi 409.              |
| API-24 | F08       | `DELETE /lessons/{id}`                   | Thiếu | S2-10 | Chỉ bỏ bài và liên kết tài liệu trong nháp. Giữ lịch sử, bản đóng băng trả 409.           |
| API-54 | F36       | `GET /admin/users`                       | Thiếu | S2-06 | Kiểm tra quyền quản trị, giới hạn trường riêng tư và bộ lọc sai 400.                      |
| API-55 | F36       | `PATCH /admin/users/{id}`                | Thiếu | S2-06 | Cần lý do, chặn tự cấp 403 và khóa admin cuối 409 khi tranh chấp. Thu hồi phiên khi khóa. |

## Trách nhiệm đề xuất và điều kiện nghiệm thu

- **API và Web** chịu trách nhiệm từng dòng theo Task. Áp dụng [API-001 đến API-011](rules/07-api-design.md), kiểm tra Origin, CSRF, lỗi problem+json, quyền, dữ liệu trước và sau yêu cầu bị từ chối. Danh sách dùng cursor theo bộ lọc và quyền, mặc định 20, tối đa 100.
- **S2-04 · API** phụ trách [F04](07-feature-acceptance.csv) xuyên suốt, không có route riêng. Kế thừa [guard](../apps/api/src/identity/session-guard.ts) và kiểm tra hiện có khi [giữ chỗ tải](../apps/api/src/video/reservation.ts) và [phát video](../apps/api/src/video/playback.ts). Thử tráo ID giữa hai chủ, sai bản, sai phân công, thu quyền dạy và khóa tài khoản. Quyền admin không tự cấp quyền dạy. Theo dõi lại nhánh lưu tiến độ khi có API học tập ở S5.
- **S2-08 đến S2-10 · API và DBA** thử nhiều kết nối PostgreSQL. API-12, 19, 22 cần Idempotency-Key, cùng khóa khác nội dung trả 409. Kiểm tra lại quyền trước khi phát lại kết quả đã hoàn tất và trước khi so ETag cũ. API-18 đến 24 dùng If-Match toàn bản, thiếu trả 428, cũ trả 412, thành công trả ETag mới.
- **S2-12 · QA cùng API, Web và DBA** chạy [B1 và B2](07-implementation-roadmap-testing.md) với Keycloak, SMTP thử, vai trò mẫu và khóa có cả bản công khai lẫn nháp. Đối chiếu phiên, audit, xung đột hai cửa sổ và dữ liệu công khai. **S2-13 · CI và QA** ghi build, môi trường, bằng chứng đã lọc và người xác nhận trước bàn giao. Tách kết quả chưa kiểm chứng theo [quy tắc kiểm thử](rules/11-testing.md).
