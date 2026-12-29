# 09 · Video, FFmpeg và phân phối

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| VIDEO-001 | MUST NOT | Chuyển byte video lớn qua API nghiệp vụ. |
| VIDEO-002 | MUST | Ký UploadPart trực tiếp tới R2 theo nguồn, phiên và số phần. Đối chiếu ListParts, quyền và digest khi tiếp tục. |
| VIDEO-003 | MUST NOT | Thực thi FFmpeg trong HTTP request. |
| VIDEO-004 | MUST NOT | Cấp credential DB cho Worker. |
| VIDEO-005 | MUST | Mỗi Job nhận tối đa một lệnh, kết thúc sạch khi không có việc. |
| VIDEO-006 | MUST | Claim bền vững trước xử lý. Xác minh danh tính Pod và generation. |
| VIDEO-007 | MUST | Chỉ ACK sau claim hoặc xác nhận lệnh cũ bền vững. Chưa rõ quyết định thì đối chiếu, không tự chạy. |
| VIDEO-008 | MUST | Gửi heartbeat có seq và tiến độ thật, giới hạn lease theo deadline. |
| VIDEO-009 | MUST | Dừng cả nhóm tiến trình khi mất quyền hoặc không thể gia hạn an toàn. |
| VIDEO-010 | MUST | Tách tiền tố tạm theo video, profile, job và attempt. |
| VIDEO-011 | MUST NOT | Ghi đè bộ thắng. Kiểm tra chủ và generation trước commit, vùng cuối không cho Job ghi. |
| VIDEO-012 | MUST NOT | Upscale. R1 chỉ tạo các mức 360p, 480p, 720p mà nguồn hỗ trợ, giữ tỷ lệ hình. |
| VIDEO-013 | MUST | Đối chiếu digest, quét an toàn, dùng ffprobe xác minh luồng thật và xử lý cả nguồn không tiếng. |
| VIDEO-014 | MUST NOT | Ghép input người dùng vào shell. Dùng chương trình và danh sách tham số kiểm soát được. |
| VIDEO-015 | MUST | Cấu hình timeout, kiểm tra không tiến triển và giới hạn CPU, RAM, đĩa. |
| VIDEO-016 | MUST NOT | Công nhận COMPLETED nếu thiếu variant, segment, thumbnail, manifest hoặc bằng chứng bắt buộc. Ghi báo cáo cuối. |
| VIDEO-017 | MUST NOT | Phát nội dung chưa xác minh. Xem thử cần quyền riêng, không tạo tiến độ. |
| VIDEO-018 | MUST NOT | Công khai bucket R2 hoặc cấp quyền đọc toàn kho. |
| VIDEO-019 | MUST | Xác minh quyền trước cache kể cả GET, HEAD, Range. Giới hạn cookie đúng bộ phát hoặc tệp. Chặn báo cáo và staging. |
| VIDEO-020 | MUST NOT | Chuyển mã lại chỉ vì callback hoặc thông báo lỗi. Đối chiếu báo cáo trước. |
| VIDEO-021 | MUST | Dọn thư mục tạm, phiên bỏ dở và đầu ra không dùng, theo dõi ca dọn lỗi. |
| VIDEO-022 | MUST | Kiểm tra tham chiếu bản đang duyệt, đã duyệt và đang phát, vô hiệu quyền ghi trước khi xóa. |
| VIDEO-023 | MUST | Đặt maxReplicaCount theo sức chứa đo được, ResourceQuota và ngân sách. |
| VIDEO-024 | MUST NOT | Cho Job media chạy trên node API ngoài môi trường local được cấu hình rõ. |

Quản lý heartbeat, retry, timeout, TTL, bitrate và cấu hình FFmpeg ở cấu hình có kiểu và profile có phiên bản. Xem [Phase 4](../04-event-driven-video-processing.md) và [ngân sách Phase 6](../06-cloud-cost-break-even.md). Thông số thử nghiệm chưa phải cam kết production.
