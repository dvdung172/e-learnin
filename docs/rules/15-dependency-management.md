# 15 · Quản lý dependency

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| DEP-001 | MUST | Dùng pnpm cho workspace. Chọn phiên bản được xác minh và ghi vào cấu hình dự án khi khởi tạo. |
| DEP-002 | MUST | Commit pnpm-lock.yaml cùng thay đổi dependency trong commit đã được phép. |
| DEP-003 | MUST | CI cài từ frozen lockfile. |
| DEP-004 | MUST NOT | Cài trùng thư viện cùng chức năng nếu không có nhu cầu và lý do. |
| DEP-005 | MUST | Kiểm tra package và chức năng có sẵn trước khi bổ sung. |
| DEP-006 | MUST | Đánh giá mức bảo trì, license, tương thích, nguồn phát hành và rủi ro bảo mật trước khi chọn thư viện. |
| DEP-007 | MUST NOT | Tự nâng major version khi chưa duyệt. |
| DEP-008 | MUST NOT | Đưa package không sử dụng vào production. |
| DEP-009 | MUST | Phân loại đúng dependencies, devDependencies và peerDependencies, đặt tại workspace thực sự sử dụng. |
| DEP-010 | MUST NOT | Sửa lockfile bằng tay. |
| DEP-011 | MUST NOT | Bỏ qua kiểm tra an toàn dependency để ép cài đặt. |
| DEP-012 | MUST NOT | Dùng npm, yarn hoặc công cụ khác thay pnpm để cài package vào repo hoặc tạo lockfile thứ hai. |
| DEP-013 | MUST | Dùng workspace protocol cho dependency nội bộ. |
| DEP-014 | MUST | Xin duyệt trước khi dependency mới thay đổi kiến trúc, bảo mật hoặc chi phí. Dependency đã duyệt đúng phạm vi không cần xin lại. |

Ghi tên, workspace, mục đích, phương án có sẵn đã xem và kết quả thử trong PR. Việc duyệt công cụ không đồng nghĩa đã cài hoặc cho phép tích hợp dịch vụ bên ngoài. Cập nhật tự động phải qua review.
