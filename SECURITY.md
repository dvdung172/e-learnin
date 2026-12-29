# Bảo mật và báo cáo sự cố

## Khi phát hiện rủi ro

1. Dừng thao tác có thể tăng phạm vi ảnh hưởng. Không gửi bí mật, dữ liệu học viên, URL ký hoặc bằng chứng nhạy cảm qua issue, PR hay log công khai.
2. Báo riêng cho chủ dự án hoặc đầu mối bảo mật đã được chỉ định qua kênh riêng đã xác minh. Nếu chưa có kênh, chỉ yêu cầu thiết lập kênh, chưa gửi chi tiết nhạy cảm. Agent thông báo cho người dùng trong phiên hiện tại, không tự gửi ra ngoài.
3. Ghi môi trường, phiên bản, mốc UTC, loại dữ liệu có thể bị ảnh hưởng, các bước tái hiện an toàn trên dữ liệu giả và mã tương quan đã lọc. Lưu bằng chứng gốc ở nơi giới hạn quyền theo chính sách lưu giữ.
4. Người trực có thẩm quyền cô lập đường truy cập bị ảnh hưởng, ngừng cấp quyền mới và thu hồi hoặc thay bí mật bị lộ. Kiểm tra cả quyền đã cấp, cache, phiên hoạt động và nhật ký. Xóa chuỗi khỏi code không đủ để vô hiệu hóa bí mật.
5. Sửa nguyên nhân, thêm regression test và kiểm thử lại bằng tài khoản đúng và sai quyền. Chỉ mở lại sau khi người chịu trách nhiệm xác nhận. Ghi phạm vi, tác động, mốc khôi phục và hành động phòng ngừa.

Sự cố cấp sai quyền, lộ khóa, sai bản công khai hoặc mất dữ liệu chặn phát hành. Xem [rule bảo mật](docs/rules/10-security.md), [hướng dẫn vận hành](docs/runbooks/README.md) và [cổng G3–G6](docs/07-implementation-roadmap-testing.md). Chưa có địa chỉ báo cáo hoặc lịch trực được xác nhận. Chủ dự án cần chỉ định trước khi mở môi trường cho người dùng.
