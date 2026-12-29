# 04 · Backend NestJS

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| BE-001 | SHOULD | Tiêm phụ thuộc qua constructor. Ghép adapter tại composition root. |
| BE-002 | MUST NOT | Dùng global mutable state làm nơi lưu dữ liệu nghiệp vụ. |
| BE-003 | MUST NOT | Gọi repository module khác. Dùng public use case hoặc port. |
| BE-004 | MUST | Đặt ranh giới transaction tại application use case, truyền ngữ cảnh cho repository. |
| BE-005 | MUST NOT | Giữ transaction mở khi gọi dịch vụ ngoài. Dùng outbox hoặc nhiều giao dịch ngắn và đối chiếu. |
| BE-006 | MUST | Đặt timeout, hủy tác vụ và xử lý lỗi cho mọi external call. |
| BE-007 | MUST | Phân loại lỗi trước khi retry, giới hạn lượt và tránh lặp hiệu ứng phụ. |
| BE-008 | MUST | Xác thực hoặc sinh correlationId và truyền qua toàn luồng. |
| BE-009 | MUST | Ánh xạ lỗi domain sang hợp đồng HTTP ở biên, không rò lỗi hạ tầng. |
| BE-010 | MUST | Xác minh cấu hình khi boot. Dừng sớm nếu thiếu giá trị bắt buộc. |
| BE-011 | MUST | Tách liveness của tiến trình khỏi readiness phục vụ lưu lượng. |
| BE-012 | MUST | Hỗ trợ graceful shutdown, ngừng nhận việc, hoàn tất hoặc bàn giao và đóng tài nguyên có thời hạn. |
| BE-013 | MUST NOT | Đọc process.env rải rác trong nghiệp vụ. Dùng cấu hình tập trung theo runtime. |
| BE-014 | MUST NOT | Trả entity DB trực tiếp cho client. Chọn trường theo quyền và DTO. |

Controller chỉ nhận HTTP, xác thực input, lấy principal, gọi use case và ánh xạ phản hồi. Không chứa SQL, repository cụ thể, logic nghiệp vụ, publish broker, nhận byte video lớn hoặc gọi FFmpeg. Dùng [hợp đồng Phase 5](../05-database-api.md) làm mốc review.
