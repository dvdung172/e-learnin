# Phase 5 · Thiết kế PostgreSQL và hợp đồng API

**Bản đề xuất v0.1 · Chờ xác nhận**  
Kế thừa [nghiệp vụ](01-business-analysis.md), [F01–F40 và A1–A8](02-feature-design-mvp.md), [K3s trên VPS](03-system-architecture.md) và [hợp đồng chuyển mã](04-event-driven-video-processing.md). Tên route, quy ước lỗi và schema dưới đây là đề xuất. Chưa triển khai máy chủ API.

**Bộ bàn giao** — [DDL đầy đủ](05-schema.sql) là từ điển cột, kiểu dữ liệu, PK, FK, UNIQUE, CHECK và index cho 29 bảng. [Bộ kiểm tra SQL](05-schema-checks.sql) tạo dữ liệu mẫu trong giao dịch rồi rollback. Chạy theo đúng thứ tự sau trên database thử nghiệm trống có quyền tạo schema. Không chạy theo thứ tự wildcard.

```bash
psql -X -v ON_ERROR_STOP=1 -d elearn_test -f docs/05-schema.sql
psql -X -v ON_ERROR_STOP=1 -d elearn_test -f docs/05-schema-checks.sql
```

## 17. Database Design & ERD

### 17.1. Mô hình dữ liệu

Một PostgreSQL ứng dụng do đội vận hành quản lý ngoài cụm K3s. Schema elearn tách khỏi Keycloak. NestJS API, Processing nội bộ và tác vụ nền là các điểm chạy của cùng ứng dụng. Chúng dùng tài khoản với quyền theo nhiệm vụ. Job FFmpeg, KEDA, RabbitMQ và Cloudflare Worker không kết nối DB. Sơ đồ chia đôi để đọc được trên màn hình. Các bảng lặp tên ở hai hình là cùng thực thể. Hình tập trung quan hệ chính, DDL chứa đầy đủ khóa ghép và quan hệ tham chiếu ngược.

```mermaid
erDiagram
  users ||--o{ user_roles : holds
  roles ||--o{ user_roles : grants
  users ||--o{ app_sessions : authenticates
  users ||--o{ courses : owns
  courses ||--o{ course_versions : versions
  course_categories o|--o{ course_versions : classifies
  course_versions ||--o{ course_reviews : reviewed
  course_versions ||--o{ course_sections : contains
  courses ||--o{ lessons : defines
  course_sections ||--o{ lesson_versions : orders
  lessons ||--o{ lesson_versions : appears
  lessons ||--o{ videos : sources
  videos o|--o{ lesson_versions : selected
  lessons ||--o{ documents : attachments
  documents ||--o{ lesson_documents : linked
  lesson_versions ||--o{ lesson_documents : displays
  users ||--o{ enrollments : joins
  courses ||--o{ enrollments : admits
  enrollments ||--o{ lesson_progress : learns
  lessons ||--o{ lesson_progress : tracks
  videos ||--o{ lesson_progress : resumes
  users ||--o{ notifications : receives
  users ||--o{ api_requests : retries
  users o|--o{ audit_log : acts
```

```mermaid
erDiagram
  videos ||--o{ upload_sessions : uploads
  course_versions ||--o{ upload_sessions : authorizes
  upload_sessions ||--o{ upload_parts : partitions
  videos ||--o{ video_processing_jobs : processes
  videos ||--o{ video_history : records
  video_processing_jobs ||--o{ processing_commands : schedules
  processing_commands ||--o| video_processing_attempts : claimed
  video_processing_attempts ||--o{ video_assets : produces
  video_processing_jobs ||--o{ processing_cases : escalates
  processing_commands o|--o| outbox : dispatched
  inbox }o..o{ outbox : correlates
```

Đường nét đứt inbox–outbox chỉ quan hệ truy vết qua correlation_id, không phải FK. Một lần xác minh từ API có thể tạo outbox mà chưa có inbox. Không phụ thuộc việc sự kiện R2 đến trước hay sau.

### 17.2. Quyền sở hữu và khóa nghiệp vụ

| Module | Bảng và quyết định | Truy vấn chính |
|---|---|---|
| Identity F01–05 | users duy nhất theo issuer và subject. Email dùng tìm kiếm, không dùng nối danh tính. roles, user_roles biểu diễn nhiều vai trò. app_sessions chỉ lưu hash cookie, sid và hạn | Tìm theo token_hash, thu hồi theo user và sid. Keycloak giữ mật khẩu và MFA. Không đồng bộ ngược mật khẩu |
| Course F06–13 | courses giữ chủ và trạng thái gỡ. course_versions giữ nội dung từng bản và lock_version. course_categories gắn với bản. course_reviews lưu lịch sử và người duyệt | Index có điều kiện cho tối đa một bản làm việc, một bản công khai và một yêu cầu mở. Catalog theo published_at và id |
| Nội dung F07–09 | course_sections thuộc một bản. lessons giữ mã ổn định qua nhiều bản. lesson_versions giữ chương, vị trí, tiêu đề và video chính. documents và lesson_documents cho phép tái sử dụng tệp sạch trong các bản của cùng bài | FK ghép chặn bài, chương, tài liệu hoặc nguồn gắn sai đối tượng. Đổi thứ tự trong một giao dịch với ràng buộc vị trí tạm hoãn |
| Video F14–18 | videos là một bản nguồn của một bài. upload_sessions giữ key, multipart ID và kế hoạch. upload_parts giữ digest, ETag và bằng chứng xác nhận mỗi phần | Một phiên đang hoạt động hoặc đã xác minh trên mỗi video. Một cặp bucket và key. Tìm nguồn bị bỏ sót theo state, updated_at |
| Processing F19–25 | video_processing_jobs duy nhất theo video và profile. processing_commands duy nhất theo job và generation. video_processing_attempts duy nhất theo job và số lượt, tối đa một lượt cho mỗi generation | Một lượt RUNNING hoặc VERIFYING và tối đa một SUCCEEDED trên job. Tìm lease hết hạn bằng index một phần |
| Kết quả F22–25 | video_assets lưu master, ảnh, playlist từng mức và tham chiếu inventory. video_history ghi các lần chuyển trạng thái. processing_cases giữ một ca chưa đóng trên job | Lấy bộ theo job và winning_attempt, không chọn theo ngày tạo gần nhất. Lọc ca theo trạng thái và tuổi |
| Tin cậy | inbox chống lặp theo vận chuyển, outbox chống lặp theo topic và dedupe_key. api_requests chống gửi lại thao tác từ client | Quét mục đến hạn chưa gửi và chưa có chủ còn hiệu lực. Có thể có nhiều thông điệp cho cùng correlation_id |
| Learning F26–31 | enrollments có PK người–khóa. lesson_progress có PK người–bài. Vị trí thuộc nguồn hiện hành đã mở, completed_at thuộc bài | Thư viện theo enrolled_at, bài gần nhất theo updated_at. Đổi nguồn đặt mốc về 0, giữ hoàn thành |
| Thông báo và admin F32–40 | notifications duy nhất theo người và mốc nghiệp vụ. audit_log lưu tác nhân, lý do, kết quả, mã tương quan | Danh sách theo người và thời gian, truy vết theo đối tượng hoặc correlation_id. Hạn chế quyền đọc log |

**Lựa chọn dữ liệu** — UUID cho ID ứng dụng, bigint cho byte, mili giây và thứ tự, timestamptz cho thời điểm tuyệt đối, JSONB cho metadata biến đổi như codec, SAR, tiến độ từng pha. Dùng cột định kiểu cho trạng thái, khóa, hạn và trường lọc. Không lưu blob, presigned URL, token R2 hay toàn bộ danh sách segment trong SQL. R2 giữ nguồn, kết quả, báo cáo kỹ thuật và inventory theo đúng tiền tố Phase 4. Một video dài có thể sinh hàng nghìn đoạn, index từng đoạn trong PostgreSQL làm tăng ghi và chi phí dọn. Kiểm tra toàn bộ theo inventory khi công nhận kết quả, đối chiếu định kỳ và khóa phát nếu tệp bị mất.

**PostgreSQL và Redis** — Chọn PostgreSQL vì nghiệp vụ cần giao dịch xuyên bảng, kiểm tra khóa ghép và truy vết quyết định. Chưa thêm Redis vào R1. CDN đã xử lý cache tệp. Chỉ thử Redis sau khi đo p95, truy vấn chậm và tải DB cho thấy dữ liệu công khai lặp lớn. Tránh dùng cache cũ cấp quyền, giữ lease, nhận công việc hoặc lưu tiến độ duy nhất.

**Giới hạn chủ ý** — R1 chỉ một profile đang chọn trên nguồn. Đổi cấu hình lịch sử không tự chuyển bộ đang công khai. Phải lập job có profile mới, xác minh trước khi đổi lựa chọn theo quy trình duyệt. Một hàng lesson_progress không lưu toàn bộ lịch sử xem từng phiên bản. Nếu cần phân tích hành vi sau MVP, bổ sung sự kiện riêng có chính sách lưu giữ. Không hard-delete dòng đang được tham chiếu. Khi xóa tệp, giữ mã và bằng chứng tối thiểu theo chính sách lưu giữ cần chốt.

### 17.3. Ranh giới giao dịch và tranh chấp

**Kỷ luật chung** — Mặc định READ COMMITTED, khóa hàng cha trước khi quyết định, kiểm tra lại điều kiện sau khi có khóa. Thứ tự khi cần nhiều khóa là tài khoản theo ID → khóa học → bản → bài → video → job → attempt → ca. Các thay đổi tiến độ khóa theo người và bài. Dùng khóa chia sẻ cho điều kiện chỉ đọc cần ngăn cập nhật suốt giao dịch. Tất cả đường ghi phải cùng quy ước. Nếu gặp deadlock hoặc lỗi serialization, lặp cả giao dịch có khóa idempotency và ngân sách hữu hạn. Không giữ khóa SQL trong lúc gọi Keycloak, R2, RabbitMQ hoặc FFmpeg.

| Thao tác | Giao dịch và điều kiện thắng | Kết quả khi xung đột |
|---|---|---|
| Chỉnh sửa | Khóa courses và bản làm việc, kiểm tra chủ, trạng thái, If-Match. Nếu chưa có nháp, sao chép cấu trúc bản công khai với section ID mới, giữ lesson ID, tham chiếu nguồn và tài liệu. Sửa bản APPROVED làm mất trạng thái đã duyệt. Tăng lock_version cho mọi thay đổi nội dung | Bản IN_REVIEW phải rút trước. Sai phiên bản trả 412. Không sửa trực tiếp bản PUBLISHED |
| Gửi, duyệt, rút | Khóa bản, kiểm tra BR09, người gửi bằng chủ. Chỉ một review OPEN. Người duyệt phải được giao và khác chủ. Cập nhật review, bản, audit và outbox cùng giao dịch | Quyết định sau khi rút hoặc rút sau khi duyệt trả 409. Gửi lại sau sửa tạo review mới |
| Phát hành | Khóa khóa học và các nguồn liên quan theo ID, kiểm tra đúng bản APPROVED và quyết định gần nhất, khóa không bị chặn, đủ bài, tài liệu CLEAN, nguồn LIVE và bộ thắng hợp lệ. Chuyển bản công khai cũ sang ARCHIVED rồi bản mới sang PUBLISHED trong cùng giao dịch | Nếu bước sau lỗi, rollback cả bước trước. Đọc công khai trong một truy vấn theo cùng version_id. Không dùng hai truy vấn độc lập chọn “mới nhất” |
| Gỡ và khôi phục | Ghi blocked_at, chuyển bản công khai sang REMOVED, vô hiệu phê duyệt đang treo, đóng yêu cầu đang duyệt và ghi audit. Mở chặn sau khắc phục chỉ cho phép duyệt lại | Không tự tái xuất bản hay xóa ghi danh. Chặn cấp chữ ký mới kể từ commit |
| Xác nhận nguồn | Đối chiếu HEAD ngoài giao dịch. Khóa nguồn và phiên, so lại key, dung lượng, trạng thái, chủ và bài. Đặt VERIFIED, verified_upload_id, UPLOADED, job, command, outbox và lịch sử trong cùng commit | Các đường API, consumer và CronJob cùng gọi nghiệp vụ. Nếu đúng cùng nguồn đã nhận, trả kết quả cũ kể cả khi đã PROCESSING. Nếu hủy, dọn tệp đến trễ |
| Claim | Khóa video và job, so khớp command, generation, profile, hạn, trạng thái. Phân bổ attempt_no tăng dần trong khóa job. Tạo attempt và lịch sử QUEUED nếu confirm đến trễ, rồi PROCESSING | Cùng Pod và lệnh còn hạn trả cùng attempt. Chủ khác còn hạn nhận DUPLICATE. Hết hạn chuyển đối chiếu, không cấp hai lượt |
| Finish | Ghi VERIFYING và digest, kiểm tra R2 ngoài giao dịch. Khóa lại, so trạng thái, chủ, lease, generation và nguồn. Ghi assets, SUCCEEDED, winning_attempt, COMPLETED, đóng ca, lịch sử và outbox thông báo cùng commit | Callback lặp cùng kết quả trả thành công, digest khác bị từ chối. Lượt cũ không thể thắng sau retry. Chỉ bộ đối chiếu được cứu báo cáo lượt hết hạn theo Phase 4 |
| Retry và DLQ | Chốt lượt FAILED hoặc EXPIRED, ghi lý do. Khi còn lượt, tăng generation, lập command mới, next_attempt_at và outbox.available_at cùng thời điểm. Hết lượt chuyển DEAD_LETTER, ghi hoặc mở lại ca và phát sự kiện cách ly | Replay thủ công yêu cầu ca OPEN, nguồn hợp lệ, không còn Pod có quyền. Tăng cycle và generation, giữ số thứ tự attempt toàn lịch sử. Giao dịch sau thấy ca RECOVERING |
| Xóa hoặc hủy | Khóa nguồn và kiểm tra tham chiếu bản đang duyệt, đã duyệt hoặc công khai. Chặn xóa khi còn dùng. Gỡ khỏi nháp hợp lệ, vô hiệu lượt đang chạy, ghi cleanup=PENDING và lệnh dọn | Chỉ chuyển DELETED khi kiểm kê xong và quyền ghi cũ đã hết. Không chuyển COMPLETED sang CANCELLED. Dọn lỗi vẫn chặn phát |
| Tiến độ | Mở lượt học mới cấp playback_id phía server. Đổi nguồn thì đặt lại vị trí. Chỉ nhận seq tăng trong lượt hiện hành. Hoàn thành dùng COALESCE(completed_at, thời điểm hiện tại) | Trình phát cũ không ghi đè. Gia hạn cookie không tạo lượt học. Đếm hoàn thành theo đúng danh sách bài công khai, không tính tài liệu |

**SQL minh họa cho relay** — Các ví dụ dùng tham số bind và search_path của ứng dụng, tách khỏi DDL. Giao dịch ngắn lấy lô rồi commit trước khi publish. PostgreSQL [SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html) phù hợp chia việc giữa các relay, không dùng cho truy vấn phân quyền.

```sql
WITH picked AS (
  SELECT id FROM elearn.outbox
  WHERE sent_at IS NULL AND available_at <= clock_timestamp()
    AND (locked_until IS NULL OR locked_until <= clock_timestamp())
  ORDER BY available_at,id LIMIT $1 FOR UPDATE SKIP LOCKED
)
UPDATE elearn.outbox o
SET locked_until=clock_timestamp()+$2::interval,
    lock_token=gen_random_uuid(), tries=tries+1
FROM picked WHERE o.id=picked.id RETURNING o.*;
```

Sau confirm dương, không basic.return, chỉ đặt sent_at và xóa khóa nếu id và lock_token còn khớp, chưa gửi. Với command, cập nhật confirmed_at trong cùng giao dịch, chỉ tiến tới QUEUED khi generation còn khớp và trạng thái cho phép. Mất confirm thì có thể phát trùng. Consumer kiểm tra khóa nghiệp vụ ngoài inbox. Khi lệnh đã xác nhận nhưng được chứng minh thất lạc, mở lại chính hàng outbox đã gửi dưới khóa và ghi audit, giữ commandId. Không tạo command thứ hai cho cùng generation.

**Heartbeat** — Sau khi khóa và kiểm tra nguồn cùng job, dùng điều kiện sau. Nếu không có hàng cập nhật, đọc lại để phân biệt seq trùng với mất quyền. Seq cũ không gia hạn. PostgreSQL lấy giờ thật khi đánh giá để không dùng thời điểm mở giao dịch đã đợi khóa lâu.

```sql
UPDATE elearn.video_processing_attempts a
SET heartbeat_seq=$5, progress=$6::jsonb,
    lease_until=LEAST(a.deadline_at,clock_timestamp()+interval '90 seconds')
FROM elearn.video_processing_jobs j
WHERE j.id=a.job_id AND a.job_id=$1 AND a.attempt_no=$2
  AND a.generation=$3 AND j.generation=$3 AND a.pod_uid=$4
  AND a.state IN ('RUNNING','VERIFYING') AND a.heartbeat_seq<$5
  AND a.lease_until>clock_timestamp() AND a.deadline_at>clock_timestamp()
RETURNING a.lease_until,a.deadline_at;
```

**Tiến độ** — Chỉ thực thi khi đã xác minh người, ghi danh, video hiện hành và thời lượng. Client được tua ngược. Lưu vị trí và xác nhận hoàn thành là hai thao tác độc lập.

```sql
UPDATE elearn.lesson_progress
SET position_ms=$6,last_seq=$5,updated_at=clock_timestamp()
WHERE user_id=$1 AND lesson_id=$2 AND video_id=$3
  AND playback_id=$4 AND last_seq<$5
RETURNING position_ms,last_seq,completed_at;
```

**Phạm vi bảo đảm** — Khóa và [ràng buộc PostgreSQL](https://www.postgresql.org/docs/current/ddl-constraints.html) chặn nhiều lỗi cấu trúc. Các điều kiện liên bảng như chủ thực sự, tài liệu sạch, đúng profile, attempt thắng phải SUCCEEDED, nguồn có đủ biến thể, thời lượng và chuyển trạng thái hợp lệ cần nghiệp vụ giao dịch. DDL không tự triển khai các điều kiện này. Hạn chế quyền ghi trực tiếp, không cấp UPDATE hay DELETE lịch sử cho vai trò ứng dụng thông thường. Tách chủ migration, tài khoản ứng dụng, relay và báo cáo. Phân quyền thực tế phụ thuộc tên role trên VPS.

### 17.4. Vận hành dữ liệu

- Đặt pool theo tổng kết nối API, Processing, CronJob, relay và dự phòng quản trị. Job FFmpeg không mở pool. Theo dõi truy vấn chậm, chờ khóa, số hàng chết và autovacuum cho tiến độ, heartbeat, outbox. Dùng EXPLAIN ANALYZE trên dữ liệu staging đại diện trước khi thêm index.
- Chạy migration có phiên bản theo thứ tự mở rộng → triển khai cả reader và writer tương thích → điền dữ liệu → siết ràng buộc → bỏ trường cũ sau khi không còn Job cũ. DDL kèm theo dành cho database trống.
- Dọn theo lô phiên hết hạn, khóa API và inbox sau cửa sổ phát lại. Không xóa khóa nghiệp vụ còn dùng cho đối chiếu DLQ. Tách lưu trữ lịch sử khi có số đo, chưa phân vùng sớm. Chốt retention theo yêu cầu vận hành và dữ liệu cá nhân.
- Sao lưu PostgreSQL và WAL ngoài VPS, diễn tập phục hồi theo thời điểm. Khi restore phải dừng relay, consumer và cấp claim, kiểm tra Pod còn sống, đối chiếu R2, lệnh broker, phiên đã thu hồi và bản đang phát trước khi mở ghi. Backup DB không thay thế sao lưu tệp hoặc Keycloak.

## 18. Đặc tả API

### 18.1. Quy ước chung

- Tiền tố công khai **/api/v1**. Nội bộ **/internal/v1** chỉ qua mạng cụm, TLS và danh tính workload. Các bảng ghi phần đường dẫn sau tiền tố. Mọi ID nghiệp vụ là UUID trừ mã vai trò, phiên OIDC, khóa bí mật và ID ngoài hệ thống. ID ngắn của Phase 4 là ký hiệu ví dụ. Dùng JSON UTF-8, RFC 3339 UTC, byte và mili giây nguyên. Dấu ? là tùy chọn, dấu [] là danh sách, dấu — là không có body. Tên trong ngoặc nhọn biểu thị trường JSON bắt buộc nếu không có dấu ?.
- **Khách** không cần phiên. **TV** là tài khoản hoạt động có cookie phiên. **GV** có quyền dạy và sở hữu khóa. **HV** là học viên, cần ghi danh hiệu lực cho nội dung. **Duyệt** có quyền REVIEWER và đúng phân công. **VH** là OPERATOR. **QT** là ADMIN. Không tự suy ra quyền dạy, xem hoặc duyệt từ ADMIN. Người giữ nhiều vai trò vẫn bị chặn tự duyệt.
- BFF NestJS dùng Keycloak OIDC Authorization Code + PKCE, lưu state, nonce và verifier tạm thời phía server hoặc cookie giao dịch mã hóa giới hạn một lần. Kiểm tra issuer, chữ ký, audience, thời hạn và nonce. Cookie phiên Secure, HttpOnly, SameSite, giới hạn host. Kiểm tra Origin và CSRF với thao tác browser thay đổi dữ liệu. Không yêu cầu mật khẩu qua API ứng dụng. [Các endpoint OIDC của Keycloak](https://www.keycloak.org/securing-apps/oidc-layers).
- Đề xuất Idempotency-Key cho POST tạo tài nguyên, xử lý lệnh và mở lượt học có tác dụng phụ. Bắt buộc với tạo khóa, chương, bài, phiên upload, complete, gửi duyệt, xuất bản, ghi danh, mở lượt và replay. Khóa theo người, phương thức, đường dẫn cụ thể và khóa client. Dùng digest payload chuẩn hóa. Cùng khóa khác nội dung trả 409 KEY_REUSED. Ghi ý định và kết quả hoặc tham chiếu cùng giao dịch. Yêu cầu còn chạy trả 202 và đường tra cứu khi đã có tham chiếu, nếu chưa thì 409 IN_PROGRESS kèm Retry-After. Luôn kiểm tra quyền lại. Không lưu hay phát lại URL ký và cookie cũ. Mở lượt lặp trả cùng playbackId nếu còn hiện hành. Lượt cũ không được khôi phục.
- Thay đổi bản làm việc dùng If-Match theo ETag của lock_version trên **toàn bản**, kể cả sửa chương và bài. Thiếu trả 428, cũ trả 412. Yêu cầu lặp đã hoàn thành kiểm tra idempotency trước so lại ETag. Trả ETag mới sau thay đổi. Danh sách mặc định limit 20, tối đa 100, cursor mờ chứa cặp thứ tự và ID, kiểm tra cùng bộ lọc và phạm vi quyền. Trả {items[],nextCursor?}. Không trả toàn bộ metadata hoặc dữ liệu cá nhân trong danh sách.
- Lỗi chung dùng application/problem+json với type, title, status, code, detail, correlationId và errors[] tùy chọn. 400 sai cấu trúc, 401 hết phiên, 403 thiếu quyền, 404 không tồn tại hoặc cần ẩn đối tượng, 409 xung đột, 410 hết phiên tải, 413 quá dung lượng, 415 sai định dạng, 422 sai quy tắc, 429 vượt hạn mức, 503 phụ thuộc tạm lỗi. 429/503 trả Retry-After khi biết. Mọi dòng kế thừa lỗi chung. Cột cuối nêu lỗi đặc thù. Trả Cache-Control: no-store cho kết quả riêng tư và cấp quyền. Không trả stack trace, URL nguồn hoặc bí mật.

### 18.2. Tài khoản và danh mục · F01–05, F10

| Method và endpoint | Ai | Request | Response | Quy tắc, kiểm tra và lỗi |
|---|---|---|---|---|
| POST /auth/register | Khách | {returnTo?} | 200 {authorizationUrl} | Khởi tạo đăng ký trên Keycloak, chỉ nhận đường dẫn quay về nội bộ. 400 BAD_RETURN. Chỉ gán STUDENT sau xác minh email |
| POST /auth/login | Khách | {returnTo?} | 200 {authorizationUrl} | Tạo giao dịch PKCE và chuyển trình duyệt đến URL được cấp. Không nhận role. 429 RATE_LIMITED |
| POST /auth/forgot-password | Khách | {returnTo?} | 200 {authorizationUrl} | Mở luồng khôi phục của Keycloak qua trang đăng nhập. Không tiết lộ email có tồn tại. 503 IDP_UNAVAILABLE |
| GET /auth/callback | Giao dịch OIDC | Query code,state | 303 Location và Set-Cookie | Kiểm tra giao dịch một lần, đổi mã, upsert theo issuer và subject, từ chối tài khoản khóa. 400 INVALID_STATE, 403 ACCOUNT_LOCKED |
| POST /auth/logout | TV | — | 204 và xóa cookie | Thu hồi phiên ứng dụng, kết thúc SSO tương ứng. Nếu SSO tạm lỗi thì giữ thu hồi cục bộ và giao tác vụ thử lại. Cookie không còn hiệu lực thì xóa cookie và trả 204 |
| POST /auth/backchannel-logout | Keycloak | Form logout_token | 200 — | Xác minh token logout đúng issuer, audience, sự kiện, sid hoặc subject, chống replay theo jti. Thu hồi phiên liên quan. 400 INVALID_LOGOUT_TOKEN |
| GET /me | TV | — | 200 {id,displayName,email,roles[]} | Chỉ dữ liệu chính mình. 401 SESSION_EXPIRED |
| PATCH /me | TV | {displayName} | 200 {id,displayName} | Trim, chặn trống, cấm thay role hoặc chủ sở hữu. 422 INVALID_PROFILE |
| GET /categories | Khách | Query cursor?,limit? | 200 danh sách {id,name,slug} | Chỉ danh mục hoạt động. 400 BAD_CURSOR |
| POST /admin/categories | QT | {name,slug} | 201 {id,name,slug} | Tên hợp lệ, slug duy nhất. 409 SLUG_EXISTS |
| PATCH /admin/categories/{id} | QT | {name?,active?,reason} | 200 {id,name,active} | Không ngừng danh mục còn bản đang sử dụng. 409 CATEGORY_IN_USE |

Sự kiện đặt lại mật khẩu hoặc khóa từ hệ thống danh tính cần cầu nối tin cậy tới thu hồi app_sessions theo subject, không giả định mọi thay đổi mật khẩu tự phát logout cho mọi phiên. Bổ sung đối chiếu sự kiện bị lỡ và thử đóng trình duyệt giữa luồng trên staging. Tránh lưu token trong nhật ký.

### 18.3. Khóa, chương, bài và kiểm duyệt · F06–13, F37

| Method và endpoint | Ai | Request | Response | Quy tắc, kiểm tra và lỗi |
|---|---|---|---|---|
| POST /courses | TV có INSTRUCTOR | {title,description?,categoryId?} | 201 {id,versionId,state,lockVersion} | Chủ lấy từ phiên. Cho phép thiếu mô tả ở nháp. 422 INVALID_CATEGORY |
| GET /courses | Khách | Query categoryId?,cursor?,limit? | 200 danh sách {id,title,categoryId,publishedAt} | Chỉ PUBLISHED và chưa gỡ. 400 BAD_FILTER |
| GET /courses/{id} | Khách | — | 200 {id,versionId,title,description,sections[{id,title,lessons[{id,title}]}]} | Chỉ đề cương công khai, 404 COURSE_UNAVAILABLE. Không trả key hay đường phát |
| GET /instructor/courses | TV có INSTRUCTOR | Query state?,cursor? | 200 danh sách {id,title,workingVersionId?,publishedVersionId?,state} | Chỉ khóa thuộc mình. 400 BAD_FILTER |
| GET /courses/{id}/versions/{versionId} | GV hoặc Duyệt | — | 200 {id,state,lockVersion,title,description,categoryId,sections[],issues[]} | Bản đúng khóa và quyền, trả ETag. 404 VERSION_NOT_FOUND |
| POST /courses/{id}/draft | GV | {fromVersionId} | 201 {versionId,revision,lockVersion} | Sao từ bản công khai hoặc bản gỡ được phép sửa. 409 WORKING_COPY_EXISTS |
| PUT /courses/{id} | GV | {versionId,title,description,categoryId} | 200 {id,versionId,state,lockVersion} | Thay toàn bộ metadata nháp. categoryId được null ở nháp. 409 VERSION_FROZEN, 412 STALE_VERSION |
| POST /courses/{id}/sections | GV | {versionId,title,position} | 201 {id,position,lockVersion} | Vị trí từ 1 đến số chương + 1. 422 BAD_POSITION |
| PATCH /sections/{id} | GV | {versionId,title?,position?} | 200 {id,title,position,lockVersion} | Đúng bản, cập nhật thứ tự trong một giao dịch. 409 VERSION_FROZEN |
| DELETE /sections/{id} | GV | Query versionId,confirmLessons? | 204 | Nếu còn bài cần xác nhận kèm ETag hiện hành. 409 SECTION_NOT_EMPTY và số bài. Chỉ bỏ liên kết bản nháp |
| POST /courses/{id}/lessons | GV | {versionId,sectionId,title,description?,position} | 201 {id,versionId,sectionId,lockVersion} | Tạo danh tính bài ổn định và nội dung phiên bản. 422 SECTION_MISMATCH |
| PATCH /lessons/{id} | GV | {versionId,sectionId?,position?,title?,description?,videoId?} | 200 {id,versionId,videoId,lockVersion} | Chuyển chương cùng bản. videoId phải thuộc bài hoặc null để gỡ. 409 SOURCE_CHANGED, 422 WRONG_LESSON |
| DELETE /lessons/{id} | GV | Query versionId | 204 | Bỏ bản bài trong nháp và liên kết tài liệu. Giữ lịch sử. 409 VERSION_FROZEN |
| GET /lessons/{id} | HV hoặc GV, Duyệt xem thử | Query versionId? | 200 {id,versionId,title,description,documents[],videoId?,progress?} | HV chỉ lấy bản công khai đã ghi danh. Xem thử cần chỉ rõ bản, không trả tiến độ HV. 403 NO_ACCESS, 404 LESSON_UNAVAILABLE |
| POST /lessons/{id}/documents | GV | {versionId,name,sizeBytes,contentType,sha256} | 201 {documentId,putUrl,expiresAt} | Tệp nhỏ gửi trực tiếp key cách ly. 413 FILE_TOO_LARGE, 415 BAD_TYPE. Xác minh digest và quét trước khi sao sang clean_key bất biến |
| POST /documents/{id}/complete | GV | {versionId,etag} | 202 {documentId,state} | Xác minh HEAD và liên kết. Khởi chạy quét độc lập. 409 OBJECT_MISMATCH |
| PATCH /documents/{id} | GV | {versionId,name} | 200 {id,name,lockVersion} | Chỉ đổi tên liên kết thuộc nháp. 422 EMPTY_NAME |
| DELETE /documents/{id} | GV | Query versionId | 204 | Gỡ liên kết đúng bản, chỉ dọn nếu hết tham chiếu hoạt động. 409 VERSION_FROZEN |
| POST /courses/{id}/reviews | GV | {versionId} | 201 {reviewId,state} | Kiểm tra toàn khóa, đóng băng bản gửi. 422 REVIEW_BLOCKED kèm tất cả lessonId, field và code lỗi |
| POST /reviews/{id}/withdraw | GV | {reason} | 200 {versionId,state,lockVersion} | Chỉ khi OPEN. 409 ALREADY_DECIDED |
| GET /admin/reviews | Duyệt hoặc QT | Query state?,cursor? | 200 danh sách {id,versionId,submittedAt,reviewerId?} | Duyệt chỉ thấy phân công của mình. 400 BAD_FILTER |
| PUT /admin/reviews/{id}/assignee | QT | {reviewerId,reason} | 200 {id,reviewerId} | Kiểm tra quyền và khác chủ. 409 REVIEW_CLOSED, 422 SELF_REVIEW |
| POST /admin/reviews/{id}/decision | Duyệt | {decision,reason,issues?} | 200 {versionId,state,lockVersion} | APPROVED hoặc RETURNED, lý do bắt buộc và chỉ ra mục khi trả. 403 SELF_REVIEW, 409 REVIEW_CLOSED |
| POST /courses/{id}/publish | GV | {versionId,reviewId} | 200 {id,versionId,publishedAt} | Kiểm tra lại phê duyệt mới nhất và bộ phát. 409 APPROVAL_STALE, 422 PUBLISH_BLOCKED |
| POST /admin/courses/{id}/unpublish | QT có quyền duyệt | {reason} | 200 {id,blockedAt} | Gỡ và ngừng cấp quyền mới, giữ lịch sử. 422 REASON_REQUIRED |
| POST /admin/courses/{id}/unblock | QT có quyền duyệt | {reason} | 200 {id,requiresReview} | Chỉ bỏ chặn để duyệt lại. 409 NOT_BLOCKED |

### 18.4. Upload và quản lý video · F14–25

| Method và endpoint | Ai | Request | Response | Quy tắc, kiểm tra và lỗi |
|---|---|---|---|---|
| POST /videos/upload-session | GV | {lessonId,versionId,fileName,contentType,sizeBytes,sha256,videoId?} | 201 {videoId,sessionId,partBytes,partCount,expiresAt,lockVersion} | Kiểm tra chủ, bản nháp, loại và hạn. Tạo nguồn, liên kết nháp và phiên CREATING rồi tạo multipart ngoài DB. Chỉ dùng videoId cũ nếu cùng tệp và lần trước thất bại. 409 ACTIVE_UPLOAD, 413 FILE_TOO_LARGE, 415 BAD_TYPE |
| POST /videos/{id}/parts/sign | GV | {sessionId,fileSha256,parts[{partNo,sizeBytes,sha256}]} | 200 {parts[{partNo,url,headers,expiresAt}]} | Chỉ ký lô có hạn, kiểm tra số, kích thước và digest đã đăng ký, không nhận key client. 409 FILE_CHANGED, 410 UPLOAD_EXPIRED, 422 INVALID_PART |
| GET /videos/{id}/upload-session | GV | Query sessionId,cursor? | 200 {state,partBytes,partCount,confirmedParts[],confirmedBytes,nextCursor?} | Đối chiếu ListParts theo phiên, kiểm tra digest toàn tệp ở bước ký tiếp theo. 409 SESSION_MISMATCH |
| POST /videos/{id}/complete | GV | {sessionId,partCount,sha256} | 202 {videoId,state,statusUrl} | Server tự lấy đủ ListParts theo trang, đối chiếu và ghi ETag rồi Complete. Gửi trùng trả kết quả hiện tại. 409 MISSING_PARTS, 410 UPLOAD_EXPIRED, 422 DIGEST_MISMATCH |
| GET /videos/{id}/status | GV, Duyệt được giao, VH | — | 200 {videoId,state,phase?,confirmedBytes,durationMs?,variants[],updatedAt,nextAction?,supportId?} | Không trả key nguồn, token, log thô. 404 VIDEO_NOT_FOUND. Tách tỷ lệ truyền khỏi tiến độ xử lý |
| POST /videos/{id}/cancel | GV | {sessionId?,reason} | 202 {videoId,state,cleanup} | Vô hiệu claim, ngừng ký, dọn phần dở. 409 ALREADY_COMPLETED, 409 IN_USE |
| DELETE /videos/{id} | GV | Query reasonCode | 202 {videoId,cleanup} | Kiểm tra tất cả tham chiếu và ghi audit. 409 IN_USE trả bản cần gỡ. Dọn bất đồng bộ theo tiền tố |

**Ví dụ khởi tạo** — Gửi POST /api/v1/videos/upload-session với cookie phiên, CSRF, If-Match và Idempotency-Key. Giá trị digest minh họa cấu trúc, không đại diện tệp cụ thể.

```json
{
  "lessonId": "20dbe84e-06f9-4a08-91aa-b19dbaff952f",
  "versionId": "08198492-508b-4aad-8621-14851f8b598e",
  "fileName": "bai-01.mp4",
  "contentType": "video/mp4",
  "sizeBytes": 1073741824,
  "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
}
```

```json
{
  "videoId": "509fb459-8b72-46f4-9df0-6e37671d89af",
  "sessionId": "3ac9cb68-0bf3-4333-907d-5298d7ffbbb1",
  "partBytes": 16777216,
  "partCount": 64,
  "expiresAt": "2026-01-16T08:00:00Z",
  "lockVersion": 8
}
```

**Client → R2** — Tính digest toàn tệp và từng phần bằng Web Worker. Gọi parts/sign cho tối đa ba phần song song theo cấu hình thử. Gửi PUT trực tiếp tới từng URL với đúng header đã ký và byte tương ứng, không kèm cookie ứng dụng. CORS của bucket chỉ cho phép origin ứng dụng và expose ETag. Không dùng hostname CDN để ký. Xem [R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/). Lưu ETag cục bộ, đối chiếu danh sách khi tiếp tục, chỉ gửi phần còn thiếu. URL hết hạn thì xin lại, phiên đã hết phải tạo phiên mới. Không coi ETag multipart là digest nội dung.

**Khôi phục** — Nếu Browser đóng sau phần cuối, CronJob dùng danh sách phần dự kiến đã đăng ký khi sign, ListParts, trạng thái phiên và quyền chủ khóa để quyết định hoàn tất thay. Chưa đủ bằng chứng thì không tự xác nhận. Mất phản hồi Complete thì HEAD trước khi thử lại. Nếu đã xác minh ghi UPLOADED và outbox, trả 202 ngay, không chờ chuyển mã. API, R2 consumer và CronJob dùng cùng khóa nghiệp vụ. Khi thay nguồn ở nháp, giữ nguồn của bản công khai. Nếu nguồn cũ chỉ còn lượt xử lý không được sử dụng thì vô hiệu lượt đó theo Phase 4.

### 18.5. Học tập và thông báo · F26–35

| Method và endpoint | Ai | Request | Response | Quy tắc, kiểm tra và lỗi |
|---|---|---|---|---|
| POST /enrollments | HV | {courseId} | 201 {courseId,enrolledAt} hoặc 200 nếu có | Khóa công khai và chưa bị chặn. Không tự mở ghi danh bị thu hồi. 409 COURSE_CLOSED, 403 REVOKED |
| GET /learning/courses | HV | Query cursor?,limit? | 200 danh sách {courseId,title,available,completedCount,totalCount,resumeLessonId?} | Chỉ thư viện của mình. Bài gần nhất phải còn trong bản hiện hành. Khóa gỡ chỉ báo không khả dụng. 400 BAD_CURSOR |
| POST /lessons/{id}/playback | HV hoặc GV, Duyệt xem thử | {versionId,mode} | 200 {playbackId?,videoId,manifestUrl,positionMs?,completed?,expiresAt} và cookie | LEARN kiểm tra quyền và mở lượt mới. PREVIEW kiểm tra chủ hoặc phân công, không ghi tiến độ. 403 NO_ACCESS, 409 NOT_READY |
| POST /lessons/{id}/playback/renew | Như khi mở | {versionId,videoId,mode,playbackId?} | 200 {expiresAt} và cookie | Kiểm tra lại quyền, đúng nguồn và phiên học, không đổi playbackId. 403 ACCESS_REVOKED, 409 STALE_PLAYBACK |
| POST /documents/{id}/access | HV hoặc người được xem thử | {versionId,mode} | 200 {url,expiresAt} và cookie | Đúng liên kết, CLEAN, chỉ ký đường tệp cụ thể. 403 NO_ACCESS, 409 NOT_CLEAN |
| PUT /lessons/{id}/progress | HV | {videoId,playbackId,seq,positionMs} | 200 {positionMs,lastSeq,completed,updatedAt} | 0 ≤ vị trí ≤ durationMs, seq nguyên dương tăng. Lặp đúng dữ liệu trả kết quả hiện tại. 409 STALE_PLAYBACK hoặc STALE_SEQUENCE, 422 INVALID_POSITION |
| PUT /lessons/{id}/completion | HV | {videoId,playbackId,completed:true} | 200 {completedAt,completedCount,totalCount} | Đã mở đúng bài, không yêu cầu tỷ lệ xem. Lặp giữ thời điểm ban đầu. 409 LESSON_CHANGED |
| GET /notifications | TV | Query unread?,cursor? | 200 danh sách {id,kind,data,createdAt,readAt?} | Lọc theo chủ, không đưa lý do nội bộ vào dữ liệu học viên. 400 BAD_CURSOR |
| PUT /notifications/{id}/read | TV | — | 200 {id,readAt} | Chỉ người nhận, đặt một lần. 404 NOT_FOUND |

Cookie phát do API ký, Cloudflare Worker kiểm tra trước cache cho cả GET, HEAD và Range. Chữ ký giới hạn host và tiền tố của bộ thắng hoặc một tài liệu, không bao gồm báo cáo. Thử TTL 120 giây, gia hạn khi còn 60 giây. Thu hồi chặn cấp mới sau commit, không thu hồi được byte đã tải. Cần giữ cùng hostname cấp cookie và đường media theo Phase 3. Trình duyệt mất mạng giữ trạng thái chưa đồng bộ, không hiển thị đã lưu khi chưa nhận xác nhận. Nếu đổi thiết bị, phiên mới ưu tiên, client cũ phải mở lại thay vì tự ghi đè.

### 18.6. Quản trị và hỗ trợ · F36–40

| Method và endpoint | Ai | Request | Response | Quy tắc, kiểm tra và lỗi |
|---|---|---|---|---|
| GET /admin/users | QT | Query email?,role?,cursor? | 200 danh sách {id,displayName,status,roles[]} | Hạn chế trường riêng tư và lọc hợp lệ. 400 BAD_FILTER |
| PATCH /admin/users/{id} | QT | {status?,instructor?,reason} | 200 {id,status,roles[]} | Chỉ cấp hoặc thu quyền dạy, khóa hoặc mở. Khóa thu hồi phiên. Tuần tự hóa thay đổi liên quan admin cuối. 403 SELF_GRANT, 409 LAST_ADMIN |
| GET /admin/courses | QT hoặc Duyệt | Query state?,ownerId?,cursor? | 200 danh sách {id,versionId,title,state,blockedAt?} | Duyệt giới hạn theo phân công. 400 BAD_FILTER |
| GET /admin/video-jobs | VH hoặc QT có quyền đọc | Query state?,courseId?,supportId?,from?,to?,cursor? | 200 danh sách {jobId,videoId,state,generation,attemptCount,updatedAt,caseId?} | Kiểm tra khoảng thời gian, phân trang theo updatedAt và id. 400 BAD_RANGE |
| GET /admin/video-jobs/{id} | VH hoặc QT có quyền đọc | — | 200 {jobId,state,profileVersion,attempts[],history[],case?,nextAttemptAt?} | Không trả URL ghi, bí mật hoặc nội dung thô. 404 JOB_NOT_FOUND |
| PUT /admin/video-jobs/{id}/case | VH | {caseId,assigneeId,reason} | 200 {caseId,state,assignedTo} | Người nhận có quyền vận hành. 409 CASE_CLOSED, 422 BAD_ASSIGNEE |
| POST /admin/video-jobs/{id}/replay | VH | {caseId,expectedGeneration,reason} | 202 {jobId,generation,cycle,state} | Chỉ ca OPEN hợp lệ, đúng nguồn, có lý do. 409 STALE_GENERATION, ACTIVE_ATTEMPT hoặc SOURCE_UNAVAILABLE |
| POST /admin/video-jobs/{id}/case/close | VH | {caseId,reason,resolution} | 200 {caseId,state,closedAt} | Chỉ sau phục hồi, bàn giao hoặc hủy có bằng chứng. Không ép COMPLETED. 409 UNRESOLVED |
| GET /admin/overview | VH hoặc QT có quyền đọc | Query from,to | 200 {asOf,queueHealth?,jobs,cases,courses,enrollments} | Tổng hợp riêng trạng thái DB và phép đo broker. Metric thiếu trả null và thời điểm cuối. 400 BAD_RANGE |
| GET /admin/audit | QT có quyền kiểm toán | Query targetType,targetId,cursor? | 200 danh sách {action,actorId?,reason,outcome,occurredAt,correlationId} | Chỉ đọc và giới hạn theo quyền. 403 AUDIT_DENIED |

### 18.7. Hợp đồng nội bộ Processing · F19–25

Không định tuyến qua ingress công khai. Chỉ Job media được xác thực bằng danh tính workload ngắn hạn của cụm và khớp Pod UID, namespace, service account và chủ Job. API tự tìm podUid từ danh tính đã xác minh, không tin body tự khai. Đường dẫn đầy đủ bắt đầu bằng /internal/v1. Sau claim, phần **T** trong bảng là /jobs/{jobId}/attempts/{attemptNo}. **G** là trường generation bắt buộc trong body. Các thao tác dùng khóa tự nhiên của lệnh hoặc lần thử thay vì Idempotency-Key của browser.

| Method và endpoint | Quyền | Request | Response | Điều kiện và lỗi |
|---|---|---|---|---|
| POST /jobs/{jobId}/claim | Pod hợp lệ đã nhận lệnh | {commandId,generation,videoId,profileVersion} | 200 {decision,attemptNo?,leaseUntil?,deadlineAt?,source?,profile?} | Đối chiếu bốn trường với DB. ACCEPTED mới được chạy. DUPLICATE, OBSOLETE, CANCELLED chỉ trả sau quyết định bền vững. 409 RECONCILING, 422 COMMAND_MISMATCH, 503 DB_UNAVAILABLE |
| POST T/credentials | Chủ còn hạn | {G,operation,objects[{relativePath,sizeBytes?,sha256?}]} | 200 {grants[{url,headers,expiresAt}]} | READ_SOURCE ánh xạ nguồn nội bộ, WRITE_OUTPUT chỉ theo tiền tố attempt và mẫu tên. Không cho list, ghi tùy ý hoặc cấp thêm sau chốt báo cáo. 403 SCOPE_DENIED, 409 LEASE_LOST |
| PUT T/heartbeat | Chủ còn hạn | {G,seq,phase,processedBytes?,encodedMs?} | 200 {acceptedSeq,leaseUntil,deadlineAt,stop} | Cùng seq không kéo dài hạn lần hai. Dừng nếu hết quyền. 409 LEASE_LOST, 422 INVALID_PROGRESS |
| POST T/finish | Chủ hiện hành hoặc xác nhận lại cùng lượt đã thành công | {G,reportDigest} | 202 {state:VERIFYING} hoặc 200 {state:COMPLETED,jobId,attemptNo} | Tự suy ra vị trí báo cáo. Chỉ một yêu cầu xác minh theo digest. 409 REPORT_CONFLICT hoặc STALE_ATTEMPT, 422 INVALID_INVENTORY |
| GET T/result | Pod đã xác minh của đúng lượt | Query generation | 200 {state,accepted,stop,errorCode?} | Cho đối chiếu sau mất phản hồi, không cấp quyền ghi. 403 OWNER_MISMATCH, 404 UNKNOWN_ATTEMPT |
| POST T/fail | Chủ đúng lượt | {G,errorCode,phase,progress?} | 200 {state,nextAttemptAt?,caseId?} | Processing phân loại lỗi, không cho Job quyết định retry hoặc ép trạng thái. Lặp cùng báo lỗi trả kết quả đã ghi. 409 STALE_ATTEMPT, 422 UNKNOWN_ERROR_CODE |

**ACK trên RabbitMQ** — ACK cùng channel sau khi nhận ACCEPTED hoặc một quyết định bền vững DUPLICATE, OBSOLETE, CANCELLED. Mất phản hồi thì hỏi lại bằng cùng commandId và Pod UID. Không ACK khi chưa biết kết quả claim, không chạy FFmpeg khi chưa được cấp quyền. Lệnh sai định dạng được cách ly có bằng chứng hoặc reject không requeue theo DLX. Sau ACK, heartbeat 15 giây, lease 90 giây và quét 30 giây là cấu hình thử đã thống nhất. Pod tiếp tục heartbeat khi VERIFYING cho tới khi biết kết quả hoặc mất quyền. Không báo fail chỉ vì mất phản hồi finish.

**Quyền upload đầu ra** — Với URL ghi còn hạn, dùng tiền tố staging riêng theo lần thử. Sau kiểm tra, tác vụ tin cậy sao sang vùng bất biến, kiểm tra digest đích và ghi video_assets trỏ vào vùng cuối. Nếu có lỗi sau sao chép, giữ thông tin để đối chiếu hoặc dọn. Không để cookie của học viên trỏ vào staging. Report nằm ngoài đường phát, client chỉ gửi digest. Chỉ dịch vụ đối chiếu trong ứng dụng được hoàn tất phục hồi từ báo cáo sau khi lease hết hạn, không có endpoint công khai bỏ qua fencing.

**Ví dụ lỗi**

```json
{
  "type": "urn:elearn:problem:stale-playback",
  "title": "Phiên học đã được thay thế",
  "status": 409,
  "code": "STALE_PLAYBACK",
  "detail": "Mở lại bài để tiếp tục từ vị trí đã lưu.",
  "correlationId": "9ad32362-ac17-4610-a09d-975d681e6adf"
}
```

### 18.8. Kiểm chứng và điều kiện nghiệm thu

**Đã chạy cục bộ** — DDL và bộ kiểm tra SQL trên PostgreSQL 17.5 nhúng qua PGlite. Kiểm tra không tạo nháp thứ hai, không tự duyệt, không gắn video sai bài, không vượt số phần, chống trùng job, outbox và ghi danh, giới hạn một lượt hoạt động, bỏ heartbeat cũ, từ chối kết quả thiếu báo cáo, cho tua ngược, giữ hoàn thành và chặn cập nhật trễ từ lượt học cũ. Đây là kiểm tra ràng buộc và thao tác tuần tự, chưa phải kiểm thử đồng thời trên VPS.

| Tình huống cần kiểm thử trên PostgreSQL nhiều kết nối và K3s | Kết quả phải chứng minh |
|---|---|
| A1–A2 · API complete, consumer và CronJob chạy cùng lúc, relay mất confirm | Một phiên được công nhận, một job logic, một commandId mỗi generation, một thông báo mỗi mốc |
| A3 · Nhiều relay và nhiều Pod cùng tranh lệnh | Không giữ khóa khi gọi mạng. Một chủ còn hiệu lực. Không làm cạn pool dành cho học viên |
| A4 · Rút và duyệt đồng thời, xuất bản đồng thời với gỡ hoặc xóa | Một quyết định hợp lệ. Không công khai bản lai hoặc mất tệp đang dùng. Kiểm tra cả rollback khi tạo bản mới lỗi |
| A5 · Hai thiết bị mở, tua lùi, xuất bản nguồn mới khi đang lưu | Chỉ playbackId hiện hành ghi được, đúng video, giữ completed_at và tính lại mẫu số trên đề cương hiện hành |
| A6 · Khóa tài khoản, reset mật khẩu, gỡ khóa trong lúc gia hạn, dùng URL cũ trên cache nóng | Không ký mới sau quyết định thu hồi. Ghi cửa sổ còn lại của chữ ký cũ. Không mở được tài liệu, segment hoặc staging bằng URL đơn thuần |
| A7 · Hai admin replay, Pod A hết lease rồi báo thành công khi B đang chạy | Một generation mới, A bị từ chối, tài sản chỉ thuộc lượt thắng. DLQ và lịch sử nhất quán dù broker tạm dừng |
| A8 · Lỗi gửi thông báo sau khi hoàn tất | Bộ phát dùng được, chỉ gửi lại mốc bị thiếu, không khởi chạy FFmpeg lần nữa |

## Tổng kết Phase 5

**Đề xuất cần duyệt** — PostgreSQL là nguồn dữ liệu nghiệp vụ duy nhất. Tách danh tính bài khỏi bản nội dung. Dùng tham chiếu tới lần thử thắng, outbox bền vững và khóa đồng thời theo hàng. R2 lưu byte. API NestJS dùng phiên Keycloak qua BFF. Tách API nội bộ khỏi các endpoint browser. Chưa cần Redis.

| Mã | Điểm cần chốt | Đề xuất hoặc dữ liệu cần thu thập |
|---|---|---|
| P5-01 | Chính sách nhiều thiết bị | Một lượt có quyền ghi cho mỗi người và bài. Mở trên thiết bị khác thay lượt ghi, gia hạn không tạo lượt mới |
| P5-02 | Tách quyền quản trị | ADMIN, REVIEWER và OPERATOR là quyền có thể kết hợp, cấm tự duyệt. Cần quy trình cấp quyền ban đầu và MFA trước production |
| P5-03 | Thời hạn dữ liệu | Chốt thời gian giữ api_requests, inbox, lịch sử, thông báo, báo cáo, nguồn và backup theo cửa sổ retry, điều tra và chính sách dữ liệu |
| P5-04 | Bảo vệ vùng kết quả | Tính chi phí byte, thao tác sao chép và lưu tạm staging sang vùng bất biến. Đo số segment và lượng ghi PostgreSQL cho mỗi video |
| P5-05 | Năng lực VPS và ngân sách | Cần tải học đồng thời, số lần ghi mốc, số giờ xem, kích thước nguồn, phân bố thời lượng, lưu lượng mạng và giá nhà cung cấp để tính Phase 6 |

**Điểm dừng** — Chờ xác nhận Phase 5. Phase 6 sẽ so sánh tổng chi phí K3s trên VPS với phương án serverless theo các kịch bản đã yêu cầu, tính cả công suất nhàn rỗi, vận hành, R2, Cloudflare và phục hồi. Chưa mua dịch vụ hay triển khai hạ tầng.
