# Hạ tầng phát triển cục bộ

Cần Docker Engine đang chạy và Docker Compose hỗ trợ `up --wait`. Sao chép `.env.example` thành `.env` nếu chưa có. Điền năm mật khẩu local khác nhau bằng giá trị ngẫu nhiên tạo từ `openssl rand -hex 24`. Giữ `.env` ngoài Git và dành riêng các giá trị này cho máy phát triển.

Từ thư mục gốc của repo, xác minh cấu hình và khởi động

```sh
docker compose config --quiet
pnpm infra:up
pnpm infra:status
```

| Dịch vụ             | Địa chỉ từ máy phát triển           | Tài khoản                                                   |
| ------------------- | ----------------------------------- | ----------------------------------------------------------- |
| PostgreSQL ứng dụng | `127.0.0.1:5432`, database `elearn` | `elearn_app`, `LOCAL_APP_DB_PASSWORD`                       |
| RabbitMQ AMQP       | `127.0.0.1:5672`, vhost `/elearn`   | `elearn_app`, `LOCAL_RABBITMQ_PASSWORD`                     |
| RabbitMQ Management | `http://127.0.0.1:15672`            | Tài khoản RabbitMQ trên, quyền quản lý trong vhost được cấp |
| Keycloak            | `http://127.0.0.1:8080/admin/`      | `elearn_local_admin`, `LOCAL_KEYCLOAK_ADMIN_PASSWORD`       |

Keycloak dùng `postgres:5432/keycloak` qua mạng bridge riêng của Compose, với tài khoản `elearn_identity`. Hai role ứng dụng và Keycloak có quyền kết nối database riêng của mình. PostgreSQL, RabbitMQ và Keycloak chỉ publish cổng lên IPv4 loopback. Cổng readiness `9000` của Keycloak chỉ dùng trong container. Giá trị cổng host có thể đổi qua `.env`.

Image được khóa theo phiên bản PostgreSQL 17.12, RabbitMQ 4.4.2 và Keycloak 26.8.4. PostgreSQL và RabbitMQ ghi vào hai volume riêng. Keycloak lưu trạng thái identity trong PostgreSQL. Stack này chạy Keycloak ở chế độ phát triển và dùng dữ liệu thử.

## Kiểm tra và dừng

- `pnpm infra:status` hiển thị trạng thái và health của ba dịch vụ.
- `pnpm infra:logs` hiển thị 100 dòng log gần nhất mỗi dịch vụ. Lọc thông tin riêng tư trước khi chia sẻ log.
- `pnpm infra:down` dừng và gỡ container cùng mạng. Volume được giữ lại cho lần `pnpm infra:up` tiếp theo.

Khi thiếu biến bắt buộc, Compose dừng trước khi tạo container. Nếu cổng bận, chỉnh biến `LOCAL_*_PORT` tương ứng rồi chạy lại. Nếu lần khởi tạo đầu tiên thất bại, kiểm tra log trước khi thao tác với volume. Các mật khẩu bootstrap được áp dụng khi dữ liệu mới khởi tạo. Sửa `.env` sau đó cần đổi credential tương ứng trong dịch vụ. Giữ cấu hình và volume cũ trong khi xử lý lỗi để tránh mất dữ liệu.

Kiểm tra cấu hình từ thư mục gốc với `docker compose config --quiet` để tránh in giá trị biến đã nội suy. Phần schema nghiệp vụ và migration thuộc Task 3. Realm, client và người dùng nghiệp vụ thuộc Task 5.
