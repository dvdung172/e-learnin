# 14 · Log, metric và trace

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| OBS-001 | MUST | Dùng log JSON có cấu trúc. Trên Node dùng Pino với thời gian UTC, level, service, event và correlationId khi có. |
| OBS-002 | MUST | Nối trace qua API, outbox, queue, Job và kết quả. Ghi jobId, videoId, generation và attemptNo trong log đã lọc khi cần. |
| OBS-003 | MUST | Đo thời gian và kết quả của external call quan trọng, tách thời gian chờ và thời gian thực thi. |
| OBS-004 | MUST NOT | Gắn userId, videoId, jobId, URL tùy ý hay định danh duy nhất làm nhãn Prometheus. |
| OBS-005 | MUST | Lọc bí mật và dữ liệu cá nhân trước khi xuất log, trace, metric và báo cáo lỗi. |
| OBS-006 | MUST | Tách audit bền vững khỏi application log. Không dùng log thay cho trạng thái nghiệp vụ. |
| OBS-007 | MUST | Phát hiện lỗi gửi telemetry bằng chỉ số hoặc cảnh báo dự phòng, không lặp ghi log vô hạn, không đảo giao dịch đã hoàn tất. |
| OBS-008 | MUST | Theo dõi cả outbox, tuổi job DB, queue ready, unacked, lease hết hạn, DLQ và lần quét cuối. Đặt cảnh báo ngoài cụm khi triển khai môi trường dùng chung. |
