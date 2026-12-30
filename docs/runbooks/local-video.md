# Task 8 · Kiểm thử video riêng tư

Xem [ma trận quyền theo đối tượng](local-object-access.md) để thử các trường hợp đổi chủ, mất quyền và sai phiên bản.

## Chạy thử

Dùng Node và pnpm của workspace, Docker, Chrome, FFmpeg có libx264 và ffprobe trên PATH. Chừa cổng loopback 25183 và đủ bộ nhớ cho Docker, riêng ClamAV có giới hạn 3 GiB. Trên ARM cần hỗ trợ chạy image amd64. Từ thư mục gốc chạy `pnpm install --frozen-lockfile`, sau đó `pnpm video:test`. Chỉ chạy một phiên cùng lúc.

Bài thử tự tạo dữ liệu, phiên giảng viên, cặp khóa P-256 và thông tin kết nối tạm. Không cần tài khoản Cloudflare hoặc Keycloak cho bài thử này. Docker tải image khi thiếu. FreshClam cần kết nối mạng để cập nhật chữ ký. Các container PostgreSQL, RabbitMQ, RustFS và ClamAV được dừng sau thử nghiệm. Volume `elearn-task8-clamdb` giữ chữ ký cho lần sau. Nếu đã có clamd trên loopback, có thể đặt `CLAMD_PORT` cho riêng lệnh thử. Worker từ chối chữ ký cũ hơn bảy ngày.

## Đường đi của một video

1. Chrome mở bản nháp thuộc giảng viên. Dưới `/api/v1`, gọi `POST videos/upload-session` với If-Match và Idempotency-Key. Các lệnh POST từ trình duyệt cần phiên, Origin hợp lệ và X-CSRF-Token. Bài học phải chưa gắn video.
2. `POST videos/:id/parts/sign` cấp URL cho từng phần. Chrome PUT trực tiếp tới kho nguồn. `POST videos/:id/complete` kiểm tra danh sách phần, hoàn tất multipart và đối chiếu HEAD. Cùng một nguồn đã xác minh chỉ tạo một lệnh và một outbox. `GET videos/:id/status` trả trạng thái cho người có quyền.
3. Background chuyển lệnh tới RabbitMQ. Job nhận một lệnh, gọi Processing API nội bộ để claim rồi mới ACK. Job chỉ nhận thông tin kết nối broker, quyền gọi API nội bộ và cổng clamd. API cấp URL ngắn hạn cho nguồn và từng tệp staging. Job kiểm tra SHA-256, quét, chạy ffprobe và FFmpeg trong thư mục tạm riêng, gửi heartbeat và báo cáo.
4. Processing API kiểm tra chủ sở hữu, generation, lease, báo cáo, danh sách tệp, nội dung playlist và mã băm. Chỉ một attempt được ghi nhận cùng bộ asset trong giao dịch PostgreSQL. Không thay đổi schema. Gọi lại finish với cùng báo cáo phải trả thành công mà không tạo thêm lịch sử hoàn tất.
5. `POST lessons/:id/playback` kiểm quyền theo PREVIEW hoặc LEARN và cấp cookie HttpOnly giới hạn đường dẫn trong 120 giây. Media Edge kiểm chữ ký trước khi đọc master, variant, segment hoặc ảnh. Không phục vụ staging hay báo cáo.

## Phạm vi và vận hành

- Profile thử nghiệm hls-r1-v1 nhận MP4 H.264 ngang, có thể kèm AAC, tối đa 32 MiB và 60 giây. Mỗi phần tối đa 8 MiB. Các mức 360p, 480p và 720p phụ thuộc độ phân giải nguồn. Segment mục tiêu 4 giây. FFmpeg chạy ngoài tiến trình API.
- RustFS 1.0.0-alpha.85 thay cho R2 trong bài thử. Sự kiện CompleteMultipartUpload được tạo từ metadata thực của object để thử giao trùng. Middleware Vite gọi cùng hàm xử lý Media Edge với binding local. Chrome phải phát qua mốc 0,5 giây, yêu cầu nặc danh phải bị từ chối. Kiểm tra log theo correlationId, không ghi cookie, khóa hay URL ký.
- Cấu hình thật tắt mặc định. API cần AUTH_ENABLED và VIDEO_ENABLED, endpoint HTTPS R2, hai bucket riêng tư khác nhau, khóa S3 và MEDIA_PRIVATE_KEY_BASE64 chứa PEM PKCS#8 mã hóa base64. Chỉ cấp cho Edge khóa công khai SPKI dạng PEM và binding OUTPUT. Web cần WEB_UPLOAD_ORIGIN khớp origin đích, CORS của nguồn cho phép PUT từ web. Không sao chép toàn bộ môi trường API sang Job.
- Background chỉ bật pull khi có CF_QUEUE_ID, cần CF_ACCOUNT_ID và CF_QUEUE_TOKEN. Dùng [thông báo R2](https://developers.cloudflare.com/r2/buckets/event-notifications/) cho prefix nguồn và [pull consumer](https://developers.cloudflare.com/queues/configuration/pull-consumers/). Chỉ ACK sau khi đối chiếu nguồn. Chưa xác minh trên dịch vụ Cloudflare thật.
- Bài thử khởi động Processing API trên loopback, gắn danh tính thử nghiệm với bearer tạm và chạy Job bằng tiến trình Node. Chưa kiểm chứng TokenReview, KEDA, giới hạn Pod hoặc triển khai K3s. Không dùng thiết lập này để xử lý nội dung công cộng.
- Khi lỗi quét hoặc mất lease, kiểm tra trạng thái attempt, chữ ký clamd và object theo correlationId. Không tự gán bộ thắng hoặc phát lại lệnh bằng tay. Việc tự phục hồi sau ACK và dọn staging còn sót cần được kiểm chứng riêng. Để ngừng PoC, tắt VIDEO_ENABLED, bỏ CF_QUEUE_ID và khởi động lại dịch vụ liên quan. Giữ bucket riêng tư, thu hồi khóa thử nghiệm nếu đã cấp.

## Biên bản nghiệm thu local

Trên macOS ARM64 với Node 26, FFmpeg 9.0.2, Docker và Chrome, `pnpm video:test` đạt hai bài thử. Mẫu 720p không tiếng dài sáu giây tạo ba variant và JPEG. API trả 200 sau khi tiến trình FFmpeg bắt đầu. Chrome phát được HLS, Range hợp lệ trả 206, Range đảo chiều trả 416. Yêu cầu thiếu quyền hoặc dùng cookie cho attempt khác trả 403. Gửi lại báo cáo đúng vẫn chỉ có một lần chuyển COMPLETED. Báo cáo sai digest hoặc generation bị từ chối. Mẫu 480p AAC chỉ tạo 360p và 480p. Tệp MP4 hỏng bị từ chối.

Các lệnh hồi quy đạt gồm `pnpm events:test` (15), `pnpm db:test` (8), `pnpm api:test:db` (3) và `pnpm web:test` (6). `pnpm check` đạt với cảnh báo có sẵn về độ phức tạp, độ dài và kích thước gói HLS. `pnpm audit` và Gitleaks trên thay đổi không báo phát hiện. Bằng chứng này chỉ áp dụng cho môi trường local.
