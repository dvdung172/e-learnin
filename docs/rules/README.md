# Project Engineering Standards · E-Learning

**R-01 đến R-12 · Task 0 · 253 quy tắc**. Áp dụng cho developer, reviewer và AI agent. Đây là nguồn quy tắc chính thức. [Hướng dẫn gốc](../../AGENTS.md) dẫn tới quy tắc theo ngữ cảnh. [Bảng kiểm soát và kế hoạch Sprint 1](enforcement.md) nêu cách kiểm chứng và trạng thái tự động hóa.

## Cách đọc

| Mức | Cách áp dụng |
|---|---|
| MUST | Bắt buộc thực hiện hành động |
| MUST NOT | Cấm hành động ở cột bên phải |
| SHOULD | Nên thực hiện, giải thích ngoại lệ trong review |
| MAY | Tùy chọn theo nhu cầu, không bắt buộc |

Vi phạm MUST hoặc MUST NOT chặn chấp nhận thay đổi dù chưa có công cụ phát hiện. Không tự bỏ qua kiểm tra. Khi có xung đột, ghi mã rule, phạm vi, lý do, rủi ro và phương án thay thế cho chủ dự án duyệt trước khi đổi quy tắc. Quy tắc cục bộ chi tiết hóa phạm vi của app, không tự nới quy tắc gốc. **CODE-008 cấm comment trong code**, thay thế đề xuất trước đây cho phép comment tiếng Anh hoặc chỉ thị TypeScript.

## Tra cứu theo phần việc

| Phạm vi | Nhóm | Số rule |
|---|---|---:|
| [00 · Nguyên tắc dự án](00-project-principles.md) | PRJ | 10 |
| [01 · Kiến trúc và biên phụ thuộc](01-architecture.md) | ARCH | 12 |
| [02 · Quy chuẩn code và đặt tên](02-coding-standards.md) | CODE | 12 |
| [03 · An toàn kiểu TypeScript](03-typescript.md) | TS | 12 |
| [04 · Backend NestJS](04-backend.md) | BE | 14 |
| [05 · Frontend React](05-frontend.md) | FE | 15 |
| [06 · PostgreSQL và migration](06-database.md) | DB | 20 |
| [07 · Hợp đồng REST API](07-api-design.md) | API | 11 |
| [08 · RabbitMQ và xử lý sự kiện](08-event-driven.md) | EVT | 17 |
| [09 · Video, FFmpeg và phân phối](09-video-processing.md) | VIDEO | 24 |
| [10 · Bảo mật mặc định](10-security.md) | SEC | 11 |
| [11 · Chiến lược kiểm thử](11-testing.md) | TEST | 14 |
| [12 · Git và review](12-git-workflow.md) | GIT | 8 |
| [13 · Docker, K3s và triển khai](13-infrastructure.md) | INFRA | 18 |
| [14 · Log, metric và trace](14-observability.md) | OBS | 8 |
| [15 · Quản lý dependency](15-dependency-management.md) | DEP | 14 |
| [16 · Tài liệu và quyết định](16-documentation.md) | DOC | 9 |
| [17 · Quy trình và quyền của AI agent](17-ai-agent.md) | AI | 18 |
| [18 · Definition of Done](18-definition-of-done.md) | DOD | 6 |

## Đối chiếu nội dung đã duyệt

| Quyết định | Nguồn chi tiết |
|---|---|
| R-01 · Ngôn ngữ | [CODE và cấm comment](02-coding-standards.md) |
| R-02 · Kiến trúc | [ARCH](01-architecture.md), [BE](04-backend.md), [FE](05-frontend.md), [EVT](08-event-driven.md), [VIDEO](09-video-processing.md) |
| R-03 · TypeScript | [TS](03-typescript.md) |
| R-04 · Đặt tên | [CODE](02-coding-standards.md) |
| R-05 · Chất lượng và độ phức tạp | [CODE](02-coding-standards.md), [DOD](18-definition-of-done.md) |
| R-06 · Dữ liệu | [DB](06-database.md), [API](07-api-design.md) |
| R-07 · Test và coverage | [TEST](11-testing.md) |
| R-08 · Git | [GIT](12-git-workflow.md) |
| R-09 · Bảo mật | [SEC](10-security.md), [INFRA](13-infrastructure.md), [OBS](14-observability.md) |
| R-10 · Phạm vi AI | [AI](17-ai-agent.md) |
| R-11 · Kiểm tra chất lượng | [Ma trận kiểm soát](enforcement.md), [DEP](15-dependency-management.md) |
| R-12 · Quản lý rule | [PRJ](00-project-principles.md), [DOC](16-documentation.md), [ADR](../adr/README.md) |

## Hướng dẫn cục bộ khi khởi tạo workspace

Tạo AGENTS.md khi thư mục tương ứng được khởi tạo ở Task đã duyệt. Chỉ ghi phần riêng như runtime, biên import, cách chạy kiểm tra thật và liên kết tới rule. Không tạo trước app rỗng.

| Vị trí dự kiến | Quy tắc cần dẫn và kiểm tra riêng |
|---|---|
| apps/web | FE, API, SEC · phiên BFF, player và CORS |
| apps/api | BE, DB, API, SEC · quyền cấp đối tượng và transaction |
| apps/processing-api | BE, DB, EVT, VIDEO · xác thực Pod, lease và fencing |
| apps/background | EVT, DB, OBS · pull, relay, ACK, retry và đối chiếu |
| apps/media-job | VIDEO, SEC · FFmpeg, tài nguyên, không có DB |
| apps/media-edge | VIDEO, SEC · quyền trước cache, không lộ staging |
| packages | ARCH, TS, DEP · public exports và runtime tương thích |
