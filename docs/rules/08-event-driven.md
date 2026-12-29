# 08 · RabbitMQ và xử lý sự kiện

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| EVT-001 | MUST | Định nghĩa schema, loại, version và định danh cho mọi event và command nội bộ. |
| EVT-002 | MUST | Consumer bảo đảm idempotency theo khóa nghiệp vụ, kể cả khi transport ID khác. |
| EVT-003 | MUST NOT | Giả định message luôn được giao đúng một lần. |
| EVT-004 | MUST NOT | Dựa vào thứ tự giao hoặc đồng hồ client để quyết định trạng thái. |
| EVT-005 | MUST | Ghi transactional outbox cùng thay đổi DB cần gửi sự kiện. |
| EVT-006 | MUST | Dùng publisher confirms, persistent message và queue durable. |
| EVT-007 | MUST | Dùng mandatory, xử lý return, nack và mất confirm. Phát lại cùng commandId khi chưa chắc đã giao. |
| EVT-008 | MUST NOT | ACK trước quyết định bền vững. Cloudflare pull ACK từng phần tử sau commit, RabbitMQ ACK sau claim hoặc quyết định trùng hợp lệ. |
| EVT-009 | MUST NOT | Auto-ACK cho chuyển mã. Dùng prefetch 1 và ACK trên đúng channel. |
| EVT-010 | MUST | Giới hạn retry theo loại lỗi, backoff và jitter. Lưu thời điểm thử tiếp trong DB. |
| EVT-011 | MUST NOT | Tạo vòng requeue ngay lập tức không giới hạn. |
| EVT-012 | MUST | Phân loại lỗi nguồn, lỗi vận chuyển và lỗi sau ACK. Cách ly đúng tầng. Replay có lý do và audit. |
| EVT-013 | MUST NOT | Đưa tệp binary vào queue. |
| EVT-014 | MUST NOT | Đưa token, credential hoặc URL ký vào message. |
| EVT-015 | MUST | Truyền correlationId xuyên luồng. Bổ sung từ phiên tin cậy khi chuẩn hóa sự kiện ngoài. |
| EVT-016 | MUST | Triển khai reader hỗ trợ version còn trong queue và DLQ trước writer mới. |
| EVT-017 | MUST NOT | Dùng queue làm nơi duy nhất giữ trạng thái nghiệp vụ. |

Đường chuẩn là R2 → Cloudflare Queues → consumer trong K3s → PostgreSQL và outbox → RabbitMQ → Job. Sau ACK, Processing phục hồi bằng lease và đối chiếu. Phân biệt delivery, generation và lần FFmpeg thực chạy. Không tuyên bố exactly-once. Xem [hợp đồng và máy trạng thái](../04-event-driven-video-processing.md).
