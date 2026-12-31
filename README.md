# E-Learning

Sprint 1. Workspace hiện có `@elearn/quality` để kiểm tra comment theo cú pháp JS, TS và YAML. Hạ tầng local cung cấp PostgreSQL, RabbitMQ và Keycloak. API nền tảng dùng NestJS và Fastify.

## Cài đặt

Dùng Git, shell POSIX, Node.js 26.10.0 theo `.nvmrc` và pnpm 12.25.1. Cài [Gitleaks 8.30.1](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1) đúng hệ điều hành và kiến trúc, kiểm tra checksum trước khi đặt binary trong PATH hoặc tại `.tools/gitleaks`. Hook chặn commit nếu thiếu công cụ này.

Tại thư mục gốc của bản clone, chạy lần lượt

```sh
pnpm install --frozen-lockfile
git config --get core.hooksPath
pnpm check
pnpm dev
```

Sau khi cài, Husky đặt đường dẫn hook thành `.husky/_`. pnpm lưu cache tại `.pnpm-store/`. Kiểm tra mã nguồn có thể chạy trước khi cấu hình hạ tầng. Xem [.env.example](.env.example) để biết các biến mẫu.

`pnpm dev` theo dõi thay đổi TypeScript. Nhấn Ctrl+C để dừng.

## Hạ tầng local

Sau khi điền mật khẩu local vào `.env`, chạy `pnpm infra:up`. Lệnh chờ PostgreSQL, RabbitMQ và Keycloak sẵn sàng. Dùng `pnpm infra:status` để xem health, `pnpm infra:logs` để xem log và `pnpm infra:down` để dừng, giữ lại dữ liệu. Xem [runbook local](docs/runbooks/local-infrastructure.md) để cấu hình lần đầu và xử lý lỗi.

## Database local

Sau khi PostgreSQL healthy, chạy `pnpm db:migrate` rồi `pnpm db:status`. Dùng `pnpm db:seed` để thêm danh mục mẫu, `pnpm db:generate` để cập nhật kiểu Kysely và `pnpm db:test` để chạy test trên PostgreSQL tạm. Xem [quy trình migration và kiểm thử](docs/runbooks/local-database.md).

## API local

Khởi động hạ tầng và áp dụng migration, sau đó chạy `pnpm dev` hoặc `pnpm build` rồi `pnpm --filter @elearn/api start`. Swagger ở [cổng local 3000](http://127.0.0.1:3000/docs). Xem [runbook API](docs/runbooks/local-api.md) để biết cấu hình và cách kiểm tra trên PostgreSQL thật.

## Kiểm tra thay đổi

| Lệnh                | Phạm vi                                                                    |
| ------------------- | -------------------------------------------------------------------------- |
| `pnpm format:check` | Kiểm định dạng. Dùng `pnpm format` để ghi lại các tệp thuộc phạm vi Oxfmt. |
| `pnpm lint`         | Oxlint có phân tích kiểu, kiểm comment và biên phụ thuộc                   |
| `pnpm type-check`   | Kiểm kiểu strict, không xuất tệp                                           |
| `pnpm test`         | Test quy tắc bằng Node và test workspace bằng Vitest                       |
| `pnpm build`        | Kiểm kiểu và biên dịch TypeScript sang JavaScript bằng Oxc Transformer     |
| `pnpm check`        | Chạy các bước kiểm tra trên và Knip                                        |
| `pnpm audit`        | Tra cứu lỗ hổng dependency qua registry, chạy riêng                        |

Pre-commit quét secret bằng Gitleaks rồi chạy lint-staged. Commit-msg yêu cầu Conventional Commits có scope, ví dụ `chore(workspace): update tooling`. Pre-push chạy kiểm kiểu, biên phụ thuộc và test.

CODE-008 cấm comment trong code. `pnpm check:comments` dùng Oxc Parser cho JS, JSX, TS và TSX, và parser YAML cho YAML. Pre-commit kiểm tra theo cùng cú pháp trên tệp staged. Reviewer kiểm các định dạng còn lại, kể cả shell, SQL và code trong Markdown.

Đọc [quy tắc dự án](docs/rules/README.md), [hướng dẫn đóng góp](CONTRIBUTING.md), [quyết định về workspace](docs/adr/0001-pnpm-turborepo.md) và [lộ trình](docs/07-implementation-roadmap-testing.md).

Để bật đăng nhập BFF qua Keycloak, làm theo [hướng dẫn xác thực local](docs/runbooks/local-authentication.md). Xem [khôi phục mật khẩu và MFA](docs/runbooks/local-recovery.md). Cấu hình mẫu giữ `AUTH_ENABLED=false` cho đến khi cấp bí mật và khởi tạo realm.

## Web

`@elearn/web` dùng React, Vite, Tailwind CSS và cấu hình shadcn/ui. Sau khi chuẩn bị [Keycloak local](docs/runbooks/local-authentication.md), chạy `pnpm dev` và mở [web local](http://127.0.0.1:5173). Xem [hướng dẫn web](docs/runbooks/local-web.md) để kiểm tra đăng nhập, vai trò và các màn hình video.

## RabbitMQ và outbox

Sau khi cấu hình [hạ tầng local](docs/runbooks/local-infrastructure.md), chạy `pnpm infra:up`, `pnpm db:migrate`, `pnpm events:setup` rồi `pnpm events:relay`. Để kiểm chứng bàn giao lệnh trên RabbitMQ và PostgreSQL tạm, dùng `pnpm events:test`. Xem [runbook sự kiện](docs/runbooks/local-events.md) về phạm vi, giới hạn thử lại và cách xử lý lỗi.

## Video riêng tư

Chạy `pnpm video:test` để thử tải MP4, xử lý qua RabbitMQ và phát HLS trong Chrome. Xem [điều kiện và giới hạn PoC](docs/runbooks/local-video.md) trước khi chạy.

## Kubernetes local

Dùng `pnpm container:build` để tạo image và `pnpm cluster:check` để kiểm tra Helm. Chuẩn bị cụm k3d riêng theo [runbook Task 9](docs/runbooks/local-kubernetes.md) trước khi chạy `pnpm cluster:test`.

## CI và bàn giao Sprint 1

Xem [các bước kiểm tra và xử lý lỗi CI](docs/runbooks/ci.md) và [bàn giao Sprint 1](docs/sprint-1-handover.md) để đối chiếu kết quả local với các bước còn chờ trên PR.

## Sprint 2

Xem [chuẩn bị dữ liệu và ma trận API](docs/sprint-2-readiness.md) cùng [hướng dẫn Mailpit](docs/runbooks/local-mailpit.md). Chạy `pnpm db:test` để thử fixture trên PostgreSQL tạm và `pnpm ci:auth` để kiểm tra đường gửi SMTP từ Keycloak.

Xem [đăng ký và xác minh email](docs/runbooks/local-registration.md) để chạy thử với Keycloak và Mailpit.
