# E-Learning · Hướng dẫn cho agent

1. Xác định Task và phạm vi đã duyệt. Kiểm tra `git status --short`, giữ thay đổi có sẵn, kể cả tệp chưa được Git theo dõi. Đọc thêm AGENTS.md trên đường dẫn tới tệp cần sửa khi có.
2. Khi cần tìm hoặc hiểu code, kiểm tra thư mục `.codegraph/` ở gốc repo. Nếu có, dùng MCP `codegraph_explore` hoặc `codegraph explore "<câu hỏi hoặc tên symbol>"` trước grep, find hay đọc code. Nếu không có thư mục này, bỏ qua CodeGraph. Không tự tạo hoặc làm mới index.
3. Đọc [quyền thực hiện](docs/rules/17-ai-agent.md), [quy chuẩn code](docs/rules/02-coding-standards.md) và các mục liên quan trong [chỉ mục quy tắc](docs/rules/README.md). Đối chiếu [Sprint](docs/07-implementation-roadmap-testing.md) và tiêu chí của Task. Với việc lớn, trình bày phạm vi, tệp dự kiến và phép thử trước khi sửa.
4. **Không viết comment trong code**, kể cả test, migration, cấu hình và script. Đặt lý do thiết kế trong Markdown hoặc ADR. Không dùng chỉ thị inline để tắt kiểm tra. Viết code và commit bằng tiếng Anh, giao tiếp với người dùng bằng tiếng Việt.
5. Dùng pnpm cho workspace. Kiểm tra script thực tế trước khi chạy. Tôn trọng biên module và quyền dữ liệu. Worker media không truy cập DB. Video gửi trực tiếp R2. Không chạy FFmpeg trong request.
6. Kiểm tra [Definition of Done](docs/rules/18-definition-of-done.md), báo kết quả và phần chưa kiểm chứng. Chỉ commit, push, tạo PR, triển khai hoặc phát sinh chi phí khi được phép. Dừng ở mốc review đã yêu cầu, không tự chuyển sprint.

Khi thay đổi quyền hoặc dữ liệu nhạy cảm, đọc [SECURITY.md](SECURITY.md). Khi sửa quy tắc hoặc kiến trúc, cần xác nhận phạm vi trước và cập nhật [bảng kiểm soát](docs/rules/enforcement.md).
