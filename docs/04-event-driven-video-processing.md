# Phase 4 · Xử lý video theo sự kiện

**Đề xuất v0.1 · K3s trên VPS**  
Kế thừa [BRD](01-business-analysis.md), [phạm vi R1](02-feature-design-mvp.md) và [kiến trúc Phase 3 v0.2](03-system-architecture.md). Tài liệu mở rộng mục 12 và đặc tả mục 13–14. Phạm vi chính là F14–25, kết nối với F11–13, F28–35 và F38–40.

**Quyết định cốt lõi** — RabbitMQ giữ lệnh đến khi Processing đã ghi bền vững người nhận việc trong PostgreSQL. Từ lúc Job gửi ACK, Processing phải phát hiện và phục hồi công việc mất liên lạc. KEDA chỉ tạo Job theo tải. Không có thành phần nào đảm bảo FFmpeg chỉ chạy đúng một lần trong mọi sự cố. Hệ thống đảm bảo chỉ một bộ kết quả hợp lệ được công nhận cho mỗi công việc.

**Quy ước** — Kiến trúc và quy tắc nghiệp vụ theo bản đã duyệt. Tên sự kiện, thời hạn, cấu hình hàng đợi, thông số mã hóa và số lần thử trong tài liệu này là đề xuất thử nghiệm. Kết quả đã đo trên máy cục bộ ghi riêng ở mục 14.5. Chưa có số đo năng lực VPS.

## 12. Luồng xử lý chi tiết

### 12.1. Tải lên trực tiếp và phục hồi

| Phương án | Khi nào phù hợp | Lợi ích | Chi phí và giới hạn |
|---|---|---|---|
| Single PUT | Tệp nhỏ có thể gửi lại toàn bộ, ví dụ tài liệu | Một lần truyền, ít trạng thái | Đứt mạng phải gửi lại. Cần kiểm tra sau ghi và tránh ghi đè khi URL còn hạn |
| Multipart | Video R1 | Truyền song song có giới hạn, thử lại từng phần | API phải quản lý phiên, danh sách phần, hoàn tất và dọn phần bỏ dở |
| Resumable trên multipart | Mọi video R1, kể cả khi tải lại trang | Phục hồi từ bằng chứng phía R2, giảm dung lượng gửi lại | Cần nhận dạng đúng tệp, lưu kế hoạch và cho chọn lại tệp. Đây là hành vi ứng dụng xây trên multipart, không phải một kiểu PUT riêng |

**Đề xuất phiên tải**

1. Chủ khóa mở bài được phép sửa. API xác định khóa từ bài, kiểm tra quyền, hạn mức, khả năng nhận định dạng và tạo videoId cho bản nguồn bất biến. Lưu kích thước theo byte, kế hoạch phần, digest dự kiến và correlationId. Sinh key dạng `incoming/videos/{videoId}/{sessionId}/source` từ mã hệ thống. Không dùng tên người dùng nhập làm đường dẫn. Tạo multipart upload qua API tương thích S3 của R2. Nếu gọi thành công nhưng chưa lưu được upload ID, tác vụ dọn phải tìm và hủy phiên mồ côi.
2. Chọn kích thước phần P từ kích thước S. Khởi điểm P = max(16 MiB, làm tròn lên MiB của S/10.000), kiểm tra lại giới hạn R2 trước khi cấp phiên. Các phần có độ dài bằng nhau trừ phần cuối, đánh số từ 1. Với 1 GiB và 16 MiB có 64 phần. Thử ba phần song song, giảm khi mạng yếu. [R2 multipart](https://developers.cloudflare.com/r2/objects/multipart-objects/) nêu giới hạn 10.000 phần, 5 MiB đến 5 GiB mỗi phần trừ ngoại lệ tối thiểu của phần cuối. Đây không phải giới hạn sản phẩm.
3. Để phát hiện chọn nhầm tệp cùng tên và cùng kích thước, trình duyệt đọc tuần tự trong Web Worker, tính SHA-256 theo luồng cho toàn tệp và từng phần trước khi cấp lượt gửi đầu. Không giữ cả tệp trong RAM. Đổi lại cần thêm một lượt đọc cục bộ. Lưu digest, không lưu nội dung vào DB. Khi tiếp tục, so lại danh tính trước khi ghép phần. Digest phía client giúp kiểm tra tính nhất quán, không chứng minh tệp an toàn.
4. API ký UploadPart theo đúng endpoint R2, key, upload ID và số phần, chỉ cấp cho nhóm sắp truyền. CORS cho phép origin ứng dụng, PUT, header cần ký và expose ETag. Không lưu URL ký vào log, hàng đợi hay bộ nhớ lâu dài. Trình duyệt lưu số phần, kích thước, ETag và trạng thái đã xác nhận. Thử URL 15 phút, phiên 24 giờ. Khi URL hết hạn mà phiên còn hiệu lực, xác thực lại và ký phần thiếu. Cấu hình dọn multipart trên R2 dài hơn cửa sổ phục hồi. [Presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/).
5. Khi tiếp tục, API gọi ListParts có phân trang. Chỉ tính mỗi phần hợp lệ một lần. Không tin tỷ lệ do client báo. Nếu ETag và kích thước không khớp bằng chứng đã ghi, đối chiếu hoặc gửi lại phần nghi vấn. Không coi ETag multipart là SHA-256. Không giả định mọi header checksum của SDK đều được R2 hỗ trợ. Kiểm tra tương thích trước khi buộc ký header.
6. Khi đủ phần, khóa logic phiên bằng một chuyển trạng thái có điều kiện, kiểm tra lại chủ, bản, hạn và ý định hủy. Gọi CompleteMultipartUpload với danh sách phần theo thứ tự, ngoài giao dịch DB. Nếu mất phản hồi, HEAD đúng key trước khi thử lại. Nếu tệp đã tồn tại đúng kích thước và metadata thì dùng chung nghiệp vụ xác nhận. Nếu chưa có thì đối chiếu upload ID và ListParts. Không tạo tệp thứ hai vì một timeout.
7. Nếu đóng trang sau phần cuối và chưa gửi yêu cầu hoàn tất thì chưa có sự kiện tạo đối tượng. CronJob tìm phiên còn hạn, đủ ý định tải, kế hoạch, digest và bằng chứng phần. Chỉ hoàn tất thay khi xác minh được. Nếu thiếu thông tin, yêu cầu tiếp tục và không tự công bố thành công. Khi hủy, chặn ký mới, gọi AbortMultipartUpload và kiểm kê cả trường hợp Complete chạy đồng thời. Tệp đến sau hủy không được xếp việc.
8. UPLOADED nghĩa là đã nhận đủ đối tượng đúng phiên theo HEAD và bằng chứng tải. Toàn vẹn nội dung được kiểm tra lần nữa bằng SHA-256 trong lúc Job tải về, trước quét và giải mã. Sai digest chuyển lỗi nguồn. UI phải tách “Đã nhận tệp” khỏi “Sẵn sàng”.

### 12.2. Sơ đồ trình tự

```mermaid
sequenceDiagram
  actor I as Giảng viên
  participant A as API và Processing
  participant R as R2 nguồn
  participant Q as Cloudflare Queues
  participant B as Consumer và Relay trong K3s
  participant D as PostgreSQL
  participant M as RabbitMQ
  participant K as KEDA và K3s
  participant J as Job FFmpeg
  participant O as R2 kết quả
  I->>A: Xin phiên theo bài và tệp
  A->>R: CreateMultipartUpload
  A-->>I: Kế hoạch và URL ký từng phần
  loop Phần còn thiếu
    I->>R: UploadPart trực tiếp
    R-->>I: ETag
  end
  I->>A: Yêu cầu hoàn tất
  A->>R: ListParts và CompleteMultipartUpload
  par Xác nhận từ API
    A->>R: HEAD đối tượng
    A->>D: Xác minh và ghi outbox nếu chưa có
  and Sự kiện nguồn
    R-->>Q: CompleteMultipartUpload
    B->>Q: Pull có thời hạn ẩn
    Q-->>B: Envelope và lease_id
    B->>R: HEAD theo phiên
    B->>D: Cùng nghiệp vụ xác minh và chống trùng
    B->>Q: ACK sau commit
  end
  B->>D: Nhận mục outbox đến hạn
  B->>M: Publish persistent, mandatory
  M-->>B: Confirm và không bị trả lại
  B->>D: Ghi đã phát nếu trạng thái còn phù hợp
  K->>M: Đo ready
  K->>J: Tạo Job khi còn chỗ
  J->>M: Nhận một delivery
  J->>A: Xin nhận việc theo commandId và Pod UID
  A->>D: Ghi attempt, chủ và hạn trong giao dịch
  A-->>J: Quyết định bền vững
  alt Được nhận việc
    J->>M: ACK trên channel nhận
    J->>R: Đọc nguồn theo quyền giới hạn
    loop Trong khi tải, quét, chuyển mã và ghi kết quả
      J->>A: Heartbeat kèm attempt và tiến độ
      A-->>J: Hạn mới hoặc yêu cầu dừng
    end
    J->>O: Segment, ảnh, playlist và báo cáo cuối
    J->>A: Báo hoàn tất với mã lần thử
    A->>O: Xác minh báo cáo và tài sản
    A->>D: Công nhận kết quả và outbox thông báo
    A-->>J: Xác nhận kết quả
  else Lệnh trùng hoặc đã hủy có bằng chứng
    J->>M: ACK rồi kết thúc
  else Chưa biết giao dịch nhận việc thành công
    J->>M: Đóng channel không ACK
  end
```

Sơ đồ thể hiện đường bình thường. Nếu API mất phản hồi hoặc sự kiện đến trước API, cả hai vẫn dùng một nghiệp vụ xác minh. Đối chiếu định kỳ là đường phục hồi thứ ba. Sau COMPLETED, chủ khóa có thể xem trước. Phát cho học viên còn cần duyệt, xuất bản và kiểm tra quyền. Cloudflare Worker xác minh quyền trước cache, đọc R2 kết quả qua binding khi cache miss. Không đẩy tệp vào CDN từ Job.

### 12.3. Hợp đồng thông điệp

**Biên Cloudflare** — Lọc bucket nguồn và tiền tố incoming/videos/ với action CompleteMultipartUpload. Chỉ thêm PutObject nếu mở đường single PUT. Không đăng ký bucket kết quả. Consumer trong K3s pull qua HTTPS, giải mã body theo định dạng envelope, lấy action, bucket, object.key, object.size, object.eTag và eventTime. Lấy mã vận chuyển và lease_id từ envelope nếu có, không dùng lease_id làm mã sự kiện. courseId, videoId, correlationId và cấu hình lấy từ phiên tin cậy. [R2 Event Notifications](https://developers.cloudflare.com/r2/buckets/event-notifications/) và [Cloudflare Queues HTTP pull](https://developers.cloudflare.com/queues/configuration/pull-consumers/).

**Sự kiện nội bộ đã chuẩn hóa** — Ví dụ minh họa sau khi xác minh, không phải payload gốc R2. Sự kiện được lưu cho truy vết. Relay chỉ chuyển lệnh cần thực thi vào RabbitMQ.

```json
{
  "eventId": "evt_01",
  "eventType": "video.source.verified",
  "eventVersion": 1,
  "videoId": "vid_42",
  "courseId": "course_7",
  "objectKey": "incoming/videos/vid_42/up_13/source",
  "bucket": "elearn-source",
  "fileSize": 1073741824,
  "contentType": "video/mp4",
  "createdAt": "2026-01-15T08:00:00Z",
  "correlationId": "corr_42",
  "uploadSessionId": "up_13",
  "profileVersion": "hls-r1-v1"
}
```

| Trường | Kiểu, ý nghĩa và kiểm tra |
|---|---|
| eventId, eventType, eventVersion | Chuỗi duy nhất của sự kiện logic, tên sự kiện và số nguyên phiên bản dương. Khi phát lại giữ nguyên eventId. Phiên bản chưa hỗ trợ đưa cách ly |
| videoId, courseId, uploadSessionId | Chuỗi định danh bất biến. Đối chiếu đúng phiên, quan hệ khóa và bài, không tin mã trong tên tệp |
| objectKey, bucket | Chuỗi khớp chính xác vị trí do API cấp. Không cho URL, đường dẫn tùy ý hoặc chuyển sang bucket khác |
| fileSize, contentType | Số nguyên byte dương khớp HEAD và kế hoạch. MIME mới là thông tin khai báo, định dạng thực phải qua kiểm tra |
| createdAt, correlationId | Thời điểm UTC RFC 3339 khi ghi sự kiện và mã nối xuyên luồng. Lưu riêng thời điểm R2 phát, thời điểm nhận và commit, không sắp thứ tự theo đồng hồ client |
| profileVersion | Phiên bản bất biến của chính sách chất lượng, template mã hóa và kiểm tra. Ghi cả image digest thực tế trong báo cáo |

**Lệnh RabbitMQ** — Nội dung nhỏ, dùng tham chiếu thay vì URL ký. Đặt AMQP message_id bằng commandId, correlation_id bằng correlationId, content_type là application/json.

```json
{
  "commandId": "cmd_42_1",
  "commandType": "video.transcode.requested",
  "commandVersion": 1,
  "jobId": "job_42",
  "generation": 1,
  "videoId": "vid_42",
  "profileVersion": "hls-r1-v1",
  "causationId": "evt_01",
  "correlationId": "corr_42",
  "createdAt": "2026-01-15T08:00:01Z"
}
```

- Một job logic cho cặp (videoId, profileVersion). generation tăng khi Processing quyết định cấp một lượt chạy mới. Một commandId cho mỗi (jobId, generation). Phát lại do mất confirm giữ nguyên cả hai. attemptNo chỉ cấp khi claim thành công. Không dùng cờ redelivered thay cho kiểm tra trùng.
- Giao dịch xác minh ghi UPLOADED, job, mục phát lệnh và ý định thông báo. Ràng buộc duy nhất theo khóa nghiệp vụ, không chỉ theo eventId vì API và consumer có thể nhận hai mã khác nhau. Bên thua đọc lại kết quả. Sự kiện muộn sau hủy hoặc thay không hồi sinh bản cũ.
- Chỉ thêm trường tùy chọn khi giữ nguyên phiên bản. Thay đổi nghĩa hoặc trường bắt buộc phải nâng version, triển khai consumer tương thích trước và giữ đường đọc cũ đến khi hết hàng chờ lẫn ca DLQ cần phục hồi. Không ghi token, cookie, email, URL ký hay nội dung tệp vào message và log.

### 12.4. Ba loại xác nhận độc lập

| Biên | Khi thành công | Khi thất bại hoặc chưa rõ |
|---|---|---|
| Cloudflare Queues → consumer K3s | ACK theo lease_id từng phần tử sau khi commit kết quả, bỏ qua có lý do hoặc cách ly bền vững | Dùng retry riêng phần tử lỗi hoặc để hết thời hạn ẩn. Chọn visibility_timeout_ms theo thời gian xử lý cả lô, kể cả đợi DB. Không bao gồm FFmpeg |
| Outbox → RabbitMQ | Relay giữ mục với hạn ngắn, publish persistent qua exchange durable với mandatory. Chỉ đánh dấu gửi khi có publisher confirm dương và không nhận basic.return cho lần publish đó | Không route có thể vẫn có confirm dương. Nếu return, nack, mất channel hay quá hạn thì giữ outbox, cảnh báo và phát lại cùng commandId |
| RabbitMQ → Job | Consumer manual ACK, prefetch 1. Hủy đăng ký nhận thêm sau delivery đầu, giữ channel tới khi ACK đúng delivery tag. Chỉ ACK sau quyết định claim bền vững hoặc lệnh cũ đã được đối chiếu | Khi chưa rõ kết quả, hỏi lại theo commandId và Pod UID. Không ACK nếu vẫn chưa rõ. Đóng channel để broker giao lại. Tránh requeue liên tục khi Processing đang lỗi |

RabbitMQ không dùng visibility timeout của Cloudflare. Trước ACK, broker theo dõi delivery trên channel và có giới hạn chờ xác nhận. Sau ACK, quyền nhận việc có hạn trong PostgreSQL mới là cơ chế phục hồi. [RabbitMQ confirms và consumer acknowledgements](https://www.rabbitmq.com/docs/confirms).

**Topology đề xuất** — Exchange trực tiếp durable `video.work`, routing key `transcode.v1`, quorum queue `video.transcode.v1`. Chỉ queue này kích hoạt ScaledJob media. Lệnh lỗi trước ACK đi qua DLX tới `video.dispatch.dlq` theo policy với giới hạn giao lại hữu hạn. Kiểm tra chế độ dead-letter an toàn và dung lượng hàng đích trên phiên bản broker triển khai. Không dùng DLX làm bằng chứng duy nhất. Hết lượt sau ACK thì Processing ghi ca và outbox tới `video.processing.dlq`. Cloudflare Queues có DLQ tiếp nhận độc lập. Tài liệu đính kèm đi hàng quét riêng. Broker dùng TLS, vhost và quyền tối thiểu theo vai trò, không mở cổng quản trị công khai.

**Đối chiếu khoảng trống** — Quét theo tuổi và chỉ mục, nhận lô bằng khóa có hạn, không giữ giao dịch khi gọi mạng. Tìm phiên tải chưa hoàn tất, nguồn thiếu job, outbox chưa confirm, lệnh đã phát nhưng chưa claim, claim hết hạn, báo cáo chưa ghi nhận và kết quả chờ dọn. Với lệnh đã phát quá lâu, kiểm tra tuổi backlog, trạng thái broker và DLQ trước khi sửa. Không phát lại toàn hàng vì worker chậm. Nếu xác định thiếu lệnh thì phát lại đúng commandId, có khoảng chờ và giới hạn. Sau phục hồi DB từ backup, tạm ngừng relay và nhận việc để đối chiếu R2, broker và Pod còn sống trước khi tiếp tục.

### 12.5. KEDA và vòng đời quyền xử lý

| Cấu hình thử nghiệm | Mục đích và điều kiện |
|---|---|
| ScaledJob, RabbitMQ QueueLength, value 1, protocol http qua HTTPS, excludeUnacknowledged true | Đếm ready qua RabbitMQ Management API nội bộ. Không đổi sang AMQP rồi giả định tùy chọn loại unacked vẫn có hiệu lực. Tài khoản đọc metric riêng, bí mật do TriggerAuthentication tham chiếu |
| minReplicaCount 0, maxReplicaCount theo mục 14.4, pollingInterval 15 giây | Không giữ Job nhàn rỗi. Poll ngắn giảm thời gian phát hiện nhưng tăng số truy vấn. Kiểm tra mất endpoint metric khi hàng đang có lệnh |
| scalingStrategy.strategy eager | Thử theo Phase 3 vì lệnh rời hàng ready sớm. Chạy đối chứng accurate khi Pending cao. Đếm Job thừa, thời gian chờ, tỷ lệ lệnh được nhận và số Pod Pending, không mặc định một lệnh luôn tạo đúng một Pod |
| Một Pod mỗi Job, parallelism và completions bằng 1, restartPolicy Never, backoffLimit 0 | Processing sở hữu lịch thử lại. Dùng chính sách rollout gradual để thay template không chủ động xóa Job đang chạy. Chỉ dọn Job đã xong sau khi có log và bằng chứng kết quả |
| Node media có nhãn, taint, affinity bắt buộc và toleration tương ứng | Giữ FFmpeg khỏi node API, broker và DB. Đặt CPU, RAM, ephemeral-storage requests/limits, emptyDir trên đĩa và ResourceQuota của namespace để giữ trần kể cả khi thay ScaledJob |

KEDA quan sát metric, không đặt trước một message cho Pod cụ thể. Job không nhận được lệnh trong khoảng chờ thử nghiệm 10 giây khi broker khỏe thì kết thúc sạch, không tạo attempt. Lỗi kết nối hoặc xác thực phải ghi lỗi riêng. Khi Processing hoặc DB mất khả dụng diện rộng, ngừng tạo Job mới có kiểm soát, giữ lệnh ở broker và phục hồi từng nhóm. Đối chiếu [RabbitMQ scaler](https://keda.sh/docs/2.21/scalers/rabbitmq-queue/), [ScaledJob](https://keda.sh/docs/2.21/reference/scaledjob-spec/) và [Kubernetes Jobs](https://kubernetes.io/docs/concepts/workloads/controllers/job/).

**Giao tiếp nội bộ qua TLS** — Xác thực danh tính workload và Pod UID bằng thông tin do cụm cấp, kiểm tra namespace, service account, chủ Job và quan hệ với công việc. Không chấp nhận Pod UID chỉ do body tự khai. Áp dụng NetworkPolicy, không cấp quyền DB hoặc thông tin quản trị R2 cho Job.

| Thao tác | Đầu vào | Kết quả và điều kiện |
|---|---|---|
| Claim | jobId, generation, commandId, Pod UID đã xác minh | Khóa hàng job, kiểm tra nguồn còn hiệu lực, lệnh đến hạn và chưa có chủ. Tạo attemptNo tăng dần, leaseUntil theo giờ DB và chủ. Claim lặp cùng chủ trả lại cùng attempt còn hạn. Pod khác nhận quyết định trùng và kết thúc. Lệnh hết hạn chủ cũ chuyển đối chiếu, không tự chiếm |
| Lấy quyền tệp | jobId, attemptNo, chủ, thao tác và danh sách key theo mẫu | Processing cấp URL GET ngắn hạn cho đúng nguồn và PUT theo lô cho đúng tiền tố lần thử. Không cấp quyền list, delete toàn bucket. Kiểm tra lại khi gia hạn, không ký key tùy ý hoặc ghi đè tài sản đã chốt |
| Heartbeat | jobId, generation, attemptNo, Pod UID, pha, số thứ tự, số byte hoặc thời gian video đã xử lý | Chỉ gia hạn chủ hiện tại khi lease chưa hết và công việc còn hợp lệ. Bỏ heartbeat cũ, trả thời gian còn lại, hạn tối đa và yêu cầu dừng nếu có |
| Finish | Cùng danh tính, vị trí báo cáo quy ước và digest của báo cáo | Ghi nhận đang kiểm tra, xác minh ngoài giao dịch, sau đó kiểm tra lại quyền và phiên bản khi commit. Lặp cùng báo cáo đã chấp nhận trả thành công. Khác digest hoặc attempt đã lỗi thời thì không thay kết quả |
| Fail hoặc cancel | Cùng danh tính, mã lỗi có cấu trúc và tiến độ cuối. Hủy từ chủ khóa là yêu cầu riêng có phân quyền | Ghi kết quả có điều kiện, vô hiệu quyền đang chạy, chọn thay nguồn, thử lại hoặc cách ly. Không dùng thông báo lỗi do client gửi để quyết định cấp quyền |

**Mất ACK hoặc mất Pod**

- Mất phản hồi claim sau commit và chưa ACK. Nếu broker giao lại, Pod mới thấy chủ còn hạn thì ACK bản giao trùng. Pod cũ có thể đã chết. Tác vụ đối chiếu vẫn phải kiểm tra lease dù queue trống.
- Mất liên lạc sau ACK. Job tự dừng nhóm tiến trình trước khi hết thời gian an toàn nếu không gia hạn được. Không chỉ kiểm tra heartbeat từ tiến trình cha, phải theo dõi số byte, frame hoặc thời gian đầu ra thực. Heartbeat còn đều không được che FFmpeg bị kẹt.
- Lease hết hạn. Processing đánh dấu lượt mất quyền trước khi đối chiếu. Chặn callback cũ và yêu cầu dừng Pod nếu còn sống. Nếu báo cáo đã có và đủ bằng chứng trước khi khởi động lượt khác, **chính Processing** có thể xác minh và hoàn tất phục hồi theo điều kiện chưa có lượt mới, nguồn vẫn hợp lệ và chưa hủy. Không gia hạn hồi tố cho Pod. Nếu thiếu báo cáo thì kiểm tra lại sau khoảng chờ, sau đó lên lịch lượt mới. Mỗi lần thử có tiền tố khác nhau nên tệp đến muộn không ghi đè kết quả mới.
- Hủy hoặc SIGTERM. Ngừng xin quyền gửi, dừng FFmpeg có thời hạn rồi kết thúc bắt buộc nếu cần. Cố báo trạng thái khi còn quyền. Trường hợp SIGKILL hoặc node mất điện phải dựa vào đối chiếu. Thời hạn lease không bảo đảm CPU đã dừng. Trước khi tính còn suất, kiểm tra tình trạng Pod trên node và xử lý node mất liên lạc.

### 12.6. Thời hạn, retry và DLQ

Các giá trị dưới đây để chạy thử trên staging. Chưa phải cam kết thời gian với giảng viên.

| Tham số | Khởi điểm | Cách hiệu chỉnh |
|---|---|---|
| Pull Cloudflare | Lô 5, thời hạn ẩn 60 giây | Giảm lô hoặc tăng hạn nếu p99 từ pull đến ACK cả lô và phần dự phòng gần 60 giây. Không đưa thời gian chuyển mã vào phép đo |
| Claim qua API | Ngân sách 10 giây cho một lần gọi | Khi hết hạn hỏi lại cùng danh tính. Tổng thời gian giữ delivery phải dưới giới hạn ACK của broker. Không khởi chạy FFmpeg khi chưa xác nhận |
| Heartbeat, lease, đối chiếu | Mỗi 15 giây, lease 90 giây, quét 30 giây | Sáu khoảng heartbeat trong một lease. Dừng cục bộ khi còn 15 giây mà chưa gia hạn được. Khi DB và bộ quét khỏe, phát hiện hết hạn trong khoảng 90–120 giây từ lần gia hạn cuối, chưa tính thời gian xử lý lô |
| Không có tiến độ | Thử cảnh báo sau 2 phút không đổi và kiểm tra lại trước khi dừng | Tách timeout tải xuống, quét, chuyển mã và ghi lên. Đo khoảng đứng lâu nhất hợp lệ từng pha. Không kết luận video hỏng chỉ vì VPS bị tranh CPU |
| Lượt thực thi | Tối đa 3 lần nhận việc tự động cho một chu kỳ gồm lần đầu và 2 lần thử lại | Khoảng chờ ngẫu nhiên 30–60 giây rồi 120–240 giây để tránh dồn tải. Ghi nextAttemptAt trong DB, chỉ phát lệnh mới khi đến hạn. Ghi riêng số lần thực sự khởi chạy FFmpeg |
| Job deadline | Tính theo mục 14.4, đặt activeDeadlineSeconds hữu hạn theo lớp tải | Bao gồm thời gian khởi động và mọi giai đoạn. Worker cần hạn nội bộ ngắn hơn để dừng và báo kết quả. Quá hạn do thiếu năng lực phải thay cấu hình trước khi chạy lại |

| Nhóm lỗi | Ví dụ | Quyết định |
|---|---|---|
| Vận chuyển trước claim | Mất confirm, broker mất quorum, Processing không phản hồi | Phát lại cùng lệnh với backoff, không trừ lượt chuyển mã. Khi có sự cố chung thì tạm dừng nhận. Lệnh sai schema đưa cách ly trước ACK hoặc reject không requeue qua DLX |
| Nguồn không hợp lệ | Sai digest, thiếu hình, file hỏng, mã hóa không hỗ trợ, dưới 360p | Ghi PROCESSING_FAILED với lý do thay nguồn. Tệp nghi độc hại cách ly theo chính sách. Không dùng lại nguồn chỉ bằng thao tác retry |
| Hạ tầng tạm thời | Pod bị evict, lỗi đọc R2 nhất thời, tiến trình chết | Kiểm tra báo cáo trước. Nếu cần, thử lại trong ngân sách. Hết lượt ghi ca DEAD_LETTER và outbox trong cùng giao dịch |
| Thiếu năng lực hoặc cấu hình sai | OOM lặp, hết đĩa, image sai, credential không hợp lệ | Dừng lặp cùng điều kiện. Giữ ca cần vận hành, sửa cấu hình rồi cho chạy lại có lý do. Nếu đã xác định không thể tự phục hồi thì cách ly sớm |
| Đã có kết quả | Mất callback, thông báo lỗi, relay gửi DLQ lỗi | Lặp bước xác minh hoặc gửi sự kiện tương ứng. Không chuyển mã lại vì mất phản hồi, không xóa ca khi hàng cách ly chưa nhận được |

**Runbook F39** — Xác định tầng lỗi và mã tương quan → kiểm tra nguồn, lần chạy còn sống và báo cáo → sửa nguyên nhân → ghi người nhận, lý do và quyết định → khóa ca, kiểm tra chưa có lượt mới → tăng generation, mở chu kỳ retry mới có giới hạn và ghi outbox → theo dõi tới kết quả. Hai admin thao tác cùng lúc chỉ một giao dịch thắng. Không chuyển nguyên message DLQ trở lại hàng chính khi chưa xác minh. Giữ bộ đếm lịch sử, đóng ca khi thành công hoặc bàn giao có xác nhận.

## 13. Máy trạng thái video

```mermaid
stateDiagram-v2
  [*] --> CREATED
  CREATED --> UPLOADING: Cấp phiên thành công
  CREATED --> UPLOAD_FAILED: Không tạo được phiên
  UPLOADING --> UPLOADED: Xác minh đối tượng
  UPLOADING --> UPLOAD_FAILED: Hết hạn hoặc sai dữ liệu
  UPLOAD_FAILED --> UPLOADING: Mở lại cho cùng nguồn hợp lệ
  UPLOADED --> QUEUED: Xác nhận bàn giao lệnh
  QUEUED --> PROCESSING: Claim bền vững
  PROCESSING --> COMPLETED: Báo cáo và tài sản đạt
  PROCESSING --> PROCESSING_FAILED: Lỗi đã phân loại
  PROCESSING_FAILED --> RETRYING: Tạm thời và còn lượt
  PROCESSING_FAILED --> DEAD_LETTER: Hết lượt hoặc cần can thiệp
  RETRYING --> QUEUED: Lệnh mới đã bàn giao
  DEAD_LETTER --> RETRYING: Vận hành cho phép
  CREATED --> CANCELLED
  UPLOADING --> CANCELLED
  UPLOAD_FAILED --> CANCELLED
  UPLOADED --> CANCELLED
  QUEUED --> CANCELLED
  PROCESSING --> CANCELLED
  PROCESSING_FAILED --> CANCELLED
  RETRYING --> CANCELLED
  DEAD_LETTER --> CANCELLED
  COMPLETED --> [*]
  CANCELLED --> [*]
```

| Trạng thái | Ý nghĩa và điều kiện rời trạng thái |
|---|---|
| CREATED, UPLOADING | Đã đặt mã nguồn, sau đó có phiên gửi. Mất mạng ngắn vẫn ở UPLOADING. Tải xong phần cuối chưa đồng nghĩa nhận đủ đối tượng |
| UPLOAD_FAILED | Lỗi khởi tạo hoặc xác minh tệp. Chỉ tiếp tục cùng nguồn khi còn đủ bằng chứng. Nếu mở phiên mới phải đổi key và vô hiệu phiên cũ. Thay tệp tạo videoId mới |
| UPLOADED | Đối tượng đúng phiên và có ý định xếp việc bền vững. Broker lỗi thì vẫn ở đây, không yêu cầu người dùng tải lại |
| QUEUED | Đã có bằng chứng broker nhận lệnh đúng tuyến. Nếu Job claim trước khi relay ghi confirm, chính delivery hợp lệ là bằng chứng. Ghi QUEUED rồi PROCESSING trong cùng giao dịch và lịch sử. Confirm muộn không ghi lùi. Áp dụng tương tự khi RETRYING |
| PROCESSING | Chủ hợp lệ đã nhận. Các pha tải, quét, probe, encode, ghi, xác minh là thông tin phụ. Khi đang đối chiếu lượt mất quyền, chưa cho phép lượt cũ tự hoàn tất |
| PROCESSING_FAILED | Lưu lý do và hướng xử lý. Nguồn hỏng giữ trạng thái này để yêu cầu thay. Lỗi tạm có thể đi tiếp ngay trong cùng giao dịch, vẫn giữ lịch sử chuyển trạng thái |
| RETRYING | Có thời điểm thử lại và generation mới. Không có Pod nào cần ngủ chờ đến hạn |
| DEAD_LETTER | Có ca vận hành bền vững. Chỉ được phục hồi bằng quyết định có quyền và còn nguồn hợp lệ. DLQ vận chuyển không tự thay đổi trạng thái video khi chưa đối chiếu |
| COMPLETED | Bộ phát đã xác minh, có thể xem trước theo quyền. Không đồng nghĩa khóa đã xuất bản. Thay nguồn tạo bản khác. Xóa qua vòng đời tài sản riêng |
| CANCELLED | Kết thúc xử lý, mọi lần thử mất hiệu lực. Dọn tệp tiếp tục qua trạng thái dọn riêng, không khôi phục do callback đến muộn |

**Chuyển sai** — So khớp trạng thái kỳ vọng, phiên bản hàng, nguồn, generation và chủ khi ghi. Ghi lịch sử trước/sau, nguyên nhân và mã tương quan trong cùng giao dịch. Lặp chính xác trả kết quả hiện có. Lệnh cũ bỏ qua có ghi nhận. Chủ sai từ chối. Xung đột thao tác người dùng yêu cầu tải lại. Nếu hủy và hoàn tất cạnh tranh thì giao dịch hợp lệ commit trước quyết định. Sau COMPLETED, muốn xóa phải qua BR14. Nếu phát hiện tài sản hỏng sau thành công, khóa khả năng cấp phát cho bộ đó, mở ca khắc phục và tạo bộ mới có phiên bản, không ghi lùi kết quả lịch sử.

## 14. Thiết kế FFmpeg và điều kiện công nhận kết quả

### 14.1. Trước khi chuyển mã

1. Nhận kế hoạch xử lý từ Processing theo attempt. Chỉ làm việc trong thư mục mới của lần thử. Đối chiếu dung lượng trống trước khi tải. Đọc nguồn từ R2 theo luồng vào đĩa, tính digest và đếm byte thật. Không nạp cả video vào RAM.
2. Quét mã độc trong vùng cách ly. Khi công cụ quét lỗi, dữ liệu nhận diện quá cũ hoặc tệp vượt khả năng quét thì không ghi đạt. Với nguồn không tin cậy, chạy tiến trình phân tích và mã hóa dưới quyền thấp, giới hạn CPU, bộ nhớ và thời gian. Không đưa bí mật của tiến trình điều phối vào môi trường FFmpeg. Chỉ cho đọc tệp cục bộ cần thiết, cấm tham chiếu mạng ngoài dự kiến.
3. Dùng ffprobe lấy JSON. Xác minh container, codec, luồng video thật thay vì ảnh đính kèm, thời lượng hữu hạn và dương, kích thước hiển thị sau rotation và SAR, frame rate, time base, audio nếu có, số kênh và độ lệch thời lượng. Kiểm tra mẫu đầu, giữa và cuối khi có thể seek. Probe thành công không chứng minh toàn bộ tệp đọc được. Trong lúc mã hóa vẫn theo dõi lỗi giải mã và độ dài thực.
4. Đề xuất phạm vi thử ban đầu MP4/MOV chứa H.264 SDR, âm thanh AAC hoặc không có tiếng, video ngang. Tệp dọc, HDR, nhiều track, codec khác và nguồn có timestamp bất thường cần mẫu để chốt ma trận hỗ trợ. Không tự xoay sai, bỏ tiếng hỏng hoặc đổi màu không kiểm tra. Dùng danh sách tham số cố định, không ghép tên tệp người dùng vào lệnh shell.
5. Lưu metadata chuẩn hóa để tìm kiếm và bản báo cáo kỹ thuật đã lọc để điều tra. Chọn một luồng hình, một luồng tiếng mặc định nếu có. Bỏ thông tin riêng tư không cần cho phát. Nguồn dưới 360p hoặc không có hình hợp lệ yêu cầu thay tệp.

```bash
ffprobe -v error -show_format -show_streams -of json input.mp4
```

### 14.2. Chính sách đầu ra

| Mức | Kích thước ví dụ ngang 16:9 | Video mục tiêu thử | Trần thử | Điều kiện |
|---|---|---|---|---|
| 360p | 640 × 360 | 800 kbit/s | 960 kbit/s | Nguồn đạt mức này |
| 480p | 854 × 480 | 1.400 kbit/s | 1.680 kbit/s | Nguồn đủ kích thước |
| 720p | 1280 × 720 | 2.800 kbit/s | 3.360 kbit/s | Mức cao nhất R1 |
| 1080p | 1920 × 1080 | Chưa ấn định | Chưa ấn định | Tắt ở R1, chỉ thử R2 khi nguồn phù hợp và có nhu cầu đọc chi tiết |

Đây là giả thuyết chất lượng cho bài thử, không phải bitrate chuẩn cho mọi bài giảng. Chọn mức theo chiều cao hiển thị thực, tính chiều rộng theo tỷ lệ hình đã chuẩn hóa, làm tròn chẵn và không vượt giới hạn nguồn. Không ép 4:3 thành 16:9. Ví dụ nguồn 640 × 480 giữ 640 × 480 ở mức cao nhất và tạo 480 × 360. Nguồn 1080p trong MVP vẫn chỉ tạo đến 720p. Nếu thiếu một mức bắt buộc thì không công nhận bộ kết quả.

Đầu ra H.264 yuv420p, AAC stereo 48 kHz ở 96 kbit/s khi có tiếng. HLS VOD dùng MPEG-TS, mục tiêu đoạn 4 giây, GOP đóng và khung khóa thẳng hàng giữa các mức. Profile minh họa dùng 30 fps nên GOP 120 khung. Với nguồn 25 fps nên thử 25 fps và GOP 100. Với tốc độ phân số hoặc biến thiên cần định thời khung khóa theo mốc, kiểm tra độ lệch thực và đồng bộ tiếng. Ưu tiên khả năng đọc chữ và nét con trỏ khi so sánh preset, bitrate và thời gian mã hóa. [Tài liệu HLS muxer của FFmpeg](https://ffmpeg.org/ffmpeg-formats.html#hls-2).

### 14.3. Lệnh minh họa đã chạy

Dùng thư mục riêng, trống và tệp input.mp4 ngang 1280 × 720, 30 fps, có một track AAC. Chỉ áp dụng đúng profile này. Dòng cuối tạo ảnh tại giây thứ nhất của tệp mẫu. Với bài thực, chọn mốc bên trong thời lượng, tránh khung đen và giảm kích thước ảnh nếu nguồn nhỏ hơn. Chạy từng bước với kiểm tra mã thoát.

```bash
mkdir -p v360p v480p v720p
ffmpeg -hide_banner -loglevel error -nostdin -i input.mp4 \
  -filter_complex "[0:v:0]fps=30,split=3[a][b][c];[a]scale=640:360,setsar=1[v0];[b]scale=854:480,setsar=1[v1];[c]scale=1280:720,setsar=1[v2]" \
  -map "[v0]" -map 0:a:0 -map "[v1]" -map 0:a:0 -map "[v2]" -map 0:a:0 \
  -c:v libx264 -preset veryfast -pix_fmt yuv420p -flags +cgop \
  -g 120 -keyint_min 120 -sc_threshold 0 \
  -b:v:0 800k -maxrate:v:0 960k -bufsize:v:0 1600k \
  -b:v:1 1400k -maxrate:v:1 1680k -bufsize:v:1 2800k \
  -b:v:2 2800k -maxrate:v:2 3360k -bufsize:v:2 5600k \
  -c:a aac -b:a 96k -ar 48000 -ac 2 \
  -f hls -hls_time 4 -hls_playlist_type vod -hls_flags independent_segments \
  -var_stream_map "v:0,a:0,name:360p v:1,a:1,name:480p v:2,a:2,name:720p" \
  -master_pl_name master.m3u8 -hls_segment_filename 'v%v/seg_%06d.ts' 'v%v/index.m3u8'
ffmpeg -hide_banner -loglevel error -nostdin -ss 1 -i input.mp4 -frames:v 1 -vf scale=640:-2 -q:v 3 cover.jpg
```

**Nguồn 480p** — Chỉ tạo hai nhánh và hai cặp map, bỏ bitrate và mục var_stream_map của 720p. **Nguồn 360p không tiếng** — Lệnh kiểm tra dưới đây bỏ toàn bộ map âm thanh, chỉ định một biến thể hình. Chỉ thêm dấu hỏi vào map audio nhưng giữ a:0 trong var_stream_map sẽ làm cấu hình không khớp khi nguồn không có audio.

```bash
mkdir -p v360p
ffmpeg -hide_banner -loglevel error -nostdin -i input.mp4 \
  -map 0:v:0 -an -vf "fps=30,scale=640:360,setsar=1" \
  -c:v libx264 -preset veryfast -pix_fmt yuv420p -flags +cgop \
  -g 120 -keyint_min 120 -sc_threshold 0 \
  -b:v:0 800k -maxrate:v:0 960k -bufsize:v:0 1600k \
  -f hls -hls_time 4 -hls_playlist_type vod -hls_flags independent_segments \
  -var_stream_map "v:0,name:360p" \
  -master_pl_name master.m3u8 -hls_segment_filename 'v%v/seg_%06d.ts' 'v%v/index.m3u8'
```

Trong Job thật, tiến trình giám sát đọc `-progress pipe:1` và theo dõi thời gian đầu ra. Giới hạn số luồng encoder và filter theo CPU của container khi benchmark. Tách log chẩn đoán khỏi báo cáo nghiệp vụ. Mẫu trên chưa cấu hình giới hạn tài nguyên production.

### 14.4. Tài nguyên, video dài và tải đồng thời

| Thành phần | Dữ liệu cần đo | Quyết định dựa trên số đo |
|---|---|---|
| CPU | Giây CPU và thời gian thực, throttling, CPU steal, số luồng, frame rate, số mức | So sánh 2 và 4 vCPU cho cùng tệp nếu node đủ chỗ. Không giả định tăng gấp đôi vCPU giảm một nửa thời gian |
| RAM | Đỉnh của toàn Pod gồm scanner, giải mã, bộ lọc, nhiều encoder và uploader | Bắt đầu thí nghiệm riêng với 4 GiB rồi đo lại cấu hình lớn hơn nếu cần. Đặt request theo nhu cầu quan sát và limit có dự phòng, không suy từ kích thước video |
| Đĩa tạm | Nguồn, tổng biến thể, ảnh, báo cáo, tệp quét, log, lớp ghi container, lượng chờ tải | Dùng emptyDir trên đĩa với sizeLimit, khai báo ephemeral-storage và dự trữ chỗ cho kubelet, image và log. Không dùng RAM cho vùng chứa video dài |
| Mạng và IOPS | Thông lượng R2 thực hai chiều, tỷ lệ lỗi từng phần, hàng đợi I/O và độ trễ khi nhiều Pod chạy | Giới hạn upload song song theo Pod và tổng theo node, chia lô ký URL. Chỉ thêm node nếu xác định được điểm nghẽn |
| Thời gian | Đợi queue, Pending, kéo image, lấy nguồn, quét, probe, encode, tải lên, xác minh | Phân biệt thời gian học viên hoặc giảng viên chờ với thời gian chiếm node. Theo dõi từng nhóm nguồn và từng loại VPS |

**Ước lượng đĩa và băng thông** — Với D giây, bitrate tính bằng kbit/s thập phân, dung lượng payload xấp xỉ D × tổng bitrate các biến thể × 1.000 / 8 byte. Các lệnh trên lưu một luồng AAC trong mỗi mức. Ví dụ 60 phút, ba mức, tổng 800 + 1.400 + 2.800 + 3 × 96 = 5.288 kbit/s, tương ứng khoảng 2,38 GB payload đầu ra. Chưa tính MPEG-TS, dao động bitrate, playlist, ảnh và nguồn. Khoảng 900 đoạn mỗi mức với đoạn 4 giây, tức khoảng 2.700 segment cho ba mức. Đây là phép tính theo cấu hình, không phải kích thước hay chi phí đã đo.

Với phương án giữ toàn bộ đầu ra cục bộ, đỉnh đĩa cần ít nhất dung lượng nguồn + đầu ra thực + tệp trung gian + dự phòng. Kiểm tra trước khi claim theo lớp tải đã biết và trước encode sau probe. Nếu chưa vừa node thì không lặp lại vô hạn. Với video dài, cân nhắc upload segment đã đóng và kiểm tra theo lô, chỉ xóa bản tạm sau xác nhận ghi an toàn, giữ playlist và danh mục bằng chứng. Chưa chia video thành các đoạn chuyển mã độc lập ở R1 vì cần giải quyết khung khóa và đồng bộ audio khi ghép.

**Thời gian và timeout** — Đặt RTF = giây chuyển mã / giây nội dung. Đo theo nhóm codec, kích thước, preset và mức đồng thời. Dự báo thời gian task bằng thời gian chuẩn bị + tải và quét + D × RTF + ghi và xác minh. Nếu các bước chồng nhau, đo thời gian toàn luồng để tránh cộng trùng. Chọn activeDeadlineSeconds đủ cho giới hạn nguồn của lớp và đuôi thời gian thực đo cộng khoảng dừng an toàn. ScaledJob tạo Pod trước khi nhận message, nên một template không thể tự biết thời lượng của lệnh tiếp theo. R1 dùng hạn chung cho nguồn tối đa đã chấp nhận, đặt hạn mềm riêng sau claim. Chỉ tách queue và template theo lớp khi số liệu chứng minh cần thiết.

**Đồng thời** — Với từng node i, lấy phần còn phân bổ được sau dự phòng, tính:

```text
slots_i = min(floor(cpu_i / cpu_job), floor(ram_i / ram_job),
              floor(disk_i / disk_job), slots_io_i, slots_network_i)
maxReplicaCount <= min(sum(slots_i), cluster_network_cap, operating_cap)
```

Ví dụ giả định một node còn 6 vCPU, 12 GiB RAM và 45 GiB đĩa. Nếu Job cần 2 vCPU, 4 GiB và 20 GiB thì giới hạn theo ba tài nguyên là min(3, 3, 2) = 2 trước khi tính mạng và IOPS. Chưa có phép đo thì bắt đầu với một Job trên node thử. Tăng dần, đo số phút video hoàn thành mỗi giờ cùng p95 API và tỷ lệ lỗi. Dừng tăng khi tổng năng suất không cải thiện hoặc ảnh hưởng học tập. KEDA không mua thêm VPS và thu nhỏ về 0 Job không loại tiền thuê máy.

### 14.5. Kiểm tra bộ kết quả và thử nghiệm cục bộ

**Cấu trúc đề xuất trên R2** — Dưới `media/{videoId}/{profileVersion}/{jobId}/{attemptNo}/` có master.m3u8, cover.jpg, các thư mục v360p, v480p, v720p theo mức, mỗi thư mục chứa index.m3u8 và seg_NNNNNN.ts. Tách báo cáo kỹ thuật vào `reports/{jobId}/{attemptNo}/result.json` ngoài đường dẫn được cấp cookie. Worker biên chỉ chấp nhận đường dẫn chuẩn hóa nằm trong bộ đã cấp, từ chối truy cập báo cáo, nguồn và tệp tạm.

1. Đọc master và từng playlist. Kiểm tra số mức dự kiến, CODECS, RESOLUTION, VOD, ENDLIST, đường dẫn tương đối hợp lệ, không trỏ URL ngoài, không thoát tiền tố. Kiểm tra đoạn tồn tại, kích thước dương, mốc thời gian tăng, bắt đầu bằng khung có thể giải mã độc lập, các mức đồng bộ, ảnh đọc được và audio theo chính sách. So tổng thời lượng với nguồn theo sai số đã thử cho từng profile.
2. Ghi segment và ảnh trước, sau đó playlist từng mức, master rồi báo cáo cuối. Báo cáo gồm phiên bản schema, nguồn và digest, job, generation, attempt, profile, image digest, metadata, thời gian từng pha, danh sách đường dẫn tương đối, byte, checksum, số đoạn, thời lượng, kiểm tra và lỗi. Với tệp dài chia inventory theo mức và ghi digest tham chiếu. Không truyền cả danh sách hàng nghìn tệp qua callback.
3. Processing xác minh nguồn, đường dẫn, chủ, tính đầy đủ của inventory và đối chiếu danh sách đối tượng R2 theo trang với kích thước và bằng chứng ghi. Kiểm tra lại playlist, ảnh và mẫu giải mã khi cần. Nếu bằng chứng checksum không đủ thì đọc lại đối tượng cần kiểm chứng. Thiếu một segment phải chặn COMPLETED. Không chạy kiểm tra dài trong giao dịch DB. Khi hoàn tất, kiểm tra lại điều kiện lần cuối khi cập nhật tham chiếu và outbox.
4. Tránh thay đổi kết quả sau xác minh. Chỉ ký PUT cho key mới, dùng ghi có điều kiện khi được hỗ trợ và xác minh trong staging. Chặn cấp thêm quyền khi chuyển sang xác minh. Nếu không thể ngăn ghi đè bằng URL PUT còn hạn, dùng vùng tạm riêng cho Job và để tác vụ tin cậy tạo bản phát bất biến trong vùng không cấp quyền ghi cho Job. Chỉ cấp cookie cho bản cuối. Dọn tệp thử lỗi sau khi hết quyền ghi và xác nhận không còn tham chiếu.

**Kết quả chạy trên máy hiện tại** — FFmpeg 9.0.2 với libx264. Dùng testsrc2 tổng hợp 10 giây ở 30 fps. Tạo kênh AAC im lặng cho hai mẫu đầu, bỏ hẳn audio track ở mẫu thứ ba. Hai nguồn nhỏ được tạo từ nguồn 720p. Kiểm tra bằng giải mã từng playlist con với FFmpeg -xerror và đọc cờ gói hình đầu mỗi đoạn bằng ffprobe.

| Đầu vào | Mức quan sát trong master | Số segment | Kết quả |
|---|---|---:|---|
| 1280 × 720, có track AAC | 640 × 360, 854 × 480, 1280 × 720 | 9 | 3 playlist giải mã được, tạo được cover.jpg |
| 854 × 480, có track AAC | 640 × 360, 854 × 480 | 6 | 2 playlist giải mã được, không có 720p |
| 640 × 360, không track âm thanh | 640 × 360 | 3 | 1 playlist hình giải mã được, không tạo audio giả |

Đã kiểm tra 18/18 đoạn có cờ keyframe ở gói hình đầu. Phép thử chưa xác nhận chất lượng nghe, độ rõ chữ, đồng bộ A/V với giọng nói thật, chuyển mức trên trình duyệt, nguồn lỗi, video dài, tải R2 hay năng lực VPS. Cờ keyframe một mình chưa chứng minh mọi thiết bị chuyển mức liền mạch.

### 14.6. Kế hoạch nghiệm thu tích hợp

| Ca | Thao tác staging | Kết quả bắt buộc |
|---|---|---|
| A1 | Ngắt mạng, chọn tệp cùng tên khác nội dung, hết hạn URL, đóng tab ngay sau phần cuối | Không ghép sai tệp, chỉ gửi phần thiếu. Đủ bằng chứng thì hoàn tất, thiếu thì hướng dẫn tiếp tục |
| A2 | Đảo thứ tự API và R2, lặp thông báo, làm mất sự kiện, gửi sự kiện đầu ra | Một job logic đúng nguồn, một thông báo mỗi mốc, không tự kích hoạt vòng lặp |
| A3 | Tạo backlog, giữ Pod Pending, ngừng Management API và thử eager so với accurate | Đo ready, unacked, Pending, số Job rỗng, tuổi job DB, tốc độ hoàn thành, p95 lưu bài và phát thử. Không vượt tài nguyên node |
| A4 | Xóa một đoạn trước khi kiểm tra, thay nguồn lúc callback, thử gửi duyệt | Không công nhận bộ thiếu hoặc lỗi thời. Bản đang học không đổi |
| A5–A6 | Xem nhiều mức, dùng lại mốc nguồn cũ, thử URL khi CDN nóng và cookie của bộ khác | Chuyển mức không đổi tiến độ. Nguồn thay bắt đầu từ đầu. Không mở được segment hoặc báo cáo trái quyền |
| A7a | Mất confirm, route sai, dừng Pod trước claim, sau commit trước ACK và ngay sau ACK | Phân biệt broker giao lại với phục hồi bằng lease. Không mất job dù ready bằng 0. Chỉ một bộ kết quả có hiệu lực |
| A7b | Làm FFmpeg treo khi vẫn có heartbeat, OOM, đầy đĩa, nguồn hỏng và mất node | Timeout có lý do, phân loại đúng, không tự lặp lỗi nguồn. Hết lượt có ca và lịch sử. Hai admin chạy lại chỉ một lệnh mới |
| A7c | Mất callback sau khi ghi báo cáo, mất DB, hủy đồng thời và để Pod cũ gửi kết quả | Phục hồi qua báo cáo nếu còn hiệu lực, không ghi đè hoặc làm sống lại bản đã hủy, dọn đúng tiền tố |
| A8 | Ngắt riêng luồng thông báo và tạm dừng relay DLQ | Không mã hóa lại, giữ ca và outbox tới khi khôi phục. Không tạo thông báo trùng |

Dùng Prometheus và Grafana theo dõi tuổi phiên chưa hoàn tất, độ trễ Cloudflare pull đến ACK, outbox lâu nhất, return và nack, số ready và unacked, Job rỗng, lease quá hạn, lần thử theo loại lỗi, RTF, CPU steal, OOM, đĩa tạm, GB qua VPS và DLQ theo tầng. Dùng Loki và OpenTelemetry nối correlationId, jobId, generation, attemptNo và Pod UID. Không dùng mã duy nhất làm nhãn metric. Cảnh báo khi có ca không chủ, bộ đối chiếu ngừng chạy, broker mất quorum hoặc nguồn hoàn tất không có job.

## Tổng kết Phase 4

**Quyết định đề xuất** — Giữ Cloudflare Queues cho tín hiệu R2, RabbitMQ cho lệnh, Processing cho quyền thực thi và kết quả. Dùng ACK sau claim, thời hạn có heartbeat, đối chiếu cả khi hàng trống, tiền tố tách theo lần thử và báo cáo cuối. Tách retry giao nhận, retry xử lý và retry hậu kỳ. HLS R1 có tối đa ba mức, không nâng độ phân giải. Không đưa 1080p vào R1.

| Mã | Điểm cần xác nhận | Dữ liệu hoặc phép thử còn thiếu |
|---|---|---|
| P4-01 | Multipart 16 MiB khởi điểm, ba phần song song, URL 15 phút, phiên 24 giờ, tính digest trước tải | Thử mạng yếu và thời gian đọc tệp cục bộ. Cần giới hạn dung lượng, thời lượng và thời gian giữ nguồn |
| P4-02 | Heartbeat 15 giây, lease 90 giây, quét 30 giây, tối đa ba lượt tự động, KEDA eager làm mốc so sánh | Thử mất Pod, mất quorum, kiểm tra DLX và độ trễ DB trên staging |
| P4-03 | H.264 SDR ngang, AAC hoặc không tiếng, HLS 4 giây, các mức bitrate thử tại mục 14.2 | Cần tệp bài giảng dài, quay màn hình, giọng nói thật, MP4/MOV và ma trận codec cần hỗ trợ |
| P4-04 | Chưa chốt trần Job, deadline, giới hạn đĩa, chính sách dọn và cấu hình VPS | Benchmark theo node, băng thông, IOPS, CPU steal và hạn mức R2. Xác minh chống ghi đè kết quả khi URL cũ còn hạn |
| P4-05 | Trước khi mở production cần chốt lịch trực, quyền replay, thời gian lưu DLQ và quy trình khôi phục | Diễn tập A1–A8 với người phụ trách, đối chiếu chi phí theo phút nguồn ở Phase 6 |

**Điểm dừng** — Chờ duyệt Phase 4 trước khi chuyển sang Phase 5 về cơ sở dữ liệu và API. Phase 5 cần thể hiện ràng buộc duy nhất của phiên, job và command, chống ghi từ lượt cũ, outbox, lịch sử, claim, heartbeat, finish, fail và thao tác quản trị. Chưa tạo hạ tầng hoặc triển khai mã ứng dụng.
