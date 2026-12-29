# 07 · Hợp đồng REST API

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| API-001 | MUST | Dùng /api/v1 cho ứng dụng và /internal/v1 cho workload. Giữ [69 route Phase 5](../07-api-acceptance.csv) làm mốc đối chiếu theo từng sprint. |
| API-002 | MUST | Cập nhật OpenAPI cho từng endpoint được triển khai, gồm quyền, request, response, validation và nhánh lỗi. |
| API-003 | MUST | GET chỉ đọc, POST tạo hoặc chạy command, PUT thay thế idempotent, PATCH cập nhật một phần, DELETE xóa hoặc yêu cầu xóa. |
| API-004 | MUST | Dùng status đúng nghĩa, trả application/problem+json với type, title, status, code, detail, correlationId và errors nếu có. Không trả 200 cho lỗi. |
| API-005 | MUST NOT | Lộ stack trace, lỗi DB, secret hoặc đường dẫn nguồn nội bộ. Chỉ trả quyền ký đúng phạm vi hợp đồng. |
| API-006 | MUST | Kiểm tra authentication và authorization độc lập. Áp dụng quyền cấp đối tượng cho từng hành động. |
| API-007 | MUST | Dùng Idempotency-Key tại các route đã quy định. Cùng khóa khác payload trả 409. Kiểm tra lại quyền khi phát lại. |
| API-008 | MUST | Dùng ETag và If-Match theo phiên bản nháp. Thiếu điều kiện bắt buộc trả 428, bản cũ trả 412. |
| API-009 | MUST NOT | Thay đổi hợp đồng đã duyệt, thêm envelope hoặc phá tương thích khi chưa có phê duyệt và kế hoạch chuyển đổi. |
| API-010 | MUST | Giữ endpoint nội bộ ngoài ingress công khai. Xác thực workload, Pod và quyền theo lần thử. |
| API-011 | MUST | Dùng JSON camelCase, RFC 3339 UTC, byte và mili giây nguyên. Không cache phản hồi riêng tư hoặc cấp cookie. |
