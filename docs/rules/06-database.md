# 06 · PostgreSQL và migration

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| DB-001 | MUST | Thay đổi schema qua migration được quản lý phiên bản. Dùng [Phase 5](../05-database-api.md) làm mốc. |
| DB-002 | MUST NOT | Sửa migration đã áp dụng ở môi trường chung. Tạo migration tiếp theo. |
| DB-003 | MUST NOT | DROP hoặc TRUNCATE khi chưa được duyệt riêng cho đúng dữ liệu và môi trường. |
| DB-004 | MUST NOT | Tự reset database hoặc volume hiện có. |
| DB-005 | MUST | Dùng bind parameter cho giá trị, danh sách cho phép cho identifier động. |
| DB-006 | MUST NOT | Nối SQL với input người dùng. |
| DB-007 | SHOULD | Chọn cột cần thiết thay vì SELECT * trong truy vấn ứng dụng. |
| DB-008 | MUST | Dùng timestamptz cho thời điểm, trao đổi UTC. |
| DB-009 | MUST | Dùng UUID cho định danh nghiệp vụ và giữ các khóa đặc thù đã duyệt. |
| DB-010 | MUST | Giữ transaction ngắn. Khóa theo thứ tự Phase 5, kiểm tra lại quyền và trạng thái sau khóa. |
| DB-011 | MUST NOT | Lưu video binary trong PostgreSQL. |
| DB-012 | MUST NOT | Lưu lâu dài URL ký. Lưu bucket, key, digest và thông tin tham chiếu. |
| DB-013 | MUST | Đặt PK, FK, UNIQUE, CHECK và index theo quan hệ và mẫu truy vấn. |
| DB-014 | MUST NOT | Chỉ kiểm tra trùng ở ứng dụng. Bảo vệ khóa nghiệp vụ bằng constraint thích hợp. |
| DB-015 | MUST NOT | Dùng JSONB thay cho quan hệ, trạng thái và cột cần truy vấn có kiểu. |
| DB-016 | MUST | Phân trang danh sách tăng không giới hạn, sắp xếp ổn định có khóa phụ. |
| DB-017 | MUST | Kiểm tra N+1 và kế hoạch thực thi trên dữ liệu thử đại diện. |
| DB-018 | MUST | Có phương án phục hồi migration và kiểm thử tương thích hai phiên bản trước production. |
| DB-019 | MUST NOT | Sửa dữ liệu production thủ công khi chưa duyệt. |
| DB-020 | MUST NOT | Chạy test vào database production. |

## Triển khai an toàn

Mở rộng schema → deploy reader và writer tương thích → backfill theo lô có thể tiếp tục → đối chiếu dữ liệu → siết constraint → bỏ cấu trúc cũ sau hết phiên bản phụ thuộc và được duyệt. Chỉ một tiến trình migration. Tách quyền chủ schema, ứng dụng và báo cáo. Kiểm tra DB trống và nâng cấp từ bản trước. Kiểm tra tranh chấp bằng nhiều connection trên PostgreSQL thật.
