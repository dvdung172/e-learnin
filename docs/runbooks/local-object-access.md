# S2-04 · Kiểm tra quyền theo đối tượng

[F04](../07-feature-acceptance.csv) áp dụng cho các thao tác video hiện có. Không có endpoint F04 riêng. Kiểm tra ở API dựa vào dữ liệu hiện hành trong PostgreSQL, kể cả khi người dùng gửi lại cùng Idempotency-Key. Xem [danh sách API](../07-api-acceptance.csv) và [phạm vi Sprint 2](../sprint-2-api-readiness.md).

## Ma trận quyền

| Thao tác                            | Điều kiện cấp quyền                                                                                                                           | Khi từ chối                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| API-38 · Tạo hoặc lấy lại phiên tải | INSTRUCTOR đang hoạt động, sở hữu khóa chưa bị chặn, đúng bản DRAFT và bài thuộc bản đó. Gửi lại phải còn khớp phiên và nguồn                 | 403 FORBIDDEN khi thiếu quyền                                                      |
| API-39, API-41 · Ký phần, hoàn tất  | Cùng điều kiện như trên. Đúng người khởi tạo, video thuộc bài, phiên và bucket khớp, nguồn còn LIVE                                           | 403 FORBIDDEN hoặc 404 VIDEO_NOT_FOUND. Không trả URL                              |
| API-42 · Trạng thái                 | Giảng viên sở hữu, OPERATOR hoặc REVIEWER đang được giao đúng bản IN_REVIEW. Video còn gắn với bài thuộc bản hợp lệ                           | 404 VIDEO_NOT_FOUND                                                                |
| API-47 · PREVIEW                    | Giảng viên sở hữu hoặc người duyệt khác chủ với phân công OPEN trên đúng bản IN_REVIEW. Nguồn đã hoàn tất và có playlist của lượt xử lý thắng | 403 NO_ACCESS nếu sai quyền. 409 NOT_READY nếu được phép nhưng nguồn chưa sẵn sàng |
| API-47 · LEARN                      | STUDENT ghi danh còn hiệu lực, đúng bản PUBLISHED, đúng bài và nguồn sẵn sàng                                                                 | 403 NO_ACCESS nếu sai quyền, không cấp cookie phát và không cập nhật tiến độ       |

ADMIN không tự có quyền dạy, duyệt hoặc học. OPERATOR chỉ có quyền xem trạng thái theo vai trò vận hành. Người có nhiều vai trò vẫn phải đáp ứng điều kiện của thao tác cụ thể. Phiên hết hạn hoặc tài khoản đã khóa bị chặn tại guard với 401 SESSION_EXPIRED. Khóa học bị chặn, bản ARCHIVED hay REMOVED và video đang dọn không được cấp quyền phát mới.

## Tái hiện trên local

Dùng [môi trường kiểm thử](ci.md) với Docker, Chrome và FFmpeg. Chạy lần lượt từ gốc repo trên dữ liệu tạm.

```sh
pnpm check
pnpm api:test:db
pnpm events:test
pnpm video:test
pnpm coverage
```

- [Kiểm tra vai trò và OpenAPI](../../apps/api/test/http.test.mjs) đối chiếu các vai trò kết hợp, lỗi phiên và mã từ chối theo hành động.
- [Tải lên](../../apps/api/test/upload-access.mjs) dùng PostgreSQL thật và kho lưu trữ mô phỏng để đổi quyền chính xác ở ranh giới gọi dịch vụ ngoài. Tráo bài, bản, video và phiên giữa hai chủ. So sánh dữ liệu, số lần gọi kho và kết quả khi mất quyền. Hai kết nối PostgreSQL kiểm chứng việc giữ khóa tài khoản và vai trò đến cuối giao dịch.
- [Xem và theo dõi trạng thái](../../apps/api/test/video-access.mjs) gọi API bằng phiên thử với [fixture](../../apps/api/test/video-access-fixture.mjs) và nguồn sự kiện Keycloak mô phỏng. Kiểm tra đổi người duyệt, tái sử dụng video trên bản mới, thu hồi ghi danh, khóa tài khoản và chặn khóa học. Đối chiếu cookie, phản hồi, tiến độ và dữ liệu chống lặp.
- [Sự kiện](../../tests/integration/events.integration.mjs) và [video riêng tư](local-video.md) kiểm tra hồi quy đường đi từ xác minh nguồn tới RabbitMQ, FFmpeg và phát HLS trong Chrome.

## Khi quyền thay đổi giữa chừng

[Kiểm tra tài khoản](../../apps/api/src/identity/object-access.ts) giữ khóa chia sẻ trong giao dịch cấp quyền. Khi gọi kho ngoài giao dịch, API đối chiếu lại trước khi lưu phiên, trả URL hoặc lên lịch xử lý. [Xác minh nguồn](../../packages/video/src/source.ts) dùng chung cho API và thông báo nền. Nếu giảng viên mất quyền trong lúc khởi tạo multipart, API yêu cầu hủy lần khởi tạo đó.

Nếu tệp đã tới kho trước khi quyền bị thu hồi, phiên có thể ở COMPLETING và nguồn ở UPLOADING. Đối chiếu mã tương quan, người khởi tạo, chủ khóa, trạng thái bản và quyền hiện hành. Kiểm tra job và outbox trước khi xử lý lại. Không ép chuyển VERIFIED, tự cấp lại quyền hay phát lệnh thủ công. Giữ nguồn riêng tư và chuyển trường hợp cần dọn cho người vận hành theo quy trình đã duyệt. Không ghi URL ký, cookie hay khóa kho vào báo cáo.

Quyền mới bị chặn khi kiểm tra thất bại. URL tải đã cấp có hạn 300 giây và cookie phát đã cấp có hạn 120 giây theo cấu hình hiện tại. Thời gian thu hồi thực tế trên CDN cần được đo trước khi phát hành. Nếu phát hiện cấp sai quyền, dừng đường cấp quyền bị ảnh hưởng và theo [quy trình bảo mật](../../SECURITY.md). Khi quay lui cần đối chiếu cả API lẫn background và kiểm tra lại quyền trước khi mở truy cập. Không có migration hoặc dependency mới.

## Nghiệm thu local

Bản làm việc trên `3998baf` ngày 30/12/2026, macOS, Node 26.10.0, pnpm 12.25.1. Trên bản cũ, năm tình huống gửi lại yêu cầu giữ chỗ sau thay đổi quyền hoặc trạng thái và một tình huống mất quyền lúc khởi tạo multipart không bị từ chối. Bản sửa đạt cả sáu tình huống. `pnpm api:test:db` đạt 25/25, `pnpm events:test` đạt 15/15, `pnpm video:test` đạt 2/2.

Để đo thêm các nhánh quyền với DB thật sau khi build, chạy từ `apps/api`.

```sh
node --test --experimental-test-coverage --test-coverage-include-all --test-coverage-include='dist/**/*.js' --test-coverage-include='../../packages/video/dist/**/*.js' test/http.test.mjs test/postgres.integration.mjs
```

Lần đo kết hợp đạt 36/36 bài, gồm 11 bài HTTP và 25 bài DB ở trên. Coverage dòng đạt 87,20%, nhánh đạt 83,79% trên JS đã biên dịch của API và package video. Ba tệp kiểm tra quyền mới đạt 100% dòng, từ 86,21% đến 100% nhánh. Khi lượt phát mới thay lượt cũ, gửi lại khóa cũ trả 409 IDEMPOTENCY_CONFLICT. Khi ghi danh bị thu hồi, cả hai khóa đều trả 403 NO_ACCESS và không ghi tiến độ.

Phép đo riêng `pnpm coverage` không chạy bộ tích hợp. Kết quả dòng trên toàn backend và packages là 38,95%, logic web là 31,03%. Hai chỉ số này không phản ánh riêng mã mới và chưa đạt mục tiêu chung của [quy tắc kiểm thử](../rules/11-testing.md).

Chưa kiểm chứng R2 và CDN thật, tải đồng thời ở quy mô triển khai hoặc runner Linux. Bài thử LEARN đã đối chiếu tiến độ lúc mở lượt. Kiểm thử ghi tiến độ qua API-50 thuộc Sprint 5. Kết quả phục vụ review S2-04, chưa phải phê duyệt phát hành.
