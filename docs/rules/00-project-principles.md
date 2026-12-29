# 00 · Nguyên tắc dự án

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| PRJ-001 | MUST | Chỉ triển khai yêu cầu có phạm vi và tiêu chí đã duyệt. Gắn thay đổi với Task hoặc mã F, BR, API. |
| PRJ-002 | MUST | Tuân thủ [kiến trúc K3s](../03-system-architecture.md) và quyết định bổ sung đã duyệt. |
| PRJ-003 | MUST NOT | Tự thay stack, runtime, kho dữ liệu hoặc cơ chế điều phối. |
| PRJ-004 | MUST NOT | Tự mở rộng [MVP F01–F40](../02-feature-design-mvp.md). |
| PRJ-005 | MUST | Chọn giải pháp đơn giản nhất đáp ứng nghiệp vụ và kiểm thử được. Giữ trách nhiệm rõ, phụ thuộc hướng vào nghiệp vụ. |
| PRJ-006 | SHOULD | Đo trước khi tối ưu. Báo lỗi sớm khi cấu hình không hợp lệ, từ chối mặc định khi thiếu quyền. |
| PRJ-007 | SHOULD | Ưu tiên composition, tách abstraction khi đã có nhu cầu. Tránh sao chép quy tắc nghiệp vụ. |
| PRJ-008 | MUST NOT | Viết sẵn tính năng tương lai hoặc tạo lớp, package và file rỗng để dự phòng. |
| PRJ-009 | MUST | Lập [ADR](../adr/README.md) cho quyết định kiến trúc quan trọng, ghi phương án và đánh đổi trước khi áp dụng. |
| PRJ-010 | MUST | Xác định cách kiểm chứng từng thay đổi và lưu bằng chứng theo [DoD](18-definition-of-done.md). |
