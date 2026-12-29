# Đóng góp cho E-Learning

## Trước khi thay đổi

- Đọc [quy tắc kỹ thuật](docs/rules/README.md), [lộ trình](docs/07-implementation-roadmap-testing.md) và tài liệu nghiệp vụ tương ứng. Chọn một Task, xác định phần có thể ảnh hưởng và hành vi cần giữ.
- Đối chiếu [nghiệm thu tính năng](docs/07-feature-acceptance.csv) và [nghiệm thu API](docs/07-api-acceptance.csv) khi liên quan. Dùng mã Task cho công việc nền tảng chưa thuộc một F cụ thể.
- Kiểm tra thay đổi có sẵn. Làm việc trên nhánh ngắn theo [Git workflow](docs/rules/12-git-workflow.md). Với dữ liệu nhạy cảm, dùng [quy trình bảo mật](SECURITY.md).
- Khi có thay đổi kiến trúc, lập [ADR](docs/templates/adr.md) và xin duyệt trước khi thay đổi quyết định hiện hành.

## Trong khi làm

Giữ phạm vi nhỏ và có thể review. Viết tên định danh, test và thông báo commit bằng tiếng Anh. Không viết comment trong code. Đặt giải thích trong tài liệu và liên kết từ PR. Thử lại lỗi trước khi sửa nếu có thể, thêm regression test rồi chạy kiểm tra liên quan.

Dùng pnpm theo phiên bản dự án khi workspace được khởi tạo. Tìm script từ manifest thực tế. [Kế hoạch kiểm soát Sprint 1](docs/rules/enforcement.md) phân biệt việc kiểm tra thủ công với công cụ sẽ cài đặt. Không giả định một lệnh đã tồn tại chỉ vì có trong kế hoạch.

## Trước khi gửi review

Đối chiếu [Definition of Done](docs/rules/18-definition-of-done.md). Kiểm tra diff, staged diff và tệp mới. Ghi bằng chứng theo [mẫu PR](.github/pull_request_template.md). Thay đổi chạm nhiều miền cần người am hiểu mỗi miền kiểm tra. Chủ dự án chỉ định người review thủ công cho đến khi có tài khoản hợp lệ trong CODEOWNERS. Quyền thao tác của AI tuân theo [ma trận phê duyệt](docs/rules/17-ai-agent.md).
