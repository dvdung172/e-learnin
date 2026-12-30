# SMTP thử nghiệm cho Keycloak · S2-01

Dành cho người phụ trách Identity trên máy phát triển riêng hoặc CI. Chỉ dùng địa chỉ giả thuộc `example.invalid`. UI và API Mailpit không yêu cầu đăng nhập. Không dùng dữ liệu thật, không bật relay, forwarding hay công khai cổng. Khi có dữ liệu nhạy cảm, dừng thử và làm theo [quy trình bảo mật](../../SECURITY.md).

## Kiểm tra tự động

Chạy `pnpm ci:auth` với Docker đang hoạt động và môi trường [CI](ci.md) sẵn sàng. Script tạo project Compose riêng, cổng và bí mật tạm, không dùng `.env` của developer. Keycloak gửi thư thử đến địa chỉ giả của quản trị viên tạm. Chỉ chấp nhận HTTP 204 từ `testSMTPConnection` và đúng một thư trong API Mailpit với người gửi và người nhận dự kiến. Xem dòng `Mailpit received the Keycloak SMTP test message.` và kết quả cuối của tiến trình.

Trên Docker Desktop, Keycloak gọi `mailpit:1025` trong mạng Compose. Trên Linux, riêng Keycloak của CI chạy bằng mạng host nên script mở thêm cổng SMTP tạm trên `127.0.0.1`. Script dọn container và volume của project tạm khi kết thúc. Sau phép thử SMTP, CI tiếp tục [đăng ký và xác minh email](local-registration.md) với địa chỉ giả khác.

## Dùng thủ công trên máy riêng

1. Chuẩn bị [Keycloak local](local-authentication.md) với realm thử riêng. Overlay tùy chọn giữ nguyên cấu hình mặc định của `pnpm infra:up`.
2. Chạy `docker compose -f compose.yaml -f compose.mailpit.yaml up -d --wait mailpit`. Mở <http://127.0.0.1:8025> hoặc cổng `LOCAL_MAILPIT_HTTP_PORT` đã chọn.
3. Trong realm `elearn` mới, chọn **Realm settings → Email**. Đặt From là `keycloak@example.invalid`, Host là `mailpit`, Port là `1025`. Để tắt SSL, StartTLS và Authentication trên mạng thử này. Không ghi đè cấu hình đã có.
4. Dùng **Test connection** với quản trị viên thử có email giả và đối chiếu hộp thư. Nếu không có tài khoản phù hợp, dùng phép thử tự động ở trên.
5. Hoàn nguyên thiết lập Email vừa thêm. Chạy `docker compose -f compose.yaml -f compose.mailpit.yaml stop mailpit`. Dừng container sẽ mất thư tạm.

Nếu không nhận được thư, kiểm tra trạng thái bằng `docker compose -f compose.yaml -f compose.mailpit.yaml ps`, cổng UI, email quản trị viên và hostname SMTP. Không dùng cổng UI làm SMTP. Nếu vẫn lỗi, dừng Mailpit và chuyển mã HTTP, thời điểm UTC cùng phiên bản image cho người phụ trách Identity qua kênh riêng. Giữ nguyên volume hiện có.

## Đánh giá phụ thuộc

Compose hiện có PostgreSQL, RabbitMQ và Keycloak, thiếu dịch vụ nhận thư và API đối chiếu. [Mailpit](https://github.com/axllent/mailpit) có giấy phép MIT, còn được bảo trì và có [bản vá bảo mật v1.35.1](https://github.com/axllent/mailpit/releases/tag/v1.35.1). [Image của tác giả](https://mailpit.axllent.org/docs/install/docker/) được ghim theo digest đa kiến trúc, hỗ trợ Linux amd64 và arm64. Chỉ thêm công cụ local/CI, không thêm package, dịch vụ trả phí hoặc workload production.

[Overlay](../../compose.mailpit.yaml) dùng healthcheck `/mailpit readyz` của image, chạy non-root với filesystem chỉ đọc, giới hạn CPU, RAM và vùng tạm. Mailpit tắt kiểm tra phiên bản tự động và giữ tối đa 50 thư theo cấu hình. Các tiến trình trên cùng máy có thể đọc thư qua loopback. Không mở nội dung hoặc liên kết không tin cậy.

## Kết quả kiểm tra ban đầu

Ngày 30/12/2026 UTC, bản làm việc trên `698e332`, Docker Desktop với Compose v5.1.3. Chạy `pnpm ci:auth` bằng image gốc v1.35.1 với Keycloak 26.8.4. Mailpit nhận đúng một thư thử, năm kiểm thử HTTP, API và trình duyệt đều đạt. Docker đã dọn container, network và volume tạm. Đã xác minh cấu hình ghép trên Linux bằng `docker compose config` với mạng host cho Keycloak, UI và SMTP của Mailpit chỉ bind loopback. Chưa chạy tích hợp trên máy Linux hoặc thử giao diện quản trị thủ công.

## Image dùng sau khi quét

Trivy 0.77.0 trên macOS ARM64 báo ba phát hiện HIGH cùng mã CVE-2026-124747 ở các gói BusyBox của image nguồn. [Dockerfile](../../infra/docker/Mailpit.Dockerfile) lấy duy nhất binary Mailpit từ nguồn đã ghim, chạy trên scratch và khai báo lại healthcheck. Compose build `elearn/mailpit:s2-01` khi khởi động. Không dùng image nguồn làm runtime.

Ngày 30/12/2026 UTC, lần quét lại nhận diện Go binary và trả 0 HIGH, 0 CRITICAL cho image tối giản ARM64. `pnpm ci:auth` với image này nhận đúng một thư từ Keycloak, đạt 5/5 test và thu dọn project tạm. Cần kiểm tra lại trên Linux amd64 khi có runner.
