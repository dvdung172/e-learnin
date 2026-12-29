# 12 · Git và review

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| GIT-001 | MUST | Dùng nhánh ngắn từ main, ví dụ feat/s1-01-project-setup hoặc fix/upload-session-expiration. Tích hợp qua PR. |
| GIT-002 | MUST NOT | Push trực tiếp lên main hoặc force push nhánh dùng chung. |
| GIT-003 | MUST NOT | Tự reset --hard, git clean, xóa nhánh, ghi đè thay đổi chưa commit hay bỏ tệp chưa được theo dõi của người khác. |
| GIT-004 | MUST NOT | Commit secret, node_modules, build output, tệp tạm hoặc video lớn. |
| GIT-005 | MUST | Mỗi commit tập trung một thay đổi có ý nghĩa. Dùng Conventional Commits bằng tiếng Anh. |
| GIT-006 | MUST | Dùng [mẫu PR](../../.github/pull_request_template.md), nêu phạm vi, test, rủi ro, cách phục hồi và người review. |
| GIT-007 | MUST | Yêu cầu review thay đổi quan trọng. Chỉ merge khi kiểm tra bắt buộc đạt và xử lý hết lỗi chặn. |
| GIT-008 | MUST | Đối chiếu diff, staged diff và tệp mới trước bàn giao. AI chỉ thực hiện thao tác Git có phê duyệt theo [ma trận](17-ai-agent.md). |

## Quy ước commit

Mẫu `type(scope): short English description`. Dùng feat, fix, refactor, perf, test, docs, build, ci, chore hoặc revert. Ví dụ `fix(processing): reject expired attempts`. Thay đổi phá tương thích cần mô tả migration và phê duyệt trước khi merge.

## Phân công review

Khi có tài khoản thật, thay toàn bộ chủ thể trong [mẫu CODEOWNERS](../templates/CODEOWNERS.example) bằng người hoặc nhóm có quyền phù hợp, kiểm tra từng đường dẫn rồi đặt tại .github/CODEOWNERS. Trước đó chỉ định thủ công trên PR. Áp dụng bảo vệ nhánh và kiểm tra bắt buộc qua cài đặt repository sau khi có remote và quyền quản trị. Mẫu chưa kích hoạt review tự động.
