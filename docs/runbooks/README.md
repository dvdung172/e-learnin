# Hướng dẫn vận hành

Khi triển khai một dịch vụ cần người trực xử lý lỗi, lập runbook theo [mẫu](../templates/runbook.md). Mỗi runbook gắn với cảnh báo, phạm vi quyền thao tác và môi trường đã diễn tập. Kịch bản cần ưu tiên nằm trong [Phase 7, mục 24.4](../07-implementation-roadmap-testing.md).

| Khi có thành phần | Runbook cần kiểm chứng |
|---|---|
| PostgreSQL và K3s | Mất primary, khôi phục WAL và snapshot, xác minh chỉ một bên ghi |
| RabbitMQ và relay | Mất quorum, publish chưa xác nhận, đối chiếu lệnh |
| Job FFmpeg | Lease hết hạn, mất callback, replay ca lỗi, kiểm kê và dọn tệp |
| Biên và danh tính | Lỗi quyền, thu hồi và quay khóa, khôi phục sau sự cố cache |

Đây là danh mục cần hoàn thiện khi có môi trường, chưa phải các quy trình đã diễn tập.

[Khởi động và kiểm tra hạ tầng phát triển cục bộ](local-infrastructure.md).

[Migration và kiểm thử PostgreSQL cục bộ](local-database.md).

[Khởi động và kiểm tra API cục bộ](local-api.md).

[S2-04 · Quyền tải lên, xem trạng thái và phát video](local-object-access.md).

[Đăng nhập và đăng xuất qua Keycloak](local-authentication.md).

[Khôi phục mật khẩu, thu hồi phiên và MFA](local-recovery.md).

[Chạy và kiểm thử web cục bộ](local-web.md).

[RabbitMQ, outbox và xử lý lỗi giao lệnh](local-events.md).

[Task 8 · Tải MP4, tạo HLS và kiểm tra quyền phát](local-video.md).

[Task 9 · Docker, Helm, k3d và KEDA](local-kubernetes.md).

[Task 10 · CI và xử lý lỗi Sprint 1](ci.md).

[S2-01 · SMTP thử nghiệm cho Keycloak với Mailpit](local-mailpit.md).

[S2-02 · Đăng ký và xác minh email](local-registration.md).
