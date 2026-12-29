# 17 · Quy trình và quyền của AI agent

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| AI-001 | MUST | Giới hạn thay đổi trong Task và tiêu chí đã giao. |
| AI-002 | MUST NOT | Tự thêm feature ngoài yêu cầu. |
| AI-003 | MUST NOT | Tự thay đổi kiến trúc đã duyệt. |
| AI-004 | SHOULD | Ưu tiên sửa đúng phần liên quan, tránh viết lại cả tệp vì thay đổi nhỏ. |
| AI-005 | MUST NOT | Tự refactor module không liên quan. |
| AI-006 | MUST | Giữ nguyên thay đổi của người dùng ngoài phạm vi, kể cả tệp chưa được theo dõi. |
| AI-007 | MUST NOT | Tự xóa tệp, dữ liệu hoặc cấu hình hiện có. |
| AI-008 | MUST | Kiểm tra implementation sẵn có trước khi thêm mới để tránh trùng lặp. |
| AI-009 | MUST NOT | Dùng mock hoặc hardcode để giả lập tính năng production đã hoàn thành. |
| AI-010 | MUST NOT | Báo hoàn thành khi chỉ có placeholder hoặc thiếu hành vi bắt buộc. |
| AI-011 | MUST NOT | Bypass TypeScript, lint, test, coverage hay hook để đạt kiểm tra. |
| AI-012 | MUST NOT | Tự tắt kiểm soát bảo mật. |
| AI-013 | MUST NOT | Đọc hoặc hiển thị bí mật không cần thiết. Che giá trị nhạy cảm trong báo cáo. |
| AI-014 | MUST | Đánh giá dependency mới theo [DEP](15-dependency-management.md) trước khi cài. |
| AI-015 | MUST NOT | Sửa schema hoặc thêm migration ngoài Task được duyệt. |
| AI-016 | MUST NOT | Chuyển sprint hoặc vượt mốc dừng đã yêu cầu khi chưa được xác nhận. |
| AI-017 | MUST NOT | Tự sửa rule để hợp thức hóa implementation. |
| AI-018 | MUST NOT | Khởi tạo hoặc rebuild CodeGraph index khi chưa được yêu cầu. |

## Trước và sau công việc

Thực hiện các bước trong [AGENTS.md](../../AGENTS.md). Với Task lớn, nêu dự kiến thay đổi và phép thử. Đọc cả hướng dẫn cục bộ khi có. Nếu còn phụ thuộc cần phê duyệt, giữ phần đó chờ và tiếp tục phần độc lập được phép.

## Ma trận phê duyệt

| Hành động | Quyền |
|---|---|
| Đọc code liên quan, kiểm tra Git, xác minh thư viện và phân tích yêu cầu | Tự thực hiện trong phạm vi |
| Sửa code, viết test, sửa lỗi phát sinh của Task đã duyệt | Tự thực hiện |
| Chạy lint, type-check, test, build local, cài dependency đã duyệt trong Task | Tự thực hiện |
| Thay kiến trúc, stack, nghiệp vụ, API contract đã duyệt, rule hoặc thêm migration ngoài Task | Cần xác nhận trước |
| Xóa dữ liệu, reset DB hoặc thay đổi phá hủy trên tài sản hiện có | Cần xác nhận đúng môi trường và phạm vi |
| Git commit, push, tạo PR | Cần phê duyệt cho hành động tương ứng |
| Deploy staging có tác động bên ngoài, deploy production, tạo tài nguyên trả phí | Cần phê duyệt trước |
| Chuyển sprint hoặc tiếp tục qua điểm review do người dùng đặt | Cần xác nhận |

Không xin lại khi hành động đã được cho phép rõ ràng và vẫn đúng phạm vi. Không suy diễn quyền deploy từ quyền viết code. Sau Task báo tệp thay đổi, kiểm thử và kết quả thật, phần chưa kiểm chứng, ảnh hưởng dependency, DB, API, rủi ro và bước tiếp theo. Không thêm comment trong code để lưu ghi chú cho agent sau.
