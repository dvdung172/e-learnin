# 02 · Quy chuẩn code và đặt tên

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| CODE-001 | MUST | Mỗi hàm có một trách nhiệm chính và tên mô tả hành vi. |
| CODE-002 | SHOULD | Ưu tiên early return để giảm lồng điều kiện. |
| CODE-003 | MUST NOT | Rải số nghiệp vụ trong code. Dùng hằng có tên hoặc cấu hình đã xác thực. |
| CODE-004 | MUST NOT | Để code chết, import và export thừa. |
| CODE-005 | MUST NOT | Giữ code cũ dưới dạng comment. Dùng lịch sử Git khi cần đối chiếu. |
| CODE-006 | MUST NOT | Dùng console.log trong ứng dụng production. Dùng logger có cấu trúc. |
| CODE-007 | MUST NOT | Nuốt exception bằng catch rỗng. Xử lý, chuyển lỗi hoặc báo đúng tầng. |
| CODE-008 | MUST NOT | Viết comment trong code. Đặt giải thích ngoài code theo phạm vi bên dưới. |
| CODE-009 | MUST | Ghi việc tồn đọng trong Task hoặc issue có mã, người xử lý và điều kiện hoàn tất. |
| CODE-010 | SHOULD | Dùng tên miền nghiệp vụ thay cho data1, obj và temp2 khi biết ý nghĩa. |
| CODE-011 | SHOULD | Dùng lại chức năng phù hợp của thư viện đã có trước khi tự xây thêm. |
| CODE-012 | MUST NOT | Refactor hoặc format ngoài phạm vi nếu không cần để hoàn thành Task. |

## CODE-008 · Không comment trong code

Áp dụng cho mọi code mới hoặc chỉnh sửa do đội và AI viết, kể cả test, migration SQL, script, JSX, HTML, CSS, Dockerfile, YAML, Helm, Terraform, cấu hình và ví dụ code mới trong tài liệu. Cấm comment đầu file, cuối dòng, khối, JSDoc, TSDoc, TODO, FIXME, code bị comment-out, chỉ thị tắt lint, ép TypeScript hoặc bỏ coverage bằng comment. Không dùng docstring hay chuỗi vô hiệu để lách quy tắc.

Diễn đạt ý định bằng tên tiếng Anh, cấu trúc, kiểu và tên test. Ghi lý do ở Markdown, ADR, hợp đồng hoặc PR. Giữ dữ liệu thực như URL, chuỗi chứa ký hiệu comment và cú pháp bắt buộc của trình thông dịch. Không quét bằng cách tìm chuỗi đơn thuần.

Không tự sửa nguồn bên thứ ba, tệp sinh tự động hoặc xóa thông báo bản quyền. Nếu generator sinh comment trong code sở hữu, cấu hình lại generator hoặc báo xung đột để chủ dự án quyết định. Giữ nguyên hồ sơ Phase 1–7. Khi chuyển SQL mẫu thành migration mới, đưa diễn giải ra tài liệu và giữ nguyên hành vi SQL. Không dọn hàng loạt tệp cũ ngoài Task.

## Ngôn ngữ và tên

Code, định danh, tên test, trường API, DB, error code và commit viết bằng tiếng Anh. Giao diện, tài liệu nghiệp vụ và trao đổi viết bằng tiếng Việt. Tài liệu kỹ thuật dùng tiếng Việt và giữ thuật ngữ tiếng Anh khi cần.

| Phạm vi | Quy ước | Ví dụ |
|---|---|---|
| Biến, hàm, JSON | camelCase | createUploadSession, videoId |
| Boolean | is, has, can, should | isVideoReady |
| Class, interface, type | PascalCase | VideoRepository |
| Hằng toàn cục, env, error code | UPPER_SNAKE_CASE | MAX_UPLOAD_SIZE |
| Thư mục, file TS, endpoint | kebab-case, hậu tố theo vai trò | video-processing, video.service.ts, upload-session |
| React component và hook | PascalCase, use + camelCase | VideoPlayer.tsx, useVideoPlayer.ts |
| Bảng và cột | snake_case, bảng số nhiều theo schema duyệt | video_assets, created_at |
| Sự kiện và queue | dot.case có phiên bản theo hợp đồng | video.source.verified, video.transcode.v1 |
| Package | scoped kebab-case | @elearn/contracts |

## Ngưỡng cảnh báo

Hàm 50 dòng, file 300 dòng, 4 tham số, độ sâu 3, cyclomatic complexity 10 và chiều rộng mục tiêu 100 ký tự. Đây là SHOULD. Khi vượt, xem lại trách nhiệm và ghi lý do trong PR nếu giữ. Không chia nhỏ máy móc. Có thể điều chỉnh cảnh báo độ dài đối với migration, fixture và output tạo tự động.
