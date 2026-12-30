# Đăng nhập qua Keycloak cục bộ

## Khởi tạo

Dùng môi trường phát triển riêng với [hạ tầng local](local-infrastructure.md). Trong `.env`, giữ `NODE_ENV=development`, bật `AUTH_ENABLED=true` và `AUTH_LOCAL_HTTP=true`. Cấu hình mẫu tắt xác thực để API vẫn khởi động được khi chưa cấp bí mật. Chạy `openssl rand -hex 32` bốn lần, dùng từng giá trị riêng cho `AUTH_CLIENT_SECRET`, `AUTH_EVENT_CLIENT_SECRET`, `AUTH_SEALING_KEY` và `LOCAL_AUTH_TEST_PASSWORD`. Không đưa chúng vào Git hoặc log.

Giữ cùng hostname `127.0.0.1` cho web (5173), API (3000) và Keycloak (8080). Nếu đổi cổng, sửa cả issuer, callback, backchannel, web origin và danh sách CORS tương ứng. Docker Desktop cần truy cập được API qua `host.docker.internal` để gửi backchannel. Dừng API trước khi chạy bài test vì bài test mở cổng này.

```sh
pnpm infra:up
pnpm db:migrate
pnpm auth:realm
pnpm auth:test
pnpm --filter @elearn/api start
```

Script tạo realm `elearn` và client bí mật `elearn-bff` tại Keycloak local. Nếu có mật khẩu kiểm thử, script tạo tài khoản thử đăng nhập bằng `local-student@example.invalid` đã xác minh. Xem [cấu hình đọc sự kiện, nâng cấp realm cũ và kiểm thử MFA](local-recovery.md) trước khi chạy lại trên realm đã có. Khi thay đổi URL hoặc bí mật, đối chiếu cấu hình trong Keycloak trước khi chạy lại. Bài test đăng nhập tài khoản mẫu, tạo dữ liệu phiên trong PostgreSQL và dùng quyền quản trị local để kết thúc phiên thử nghiệm. Không chạy trên dữ liệu dùng chung.

Để thử đăng ký tài khoản mới, xem [cấu hình xác minh email với Mailpit](local-registration.md).

## Hợp đồng trình duyệt

1. Gọi `POST /api/v1/auth/login` từ `AUTH_WEB_ORIGIN` với JSON `{"returnTo":"/profile"}` và `credentials: "include"`. Chuyển trình duyệt đến `authorizationUrl`. Cookie `elearn_login` gắn giao dịch với trình duyệt trong 5 phút.
2. Keycloak gọi `GET /api/v1/auth/callback`. BFF dùng `openid-client` cho discovery, Authorization Code, PKCE S256, state, nonce và kiểm tra chữ ký. Mỗi giao dịch chỉ dùng một lần. BFF yêu cầu email đã xác minh, đồng bộ theo issuer và subject, cấp STUDENT khi tạo người dùng. Phản hồi 303 đưa trình duyệt về đường dẫn nội bộ.
3. Gọi `GET /api/v1/me` kèm cookie HttpOnly `elearn_session`. PostgreSQL lưu hash mã phiên. Thời hạn mặc định 900 giây, giới hạn bởi thời hạn refresh token. Quyền lấy từ DB. Guard yêu cầu đủ các vai trò được khai báo. ADMIN cần thêm claim `acr=2` đã xác minh.
4. Gọi `POST /api/v1/auth/logout` kèm cookie và header `X-CSRF-Token` lấy từ cookie `elearn_csrf`. BFF thu hồi phiên và trả 204. Keycloak cũng có thể gọi `POST /api/v1/auth/backchannel-logout` với form `logout_token`. BFF dùng `jose` để xác minh chữ ký và lưu mã sự kiện vào inbox để xử lý gửi lặp.

## Vận hành và phục hồi

BFF dùng `jose` để mã hóa refresh token bằng JWE trong PostgreSQL. Giữ cùng khóa trên các instance. Khi SSO lỗi, kiểm tra log `auth.sso_logout_pending` và outbox topic `identity.sso-logout.v1`. Sau tối đa 6 lần gửi, kiểm tra kết nối, bí mật client và khóa mã hóa. Khi thông tin xác thực đã hết hạn hoặc hết lượt thử, kiểm tra và kết thúc phiên còn hoạt động trong Keycloak. Không coi phản hồi 204 là bằng chứng SSO đã đóng.

Khi cần quay lại bản API cũ, dừng đăng nhập, xử lý các phiên đang mở và tác vụ tồn trước khi đổi bản. Giữ migration bổ sung. Tắt `AUTH_ENABLED` cũng dừng xử lý thử lại và không tự thu hồi phiên cũ.

Ngoài local, dùng HTTPS, tắt ngoại lệ HTTP và phục vụ web cùng hostname với BFF để đọc cookie CSRF. Cần cấu hình và xác minh luồng MFA của Keycloak chỉ phát `acr=2` sau bước xác thực bổ sung trước khi mở quyền quản trị. Realm mẫu chỉ phục vụ phát triển.

## Theo dõi kiểm thử Task 5

Bản làm việc trên commit `442a6bc`, PostgreSQL 17.12 và Keycloak 26.8.4 trong Docker local riêng. Các kết quả dưới đây phục vụ review nền tảng Sprint 1. Nghiệm thu F02 trên giao diện và phê duyệt phát hành vẫn chờ.

| Phạm vi          | Bằng chứng                                                                                                     | Kết quả                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| API-02 và API-04 | [Kiểm thử HTTP](../../apps/api/test/http.test.mjs) và [Keycloak](../../apps/api/test/keycloak.integration.mjs) | Đạt đăng nhập S256, chuyển hướng nội bộ, từ chối origin sai, role tự khai, thiếu cookie và callback lặp        |
| API-05           | [Keycloak](../../apps/api/test/keycloak.integration.mjs)                                                       | Đạt CSRF, đăng xuất, thu hồi ngay khi giả lập lỗi SSO và gửi lại thành công                                    |
| API-06           | [Keycloak](../../apps/api/test/keycloak.integration.mjs)                                                       | Đạt thông báo có chữ ký, nhận lại cùng thông báo và từ chối token sai                                          |
| Phiên và quyền   | [PostgreSQL](../../apps/api/test/postgres.integration.mjs) và [guard](../../apps/api/test/http.test.mjs)       | Đạt chặn tài khoản khóa, phiên hết hạn, thiếu quyền và thiếu MFA ở guard. Chưa thử tài khoản quản trị MFA thật |
