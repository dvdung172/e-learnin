# S2-02 · Đăng ký và xác minh email

Phạm vi [F01](../07-feature-acceptance.csv) và [API-01](../07-api-acceptance.csv) của [Phase 5](../05-database-api.md). Chủ trì Identity và Web. Dùng máy thử riêng, địa chỉ giả thuộc `example.invalid` và mật khẩu mới chỉ dùng cho lần thử. Mailpit không có xác thực, tránh chia sẻ máy hoặc chụp lại liên kết xác minh. Khi có dữ liệu nhạy cảm, áp dụng [SECURITY.md](../../SECURITY.md).

## Kiểm tra tự động

Chuẩn bị [môi trường CI](ci.md), Docker và Chrome. Tại gốc repo, chạy tuần tự, tránh build web đồng thời vì Vite nhúng issuer vào bundle.

```sh
pnpm check
pnpm api:test:db
pnpm web:test
pnpm ci:auth
```

- Bộ API dùng PostgreSQL tạm và nhà cung cấp OIDC mô phỏng để ép các tình huống sai ngữ cảnh, giao dịch hết hạn, thiếu xác minh và callback đồng thời. Test trình duyệt với API mô phỏng kiểm tra điều hướng, lỗi, kích thước màn hình nhỏ và bàn phím.
- [CI auth](../../scripts/ci-auth.mjs) dùng Keycloak thật và Mailpit trên các cổng tạm. Realm thử rút ngắn thời gian hiệu lực liên kết để kiểm tra hết hạn. [Bài thử Chrome](../../apps/web/test/registration.integration.mjs) đọc đúng thư gửi tới địa chỉ ngẫu nhiên và chỉ mở liên kết đúng issuer. Sau cùng, đối chiếu subject đã xác minh trên Keycloak với [người dùng và quyền ở PostgreSQL](../../tests/registration-db.test.mjs). Script thu dọn project riêng. Chạy lại `pnpm build` trước khi dùng bản dist với cấu hình dev.

## Kiểm tra thủ công

1. Dùng [Keycloak local](local-authentication.md) và [Mailpit](local-mailpit.md). Dựng stack dev riêng, chạy migration và bật xác thực theo hướng dẫn. Khởi động Mailpit bằng `docker compose -f compose.yaml -f compose.mailpit.yaml up -d --wait mailpit`.
2. Với realm mới, `pnpm auth:realm` dùng [cấu hình local](../../infra/keycloak/elearn-realm.json). Với realm đã tồn tại, script giữ cấu hình hiện hành. Trên realm thử dành riêng, đối chiếu User registration, Email as username, Login with email và Verify email đều bật, Duplicate emails tắt. Kiểm tra SMTP trỏ tới `mailpit:1025`, địa chỉ gửi `keycloak@example.invalid`. Giữ lại cấu hình ban đầu để phục hồi. Không dùng realm dùng chung.
3. Chạy [web và API](local-web.md). Mở trang đăng nhập bằng hostname `127.0.0.1`. Chọn **Đăng ký** rồi **Tiếp tục đăng ký**. Nhập họ tên và email trên trang Keycloak. Với Verify email, [Keycloak 26.8.4](https://www.keycloak.org/docs/26.8.4/server_admin/) mặc định yêu cầu xác minh trước khi đặt mật khẩu.
4. Giữ tab yêu cầu xác minh. Mở hộp thư thử ở cổng UI Mailpit, mặc định 8025. Nếu chưa nhận được thư hoặc liên kết đã hết hạn, dùng chức năng gửi lại trên trang xác minh sau [khoảng chờ mặc định 30 giây](https://github.com/keycloak/keycloak/blob/26.8.4/services/src/main/java/org/keycloak/authentication/requiredactions/util/EmailCooldownManager.java). Mở thư mới nhất trong cùng trình duyệt đã bắt đầu đăng ký. Đặt mật khẩu và nhập lại. Kiểm tra trang hoàn tất, email và vai trò học viên. Đăng ký lại cùng địa chỉ phải không tạo thêm tài khoản.

## Hợp đồng và xử lý lỗi

Web gọi `POST /api/v1/auth/register` với Origin tin cậy và JSON `{"returnTo":"/register/complete"}`. Trường returnTo có thể bỏ qua. API chỉ nhận đường dẫn nội bộ, không nhận mật khẩu, email hoặc vai trò. HTTP 200 trả `authorizationUrl` dùng [prompt=create của Keycloak 26.8.4](https://www.keycloak.org/docs/26.8.4/server_admin/). Web đối chiếu issuer và đường dẫn trước khi chuyển trang. BFF dùng cùng giao dịch state, nonce, PKCE S256 và cookie HttpOnly như khi đăng nhập. Chỉ tạo tài khoản ứng dụng khi callback hợp lệ có email đã xác minh. Khóa danh tính là issuer và subject. Người mới chỉ nhận STUDENT.

| Dấu hiệu                                                 | Hành động                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Không có form đăng ký hoặc không nhận thư                | Kiểm tra đúng realm, thiết lập đăng ký, trạng thái Mailpit và mạng Compose. Chạy lại bài thử tự động để phân biệt lỗi cấu hình dev.                                                                                                                                                                |
| HTTP 400 BAD_RETURN hoặc 403                             | Kiểm tra đường dẫn nội bộ và Origin. Không mở rộng danh sách origin để bỏ qua lỗi.                                                                                                                                                                                                                 |
| HTTP 400 INVALID_STATE                                   | Giao dịch BFF chỉ dùng một lần, có hạn 5 phút từ lúc bắt đầu. Gửi lại thư không gia hạn giao dịch. Nếu đã xác minh, quay lại đăng nhập bằng email. Nếu chưa đặt mật khẩu, giữ trang xác minh để gửi lại hoặc liên hệ người phụ trách Identity khi mất trang. Luồng khôi phục mật khẩu thuộc S2-03. |
| HTTP 429 hoặc 503                                        | Chờ hết giới hạn, kiểm tra Keycloak và issuer rồi thử lại.                                                                                                                                                                                                                                         |
| Có phiên trước xác minh, tài khoản trùng hoặc thừa quyền | Dừng nghiệm thu. Chuyển mã tương quan, thời điểm UTC, mã lỗi và phiên bản đã lọc cho Identity và QA. Không gửi cookie hay URL chứa mã.                                                                                                                                                             |

Để phục hồi môi trường thử thủ công, dừng web và API, khôi phục thiết lập realm đã thay đổi và dừng riêng Mailpit. Không xóa tài khoản hoặc volume có sẵn. Không có migration trong S2-02.

## Theo dõi nghiệm thu local

Ngày 30/12/2026 UTC, bản làm việc S2-02 trên `5db6eac`. macOS ARM64, Node 26.10.0, pnpm 12.25.1, PostgreSQL 17, Chrome, Keycloak 26.8.4 và Mailpit 1.35.1. Chờ chủ dự án review. Giữ kết quả này riêng với bản nghiệm thu phát hành theo [Phase 7](../07-implementation-roadmap-testing.md).

| Mã và phạm vi           | Kết quả | Bằng chứng                                                                                                                                                                                                                                                 |
| ----------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API-01 · HTTP           | Đạt     | [Test HTTP](../../apps/api/test/http.test.mjs) kiểm tra OpenAPI, từ chối Origin sai, đường dẫn quay về bên ngoài, mật khẩu và role gửi lên BFF.                                                                                                            |
| API-01 · Quyền và phiên | Đạt     | [Test OIDC mô phỏng với DB thật](../../apps/api/test/registration.mjs) kiểm tra PKCE, giao dịch hết hạn, sai cookie, từ chối email chưa xác minh và phát lại callback. Hai callback hợp lệ cùng subject chỉ tạo một STUDENT.                               |
| F01 · Web               | Đạt     | [Kiểm thử Playwright](../../apps/web/test/workspace.spec.ts) trên API mô phỏng gồm điều hướng bằng bàn phím, màn hình 360 px, xử lý lỗi 503 và chặn đích chuyển hướng lạ.                                                                                  |
| F01 · Đăng ký thật      | Đạt     | `pnpm ci:auth` đạt 7/7 test. Kiểm tra email sai định dạng, liên kết hết hạn, gửi lại sau khoảng chờ, xác nhận mật khẩu sai, đăng ký thành công, phát lại liên kết và đăng ký trùng. Một subject đã xác minh tương ứng một tài khoản ACTIVE chỉ có STUDENT. |

Realm CI dùng hạn liên kết 15 giây để thử nhánh hết hạn. Realm local mới dùng 300 giây. Hộp thư thử không chứng minh khả năng phân phối email ngoài hệ thống. Chưa chạy trên runner Linux hoặc môi trường triển khai thật.
