# Kiểm tra CI và xử lý lỗi Sprint 1

Khi một bước thất bại, người mở PR giữ chặn merge, ghi SHA, phiên bản công cụ và lỗi đã lọc. QA đối chiếu hành vi. Chuyển lỗi quyền hoặc nghi lộ dữ liệu theo [SECURITY.md](../../SECURITY.md). Chỉ chạy mã đã kiểm tra trên máy có Docker. Dùng runner dùng một lần cho PR bên ngoài.

[Workflow CI](../../.github/workflows/ci.yml) chạy trên PR và push vào main, chỉ đọc nội dung repo, không giữ thông tin xác thực checkout. Action được ghim theo SHA. Bộ cài [ci-tools.sh](../../scripts/ci-tools.sh) chỉ dành cho runner Linux x64, kiểm SHA-256 trước khi giải nén. Quy trình dùng dịch vụ thử cục bộ, không cần secrets GitHub, không đẩy image hay triển khai. Chưa có Terraform để chạy plan. Bài thử [k3d và KEDA](local-kubernetes.md) dùng cụm riêng và chạy độc lập.

## Dựng lại từ thư mục gốc

Dùng bản clone đủ lịch sử, không có tệp `.env`. Theo [hướng dẫn cài đặt](../../README.md), chuẩn bị Node 26.10.0, pnpm 12.25.1, Bash, Docker với Buildx và Compose từ 2.24.4, Chrome, FFmpeg có libx264 và ffprobe. Đặt actionlint 1.7.12, Gitleaks 8.30.1, Helm 4.3.3 và Trivy 0.77.0 đúng kiến trúc vào PATH. Cần mạng để tải dependency, image, chữ ký ClamAV và dữ liệu quét. Chạy tuần tự, dừng ở lỗi đầu.

```sh
set -e
actionlint .github/workflows/ci.yml
gitleaks git --redact --no-banner
pnpm install --frozen-lockfile
pnpm audit
pnpm check
pnpm coverage
pnpm cluster:check
pnpm db:test
pnpm api:test:db
pnpm events:test
pnpm web:test
pnpm video:test
pnpm ci:auth
pnpm container:build
pnpm ci:images
```

- `pnpm check` chạy Oxfmt, kiểm tra comment, Oxlint, biên module, kiểu, test gồm hợp đồng và workflow, build và Knip. Đọc các cảnh báo riêng. `pnpm cluster:check` lint và render chart mà không kết nối cluster.
- `pnpm ci:auth` cấp cổng và mật khẩu tạm, dựng PostgreSQL, Keycloak và [Mailpit](local-mailpit.md), migrate, tạo realm, kiểm tra SMTP, thử HTTP 200 và 401, đăng nhập, đăng xuất và [đăng ký có xác minh email](local-registration.md), sau đó thử [khôi phục khi mất backchannel và MFA](local-recovery.md) trong realm tạm. Linux dùng host network cho Keycloak với HTTP và management trên loopback. Docker Desktop dùng host.docker.internal cho backchannel. Script thu dọn project Compose trong finally. Chạy lại `pnpm build` trước khi dùng dist web cục bộ vì issuer thử nghiệm thay đổi mỗi lần.
- Docker Bake ghi đè sáu tag local `elearn/*:t9`. `pnpm ci:images` kiểm tra UID, GID, Nginx, clamd và chạy encoder không có mạng. Kiểm tra media không phân giải được pg và persistence chỉ kiểm tra dependency trực tiếp. Trivy dùng cùng DB cho sáu image và trả lỗi khi phát hiện HIGH hoặc CRITICAL hay quét thất bại.

## Xử lý lỗi

| Dấu hiệu                                 | Kiểm tra và phục hồi                                                                                                                                                                                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sai checksum hoặc Gitleaks báo phát hiện | Dừng, kiểm nguồn phát hành hoặc chuyển phát hiện cho bảo mật qua kênh riêng. Không đưa giá trị bí mật vào log hay PR.                                                                                                                                      |
| Lockfile hoặc audit lỗi                  | Đối chiếu Node và pnpm, phân biệt lỗi registry với cảnh báo dependency. Sửa nguyên nhân và chạy lại từ bản sạch.                                                                                                                                           |
| Auth timeout hoặc callback lỗi           | Xem trạng thái với `docker compose ls -a`, kiểm tra loopback, Chrome và mạng theo [runbook auth](local-authentication.md). Nếu ngắt đột ngột, xác minh đúng project elearn-auth có UUID của lần chạy trước khi dọn tài nguyên riêng. Giữ nguyên stack dev. |
| Video lỗi hoặc thiếu chữ ký              | Kiểm tra dung lượng Docker, chữ ký ClamAV, Chrome, libx264 và cổng theo [runbook video](local-video.md). Chờ cập nhật chữ ký thành công rồi chạy lại cả fixture.                                                                                           |
| Image hoặc Helm lỗi                      | Kiểm tra tag, kiến trúc, dung lượng, DB Trivy và [chart](local-kubernetes.md). Sửa image hoặc manifest, build và quét lại.                                                                                                                                 |

Nếu chưa khắc phục, giữ PR bị chặn. Gửi người phụ trách bước lỗi và log đã lọc. Chỉ xác nhận khi chạy lại trên đúng SHA và có kết quả cho tất cả bước bắt buộc.

## Phạm vi coverage

`pnpm coverage` chạy Node test với V8 sau build. Backend và packages đo JS biên dịch từ tệp TypeScript hiện có. Logic web đo TypeScript với fetch giả lập. Tệp chưa nạp được tính vào dòng. V8 có thể báo 100% nhánh khi chưa quan sát nhánh nào. Mẫu tên `*.test.mjs` bao gồm fixture PostgreSQL S2-01 nên cần Docker. Chưa gộp Vitest, TSX, trình duyệt hay các bộ `*.integration.mjs`. Mục tiêu [coverage](../rules/11-testing.md) áp dụng riêng cho từng nhóm code mới. Tỷ lệ tổng chỉ để theo dõi. Test thất bại vẫn chặn CI.

Xem [bàn giao Sprint 1](../sprint-1-handover.md) để đối chiếu kết quả cục bộ và phần còn chờ.
