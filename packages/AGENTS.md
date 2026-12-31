# Packages

Đọc [biên phụ thuộc](../docs/rules/01-architecture.md), [TypeScript](../docs/rules/03-typescript.md) và [quản lý dependency](../docs/rules/15-dependency-management.md). Mỗi package chỉ dùng runtime đã khai báo, không phụ thuộc trực tiếp app. Không viết comment trong code hoặc test.

Khi sửa quality, chạy kiểm tra từ gốc bằng `pnpm check`. Kiểm tra cả trường hợp phải từ chối và trường hợp chuỗi chứa ký hiệu comment hợp lệ. Không ghi fixture vi phạm vào code ứng dụng. Mọi mở rộng phạm vi lint hoặc ngoại lệ cần đối chiếu CODE-008.
