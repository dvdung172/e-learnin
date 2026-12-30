# Bàn giao Sprint 1 · Task 10

**Chờ review.** Đã có bằng chứng cục bộ cho phát HLS riêng tư và nhận lệnh qua KEDA trong hai môi trường riêng. Chưa có bằng chứng một tệp đi từ trình duyệt qua R2 và Job K3s tới CDN thật. CI trên PR chưa được xác minh. Giữ các cổng này ở trạng thái bị chặn theo [Phase 7, mục 24.1](07-implementation-roadmap-testing.md) và [Definition of Done](rules/18-definition-of-done.md).

## Dựng lại và đối chiếu

Bắt đầu từ [hướng dẫn workspace](../README.md), dùng môi trường thử riêng. Đối chiếu [ma trận kiểm soát](rules/enforcement.md) và [sổ quyết định](adr/README.md). Các commit dưới đây xác định mốc triển khai. Kết quả trong runbook thuộc lần thử của từng Task, có thể dùng bản làm việc trên commit trước đó. Xem [quy trình CI](runbooks/ci.md) khi kiểm tra lại Task 10.

| Task và commit              | Tài liệu và phạm vi kiểm tra                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0 `34a450c` · T1 `b77e64f` | [Quy tắc](rules/README.md), [workspace và Oxc](adr/0001-pnpm-turborepo.md). Cài bằng lockfile cố định rồi chạy `pnpm check`                       |
| T2 `8294a18` · T3 `5a2c5cc` | [Docker Compose](runbooks/local-infrastructure.md) và [PostgreSQL](runbooks/local-database.md). Kiểm tra dịch vụ, thứ tự migration và dữ liệu thử |
| T4 `442a6bc` · T5 `940190e` | [API](runbooks/local-api.md) và [Keycloak](runbooks/local-authentication.md). Kiểm tra readiness, phiên BFF, CSRF, từ chối sai quyền và đăng xuất |
| T6 `6efca35`                | [Web](runbooks/local-web.md). Tách bài thử giao diện với API mô phỏng khỏi đăng nhập Chrome qua Keycloak                                          |
| T7 `1a5f5f8`                | [RabbitMQ và outbox](runbooks/local-events.md). Kiểm tra giao trùng, claim, lease, ACK và DLQ trên broker một node                                |
| T8 `0146b38`                | [Video](runbooks/local-video.md). Chạy `pnpm video:test` với ClamAV mặc định để chuẩn bị volume chữ ký cho T9                                     |
| T9 `47ee740`                | [K3s và KEDA](runbooks/local-kubernetes.md). Dựng cụm k3d riêng, kiểm tra manifest, danh tính Pod và ACK trước khi thu dọn theo runbook           |

## Kiểm tra Task 10 trên macOS ARM64

Ngày 30/12/2026, bản làm việc sau `47ee740`, Node 26.10.0 và pnpm 12.25.1. Chạy theo [runbook CI](runbooks/ci.md). Kết quả này chưa xác nhận runner Ubuntu hay SHA của PR.

| Phép kiểm tra         | Kết quả                                                                                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cài đặt và chất lượng | Cài frozen lockfile trong bản sao mới không có .env. `pnpm check` gồm 6 test chính sách và workflow, 10 tác vụ test và 11 tác vụ build. Còn cảnh báo độ dài, độ phức tạp và kích thước bundle web.                      |
| Tích hợp              | PostgreSQL 8/8, API với DB 3/3, RabbitMQ 15/15, web 6/6 và video 2/2 đạt. Kiểm tra auth độc lập chạy 3 migration và 5/5 test HTTP, Keycloak và Chrome.                                                                  |
| Workflow và hạ tầng   | actionlint đạt. Đã xác minh checksum bốn gói công cụ Linux x64. Helm lint và 3/3 test manifest đạt. Build 6/6 image, kiểm tra UID và GID, Nginx, ClamAV và tạo HLS ba mức cùng JPEG trong container media tắt mạng đạt. |
| Quét                  | Gitleaks không phát hiện bí mật trong 10 commit và thay đổi Task 10. pnpm audit không báo lỗ hổng. Trivy không báo HIGH hoặc CRITICAL trong sáu image ARM64.                                                            |
| Coverage tham khảo    | 28 test Node backend và packages đạt 38,07% dòng và 79,30% nhánh. 4 test logic phiên web đạt 32,01% dòng và 70,83% nhánh. Cả hai nhóm còn thiếu coverage dòng. Chưa đủ số liệu riêng cho domain và application.         |

Cần xác minh lại Keycloak dùng mạng host trên Linux và quét các image amd64 của PR. Ưu tiên bổ sung phép đo cho kiểm thử quyền, lease và phiên web trước khi đánh giá mục tiêu theo nhóm.

## Bằng chứng local cần giữ khi review

- **T8, macOS ARM64.** Chrome tải trực tiếp vào RustFS. Sự kiện được dựng từ metadata, Job chạy bằng Node và Edge dùng binding local. Mẫu 720p sáu giây cho ba mức HLS và JPEG. Chrome phát được, Range hợp lệ trả 206, thiếu quyền hoặc dùng cookie của attempt khác trả 403. Gửi lại báo cáo hợp lệ chỉ ghi một lần COMPLETED.
- **T9, Docker trên macOS ARM64.** KEDA tạo Job trên agent media. Lệnh CANCELLED được ACK đúng correlationId và không tạo attempt. Một lần Job lỗi thiếu log, hai lần sau đạt. Chưa xác định nguyên nhân lần lỗi đầu. Bài thử riêng về imageID được ghi trong [ADR-0002](adr/0002-local-media-jobs.md).
- **Giới hạn số đo.** Scanner trong cụm đạt khoảng 1,04 GiB ở mẫu cao nhất. Encoder chạy riêng trên Docker mất 3.320 ms với mẫu 720p sáu giây, dùng 8,65 giây CPU và đỉnh 200.470.528 byte. Chưa đo đồng thời toàn Job, chưa có chi phí R2 thực đo. Giữ trần một Job local.

## Việc còn mở

Đầu mối theo vai trò trong Phase 7, chờ xác nhận người nhận. Các mã dưới đây dùng để theo dõi trong bàn giao.

| Mã và thời điểm                      | Đầu mối               | Điều kiện đóng                                                                                                                                                                             |
| ------------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1-CI · trước merge                  | Tech lead và QA       | Dựng từ checkout sạch, lưu kết quả các kiểm tra bắt buộc trên đúng SHA của PR, xử lý lỗi và kiểm tra lại                                                                                   |
| S1-R2 · trước nghiệm thu tích hợp S1 | SRE, Media và Bảo mật | Khi có môi trường và ngân sách được duyệt, lưu trace đã che dữ liệu nhạy cảm qua CORS, multipart, thông báo, claim, HLS và kiểm quyền trước cache lạnh và nóng. Xác nhận từ chối sai quyền |
| S1-JOB · trước tăng tải              | Media và SRE          | Kiểm tra lại Job với log chẩn đoán, xác minh nhánh ACCEPTED và đo CPU, RAM, đĩa, thời gian cùng chi phí trên mẫu đại diện                                                                  |
| S1-OPS · trước phát hành             | DBA, SRE và Backend   | Diễn tập mất quorum, restore, rollback và mất Pod sau ACK theo [danh mục vận hành](runbooks/README.md). Chứng minh một đầu ghi và không mất việc                                           |

**Phát hành vẫn bị chặn.** [Phase 7, mục 24.5](07-implementation-roadmap-testing.md) yêu cầu nghiệm thu sản phẩm (G1), hợp đồng và dữ liệu (G2), bảo vệ nội dung (G3), công suất và chi phí (G4), vận hành (G5) và quyết định mở (G6). Giữ nguyên [ma trận tính năng](07-feature-acceptance.csv) và [ma trận API](07-api-acceptance.csv). Dừng tại review Sprint 1 theo [AI-016](rules/17-ai-agent.md).
