# S2-03 · Phiên đăng nhập và khôi phục mật khẩu

## Chuẩn bị local

Theo [hướng dẫn xác thực](local-authentication.md) và [Mailpit](local-mailpit.md). Khi bật xác thực, API cần thêm `AUTH_EVENT_CLIENT_SECRET` riêng, tối thiểu 24 ký tự. Không chuyển bí mật sang web. Không cấp tài khoản quản trị Keycloak cho API.

Với realm mới, `pnpm auth:realm` tạo luồng [elearn-browser](../../scripts/local-mfa.mjs) và client `elearn-events`. Với realm có sẵn, script kiểm tra cấu hình trước khi cấp quyền đọc. Script không tự đổi mật khẩu hoặc thay thế luồng đăng nhập cũ. Muốn kiểm chứng trên môi trường biệt lập mà vẫn giữ nguyên realm hiện có, dùng `pnpm ci:auth`.

Để nâng cấp realm local cũ, lưu cấu hình hiện tại và giữ một phiên quản trị master riêng. Thao tác trong realm elearn.

1. Bật Forgot password trong Realm settings → Login. Kiểm tra SMTP qua Mailpit. Trong Realm settings → Events, bật lưu user events, thêm UPDATE_PASSWORD và UPDATE_CREDENTIAL, giữ ít nhất một ngày. Giữ nguyên các loại sự kiện khác đang dùng.
2. Trong Authentication → Flows, tạo luồng Browser cơ bản `elearn-browser` có Username Password Form bắt buộc, tiếp theo là luồng con Conditional `elearn-otp`. Thêm lần lượt Condition – User Configured, Condition – Level of Authentication với Level 2 và Max Age 0, rồi OTP Form. Đặt ba bước này là Required. Gắn luồng mới làm Browser flow. Không gán cố định claim `acr`.
3. Chạy lại `pnpm auth:realm`. Client confidential `elearn-events` dùng service account, tắt các luồng tương tác, direct grant và Full Scope Allowed. Cấp scope mặc định `kc-admin-api`, gán `realm-management:view-events` cho cả service account và scope mapping của client. Đây là quyền đọc sự kiện toàn realm. Nếu client đã có, đối chiếu bí mật riêng trong môi trường local.
4. Kết thúc phiên cũ trước khi chuyển cấu hình nếu lịch sử đổi mật khẩu chưa được ghi. Với tài khoản quản trị thử nghiệm, yêu cầu Configure OTP rồi đăng nhập lại sau khi đăng ký thiết bị. Phân quyền ADMIN thuộc ứng dụng. Guard kiểm tra vai trò hiện tại và phiên có `acr=2`.

## Thử trên trình duyệt

Mở hai hồ sơ trình duyệt độc lập, đăng nhập cùng tài khoản vào `/profile`. Từ cửa sổ riêng thứ ba, mở `/forgot-password`, chọn tiếp tục rồi chọn Forgot Password trên Keycloak. Nhập email ở Keycloak. Mở thư trong Mailpit và đặt mật khẩu mới. Thử tải lại hồ sơ ở hai phiên ban đầu, dùng lại liên kết, đăng nhập bằng mật khẩu cũ rồi bằng mật khẩu mới. Không lưu URL thư, OTP, cookie hay token vào nhật ký.

API-03 dùng `POST /api/v1/auth/forgot-password` cùng origin, JSON `{"returnTo":"/profile"}`, trả 200 với `authorizationUrl`. Luồng đăng nhập và khôi phục yêu cầu `prompt=login`. Keycloak quản lý email, mật khẩu và liên kết một lần. Web giữ đường dẫn có trong danh sách trang, chỉ giữ tham số videoId dạng UUID trên trang trạng thái và kiểm tra lại quyền khi trở về. Đăng nhập lại ở trang tải lên không phục hồi tệp đang chọn.

## Thu hồi và xử lý lỗi

BFF kiểm tra sự kiện UPDATE_PASSWORD gần nhất theo subject khi cấp phiên và khi đọc phiên. Khi thời điểm tạo thông tin xác thực không muộn hơn sự kiện, BFF thu hồi phiên trong PostgreSQL. Tiến trình nền đối soát tối đa 20 người dùng mỗi lượt, cách nhau 15 giây nếu lượt trước đã xong. Đây không phải cam kết mọi phiên đều được xử lý trong 15 giây. Mỗi lần kiểm tra phiên hoạt động phát sinh truy vấn Keycloak, cần đo tải trước khi triển khai.

Nếu dịch vụ đọc sự kiện lỗi, API từ chối xác thực với `503 IDP_UNAVAILABLE`. Khi thấy `auth.password_sync_unavailable`, kiểm tra kết nối, secret, audience, quyền và cấu hình lưu sự kiện. Đối soát bù được thông báo backchannel bị mất khi sự kiện vẫn còn trong Keycloak. Nếu sự kiện chưa được lưu hoặc đã bị xóa, kết thúc các phiên bị ảnh hưởng ở cả hai hệ thống. Đồng bộ đồng hồ Keycloak và PostgreSQL. Claim thời gian OIDC có độ phân giải giây.

Phiên bản local dùng [Keycloak 26.8.4](https://www.keycloak.org/docs/26.8.4/server_admin/). Khi nâng cấp, kiểm tra lại [sự kiện đổi mật khẩu](https://github.com/keycloak/keycloak/blob/26.8.4/services/src/main/java/org/keycloak/authentication/requiredactions/UpdatePassword.java) vì BFF còn dựa vào UPDATE_PASSWORD. Thử nghiệm chỉ bao quát người dùng tự đặt lại mật khẩu.

Khi quay lui, tạm dừng đăng nhập và khôi phục, thu hồi phiên đang mở, khôi phục đồng bộ API, web và cấu hình realm cũ rồi kiểm tra đăng nhập và quyền. Chỉ gỡ quyền đọc khi không còn API phụ thuộc. S2-03 không thêm migration hoặc dependency.

## Theo dõi nghiệm thu local

Bản làm việc S2-03 trên `918d010`, ngày 30/12/2026. Môi trường macOS, Node 26.10.0, pnpm 12.25.1, Chrome, PostgreSQL 17, Keycloak 26.8.4 và Mailpit. Chờ chủ dự án review.

| Phạm vi                      | Bằng chứng                                                                                                                                                                    | Kết quả local                                                                                                                                                                                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F02 · API-02, API-04, API-05 | [Chrome](../../apps/web/test/keycloak.integration.mjs), [web mô phỏng API](../../apps/web/test/workspace.spec.ts) và [Keycloak](../../apps/api/test/keycloak.integration.mjs) | Đăng nhập, trở về hồ sơ, đăng xuất, thử lại khi SSO lỗi. Khi phiên hết hạn, giao diện ẩn dữ liệu cũ, giữ đường dẫn hợp lệ và từ chối truy cập nếu mất quyền.                                                                                              |
| F03 · API-03                 | [HTTP](../../apps/api/test/http.test.mjs), [giao diện](../../apps/web/test/recovery.spec.ts) và [Chrome với Mailpit](../../apps/web/test/recovery.integration.mjs)            | Kiểm tra OpenAPI, origin, chuyển hướng, giới hạn tần suất, lỗi 503, cùng thông báo cho email có và không có tài khoản. Từ chối liên kết hết hạn, đã dùng và mật khẩu cũ. Chấp nhận mật khẩu mới.                                                          |
| F03 · API-06                 | [CI](../../scripts/ci-auth.mjs), [kiểm thử callback và thu hồi](../../apps/api/test/recovery.mjs)                                                                             | Khi backchannel trỏ đến cổng không nhận kết nối trong realm tạm, hai ngữ cảnh Chrome riêng biệt cùng nhận 200 trước khi đổi mật khẩu và 401 sau khi đổi. Kiểm thử với IdP mô phỏng từ chối sự kiện sai subject, callback cũ và logout token không hợp lệ. |
| F03 · Tài khoản khóa         | [Chrome và Keycloak](../../apps/web/test/recovery.integration.mjs), [PostgreSQL](../../scripts/ci-auth-accounts.mjs)                                                          | Khóa tài khoản vừa đăng ký trước khi gửi thư đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới trả ACCOUNT_LOCKED, hồ sơ trả 401 và DB vẫn ghi LOCKED.                                                                                                        |
| F02 · ADMIN                  | [Bài thử OTP](../../apps/web/test/mfa.integration.mjs) và [kiểm tra PostgreSQL](../../scripts/ci-auth-accounts.mjs)                                                           | OTP sai không tạo phiên. OTP đúng tạo phiên MFA. Kiểm thử guard riêng từ chối thiếu vai trò, thiếu MFA hoặc vai trò đã bị gỡ.                                                                                                                             |

Lệnh kiểm tra gồm `pnpm check`, `pnpm api:test:db` (6/6), `pnpm web:test` (10/10), `pnpm video:test` (2/2), `pnpm ci:auth` (9/9), `pnpm audit` và `pnpm coverage`. Coverage dòng đạt 39,46% cho backend và packages, 31,03% cho logic web. Coverage V8 chỉ tính các bài Node, không gồm các bài tích hợp, Vitest, trình duyệt hay TSX. Xem [phạm vi đo](ci.md). Bài video dùng nguồn sự kiện mô phỏng, bài xác thực dùng Keycloak thật.

CI dùng hạn liên kết 15 giây, realm local mới dùng 300 giây. Chưa kiểm chứng trên Linux, dịch vụ gửi email bên ngoài hoặc hệ thống triển khai thật. Đây là kiểm tra local phục vụ review theo [Phase 7](../07-implementation-roadmap-testing.md).
