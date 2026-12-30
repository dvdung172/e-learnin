# API phát triển cục bộ

API dùng NestJS trên Fastify. TypeScript strict kiểm kiểu trước khi Oxc sinh JavaScript ES2023 và metadata của decorator. Oxc đưa các import từ `@oxc-project/runtime` vào đầu ra build, nên Knip loại riêng dependency này khỏi phép kiểm unused của API. Chuẩn bị `.env`, chạy [PostgreSQL local](local-infrastructure.md) và áp dụng [migration](local-database.md) trước khi kiểm tra readiness.

Từ thư mục gốc, chạy lần lượt

```sh
pnpm infra:up
pnpm db:migrate
pnpm build
pnpm --filter @elearn/api start
```

API lắng nghe tại `http://127.0.0.1:3000` theo mặc định. Các biến `API_DB_PORT` và `API_DB_PASSWORD` có thể thay cấu hình kết nối lấy từ `LOCAL_POSTGRES_PORT` và `LOCAL_APP_DB_PASSWORD`. Cấu hình thiếu hoặc không hợp lệ dừng tiến trình trước khi mở cổng. Giá trị cấu hình và thông tin kết nối được giữ ngoài log.

| Endpoint                            | Hành vi                                                                                                               |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GET /health/live`                  | Báo tiến trình HTTP còn hoạt động                                                                                     |
| `GET /health/ready`                 | Kiểm kết nối PostgreSQL và dữ liệu vai trò sau migration. Trả 503 khi chưa sẵn sàng hoặc đang dừng.                   |
| `POST /api/v1/auth/register`        | Bắt đầu [đăng ký qua Keycloak](local-registration.md), trả 200 kèm authorizationUrl.                                  |
| `POST /api/v1/auth/forgot-password` | Bắt đầu [khôi phục mật khẩu](local-recovery.md), trả 200 kèm authorizationUrl.                                        |
| `GET /api/v1/me`                    | Trả hồ sơ của chủ phiên hiện hành. Phiên thiếu, hết hạn, thu hồi hoặc thuộc tài khoản khóa trả `401 SESSION_EXPIRED`. |
| `GET /docs`                         | Swagger UI khi bật `API_DOCS_ENABLED`                                                                                 |
| `GET /docs/openapi.json`            | Tài liệu OpenAPI JSON khi bật Swagger                                                                                 |

`/me` đọc cookie `elearn_session`, nhận mã phiên 32 byte mã hóa base64url và tìm hash trong `app_sessions`. Xem [xác thực qua Keycloak](local-authentication.md) để cấp phiên và cookie. Test tích hợp cấp dữ liệu phiên tổng hợp trực tiếp trong PostgreSQL tạm.

## Kiểm tra và vận hành

- `pnpm test` chạy kiểm tra HTTP qua Fastify, gồm cấu hình, CORS, validation, OpenAPI, lỗi, rate limit và correlation ID. `pnpm api:test:db` dựng PostgreSQL tạm để thử readiness, quyền đọc hồ sơ và dừng tiến trình bằng SIGTERM.
- CORS chỉ trả header cho origin có trong `API_CORS_ORIGINS`. Đặt danh sách phân cách bằng dấu phẩy. Header `X-Correlation-Id` hợp lệ đi xuyên log và phản hồi. Khi thiếu hoặc sai định dạng, API sinh UUID mới.
- Rate limit mặc định là 120 yêu cầu mỗi phút theo IP trên một tiến trình. Health probe nằm ngoài giới hạn này. Khi đưa API sau ingress, cần xác định proxy được tin cậy và giới hạn theo môi trường thực.
- Gửi SIGTERM hoặc nhấn Ctrl+C để dừng. API chuyển sang chưa sẵn sàng, đóng HTTP và pool PostgreSQL, với thời hạn đóng tiến trình 12 giây.
