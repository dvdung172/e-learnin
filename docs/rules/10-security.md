# 10 · Bảo mật mặc định

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| SEC-001 | MUST NOT | Hardcode, commit hoặc log mật khẩu, khóa ký, JWT, secret R2, cookie, URL ký hoặc dữ liệu nhạy cảm. Chỉ dùng giá trị giả trong .env.example. |
| SEC-002 | MUST | Quản lý secret theo môi trường bằng cơ chế đã duyệt. Tách khóa development, staging và production. |
| SEC-003 | MUST | Dùng Keycloak OIDC Authorization Code với PKCE. Kiểm tra state, nonce, issuer, audience, chữ ký và hạn. Phiên BFF lưu hash, cookie Secure, HttpOnly và SameSite phù hợp. |
| SEC-004 | MUST | Từ chối mặc định. Kiểm tra vai trò, quyền đối tượng, chủ khóa, phân công, ghi danh và trạng thái hiện tại. Yêu cầu MFA cho admin. Không mặc định cấp quyền quản trị. |
| SEC-005 | MUST | Giới hạn origin, CORS, CSRF, tốc độ và dung lượng. Không dùng wildcard origin cho request có credentials. |
| SEC-006 | MUST | Kiểm tra loại và kích thước thực, digest và kết quả quét. Chưa xác định an toàn thì tiếp tục cách ly. |
| SEC-007 | MUST | Giữ DB, RabbitMQ Management và route nội bộ trong mạng riêng. Giới hạn quyền từng workload và tài khoản. |
| SEC-008 | MUST | Bật TLS và xác minh chứng chỉ trong production. Mọi cấu hình nới lỏng cho localhost phải cô lập theo môi trường. |
| SEC-009 | MUST | Dùng storage riêng tư, mã hóa dữ liệu và backup. Thu hồi theo phiên và kiểm tra lại trước cấp quyền mới. |
| SEC-010 | MUST | Ghi audit cho thay đổi quyền, duyệt, gỡ, xóa và replay. Báo sự cố bằng [quy trình riêng](../../SECURITY.md). |
| SEC-011 | MUST | Quét secret, dependency, image và cấu hình liên quan trước phát hành. Ghi bằng chứng xử lý phát hiện. |
