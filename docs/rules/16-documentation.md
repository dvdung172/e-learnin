# 16 · Tài liệu và quyết định

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| DOC-001 | MUST | Đồng bộ API với OpenAPI và contract test, thay đổi event với schema và chiến lược tương thích. |
| DOC-002 | MUST | Đồng bộ DB với migration, ERD và tài liệu thay đổi dữ liệu. |
| DOC-003 | MUST | Đồng bộ nghiệp vụ với BR, Use Case và tiêu chí liên quan sau phê duyệt. |
| DOC-004 | MUST | Cập nhật tài liệu triển khai và runbook khi thay đổi hạ tầng, cảnh báo, backup hoặc phục hồi. |
| DOC-005 | MUST | Cập nhật .env.example khi thêm cấu hình, chỉ dùng giá trị an toàn. Cập nhật hướng dẫn developer khi workflow thay đổi. |
| DOC-006 | MUST | Ghi quyết định kiến trúc quan trọng bằng [ADR](../adr/README.md). Giữ nguyên lịch sử và liên kết quyết định thay thế. |
| DOC-007 | MUST | Giữ hồ sơ Phase 1–7 làm mốc đã duyệt. Ghi thay đổi trong tài liệu mới có liên kết tới quyết định gốc nếu không được yêu cầu sửa mốc. |
| DOC-008 | MUST | Đưa lý do khó suy ra từ code vào Markdown, PR hoặc ADR. Ví dụ code mới cũng phải tuân thủ [CODE-008](02-coding-standards.md). |
| DOC-009 | MUST | Dùng [mẫu runbook](../templates/runbook.md) cho phục hồi. Phân biệt kế hoạch, thao tác đã thực hiện và kết quả đã kiểm chứng. |
