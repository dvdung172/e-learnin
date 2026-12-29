# Phase 7 · Kế hoạch triển khai, kiểm thử và quản lý rủi ro

**R1 · Bản đề xuất v0.1 để duyệt**  
[Phase 1 · Nghiệp vụ](01-business-analysis.md) · [Phase 2 · MVP](02-feature-design-mvp.md) · [Phase 3 · Kiến trúc K3s](03-system-architecture.md) · [Phase 4 · Video](04-event-driven-video-processing.md) · [Phase 5 · Database và API](05-database-api.md) · [Phase 6 · Chi phí](06-cloud-cost-break-even.md)

**Quyết định đề xuất** — Dùng sáu sprint để đưa một khóa học có video lớn từ bản nháp tới người học, diễn tập phục hồi và quyết định mở pilot. Kiểm chứng upload thật, nhận việc và phát HLS riêng tư ngay từ Sprint 1 bằng tệp mẫu. Phát hành theo kết quả kiểm thử và giới hạn tải được phê duyệt. Không coi kết thúc Sprint 6 là ngày tự động mở production.

**Hai bảng theo dõi** — [40 tính năng và tiêu chí nghiệm thu](07-feature-acceptance.csv) · [69 hợp đồng API và nhánh lỗi](07-api-acceptance.csv). Mỗi dòng ghi sprint chịu trách nhiệm bàn giao lần đầu. Mọi dòng phải được kiểm tra hồi quy trên bản ứng viên. Một tính năng xử lý nền có thể không có endpoint riêng. Cột tính năng chính trong bảng API chỉ phục vụ phân công.

**Tình trạng thực tế** — Workspace có hồ sơ thiết kế, DDL, kiểm tra SQL và mô hình giá. Phase 4 đã thử tệp tổng hợp 10 giây. Phase 5 đã thử ràng buộc tuần tự trên PostgreSQL nhúng. Phase 6 đã kiểm tra phép tính. Chưa có bản ứng dụng chạy xuyên suốt hay kết quả tải, bảo mật và phục hồi trên VPS. Vì vậy trạng thái ban đầu trong hai bảng là “Chưa chạy”.

## 23. Chiến lược kiểm thử

### 23.1. Phạm vi, môi trường và trách nhiệm

| Tầng kiểm thử | Công cụ đề xuất và nơi chạy | Nội dung kiểm tra | Người chịu trách nhiệm, bằng chứng |
|---|---|---|---|
| Unit | Vitest cho TypeScript, kiểm tra hàm thuần của Worker | Phân quyền, điều kiện duyệt, trạng thái video, quy tắc phần cuối, chọn mức chất lượng, backoff, tiến độ và hết hạn | Người phát triển module, báo cáo từng PR |
| Integration | Testcontainers hoặc service container trong CI, PostgreSQL thật, RabbitMQ, Keycloak và FFmpeg | Migration, khóa và transaction đồng thời, ACK, confirm, outbox, OIDC, checksum, đọc báo cáo HLS | Backend và Media, log kiểm thử cùng phiên bản image |
| API contract | OpenAPI tạo khi triển khai, Fastify inject hoặc HTTP client, so khác biệt trong CI | 63 route /api/v1 và 6 route /internal/v1. So method, path, schema, mã lỗi, ETag, quyền và tác dụng phụ với bảng API | Backend và QA, đối chiếu từng API-ID |
| E2E và khả dụng | Playwright, trình duyệt thật, thử Safari trên thiết bị có HLS gốc và Chromium dùng hls.js | Nghiệp vụ B1–B3 và A1–A8, mạng chập chờn, chuyển tab, tua, bàn phím, thông báo và tiếp tục học | QA và đại diện từng vai trò, trace đã lọc dữ liệu nhạy cảm |
| Load và stress | k6, bộ phát tải upload theo luồng, nhóm trình duyệt đo khung hình đầu | Đo tải hỗn hợp, tăng dần tải, dồn lượt, ngâm tải, giảm tải và phục hồi | SRE và Media, file cấu hình tải, dashboard, hóa đơn thử |
| Failure recovery | Lỗi chủ động trên staging cô lập, khôi phục trên máy tách biệt | Dừng Pod, mất heartbeat, lỗi storage, mất node và quorum, chuyển DB, phục hồi theo thời điểm | SRE và DBA, diễn biến có mốc UTC và báo cáo đối chiếu |
| Security | Kiểm tra quyền bằng tài khoản thử, dependency và image scanning, kiểm tra IaC và cấu hình | Tách người dùng, hết phiên, cache nóng, giới hạn tệp, bí mật, phân quyền workload và luồng thu hồi | Phụ trách bảo mật, ma trận quyết định và báo cáo khắc phục |

**Môi trường** — Local dùng bộ dữ liệu tổng hợp. CI dựng dữ liệu mới từng lượt và không có khóa production. Staging dùng realm, queue, bucket, hostname, khóa ký và namespace riêng. Xác minh multipart, sự kiện R2 và cache tại biên trên tài khoản thử có giới hạn chi phí. Mô phỏng lưu trữ cục bộ không đủ chứng minh CORS, chữ ký và thời điểm ACK thực. Production chỉ chạy kiểm tra nhẹ bằng khóa học và tài khoản thử đã cho phép, không tạo sự cố chủ động.

**Dữ liệu chuẩn** — Hai chủ khóa I1, I2. Một người duyệt độc lập, một người có đồng thời quyền dạy và duyệt, hai nhân viên vận hành và hai quản trị viên. Học viên S1 đã ghi danh, S2 chưa ghi danh, S3 bị khóa. Khóa C1 có bản công khai và nháp thay video, C2 của I2. Chuẩn bị hai tệp cùng tên và kích thước nhưng khác digest, một nguồn sát giới hạn được duyệt, một nguồn vượt giới hạn, một tệp có phần cuối nhỏ, video quay màn hình có chữ và giọng thật được phép sử dụng, 360p không tiếng, 480p, 720p, 1080p, nguồn dưới 360p, tệp hỏng, sai MIME và tài liệu bị từ chối theo fixture an toàn. Mỗi lần chạy có mã riêng, digest và danh sách tệp phải dọn.

**Cách ghi kết quả** — Dùng Chưa chạy, Đạt, Không đạt hoặc Bị chặn. Tách bản sao CSV theo release. Ghi commit, digest image, phiên bản profile, môi trường, người xác nhận, mã lỗi và liên kết tới bằng chứng. Với API, lưu riêng kết quả nhánh đúng, nhánh lỗi và kiểm tra quyền trong báo cáo đính kèm. Chỉ đánh Đạt khi mọi nhánh áp dụng đều đạt. Không lưu token, URL ký, cookie, thông tin cá nhân hay video thật trong báo cáo CI.

### 23.2. Kịch bản nghiệm thu xuyên suốt

| Mã | Thiết lập và thao tác | Điều kiện đạt, bằng chứng cần đối chiếu |
|---|---|---|
| B1 · Tài khoản | Đăng ký, xác minh, gửi lại xác minh, đăng nhập, sửa tên, reset mật khẩu khi đang có hai phiên. Thu quyền dạy và thử tự cấp lại | Không tạo tài khoản trùng, không mở phiên bằng mã cũ. Phiên cũ bị thu hồi. Mất quyền dạy chặn ký mới. Giữ lịch sử học. Đối chiếu Keycloak, app_sessions và audit |
| B2 · Biên soạn | Tạo hai khóa, phân loại, đổi thứ tự chương, chuyển bài, hủy xóa chương có bài. Hai cửa sổ sửa cùng ETag. Thử xem nháp bằng khách | ID bài ổn định, không mất cập nhật. Cửa sổ cũ nhận 412. Danh mục không lộ bản nháp và không ngừng được khi còn dùng |
| B3 · Báo cáo | Cố định thời điểm chốt, tạo ca mới, đóng, mở lại. Lặp ghi danh và thử lại cùng job. Tắt nguồn metric broker | Tồn cuối bằng tồn đầu cộng ca mới và mở lại trừ ca đóng. Tách số video, số lượt và số ghi danh. Dữ liệu thiếu hiện chưa xác định. Truy được tác nhân và lý do |
| A1 · Upload lớn | Truyền tệp trong hạn, ngắt mạng sau nhiều phần, hết hạn URL, chọn nhầm tệp rồi chọn đúng. Đóng tab trước và sau Complete. Thử hết hạn phiên | Chỉ gửi phần thiếu, digest khớp, không upload video qua API. CronJob chỉ hoàn tất khi đủ bằng chứng. Kiểm tra byte phía trình duyệt, R2 và upload_parts |
| A2 · Event | Gửi sự kiện trước và sau xác nhận API, gửi lặp với hai ID khác nhau, bỏ sự kiện rồi chạy đối chiếu. Phát tín hiệu từ vùng output | Một nguồn, một job theo profile, một command mỗi generation và một thông báo mỗi mốc. Không có vòng lặp output. So inbox, outbox, lệnh và lịch sử |
| A3 · Tải hỗn hợp | Duy trì phiên học trong lúc tải nhiều nguồn dài, giữ một Pod Pending, dừng endpoint metric rồi khôi phục. So eager với accurate trên cùng tải | Ghi tiến độ, lưu nháp và phát bài đã xuất bản trong ngưỡng được duyệt. Không vượt sức chứa hoặc chạy media trên node API. Tồn được xả, không mất việc |
| A4 · Xuất bản | Bỏ một segment và để một tài liệu lỗi. Gửi duyệt, sửa, rút đồng thời với quyết định, thử tự duyệt, thay video sau duyệt, sau đó duyệt lại | Chỉ ra mọi mục chặn, không chấp nhận tự duyệt hay phê duyệt cũ. Bản cũ vẫn học được. Khi thay bản, đề cương và tài sản luôn thuộc cùng bản |
| A5 · Học tập | Ghi danh lặp. A lưu 750 giây trên bài đủ dài, B tiếp tục rồi tua về 480 giây. A gửi trễ. Đánh dấu lặp, đổi chất lượng, thay nguồn, thêm bài | Một ghi danh, B giữ mốc 480 giây. Đổi mức không tạo lượt. Thay nguồn bắt đầu từ đầu nhưng giữ hoàn thành. Tiến độ từ 3/4 thành 3/5 |
| A6 · Nội dung riêng tư | Làm nóng cache bằng S1 rồi dùng S2, S3 và khách. Kiểm tra cả GET, HEAD và Range trên manifest, segment, ảnh, tài liệu, bản khác và staging. Gỡ khóa ngay sau gia hạn | Không cấp dữ liệu sai quyền. Kiểm tra Cache API sau quyền. Không đọc trực tiếp R2 riêng tư. Ghi rõ thời điểm quyết định, lần cấp cuối, yêu cầu cuối thành công và lần bị chặn |
| A7a · Bàn giao | Làm mất confirm, sai tuyến ở môi trường thử, dừng Pod trước claim, sau commit trước ACK, sau ACK. Tạo hai claim cùng lệnh | Trước ACK có thể giao lại, sau ACK bộ đối chiếu chịu trách nhiệm. Một chủ còn hiệu lực, một kết quả thắng, mọi job truy được dù ready bằng 0 |
| A7b · Timeout và DLQ | Tạo nguồn hỏng, lỗi tạm, FFmpeg không tiến triển nhưng còn heartbeat, giới hạn RAM hoặc đĩa, mất node. Cho hai người cùng replay | Lỗi nguồn yêu cầu thay. Lỗi tạm tự phục hồi hoặc dừng đúng ngân sách. Có một ca chưa đóng, một generation mới khi replay. Không lặp vô hạn |
| A7c · Kết quả đến muộn | Đã ghi báo cáo thì chặn callback, dừng DB thử nghiệm rồi khôi phục. Hủy khi đang chạy, thử hoàn tất từ lượt cũ, thử xóa nguồn còn dùng | Chỉ cứu báo cáo khi chưa có lượt mới và tài sản đạt. Không encode lại vì mất phản hồi. Hủy thắng thì không gắn kết quả. Xóa không ảnh hưởng bản còn tham chiếu |
| A8 · Thông báo | Dừng gửi thông báo khi đã COMPLETED. Tạm dừng relay cách ly riêng. Phục hồi và phát lại. Mở hộp thông báo trên hai thiết bị | Vẫn xem thử được, đúng người nhận, đúng một thông báo mỗi mốc, giữ đã đọc. Ca DLQ còn truy vết được. Số lượt FFmpeg không tăng |

**Thiết kế kiểm thử đồng thời** — Dùng hai kết nối PostgreSQL với điểm đồng bộ trước commit, đảo thứ tự bên đi trước và lặp lại. Kiểm tra trạng thái cuối, lịch sử, outbox và phản hồi của bên thua. Với mọi ca A7, lưu trục thời gian gồm correlationId, commandId, generation, attemptNo, Pod UID, ACK, hết hạn và quyết định cuối. Phân biệt lượt thực thi trùng với kết quả nghiệp vụ trùng. Không dùng số phần tử hiện tại trong queue làm bằng chứng duy nhất.

### 23.3. Đo hiệu năng và công suất

**Mục tiêu** — Tìm tải có thể cam kết cho pilot và chi phí đi kèm. Các con số bên dưới là đầu vào thí nghiệm. Chủ sản phẩm và SRE cần chốt ngưỡng chấp nhận trước lần chạy nghiệm thu, lưu theo build và không hạ ngưỡng sau khi thấy kết quả để hợp thức hóa phát hành.

| Đợt | Tải đề xuất | Quyết định từ kết quả |
|---|---|---|
| L0 · Đường cơ sở | Cùng tập học viên, thiết bị và mạng, chỉ đọc khóa, phát, gia hạn, lưu mốc. Chạy riêng cache lạnh và nóng | Đo p50/p95/p99 theo route, tỷ lệ lỗi, thời gian khung hình đầu và dừng đệm. Lưu cỡ mẫu và điều kiện đo |
| L1 · Media | Cùng image và bộ nguồn. Chạy 1, 2 rồi 3 Job/node nếu đủ tài nguyên, tối thiểu ba lượt mỗi cấu hình để sàng lọc độ biến thiên | Đo phút nguồn hoàn thành/giờ, RTF, đỉnh RAM, CPU steal, IOPS, đĩa, GiB ra và số PUT. Không suy p95 ổn định từ ba lượt |
| L2 · Hỗn hợp | Giữ nguyên L0, thêm upload và encode từ L1. Khởi động 10 phút rồi giữ tải ít nhất 30 phút và đủ một chu kỳ video dài nhất | So chênh lệch với L0, p95 chờ claim, thời gian xử lý, tỷ lệ retry và tải DB. Chọn k cao nhất vẫn đạt mọi điều kiện |
| L3 · Dồn và stress | Trên staging tăng lần lượt 50%, 100%, 150% tải pilot và cao hơn theo bước nhỏ nếu còn an toàn. Dồn một nhóm upload vào cùng thời điểm, sau đó ngừng tải mới | Tìm điểm bão hòa đầu tiên. Ghi thời gian phát hiện, điều tiết, xả backlog và trở về nền. Dừng khi vượt ngân sách hoặc có nguy cơ mất dữ liệu |
| L4 · Ngâm tải và phục hồi | Đề xuất 6 giờ ở tải pilot với nhiều lần gia hạn, retry, rollout và dọn tệp. Thử riêng vòng đời vượt hạn phiên tải bằng đồng hồ kiểm thử hoặc đợt dài tương ứng | Kiểm tra rò bộ nhớ, cạn pool, tăng đĩa, outbox tồn, tài sản không được dọn và cảnh báo ngoài cụm |
| L5 · Mất năng lực | Trên staging có đủ topology, ngừng lần lượt một node media, một broker, một server K3s, sau mỗi lần phục hồi đầy đủ mới thử tiếp | So công suất còn lại với mục tiêu N+1, tỷ lệ lỗi và thời gian khôi phục. Cụm ba VPS pilot không đủ chứng minh HA production |

**Ví dụ dựng tải có thể tái lập** — Chọn mốc so sánh 1.000 video/tháng của Phase 6, tương ứng trung bình 1,39 nguồn/giờ và 5.000 giờ xem/720 giờ ≈ 6,94 phiên phát đồng thời. Đây là trung bình, chưa cho biết đỉnh. Thử nhạy cảm với hệ số đỉnh 5 và 10, tức khoảng 35 và 70 phiên, 7 và 14 nguồn/giờ. Ở 70 phiên xem, giả định lưu mốc mỗi 15 giây tạo khoảng 4,67 lần ghi/giây, gia hạn mỗi 60 giây tạo 1,17 lượt/giây và segment 4 giây tạo khoảng 17,5 GET/giây ở biên trước playlist, tua và retry. Giữ một nhóm phát thật để đo QoE. Trình tạo tải HTTP không thay thế trình phát.

Với k = 3, T = 1.200 giây và tải thử lại 5%, một máy hoàn thành khoảng 8,57 nguồn/giờ khi đầy tải. Hai máy đạt khoảng 17,14 nguồn/giờ, tương đương 12 nguồn/giờ ở mục tiêu 70%. Khi mất một máy và vẫn nhận 14 nguồn/giờ liên tục, hàng chờ tăng khoảng 5,43 nguồn/giờ. Cần xác nhận thời gian chờ chấp nhận được hoặc bổ sung suất. Không suy năng lực giờ cao điểm từ ngưỡng hòa vốn 2.358 video/tháng.

### 23.4. Ngưỡng nghiệm thu và dữ liệu quan sát

| Nhóm | Phép đo | Cách quyết định |
|---|---|---|
| Toàn vẹn và quyền | Số trường hợp cấp sai quyền, xuất bản sai bản, mất job, kết quả thắng trùng, mất tiến độ đã xác nhận ngoài chính sách | Bất kỳ vi phạm nào trong bộ thử đều chặn phát hành. Đây là điều kiện đúng sai của nghiệp vụ |
| API và player | p95 theo route, tỷ lệ thành công của request hợp lệ, startup từ thao tác phát tới khung đầu, thời gian đệm / thời gian xem | PO chọn giới hạn tuyệt đối theo thử nghiệm người học. SRE chốt mức suy giảm tối đa so với L0 khi bật chuyển mã. Tách lỗi người dùng khỏi lỗi hệ thống |
| Upload và queue | Byte gửi lại, tuổi phiên, outbox lâu nhất, ready, unacked, Pending, tuổi job chưa claim từ DB | Chốt ngân sách chờ theo nhu cầu giảng viên. Không coi queue trống là đạt khi lease hết hạn chưa được xử lý |
| FFmpeg | Thời gian từ UPLOADED tới COMPLETED, RTF theo nhóm nguồn, số bản hợp lệ đã hoàn tất / số bản hợp lệ đến hạn, số job có hơn một attempt / số job đã chạy | Báo riêng chưa xong, bị hủy và nguồn lỗi. Chốt deadline theo thời lượng đuôi dài, không theo trung bình 1.200 giây |
| DLQ và phục hồi | Số ca theo tầng, tuổi ca chưa nhận, lần quét thành công cuối, thời gian phát hiện và phục hồi | Mỗi ca có người nhận và hành động. Kiểm thử bộ quét với heartbeat 15 giây, lease 90 giây, quét 30 giây. Khoảng 90–120 giây chỉ là kỳ vọng phát hiện từ lần gia hạn cuối khi hệ thống khỏe |
| CDN và tiền | Hit theo request và byte, ms CPU Worker, chi phí mỗi phút nguồn và mỗi giờ xem, đỉnh dung lượng R2 hằng ngày | Đối chiếu [máy tính Phase 6](06-cost-calculator.html) với số đo thực. Chốt ngân sách thử, chi phí tối đa và cảnh báo trước khi tăng tải |
| Khôi phục dữ liệu | RPO đo bằng khoảng cách từ dữ liệu cuối phục hồi nhất quán tới sự cố. RTO đo từ sự cố đến khi kiểm tra nghiệp vụ sau chuyển đổi đạt | PO và DBA xác nhận hai giá trị trước diễn tập. Production cần bằng chứng phục hồi thực tế trong ngưỡng |

Dùng Prometheus, Grafana, Alertmanager cho số đo và cảnh báo, Loki cho log, OpenTelemetry và Tempo cho trace. Chỉ gắn nhãn metric có ít giá trị như phase, nhóm lỗi, loại nguồn. ID cá nhân và ID duy nhất không làm nhãn metric. Theo dõi ngoài cụm để phát hiện chính hệ thống giám sát ngừng hoạt động. Trước khi có ngưỡng được duyệt, kết quả tải chỉ dùng để đánh giá, chưa đủ quyết định phát hành.

## 24. Lộ trình triển khai

### 24.1. Kế hoạch sáu sprint

**Giả định lập kế hoạch** — Mỗi sprint hai tuần, tổng 12 tuần nếu nguồn lực và môi trường sẵn sàng. Đây là khung lập kế hoạch để đội ước lượng lại sau Sprint 1. Chưa xác nhận nhân sự, năng suất hoặc ngày bắt đầu. Cần có người chịu trách nhiệm sản phẩm và nghiệm thu, web, backend, xử lý media, vận hành dữ liệu và QA. Có thể kiêm nhiệm theo năng lực. Các nhãn Nội dung và Học tập trong CSV chỉ nhóm chức năng, không yêu cầu thành lập phòng ban riêng.

| Sprint và mục tiêu | Nhiệm vụ và đầu mối | Sản phẩm bàn giao | Phụ thuộc | Tiêu chí kết thúc | Rủi ro và xử lý |
|---|---|---|---|---|---|
| S1 · Tuần 1–2 · Kiểm chứng tích hợp rủi ro cao | Tech lead rà lại BR và contract, tổ chức repo, CI và migration. SRE dựng sandbox K3s, DB, broker, môi trường R2. Media chứng minh đường tải → sự kiện → Job → HLS. QA chuẩn bị fixture và đo đường cơ sở | Bộ khung chạy được, CI trên PR, dữ liệu thử, trace một tệp từ trình duyệt tới HLS riêng tư, sổ quyết định và chi phí thử | Quyền môi trường thử, tên miền thử, ngân sách, tài khoản dịch vụ, tệp đại diện | Dựng lại từ tài liệu, chạy SQL theo thứ tự, nhận một lệnh qua KEDA, phát mẫu khi đủ quyền, từ chối khi thiếu quyền. Đo tài nguyên một Job | R2 và quyền cache khác mô phỏng. Nếu thiếu tài khoản vẫn làm local, giữ cổng tích hợp ở trạng thái bị chặn đến khi thử thật |
| S2 · Tuần 3–4 · Tạo khóa và kiểm soát quyền | Web và API triển khai F01–08, F10, F36. OIDC, profile, phân quyền, khóa tài khoản, danh mục, nháp, chương, bài, ETag. DBA thử nhiều kết nối | Giảng viên tự soạn đề cương, admin quản lý quyền. Khách xem catalog từ bản công khai mẫu. Có test quyền và xung đột | S1, Keycloak, SMTP thử, migration và các vai trò mẫu | B1 và B2 đạt. Hai người sửa không ghi đè. Người chưa có quyền không sửa được dù biết ID. Đã kiểm tra reset mật khẩu và đóng phiên | Phiên SSO còn hiệu lực. Diễn tập thu hồi và đồng bộ khi mất sự kiện. Chặn phát hành nếu còn đường truy cập sai |
| S3 · Tuần 5–6 · Tải tiếp tục được | Media, API và Web làm F09, F14–16, F32, F35. Ký từng phần, digest, ListParts, xác nhận, quét bù, thông báo, cách ly tài liệu. Dựng giao dịch UPLOADED và outbox trước consumer chính thức | Tải thật tới R2, phục hồi sau mất mạng, tài liệu có kết quả quét, thông báo nhận tệp, lệnh bền vững chờ chuyển | S2 có chủ và bài. S1 đã kiểm tra CORS, multipart và sự kiện | A1 đạt. Phần tiếp nhận A2 chỉ có một job logic dù gọi lặp. Tệp lỗi chưa được phục vụ. Không có byte video đi qua API | Hash tệp lớn chậm, đóng tab hoặc ghi sai phần. Đo bộ nhớ Web Worker, byte gửi lại và đối chiếu tệp bỏ dở |
| S4 · Tuần 7–8 · Xử lý và phục hồi video | Media, API, SRE triển khai F17–25, F33, F38–39. Cloudflare pull, relay, RabbitMQ, ScaledJob, claim, heartbeat, FFmpeg, inventory, finish, retry, DLQ, màn hình ca lỗi và dọn tệp | Chuyển mã tới 720p, ảnh, kết quả bất biến, dashboard hàng chờ, xử lý ca và runbook. Benchmark L1 | S3, node media cô lập, quyền R2 theo lần thử và workload identity | A2, A7a–c và A8 đạt trên phạm vi đã tích hợp. Thiếu segment không được COMPLETED. Mất Pod sau ACK vẫn phục hồi. Ghi kết quả so sánh k | Khối lượng lớn nhất. Chuyển thử nghiệm nhận việc lên S1 và outbox lên S3. Nếu quá tải, tách thêm sprint và cập nhật lịch thay vì bỏ phục hồi |
| S5 · Tuần 9–10 · Học trọn hành trình | Nội dung, Học tập và API làm F11–13, F26–31, F34, F37, F40. Kiểm duyệt, phát hành, xem trước, Worker kiểm tra trước cache, phát HLS, ghi danh, đồng bộ, báo cáo và audit | Một khóa đã duyệt có thể học thật qua CDN, hai thiết bị, báo cáo và lịch sử. Bản ứng viên đủ F01–40 | S2–S4, route media, khóa ký, trình duyệt và người dùng thử | A4–A6, B3 và A8 đạt. Chạy hồi quy toàn hành trình. Đã đo L0, L2 và chốt ngưỡng pilot trước đợt nghiệm thu cuối | Rò quyền qua cache hoặc dữ liệu cũ. Kiểm tra cookie theo tiền tố, gỡ lúc phát, cache nóng và cạnh tranh cập nhật |
| S6 · Tuần 11–12 · Quyết định phát hành | QA chủ trì hồi quy, tải, stress và khôi phục. SRE kiểm tra triển khai, sao lưu, chuyển dự phòng, nâng cấp, chi phí và trực ca. PO tổ chức UAT | Báo cáo thử, ma trận có bằng chứng, image cố định, kế hoạch rollback, biên bản Go hoặc No-Go và phạm vi pilot | S5, ngưỡng đã duyệt, cửa sổ thử, người trực, môi trường đủ tương đồng với đích | Hoàn tất các cổng ở 24.5 cho môi trường định mở. Nếu chưa đủ HA chỉ đánh giá pilot giới hạn. Chỉ mở sau phê duyệt phát hành riêng | Chưa đạt cổng thì trì hoãn, sửa, chạy lại các ca bị ảnh hưởng và hồi quy. Không lấy mốc tuần làm bằng chứng đạt |

**Đường phụ thuộc** — Danh tính và bài ổn định → phiên tải đúng chủ → nguồn xác minh và outbox → claim có hạn → HLS đã kiểm tra → duyệt đúng bản → quyền ở biên → tiến độ đa thiết bị. Có thể làm song song giao diện bằng dữ liệu mẫu sau khi chốt contract. Không đánh dấu nghiệm thu tích hợp chỉ bằng mock.

**Tiêu chuẩn hoàn thành một thay đổi** — Có mã F và ca thử liên quan, review, migration tương thích khi cần, cập nhật hợp đồng, test nhánh thành công và nhánh lỗi, log có mã tương quan, kiểm tra quyền và hướng dẫn phục hồi. Thay đổi ảnh hưởng R2 hoặc thời lượng FFmpeg phải ghi cả chi phí và số đo. Sửa lỗi đi kèm ca hồi quy tái hiện được.

### 24.2. Cấu trúc mã nguồn đề xuất

Một monorepo TypeScript dùng workspace chung. Cây dưới đây là thiết kế cho S1, chưa khởi tạo ứng dụng.

```text
apps/
  web/                       React, Vite, giao diện theo vai trò
  api/                       NestJS, Fastify, BFF và API công khai
  processing-api/            Điểm vào nội bộ cho Job
  background/                Cloudflare pull, outbox, thông báo, đối chiếu và dọn tệp
  media-job/                 Tiến trình giám sát FFmpeg, ffprobe và báo cáo
  media-edge/                Cloudflare Worker xác minh quyền trước cache
packages/
  domain/                    Identity, Course, Video, Processing, Learning, Notification, Admin
  contracts/                 DTO HTTP, event, command và report có phiên bản
  persistence/               Kysely, repository theo module và migration
  observability/             Log, metric, trace và lọc dữ liệu nhạy cảm
infra/
  terraform/                 VPS, mạng và tài nguyên Cloud được hỗ trợ
  ansible/                   Cấu hình máy, K3s và PostgreSQL
  helm/                      Chart, ScaledJob và CronJob
  gitops/                    Argo CD và giá trị từng môi trường
tests/
  fixtures/                  Mẫu tổng hợp và metadata kiểm tra
  integration/
  contracts/
  e2e/
  load/
  recovery/
docs/
  runbooks/
```

API, Processing và tác vụ nền dùng chung nghiệp vụ, tách entrypoint và quyền chạy. Cấm phụ thuộc từ media-job và media-edge sang persistence bằng quy tắc import trong CI. Worker chỉ nhận hợp đồng và quyền đúng lần thử. Không đóng gói bí mật hoặc tệp video thực vào repo. Biến [DDL mẫu](05-schema.sql) thành migration có phiên bản trong S1, giữ [SQL kiểm tra](05-schema-checks.sql) chạy sau migration trên DB thử. Mọi thay đổi sau đó cần kiểm tra nâng cấp từ bản liền trước.

### 24.3. Hạ tầng và trình tự triển khai

1. **Khởi tạo** — Terraform quản lý máy, mạng riêng, firewall, LB và trạng thái hạ tầng có mã hóa, khóa và backup. Ansible cấu hình Ubuntu LTS, đồng bộ giờ, vá máy, volume, K3s, pgBackRest và PostgreSQL riêng. Chia tách bí mật từng môi trường, cấp quyền tối thiểu và kiểm tra khả năng thay khóa.
2. **Pilot** — Một server K3s kiêm ứng dụng và broker, một VPS DB, một agent media. Đặt hạn mức tài nguyên, node affinity bắt buộc và taint cho media. Ghi nhận điểm lỗi đơn, thử khôi phục từ backup. Không bán cam kết sẵn sàng cao dựa trên cấu hình này.
3. **Production** — Ba K3s server embedded etcd, ba RabbitMQ replica với volume riêng và phân bố khác máy, hai VPS DB primary/standby, tối thiểu hai media agent theo kết quả tải. LB có kiểm tra sức khỏe tới nhiều ingress. Xác minh miền lỗi độc lập thực tế. Không bảo trì cùng lúc hai thành viên quorum. Tham chiếu [K3s snapshot và restore](https://docs.k3s.io/cli/etcd-snapshot) và [RabbitMQ quorum queues](https://www.rabbitmq.com/docs/quorum-queues).
4. **Dịch vụ chung** — Traefik, cert-manager, Keycloak, SMTP, broker, KEDA, quan sát và cảnh báo. Kiểm tra TLS, DNS, đồng bộ giờ, hạn chứng chỉ, tồn đĩa, mạng riêng, quyền DB và backup ngoài VPS. Không expose API nội bộ hoặc broker ra Internet.
5. **Dữ liệu và media** — Tạo bucket nguồn, staging, vùng phát bất biến và khu vực backup riêng về quyền. Giới hạn CORS và URL tải theo [R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/). Bật sự kiện chỉ cho nguồn. Thiết lập DLQ từng tầng, tài khoản đọc metric riêng và [ScaledJob](https://keda.sh/docs/2.21/reference/scaledjob-spec/) có giới hạn. Bắt đầu một Job trên node thử rồi tăng sau L1.
6. **Kích hoạt theo thứ tự** — Migration mở rộng → API nội bộ và consumer đọc được cả phiên bản cũ → Job, tác vụ đối chiếu và relay → API phát lệnh mới → web. Triển khai Worker biên và khóa công khai trước khi ký quyền bằng khóa tương ứng. Test bằng tài khoản nội bộ, sau đó mới mở cho nhóm pilot được duyệt.

### 24.4. CI/CD, rollback và khôi phục

```mermaid
flowchart LR
  PR[Pull request] --> CI[Kiểu dữ liệu, unit, SQL và hợp đồng]
  CI --> Build[Build và quét image]
  Build --> OCI[Registry theo digest]
  OCI --> Stage[GitOps staging]
  Stage --> QA[E2E, tải và phục hồi]
  QA --> Gate{Đạt cổng và được duyệt?}
  Gate -->|Chưa| Fix[Sửa và kiểm thử lại]
  Fix --> PR
  Gate -->|Có| Pilot[Nhóm pilot]
  Pilot --> Health{Quyền và dịch vụ ổn định?}
  Health -->|Có| Expand[Mở rộng có kiểm soát]
  Health -->|Không| Back[Ngừng mở rộng và rollback]
```

**Pull request** — GitHub Actions cài theo lockfile, lint, type check, unit, build, kiểm tra hợp đồng và migration. Quét bí mật, thư viện, image, Terraform plan và Helm render. Thay đổi FFmpeg cần chạy fixture giải mã và kiểm tra inventory. Tách workflow có bí mật khỏi PR không tin cậy. Kiểm tra không lộ quyền DB qua image media.

**Bản ứng viên** — Build một lần, lưu digest, commit, phiên bản event, profile, migration và danh sách thành phần phần mềm. Argo CD triển khai chart từ Git theo môi trường. Cloudflare Worker có luồng triển khai và phiên bản rollback riêng được ghi cùng release. Dùng cùng digest đã kiểm thử khi mở production. Chạy smoke test đăng nhập, nhận tệp, phát HLS đủ quyền, từ chối sai quyền và lưu tiến độ.

**Rollback ứng dụng** — Nếu phát hiện lộ nội dung, ưu tiên chặn cấp quyền và chặn phục vụ đường bị ảnh hưởng tại biên trước khi quay phiên bản. Khi lỗi xử lý, tạm dừng phát hoặc nhận lệnh mới theo phạm vi, giữ outbox và hàng đợi. Để job khỏe hoàn tất nếu an toàn, cô lập lượt sai và đối chiếu theo attempt. Quay commit GitOps về image tương thích với schema, sự kiện và lệnh đang chờ. Không mặc định xóa cột hay khôi phục DB cũ để rollback code. Chạy smoke test, đối chiếu job và mở dần từng nhóm.

| Sự cố diễn tập | Trình tự phục hồi | Bằng chứng trước mở lại |
|---|---|---|
| Media node mất sau ACK | Kiểm tra node và Pod, ngừng cấp quyền khi lease hết, đối chiếu báo cáo, cô lập lượt cũ, chỉ sau đó lập lệnh mới nếu cần | Một bộ kết quả thắng. Không còn task cũ ghi được vào vùng phát. Tồn giảm |
| Broker mất quorum | Tạm giảm publish, bảo toàn outbox, phục hồi đa số từ volume đúng, kiểm tra đồng bộ và topology, bật lại từng nhóm | Xác nhận publish và routing, so commandId, không phát lại hàng loạt. Nếu mất dữ liệu không phục hồi được thì tái lập từ DB sau đối chiếu |
| PostgreSQL primary mất | Tạm dừng ghi và claim, cô lập primary cũ, kiểm tra độ trễ standby và xác nhận rủi ro mất dữ liệu, promote có kiểm soát, chuyển endpoint, tái tạo standby | Chỉ một bên ghi. So bản công khai, phiên thu hồi, tiến độ và job với WAL, R2 và broker. Ghi RPO và RTO. Xem [PostgreSQL failover](https://www.postgresql.org/docs/current/warm-standby-failover.html) |
| DB hỏng logic hoặc mất cả cụm | Phục hồi pgBackRest và WAL trên máy cô lập tới mốc đã chọn. Phục hồi etcd từ snapshot cùng server token khi cần. Khôi phục GitOps ở chế độ chưa phát việc, kiểm tra Keycloak, khóa ký và R2 độc lập | Chứng minh đọc, ghi và quyền đúng bằng dữ liệu kiểm chứng. Xử lý sự kiện sau mốc khôi phục, phiên đã thu hồi và tệp mồ côi trước khi cho phép phát lại |
| Cloudflare hoặc kết nối gián đoạn | Hạn chế retry, giữ phiên và trạng thái chưa hoàn tất, báo tình trạng. Không mở bucket công khai. Khi phục hồi, đối chiếu phiên, đối tượng và sự kiện bị lỡ | Truy cập đúng quyền, nguồn được xác minh một lần, đo cửa sổ gián đoạn và không có tệp sai phiên |

### 24.5. Biên bản quyết định phát hành

| Cổng | Điều kiện | Người xác nhận |
|---|---|---|
| G1 · Sản phẩm | F01–40 và B1–B3, A1–A8 gồm A7a–c đều có kết quả Đạt cho phạm vi mở. Đại diện giảng viên, học viên và quản trị hoàn tất hành trình | PO và QA |
| G2 · Hợp đồng và dữ liệu | 69 route có bằng chứng đúng quyền, đúng payload, lỗi và idempotency nếu áp dụng. Migration, đồng thời, phục hồi và không mất job được kiểm chứng | Backend, DBA và QA |
| G3 · Bảo vệ nội dung | A6 đạt trên cache lạnh và nóng, xác nhận giới hạn thu hồi phiên cũ, không còn lỗi cấp sai quyền, lộ bí mật, tự duyệt hay phát hành sai bản | Phụ trách bảo mật và PO |
| G4 · Công suất và chi phí | Có giới hạn kích thước, thời lượng, số người xem, tốc độ tải lên, trần Job và ngân sách theo L0–L5 phù hợp môi trường. Có hành động khi vượt giới hạn | SRE và chủ ngân sách |
| G5 · Vận hành | Đã thử rollback, restore, cảnh báo ngoài cụm, người nhận DLQ, lịch trực và kênh sự cố. Pilot được ghi rõ điểm lỗi đơn. Production cần thêm L5 và kiểm chứng RPO/RTO trên topology tương đương | SRE và DBA |
| G6 · Quyết định | Không còn lỗi chặn. Mọi rủi ro tồn có người nhận, hạn xử lý và lý do chấp nhận. Ghi rõ nhóm được mở, digest, giới hạn, người có quyền dừng và mốc đánh giá lại | Chủ sản phẩm và người phụ trách phát hành |

**No-Go** khi có vi phạm quyền, mất dữ liệu, mất job, kết quả thắng trùng, sai bản phát hành, không thể khôi phục hoặc thiếu bằng chứng cổng bắt buộc. Nếu chưa thử được HA, chỉ xem xét pilot giới hạn khi toàn bộ cổng pilot đạt và người chịu trách nhiệm chấp thuận điểm lỗi đơn. Không tự chuyển từ pilot sang mở rộng.

**Mẫu ghi quyết định** — Mã bản và digest · ngày UTC · môi trường · mức tải đã thử · kết quả G1–G6 và liên kết bằng chứng · vấn đề còn mở và hạn xử lý · quyết định No-Go / pilot giới hạn / mở rộng · người phê duyệt · người trực và phiên bản rollback. Trạng thái hiện tại là chưa đủ bằng chứng để phát hành.

## 25. Đánh giá rủi ro và biện pháp giảm thiểu

Mức ưu tiên dưới đây dựa trên hậu quả và khả năng phát hiện, chưa có dữ liệu tần suất. “Chặn” nghĩa là không phát hành nếu lỗi đã xảy ra và chưa xử lý, hoặc phép thử bắt buộc chưa đạt.

| Mã và mức | Rủi ro, tín hiệu sớm | Phòng ngừa và xử lý | Chủ trì, thời điểm xác minh |
|---|---|---|---|
| R01 · Chặn | Nội dung riêng tư lộ qua cache hoặc nhầm đường phát | Kiểm tra trước cache, cookie theo bộ, R2 riêng tư. Khóa đường bị ảnh hưởng, rà audit và thử lại A6 | Bảo mật, S1 và S5–6 |
| R02 · Chặn | Mất việc sau ACK dù queue trống | Claim bền vững, lease, theo dõi lần quét cuối và tuổi DB. Chạy đối chiếu, cứu báo cáo trước retry | Media, S4 và S6 |
| R03 · Chặn | Hai lượt cùng ghi hoặc nguồn cũ thay thế bản mới | Khóa job, kiểm tra generation, tiền tố riêng, vùng phát bất biến. Cô lập lượt cũ, kiểm kê trước mở lại | Backend, S4–5 |
| R04 · Chặn | Hai DB cùng nhận ghi hoặc không phục hồi được | Cô lập primary cũ, WAL ngoài máy, diễn tập restore và đối chiếu ứng dụng trước cấp quyền | DBA, S1 và S6 |
| R05 · Chặn | Tệp sai, tài liệu chưa sạch hoặc thiếu segment vẫn phát | So digest, kiểm tra an toàn, inventory, không cho bypass khi quét lỗi. Gỡ quyền bộ lỗi và yêu cầu thay nguồn | Media, S3–5 |
| R06 · Cao | CPU, IOPS hoặc RAM broker, etcd và API tranh chấp | Đo tải hỗn hợp, cách ly media, giới hạn pool và đĩa. Tách broker nếu có bằng chứng bão hòa | SRE, S4–6 |
| R07 · Cao | Nguồn quá dài chiếm đĩa, retry lặp và tăng tiền thuê | Chọn giới hạn từ benchmark, kiểm tra trước encode, dừng retry sai cấu hình, xếp ca cho vận hành | Media, S1 và S4 |
| R08 · Cao | Mất quorum, hỏng volume cục bộ hoặc mất toàn vùng | Trải máy theo miền lỗi thật, bảo trì từng thành viên, giữ backup ngoài miền lỗi. Công khai giới hạn cụm một vùng | SRE, S6 |
| R09 · Cao | Tăng phí R2 do giữ nguồn, staging hoặc bản cũ vô hạn | Kiểm kê theo tiền tố, số tháng lưu và tham chiếu, dự toán theo giá hợp đồng. Không xóa tệp đang được sử dụng | PO và SRE, S3 và S6 |
| R10 · Cao | Thu hồi phiên chậm, khóa ký hết hạn hoặc SMTP lỗi | Kiểm tra backchannel, reset, quay khóa có thời gian chồng lấp và thử luồng khôi phục. Chặn cấp mới nếu không xác minh được | Identity, S2 và S5 |
| R11 · Cao | Trễ kế hoạch vì tích hợp media và hạ tầng tự quản | Làm mẫu xuyên suốt S1, tách việc nền từ S3, đánh giá lại công sức cuối mỗi sprint. Không thêm tính năng R2 để lấp thời gian chờ | Tech lead và PO, từng sprint |
| R12 · Cao | Cảnh báo không tới khi chính cụm gặp lỗi | Kiểm tra ngoài cụm và diễn tập người nhận. Tạm dừng mở rộng nếu chưa có người trực hoặc chưa nhận được cảnh báo thử | SRE, S6 |

### Kết thúc Phase 7

**Bàn giao** — Lộ trình sáu sprint, cấu trúc mã, kiểm thử theo lớp và theo hành trình, phương án triển khai và khôi phục, sáu cổng quyết định phát hành, 12 rủi ro cùng hai bảng theo dõi. Phạm vi giữ F01–F40. Không triển khai thêm AWS, Redis, thanh toán, AI hoặc livestream.

**Các đề xuất mới cần duyệt**

| Mã | Đề xuất và thông tin cần xác nhận | Mốc cần quyết định |
|---|---|---|
| P7-01 | Sáu sprint hai tuần, đầu mối theo vai trò, monorepo và CI/GitOps. Xác nhận năng lực đội và người quyết định phát hành | Trước lập lịch S1, ước lượng lại cuối S1 |
| P7-02 | Dùng pilot ba VPS và môi trường kiểm tra HA riêng khi cần. Xác nhận vùng, hạn mức chi phí và phạm vi tài khoản thử | Trước tạo tài nguyên |
| P7-03 | Chọn bộ tệp đại diện, thiết bị, giới hạn nguồn, tải giờ cao điểm và thời gian chờ chấp nhận được | Thu thập S1, khóa tiêu chí trước nghiệm thu S6 |
| P7-04 | Xác nhận thời gian thu hồi, lưu nguồn và dữ liệu, RPO/RTO, lịch trực, quy trình dừng phát hành và nhóm pilot | Trước thử phục hồi và quyết định mở |

**Điểm dừng** — Hoàn thành hồ sơ phân tích bảy phase ở mức thiết kế. Chờ xác nhận Phase 7 trước khi bắt đầu triển khai Sprint 1. Việc duyệt tài liệu chưa đồng nghĩa phê duyệt chi phí hạ tầng hay mở production.
