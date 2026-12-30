# Ma trận kiểm soát và kế hoạch Sprint 1

[Chỉ mục quy tắc](README.md) · [Definition of Done](18-definition-of-done.md)

**Task 0** ban hành quy tắc và biểu mẫu. **Task 1** bổ sung [kiểm tra local và Git hooks](../../README.md). CODE-008 đã tự động kiểm JS, JSX, TS, TSX và YAML. Các định dạng khác vẫn cần review. Workflow và branch protection chưa triển khai. Bảng bên dưới ghi kế hoạch theo từng Task. Dải ID gồm cả hai đầu. Kiểm tra tự động chỉ bao phủ phần đo được. Người review chịu trách nhiệm phần còn lại.

## Ma trận kiểm tra

| Dải ID | Công cụ hoặc phép thử dự kiến | Bằng chứng review và người phụ trách | Bắt đầu |
|---|---|---|---|
| PRJ-001–010 | Đối chiếu Task, mã yêu cầu và diff | Chủ dự án xác nhận scope, tech lead kiểm ADR và cách kiểm chứng | T0 |
| ARCH-001–012 | dependency-cruiser, Oxlint restricted imports, exports, kiểm build từng runtime | Tech lead kiểm đường phụ thuộc, vòng, code xuyên app, quyền DB và logic trùng | T1 |
| CODE-001–007 | Oxlint, Oxfmt, Knip và cảnh báo complexity | Reviewer kiểm tên, hằng, lỗi bị bỏ qua, trách nhiệm hàm và code chết | T1 |
| CODE-008 | Oxc Parser đọc token comment cho TS, JS, JSX, TSX. Parser YAML kiểm YAML. Kiểm tra theo cú pháp từng loại file và review diff | Reviewer kiểm cả tệp mới, cấu hình và snippet. Comment do đội viết chặn duyệt | T0, tự động từ T1 |
| CODE-009–012 | Liên kết Task, kiểm diff và cảnh báo code thừa | Reviewer kiểm tên, lý do bổ sung thư viện và giới hạn refactor | T0 |
| TS-001–012 | tsc, cấu hình strict, Oxlint có phân tích kiểu, kiểm tra schema tại trust boundary | Backend và web kiểm type assertion, public type và tính đầy đủ của validation | T1 |
| BE-001–014 | Unit, integration, test DTO, lỗi, timeout, shutdown, health và config | Backend kiểm controller, DI, transaction và DTO theo quyền | T4 |
| FE-001–015 | Oxlint React Hooks, kiểm tra component và Playwright | Web kiểm focus, responsive, cleanup, phiên và UI cho các trạng thái khác nhau | T6 |
| DB-001–020 | Migration DB trống, SQL checks, integration nhiều kết nối, kế hoạch truy vấn | DBA kiểm constraint, quyền, rollback, index và an toàn dữ liệu | T3 |
| API-001–011 | So OpenAPI, contract test, test quyền, ETag và gửi lặp | Backend và QA đối chiếu ma trận Phase 7 cho endpoint đã làm | T4 |
| EVT-001–017 | Test schema, RabbitMQ, confirm, return, giao trùng và lỗi trước/sau ACK | Backend kiểm outbox, idempotency, tương thích và phân tầng DLQ | T7 |
| VIDEO-001–024 | Fixture FFmpeg, ffprobe, inventory và E2E R2, cache, lease và KEDA | Media kiểm A1–A8 theo phạm vi, bằng chứng VPS để riêng với local | T8 |
| SEC-001–011 | Gitleaks, dependency audit, Trivy, test từ chối quyền và kiểm tra bí mật | Phụ trách bảo mật duyệt quyền, dữ liệu thử và khắc phục | T1, T5, T10 |
| TEST-001–014 | Vitest, coverage, Testcontainers, Playwright và fixture lỗi | QA kiểm khả năng tái lập, tiêu chí hành vi, phạm vi mock và ca chưa chạy | T1, T10 |
| GIT-001–008 | Husky, lint-staged, commitlint và kiểm tra PR khi có remote | Maintainer kiểm diff, người review và phê duyệt thao tác Git | T0, T1, T10 |
| INFRA-001–018 | Compose config, build image, Trivy, Helm render và kiểm tra manifest | SRE kiểm quyền, backup, giới hạn, rollback, môi trường và chi phí | T2, T9, T10 |
| OBS-001–008 | Test redaction, log cấu trúc, trace và metric cardinality | SRE kiểm mã tương quan, cảnh báo ngoài cụm và hành vi khi mất telemetry | T4, T7 |
| DEP-001–014 | pnpm frozen lockfile, kiểm dependency graph, Knip và audit | Maintainer kiểm license, nguồn, major version và tác động runtime | T1 |
| DOC-001–009 | Kiểm đường dẫn, contract diff, tài liệu cấu hình và ADR | Chủ module đối chiếu tài liệu với thay đổi thật | T0 |
| AI-001–018 | Đối chiếu Task, phạm vi file, Git status, diff, lịch sử phê duyệt và kết quả lệnh | Agent báo cáo, chủ dự án kiểm các hành động cần xác nhận | T0 |
| DOD-001–006 | Tổng hợp kiểm tra thực tế vào mẫu PR hoặc báo cáo Task | Người bàn giao ghi giới hạn, reviewer quyết định đạt hay chặn | T0 |

## Các bước áp dụng

| Task Sprint 1 | Phần kiểm soát đưa vào sử dụng | Cách kiểm chứng trước khi báo hoàn thành |
|---|---|---|
| T1 · Project Initialization | pnpm, strict TS, Oxc Transformer, Oxlint, Oxfmt, dependency-cruiser, Husky, lint-staged, commitlint, kiểm comment và bí mật | Fixture hợp lệ qua kiểm tra. Fixture tạm sai import, type, comment, secret giả và commit sai định dạng bị chặn. Không tạo commit thật để thử hook |
| T2 · Local Infrastructure | Compose, cấu hình local và volume riêng | Xác minh cấu hình, port, tài khoản, mạng, health và bảo toàn dữ liệu qua lần khởi động lại |
| T3 · Database | Migration, constraint, rollback và test nhiều connection. Xem [runbook PostgreSQL](../runbooks/local-database.md). | So schema với Phase 5, kiểm migration sạch, khóa tranh chấp, test biệt lập và SQL không comment |
| T4 · API | Validation, hợp đồng lỗi, health, log và correlation ID. Xem [runbook API](../runbooks/local-api.md). | Thử cấu hình thiếu, input sai, readiness và loại bỏ bí mật khỏi phản hồi |
| T5 · Identity | [Phiên BFF và Keycloak](../runbooks/local-authentication.md), CSRF, RBAC và đăng xuất | Kiểm chủ thể, tài khoản bị khóa, phiên cũ, sai quyền và thu hồi SSO qua `pnpm check`, `pnpm api:test:db`, `pnpm auth:test` |
| T6 · Web | [Component, form, UI, cookie và player](../runbooks/local-web.md) | Kiểm tra mất mạng, hết phiên, quyền, bàn phím và cleanup qua `pnpm check`, `pnpm web:test`, `pnpm web:test:auth` |
| T7 · Event | [Broker, schema, outbox và quyết định ACK](../runbooks/local-events.md) | `pnpm check` và `pnpm events:test` kiểm tra giao trùng, sai tuyến, mất phản hồi, hết lease và DLQ |
| T8 · Video PoC | [Tải MP4 và phát HLS riêng tư](../runbooks/local-video.md) qua `pnpm video:test` | Trace một tệp đủ quyền, từ chối người ngoài. Ghi rõ phần chỉ mô phỏng và phần cần môi trường thật |
| T9 · Container và K3s | [Image, Helm, giới hạn và phân bố node](../runbooks/local-kubernetes.md) | `pnpm container:build`, `pnpm cluster:check` và `pnpm cluster:test` trên k3d riêng. Kiểm tra token, Job, ACK và phạm vi bằng chứng local |
| T10 · CI và bàn giao | [GitHub Actions](../../.github/workflows/ci.yml), [test, scan, coverage](../runbooks/ci.md) và [bàn giao](../sprint-1-handover.md) | Kiểm chứng từng gate, ghi riêng kết quả local và CI remote. Chưa có remote thì không báo CI đã chạy |

T1–T10 khởi đầu các phép kiểm tra cho phần đã triển khai. Các ca hoàn chỉnh vẫn theo [lộ trình Phase 7](../07-implementation-roadmap-testing.md). Công cụ chỉ xử lý workspace có thật. Không tạo implementation giả để vượt gate.

## Ba lớp kiểm soát

1. **Development** — Kiểm kiểu, format, lint, phụ thuộc và test theo phạm vi. Kiểm tra comment phải phân biệt token thật với URL, biểu thức chính quy, chuỗi và cú pháp ngôn ngữ. Kiểm thử cả comment trong JSX, SQL, YAML, script, file mới và chỉ thị vô hiệu hóa. Nếu chưa có parser tương ứng, reviewer kiểm thủ công và ghi giới hạn. Không tự xóa comment bằng sửa chuỗi hàng loạt.
2. **Git hooks** — Pre-commit kiểm file staged, format, lint, comment và secret. Commit-msg kiểm Conventional Commits. Pre-push kiểm kiểu, kiến trúc và test ảnh hưởng. Không tự stage thay đổi ngoài ý định. Hook không thay thế CI.
3. **CI** — Dùng lockfile cố định, format check, lint, kiểm comment, type-check, biên phụ thuộc, unit, integration, coverage, build, audit dependency, quét bí mật và image. Kiểm tra bắt buộc lỗi hoặc chưa có bằng chứng thì không merge. Mục tiêu coverage và giới hạn độ phức tạp hiện là cảnh báo. Không tự đổi cảnh báo thành điều kiện chặn, hoặc tắt test bắt buộc. Renovate chỉ bật khi đã duyệt tích hợp, có người review và quyền phù hợp.

Khi thiếu công cụ, ghi rõ kiểm tra nào đã thay bằng review, kiểm tra nào chưa thể chạy và điều kiện cần để hoàn tất. Không dùng review để thay thế phép thử bắt buộc trên hạ tầng thật.
