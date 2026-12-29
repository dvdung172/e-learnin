# Phase 3 · Kiến trúc hệ thống và lựa chọn công nghệ

**Bản v0.2 · K3s tự quản trên VPS**  
Cơ sở đã duyệt gồm [Phase 1 · Nghiệp vụ](01-business-analysis.md) và [Phase 2 · Phạm vi MVP](02-feature-design-mvp.md). Mã F01–F40 và A1–A8 giữ nguyên nghĩa. Nền tảng đã chọn theo yêu cầu cập nhật Phase 3. Cấu hình tài nguyên, công cụ bổ trợ và chính sách mới là đề xuất cho R1. Số mục bám theo danh mục đầu ra của dự án. Mục 12 ở đây chỉ xác định ranh giới, các mục 13–18 sẽ được chi tiết hóa ở những phase sau.

**Phương án đã chọn** — Tự quản Kubernetes bằng K3s trên VPS. Giữ API dạng modular monolith, PostgreSQL và các quy tắc đã duyệt. RabbitMQ lưu lệnh xử lý, KEDA tạo Kubernetes Job theo tải, FFmpeg chạy trên node riêng. Cloudflare R2 giữ tệp gốc và kết quả. Cloudflare CDN phân phối nội dung qua Worker kiểm tra quyền ở biên.

**Phạm vi tự quản** — Đội vận hành chịu trách nhiệm về máy chủ, mạng nội bộ, cập nhật, chứng chỉ, cơ sở dữ liệu, hàng đợi, sao lưu và khôi phục. Dùng thêm Cloudflare Queues để tiếp nhận sự kiện R2 và Cloudflare Workers để bảo vệ cache. Đây là hai dịch vụ quản lý bên ngoài cụm. Số Job chuyển mã có thể về 0, chi phí thuê VPS vẫn phát sinh.

## 11. Kiến trúc hệ thống

### 11.1. Sơ đồ tổng thể

```mermaid
flowchart TB
  U["Trình duyệt"] -->|"HTTPS"| Edge["Cloudflare CDN và WAF"]
  Edge -->|"Web và API"| LB["Điểm vào VPS có kiểm tra sức khỏe"]
  Edge -->|"Media và tài liệu"| Guard["Cloudflare Worker · xác minh trước cache"]
  Guard --> Cache["Cache API tại biên"]
  Guard -->|"Cache miss qua binding"| Out["R2 riêng tư · HLS, ảnh và tài liệu sạch"]
  U -->|"UploadPart có chữ ký"| Src["R2 riêng tư · nguồn và tài liệu chờ kiểm tra"]
  Src -->|"Object created"| CQ["Cloudflare Queues · sự kiện nguồn"]
  subgraph K["K3s trên VPS"]
    LB --> In["Traefik và cert-manager"]
    In --> Web["React web"]
    In --> API["NestJS API · modular monolith"]
    API -->|"Phiên tải và hoàn tất"| Src
    App["Ứng dụng nền · tiếp nhận, outbox, đối chiếu"] -->|"Pull và ACK"| CQ
    App -->|"Kiểm tra đối tượng"| Src
    App -->|"Publish có xác nhận"| MQ["RabbitMQ · lệnh và DLQ"]
    Scale["KEDA ScaledJob"] -.->|"Đo độ dài queue"| MQ
    Scale -->|"Tạo Job"| Job["Node media · Job FFmpeg"]
    Job -->|"Nhận một lệnh"| MQ
    Job -->|"Nhận việc, heartbeat, báo kết quả"| Internal["Processing · API nội bộ"]
    Job -->|"Đọc nguồn"| Src
    Job -->|"Ghi theo lần thử"| Out
    Internal -->|"Kiểm tra báo cáo"| Out
    Obs["Prometheus, Grafana, Loki và OpenTelemetry"]
    API -.-> Obs
    Job -.-> Obs
    MQ -.-> Obs
  end
  API --> PG[("PostgreSQL · VPS riêng")]
  App --> PG
  Internal --> PG
  PG --> Backup["Kho sao lưu độc lập"]
```

Mũi tên chỉ bên gọi hoặc nơi nhận sự kiện. Đường chấm mô tả giám sát. Trình duyệt gửi video thẳng tới R2. Dữ liệu phát bình thường không đi qua VPS. Luồng tải nguồn về để chuyển mã và ghi kết quả lên R2 vẫn sử dụng mạng của VPS.

### 11.2. Đơn vị triển khai và trách nhiệm

| Đơn vị | Trách nhiệm và giới hạn |
|---|---|
| Web và API | Deployment riêng. API quản lý quyền, biên soạn, phát hành, ghi danh, tiến độ và cấp chữ ký. Không nhận thân tệp video hoặc chờ FFmpeg trong HTTP request |
| Ứng dụng nền | Cùng mã nghiệp vụ với API, chạy Deployment riêng cho pull consumer và outbox relay. CronJob đối chiếu và dọn theo lô. Chống chạy trùng cả khi lịch bị lặp |
| Processing nội bộ | Điểm vào chỉ qua ClusterIP, xác thực danh tính Job. Dùng cùng module Processing và Video. Không mở qua Traefik công khai. Có thể chạy riêng replica và giới hạn pool DB |
| Cloudflare Queues | Hàng tiếp nhận thông báo của R2. Tách quyền pull khỏi quyền gửi lệnh vào broker nội bộ |
| RabbitMQ | Hàng lệnh bền vững, hàng cách ly lỗi vận chuyển và hàng lỗi xử lý. Dùng lưu trữ bền vững và quyền theo vhost. Broker không có tài khoản DB |
| KEDA và Job | KEDA chỉ đo hàng và yêu cầu Kubernetes tạo Job. Pod nhận lệnh, kiểm tra nguồn, chạy FFmpeg, lưu kết quả và báo về Processing. Không có quyền đọc DB, xuất bản hoặc cấp phiên xem |
| Cloudflare Worker | Chạy ở biên, chỉ kiểm tra quyền và phân phối tệp, không chạy FFmpeg. Chỉ bind kho đầu ra, không mở đường tới kho nguồn |
| PostgreSQL | Nguồn dữ liệu chính cho quyền, phiên, nhật ký, trạng thái công việc và outbox. Đặt trên VPS riêng qua mạng riêng. Quản trị viên ứng dụng thao tác qua API |

### 11.3. Module, quyền ghi và truy vết

Một API triển khai thống nhất. Mỗi module sở hữu thao tác ghi của mình, công bố các hàm nghiệp vụ cho module khác. Gọi nội bộ trong cùng tiến trình khi cùng giao dịch. Chưa tạo bảy API mạng. Một thay đổi lược đồ phải tương thích với các handler phiên bản trước trong lúc triển khai.

| Module | Dữ liệu và hành động sở hữu | Phối hợp | Phạm vi |
|---|---|---|---|
| Identity & Access | Hồ sơ, trạng thái tài khoản, vai trò, phiên ứng dụng, chính sách truy cập | Keycloak quản lý thông tin xác thực. Module khác cung cấp chủ sở hữu, ghi danh, phân công | F01–05 |
| Course | Danh mục, khóa, nháp, chương, bài, tài liệu, quyết định duyệt và bản công khai | Kiểm tra Video trước khi gửi, duyệt và phát hành. Admin gọi lại nghiệp vụ Course để gỡ | F06–13 |
| Video | Phiên tải, bản nguồn, metadata, bản phát, tham chiếu, trạng thái dọn | Kiểm tra chủ qua Course. Chỉ nhận kết quả khớp đúng bản và lần thử | F14–18 |
| Processing | Công việc, lần thử, suất chạy, đối chiếu, ca cần can thiệp | Ghi nhận trạng thái qua Video trong cùng giao dịch. Worker chỉ nhận hợp đồng đầu vào và trả báo cáo | F19–25 |
| Learning | Ghi danh, phiên học, mốc xem và hoàn thành | Đối chiếu bản đang xuất bản, tài khoản và quyền trước cấp phát. Tính lại tỷ lệ trên đề cương hiện hành | F26–31 |
| Notification | Thông báo theo người nhận, trạng thái đọc và chống trùng | Nhận sự kiện đã xác nhận. Không gọi ngược để đổi kết quả gốc khi gửi lỗi | F32–35 |
| Administration | Truy vấn quản trị, phân công ca, nhật ký và báo cáo | Ủy quyền thao tác cho module sở hữu. Ghi quyết định và lịch sử cùng giao dịch | F36–40 |

**Ba điểm phải nhất quán ngay**

1. Khi xuất bản, khóa bản liên quan trong giao dịch ngắn, so sánh phiên bản đã duyệt, quyền sở hữu, trạng thái gỡ, tình trạng video và tài liệu. Chuyển một tham chiếu bản công khai. Đọc đề cương và bài theo cùng mã bản để tránh ghép dữ liệu giữa hai lần phát hành.
2. Khi cấp hoặc gia hạn quyền xem, đọc trạng thái tài khoản, ghi danh, bản công khai và bài hiện tại từ nguồn dữ liệu chính. Đường xem trước dùng điều kiện chủ sở hữu hoặc phân công duyệt riêng. Không ghi tiến độ khi xem thử.
3. Khi nhận kết quả, kiểm tra công việc, mã lần thử còn hiệu lực và trạng thái hủy. Cập nhật bản phát, trạng thái nghiệp vụ và ý định gửi thông báo trong cùng giao dịch. Kết quả cũ chỉ được lưu vết và dọn theo chính sách.

**Có thể cập nhật sau** — Thông báo, số liệu tổng hợp, chỉ số vận hành và dọn tệp vật lý. Giao diện hiển thị thời điểm cập nhật. Nếu thiếu chỉ số thì hiển thị chưa có dữ liệu. Không lấy số liệu dashboard để cấp quyền.

### 11.4. Các luồng chính

| Luồng | Đường đi và điểm kết thúc |
|---|---|
| Đăng nhập | Web → API → Keycloak. API xác nhận danh tính, tạo phiên ứng dụng. Trình duyệt nhận cookie phiên. API đối chiếu trạng thái hiện tại ở mỗi thao tác riêng tư |
| Biên soạn | Web → API → Course và Video. Nháp có thể thiếu nội dung, bản phát hành trước vẫn dùng được. Người duyệt xem đúng bản cố định. Chủ khóa chủ động xuất bản |
| Tải nguồn | Web xin phiên qua API, gửi từng phần trực tiếp tới R2, yêu cầu API hoàn tất bằng danh sách phần nhỏ. Trình duyệt có thể rời sau khi gửi. Xử lý trường hợp mất yêu cầu cuối tại mục 12.1 |
| Học | Web xin quyền qua API, nhận cookie phát giới hạn cho một bộ HLS. Trình phát lấy manifest và segment qua Cloudflare Worker. API chỉ nhận mốc xem và hoàn thành |
| Đồng bộ tiến độ | API chọn phiên học mới nhất cho từng người và bài. Kiểm tra thứ tự cập nhật trong phiên và mã nguồn hiện hành. Không dùng vị trí lớn nhất vì người học có thể chủ ý tua lùi |
| Quản trị | Admin xem danh sách ca theo quyền, kiểm tra lịch sử, yêu cầu chạy lại có lý do. Module Processing kiểm tra phiên bản và chỉ chấp nhận một yêu cầu khi có nhiều thao tác đồng thời. Không cho người dùng gửi trực tiếp vào queue |

### 11.5. Cụm VPS và miền lỗi

**Cấu hình thử nghiệm để benchmark**. Số máy và tài nguyên dưới đây chưa phải công suất đã kiểm chứng. Ưu tiên vCPU chuyên dụng cho media và kiểm tra băng thông, IOPS, CPU steal cùng dung lượng SSD trước khi chọn nhà cung cấp.

| Môi trường | Bố trí | Tài nguyên tham khảo mỗi VPS | Giới hạn |
|---|---|---|---|
| Thử nghiệm · 3 VPS | 1 K3s server chạy ingress, API, web, ứng dụng nền và RabbitMQ đơn, 1 VPS PostgreSQL, 1 K3s agent media | Server 4 vCPU/8 GiB, DB 4/8, media 8/16 | Mỗi thành phần có điểm lỗi đơn. Đặt broker cùng server để DB có tài nguyên riêng. Nếu thiếu RAM, ưu tiên tách giám sát hoặc broker |
| Production dự kiến · 7 VPS | 3 K3s server kiêm node ứng dụng, 2 agent media, 2 VPS PostgreSQL | Server 4/8, media 8/16, DB 4/8 | Phải thử tải khi mất một node. Tăng dung lượng hoặc tách broker khỏi control plane nếu tranh chấp CPU, RAM hoặc đĩa |

- **Control plane** — Ba K3s server dùng embedded etcd ở các miền lỗi khác nhau nếu nhà cung cấp hỗ trợ, có địa chỉ đăng ký ổn định qua mạng riêng. Còn hai trên ba thành viên thì giữ quorum. Chụp snapshot etcd và bảo quản riêng server token để khôi phục. [K3s HA với embedded etcd](https://docs.k3s.io/datastore/ha-embedded).
- **Đường vào** — Đề xuất load balancer có kiểm tra tình trạng của nhà cung cấp trước nhiều Traefik replica. Tách điểm vào nội bộ cho Kubernetes API. Nếu chỉ có một IP trỏ vào một máy thì ingress vẫn là điểm lỗi đơn. Trải API và dịch vụ nền trên nhiều node, dùng readiness, PodDisruptionBudget và ràng buộc phân bố. Kiểm tra sức chứa còn lại khi bảo trì.
- **RabbitMQ** — Production dùng ba broker với persistent volume riêng, anti-affinity theo máy, quorum queue ba thành viên cho các hàng quan trọng. Một PVC cục bộ không tự di chuyển khi VPS mất. Thay máy, phục hồi thành viên và kiểm tra đồng bộ trước khi bảo trì máy tiếp theo. Tránh dùng chung đĩa bận với etcd. [RabbitMQ quorum queues](https://www.rabbitmq.com/docs/quorum-queues).
- **PostgreSQL** — Một primary, một standby với streaming replication. Khởi đầu chuyển dự phòng thủ công có runbook cô lập primary cũ trước khi promote. Nếu dùng replication bất đồng bộ có thể mất giao dịch chưa sao chép. Nếu cần tự động, đánh giá Patroni, bộ điều phối có quorum và fencing. Hai máy DB riêng lẻ chưa bảo đảm failover an toàn. Dùng pgBackRest, lưu WAL và backup ngoài miền lỗi của VPS, diễn tập khôi phục tới thời điểm.
- **Cách ly media** — Gắn nhãn và taint cho node media. Job cần cả toleration và node affinity bắt buộc. Áp dụng giới hạn CPU, RAM, ephemeral storage và dung lượng vùng tạm. Không cho Job chạy tràn sang node API khi đầy. Khi một node media mất, công việc chờ nếu không còn chỗ.
- **Giới hạn** — Một cụm trong một khu vực vẫn chịu sự cố toàn vùng hoặc nhà cung cấp. Vị trí của bucket và kho sao lưu phải phù hợp yêu cầu lưu dữ liệu. Chưa cam kết RPO, RTO hay số video đồng thời.

## 12. Xử lý video theo sự kiện

### 12.1. Từ multipart đến công việc bền vững

1. **Khởi tạo và gửi trực tiếp** — API kiểm tra chủ khóa, tạo phiên, mã nguồn và object key bất biến. Dùng API tương thích S3 của R2 để tạo multipart upload. Cấp URL ký cho từng UploadPart theo đúng key, upload ID và part number. Trình duyệt gửi thẳng tới endpoint S3 của R2, chỉ cho phép origin ứng dụng qua CORS và expose ETag. Không ký trên tên miền CDN. [R2 upload](https://developers.cloudflare.com/r2/objects/upload-objects/) và [presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/).
2. **Tiếp tục hoặc hoàn tất** — Lưu kế hoạch phần, kích thước, nhận dạng tệp và bằng chứng toàn vẹn trước khi gửi. Đối chiếu ListParts, chỉ gửi phần thiếu, kiểm tra lại quyền trước khi ký thêm. API xác nhận danh sách và gọi CompleteMultipartUpload. Nếu đóng trang sau phần cuối nhưng trước lệnh hoàn tất, chưa có sự kiện tạo đối tượng. CronJob chỉ hoàn tất thay khi có đủ bằng chứng, phiên còn hiệu lực và chủ chưa hủy. Nếu không thì hướng dẫn tiếp tục. Không coi ETag multipart là checksum toàn tệp. Kiểm tra hỗ trợ checksum của SDK với R2, đối chiếu digest nguồn tại bước đọc tệp trước chuyển mã.
3. **Nhận sự kiện** — R2 Event Notifications lọc sự kiện tạo đối tượng ở bucket nguồn và chuyển tới Cloudflare Queues. Một consumer trong K3s chủ động pull qua HTTPS. R2 không gửi trực tiếp vào RabbitMQ. Chỉ ACK từng sự kiện sau khi ứng dụng đã ghi bền vững kết quả xác minh hoặc lý do cách ly. Không mở cổng broker ra Internet. [R2 Event Notifications](https://developers.cloudflare.com/r2/buckets/event-notifications/) và [HTTP pull consumers](https://developers.cloudflare.com/queues/configuration/pull-consumers/).
4. **Xác minh một lần về nghiệp vụ** — Sự kiện, lời gọi hoàn tất và đối chiếu định kỳ cùng gọi nghiệp vụ kiểm tra bucket, key, metadata thực, kích thước và phiên. Khi hợp lệ, ghi trạng thái đã tải, yêu cầu xử lý và thông báo qua transactional outbox trong cùng giao dịch. Khóa duy nhất theo bản nguồn và cấu hình đầu ra. Bỏ qua sự kiện cũ, không khôi phục bản đã hủy. Đối chiếu DB với R2 nếu sự kiện thất lạc.
5. **Phát yêu cầu** — Relay chuyển mục outbox tới RabbitMQ bằng persistent message trên hàng durable, bật publisher confirms, mandatory và xử lý lệnh không được định tuyến. Đánh dấu đã gửi sau khi có xác nhận phù hợp. Nếu mất xác nhận, có thể gửi lại cùng mã lệnh. Không đưa token, URL ký hoặc nội dung video vào queue. [Xác nhận của RabbitMQ](https://www.rabbitmq.com/docs/confirms).

### 12.2. Từ KEDA đến kết quả

```mermaid
sequenceDiagram
  participant K as KEDA
  participant Q as RabbitMQ
  participant J as Kubernetes Job
  participant P as Processing nội bộ
  participant D as PostgreSQL
  participant R as R2
  K->>Q: Đo số lệnh trong hàng
  K->>J: Yêu cầu Kubernetes tạo Job theo sức chứa
  J->>Q: Nhận tối đa một lệnh
  Q-->>J: Lệnh xử lý
  J->>P: Xin nhận việc với mã lệnh và danh tính Pod
  P->>D: Ghi quyền xử lý có hạn và mã lần thử
  P-->>J: Chấp nhận hoặc xác nhận lệnh cũ
  J->>Q: ACK sau quyết định bền vững
  opt Nhận việc thành công
    J->>R: Đọc nguồn và kiểm tra
    J->>P: Gia hạn quyền xử lý trong lúc chạy
    J->>R: Ghi HLS, ảnh và báo cáo cuối
    J->>P: Báo kết quả theo mã lần thử
    P->>R: Kiểm tra bằng chứng
    P->>D: Lưu kết quả và outbox thông báo
  end
```

- **KEDA** — Dùng ScaledJob với RabbitMQ QueueLength, mục tiêu một lệnh cho một Job. Đặt trần theo tài nguyên thực và hàng chờ sẵn sàng. Vì ACK sớm, dùng số lệnh ready và thử strategy eager để không trừ hai lần Job đang chạy. Kiểm tra thực tế khi có Pod Pending, lệnh đã nhận chưa ACK và lệnh đến dồn. Một Pod có thể khởi động khi lệnh đã được Pod khác lấy, khi đó kết thúc sạch sau thời gian chờ ngắn. [RabbitMQ scaler](https://keda.sh/docs/2.21/scalers/rabbitmq-queue/) và [ScaledJob](https://keda.sh/docs/2.21/reference/scaledjob-spec/).
- **Bàn giao trách nhiệm** — Dùng manual ACK, prefetch 1. Trước ACK, Processing phải lưu được quyền xử lý có hạn, mã lần thử tăng dần và danh tính chủ nhận hoặc xác nhận lệnh trùng đã có chủ hợp lệ. Mất kết nối trước khi biết kết quả thì không ACK. Không giữ delivery chưa ACK suốt nhiều giờ chuyển mã vì broker áp dụng [giới hạn thời gian xác nhận](https://www.rabbitmq.com/docs/consumers/).
- **Sau ACK** — DB và tác vụ đối chiếu chịu trách nhiệm phục hồi. Pod gửi heartbeat có xác thực. Nếu mất quyền hoặc không gia hạn được trước hạn, dừng xử lý. Mã lần thử cũ không thể hoàn tất công việc mới. Đặt restartPolicy Never và backoffLimit 0 cho Job để ứng dụng quyết định thử lại. Đặt activeDeadlineSeconds và thời hạn dọn Job đã kết thúc theo benchmark. [Vòng đời Kubernetes Job](https://kubernetes.io/docs/concepts/workloads/controllers/job/).
- **Đầu ra** — Quét tệp, dùng ffprobe kiểm tra, FFmpeg tạo ảnh và HLS theo nguồn, chỉ các mức phù hợp trong 360p, 480p, 720p. Ghi tiền tố riêng cho từng lần thử, ghi báo cáo cuối sau khi kiểm tra segment. Tài liệu qua hàng kiểm tra riêng, không chạy FFmpeg. Processing xác minh báo cáo, tài sản và mã lần thử trước khi công nhận sẵn sàng. Quyền xem chỉ được cấp sau kiểm tra nghiệp vụ.
- **Tách chi phí** — KEDA tạo Job trong năng lực VPS hiện có. Việc đặt mua hoặc thu hồi máy cần tích hợp riêng với nhà cung cấp. Giai đoạn đầu bổ sung node thủ công dựa trên thời gian chờ và công suất đo được.

### 12.3. Chính sách lỗi và đối chiếu

| Sự cố | Cơ chế xử lý và chủ trách nhiệm |
|---|---|
| Consumer sự kiện R2 dừng | Cloudflare Queues giữ thông báo theo retention và có hàng cách ly riêng. Đối chiếu phiên với R2 khi consumer trở lại |
| Broker mất quorum hoặc không định tuyến được | Relay giữ mục chưa gửi và thử lại có khoảng chờ. Cảnh báo tuổi outbox. Không khóa việc phát nội dung đã xuất bản |
| Pod dừng trước ACK | Broker phát lại khi mất consumer. Nếu đã nhận việc trong DB, đối chiếu chủ hiện hành và hạn trước khi giao lại |
| Pod hoặc VPS mất sau ACK | Tác vụ đối chiếu phát hiện quyền xử lý hết hạn, kiểm tra báo cáo đã có, vô hiệu hóa lượt cũ và tạo lệnh mới qua outbox khi cần. Không trông chờ RabbitMQ phát lại lệnh đã ACK |
| Hỏng tệp hoặc sai định dạng | Ghi lỗi nguồn và hướng dẫn thay tệp. Không thử lại cùng nguồn vô hạn |
| Thất bại tạm thời | Processing ghi thời điểm thử tiếp với khoảng chờ tăng dần và nhiễu ngẫu nhiên. Relay chỉ phát khi đến hạn. Tách số lần phát lại thông điệp khỏi số lần thực sự chạy FFmpeg |
| Hết lượt thử | Ghi ca DLQ nghiệp vụ và outbox chuyển tới hàng cách ly. DLX của broker chỉ xử lý lỗi lệnh trước ACK. Admin F39 chạy lại qua API, kiểm tra bản nguồn và lưu lý do |
| Đã ghi HLS nhưng lỗi callback hoặc DB | Tìm báo cáo theo tiền tố lần thử. Nếu hợp lệ chỉ hoàn tất lại giao dịch. Lỗi thông báo chỉ thử gửi thông báo |
| Hủy, thay hoặc xóa trong khi chạy | Chặn cấp thêm quyền truy cập tệp, vô hiệu hóa lượt cũ, dọn kết quả riêng sau khi không còn tham chiếu. Kiểm kê cả multipart dở và bản cache liên quan |

**Đánh đổi** — ACK sau khi giao việc bền vững tránh gắn thời gian video với kết nối broker. Đổi lại việc theo dõi heartbeat và đối chiếu là bắt buộc. Đến Phase 4 cần chốt hợp đồng sự kiện, timeout, retry, state machine và cấu hình FFmpeg bằng tệp mẫu.

## 19. Kiến trúc bảo mật

### 19.1. Danh tính và quyền truy cập

- **Tài khoản** — Đề xuất Keycloak trên K3s làm nhà cung cấp OIDC cho NestJS, dùng schema hoặc database cùng tài khoản riêng biệt với dữ liệu ứng dụng. Keycloak chịu trách nhiệm mật khẩu, xác minh email, khôi phục và MFA cho quản trị. Cấu hình SMTP giao dịch. Trước production, kiểm tra khả năng chạy nhiều replica và đăng nhập khi mất một node.
- **Phiên** — API thực hiện Authorization Code với PKCE, kiểm tra state, nonce, chữ ký, issuer, audience và thời hạn. Trình duyệt chỉ nhận cookie phiên Secure, HttpOnly, SameSite phù hợp, không lưu token vào local storage. Lưu bản băm mã phiên và thông tin thu hồi trong PostgreSQL. Chống CSRF và kiểm tra origin cho yêu cầu thay đổi dữ liệu.
- **Thu hồi** — Khi đăng xuất, đóng phiên ứng dụng và phiên SSO tương ứng. Dùng sự kiện đổi mật khẩu và cơ chế logout phía máy chủ để vô hiệu hóa các phiên ứng dụng liên quan. Đối chiếu khi lỗi đồng bộ và kiểm thử đóng trang giữa luồng. Không suy quyền từ JWT cũ. Kiểm tra vai trò, chủ sở hữu, phân công, ghi danh, bản bài và trạng thái tài khoản từ ứng dụng trước thao tác riêng tư.
- **Đường công khai** — TLS từ người dùng tới Cloudflare và từ Cloudflare tới ingress, xác minh chứng chỉ origin. Hạn chế lưu lượng công khai trực tiếp tới VPS bằng firewall và xác thực origin. Tắt cache API, đăng nhập và mọi phản hồi cấp cookie. Áp hạn mức theo IP, tài khoản và dung lượng tại ứng dụng.

### 19.2. Hạ tầng, bí mật và media

| Biên | Kiểm soát |
|---|---|
| VPS và cụm | Mạng riêng hoặc WireGuard giữa VPS. Chỉ quản trị qua VPN, không công khai etcd, Kubernetes API, DB, RabbitMQ Management hay Grafana. Phân tách namespace, RBAC tối thiểu và NetworkPolicy mặc định từ chối. Kiểm tra hiệu lực thực của chính sách |
| RabbitMQ | Tách quyền publisher, consumer và KEDA. KEDA đọc thống kê queue qua HTTPS nội bộ với giao thức scaler http và excludeUnacknowledged=true. Consumer dùng AMQPS. Không dùng tài khoản quản trị cho ứng dụng |
| Pod xử lý | Chạy non-root, không privileged, bỏ capability không cần, filesystem gốc chỉ đọc, không mount hostPath. Giới hạn vùng tạm, CPU, RAM và thời gian. Xác thực Processing qua danh tính workload ngắn hạn. Không cấp quyền quản trị Kubernetes cho Job |
| Tệp đầu vào | Kiểm tra nội dung thực, giới hạn kích thước và tài nguyên, quét mã độc bằng ClamAV với dữ liệu nhận diện cập nhật, cách ly khi chưa quét được. Giới hạn giao thức mà FFmpeg được mở và đường mạng ra ngoài |
| R2 | Tách bucket nguồn, đầu ra và sao lưu. Tắt r2.dev và mọi đường công khai trực tiếp. Processing cấp [thông tin truy cập R2 tạm thời](https://developers.cloudflare.com/r2/api/s3/temporary-credentials/) riêng cho nguồn và tiền tố đầu ra, giới hạn theo từng lần thử. Thu hồi quyền xin mới khi bị hủy. Không ghi URL ký, token hay cookie vào log |
| Bí mật và dữ liệu | SOPS với age hoặc kho bí mật riêng, mã hóa secrets khi lưu trong K3s, quản lý khóa giải mã tách khỏi Git. TLS cho DB và broker, mã hóa ổ đĩa và bản sao lưu. Luân chuyển khóa và diễn tập khôi phục kể cả khi mất cụm |

### 19.3. P2-04 · Thời gian thu hồi quyền xem

**Đề xuất thử nghiệm** — Cấp quyền HLS theo từng bộ video trong **120 giây**, gia hạn khi đang phát và còn khoảng **60 giây**. Đặt thời điểm hết hạn theo lúc kiểm tra quyền, không kéo dài theo lúc trả phản hồi. Tài liệu dùng cookie do API ký riêng cho đúng tệp, cùng giới hạn đề xuất. Đây là giả định để thử tải và kiểm tra trải nghiệm, chưa phải SLA.

| Sự kiện | Quyết định tại API | Hiệu lực còn lại ở thiết bị |
|---|---|---|
| Khóa tài khoản, gỡ khóa, thu hồi phiên hoặc mất phân công | Sau khi quyết định được ghi nhận, từ chối các lượt cấp mới và gia hạn liên quan | Chữ ký cũ vẫn có thể dùng cho yêu cầu mới đến khi hết hạn. Nếu vừa gia hạn trước khi gỡ, cửa sổ còn gần 120 giây với đồng hồ đồng bộ |
| Người học đang phát | Trình phát hợp tác dừng khi nhận từ chối và xóa quyền cục bộ khi có thể | Yêu cầu đã bắt đầu có thể tiếp tục. Đoạn đã đệm và tệp đã tải có thể còn xem được. Không thể hứa xóa dữ liệu trên thiết bị |
| Tạm lỗi API cấp quyền | Thử lại trong phần thời gian còn lại với độ lệch ngẫu nhiên, không tự mở quyền vô hạn | Khi hết quyền thì dừng lấy đoạn mới, giữ mốc đã xác nhận và hướng dẫn thử lại |

Cơ sở chọn cửa sổ thử nghiệm là dành một nửa thời hạn cho phục hồi kết nối. Với V phiên phát liên tục, tải gia hạn trung bình xấp xỉ V/60 yêu cầu mỗi giây, chưa tính mở bài, chuyển tab và thử lại. Nếu giảm thời hạn một nửa mà vẫn gia hạn ở giữa, tải này tăng gấp đôi. Cần đo cả tải đỉnh và tỷ lệ phát bị gián đoạn. Worker phải kiểm tra quyền ở mỗi yêu cầu, kể cả khi có cache hit.

Nếu chính sách yêu cầu chặn ngay mọi yêu cầu segment sau thu hồi, cần cơ chế kiểm tra phiên có trạng thái trước khi phục vụ cả cache hit, phân tích độ trễ đồng bộ và chế độ khi dịch vụ kiểm tra lỗi. Không dùng xóa cache làm biện pháp thu hồi từng người. Nếu phải kiểm soát sao chép trên thiết bị, đánh giá DRM riêng và nêu rõ giới hạn chống ghi màn hình.

## 20. Cloudflare CDN và phân phối video

### 20.1. Xác thực trước khi đọc cache

```mermaid
sequenceDiagram
  actor U as Trình duyệt
  participant A as API NestJS
  participant W as Cloudflare Worker
  participant C as Cache tại biên
  participant R as R2 đầu ra riêng tư
  U->>A: Xin quyền xem bài
  A->>A: Kiểm tra phiên, ghi danh và bản công khai
  alt Từ chối
    A-->>U: Không cấp cookie
  else Cho phép
    A-->>U: Cookie có chữ ký và đường dẫn manifest
    U->>W: GET manifest, segment, ảnh hoặc tệp
    W->>W: Xác minh chữ ký, hạn và phạm vi đường dẫn
    alt Thiếu hoặc sai quyền
      W-->>U: 403 và không cache
    else Đúng quyền
      W->>C: Tra khóa nội dung đã chuẩn hóa
      alt Cache hit
        C-->>W: Nội dung
      else Cache miss
        W->>R: Đọc bằng R2 binding
        R-->>W: Nội dung
        W->>C: Lưu bản dùng chung nếu đủ điều kiện
      end
      W-->>U: Trả nội dung riêng tư
    end
  end
```

- **Cùng hostname** — Dùng /api/ cho API, /media/ cho HLS, ảnh và /files/ cho tài liệu. Worker bắt toàn bộ đường dẫn media và tệp. Không có tuyến dự phòng tới bucket công khai, không cho cache rule bỏ qua bước xác thực. Lỗi Worker phải từ chối an toàn. Không cấp đường dẫn cho báo cáo, tệp tạm hoặc nguồn.
- **Cookie ứng dụng tự ký** — API giữ khóa riêng, Worker giữ khóa công khai và danh sách mã khóa đang có hiệu lực. Xác minh định dạng và thuật toán cố định, đối tượng nhận, thời hạn, hostname và đường dẫn chính xác đã chuẩn hóa. Phạm vi là tiền tố bất biến của một bộ phát với dấu phân cách cuối hoặc một tệp cụ thể. Path riêng giúp xem nhiều bài trên các tab. Từ chối đường dẫn mơ hồ. Cookie có Secure, HttpOnly, SameSite và không chia sẻ sang tên miền con. Sao chép URL đơn thuần không cấp quyền. Ai lấy được cả cookie hợp lệ vẫn có thể dùng trong thời hạn.
- **Cache** — Chỉ sau xác thực mới dùng Cache API với khóa dựa trên hostname, đường dẫn phiên bản và biến thể nội dung cho phép. Không chứa thông tin từng người. Cache nội bộ chỉ lưu phản hồi thành công đầy đủ, không Set-Cookie. Phản hồi cho trình duyệt có chính sách private, no-store riêng. Bỏ qua cache cho Range khi chưa có bản đầy đủ, chuyển yêu cầu hợp lệ sang [R2 binding](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) với đúng Content-Range. Không lưu phản hồi 206 thành tệp đầy đủ. Kiểm thử GET, HEAD, Range và tua trên HLS gốc lẫn hls.js.
- **Giới hạn** — [Workers Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/) lưu cục bộ tại điểm hiện diện, cache.put không dùng Tiered Cache. Khi gỡ khẩn cấp, chặn cấp quyền, cập nhật quy tắc chặn bộ tệp tại biên nếu cần, purge toàn cục theo khóa cache được hỗ trợ và kiểm tra nhiều vị trí. cache.delete cục bộ không đủ. Khi thay video bình thường, đổi URL phiên bản.
- **Điều kiện thương mại** — Tính phí Workers, Queues, R2 và gói phân phối thích hợp trong mô hình chi phí. Trước production, kiểm tra [điều khoản CDN](https://www.cloudflare.com/service-specific-terms-application-services/) và [hướng dẫn phân phối video](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/delivering-videos-with-cloudflare/) cho cấu hình R2 và Workers đã mua. Không mặc định CDN web miễn phí cho phép phân phối HLS ở mọi quy mô. Nếu gói không đáp ứng, điều chỉnh gói hoặc dùng dịch vụ phân phối video được hỗ trợ trước khi phát hành.

### 20.2. Chất lượng, cache và băng thông

- **HLS so với MP4 progressive** — HLS cho phép đổi mức chất lượng khi mạng thay đổi và tiếp tục từ đoạn phù hợp. Đổi lại có nhiều request, cần bảo vệ mọi danh sách phát, ảnh và segment. MP4 đơn giản hơn khi chỉ có một tệp, nhưng khó đổi chất lượng liền mạch. Không cung cấp đường MP4 nguồn làm lối dự phòng bỏ qua quyền.
- **Phát thích ứng** — Ưu tiên HLS gốc trên trình duyệt hỗ trợ, dùng hls.js khi thích hợp. Thử chuyển chất lượng, tua, mất kết nối và hết quyền ở cả hai đường phát. 360p có thể chỉ có một mức. Nguồn đủ tốt tối đa ba mức đến 720p ở R1.
- **Hiệu quả** — Đo tỷ lệ hit theo byte và request, thời gian đến khung hình đầu, tỷ lệ dừng đệm, số yêu cầu Worker trên giờ xem và lượng đọc R2. Tách lưu lượng từ VPS lên R2 khỏi lưu lượng người học vì chúng có đơn giá và điểm nghẽn khác nhau.

## 21. Lựa chọn công nghệ

### 21.1. Bộ công nghệ thống nhất cho R1

| Lớp | Lựa chọn | Lý do, đánh đổi và khi cân nhắc thay |
|---|---|---|
| Hệ điều hành và điều phối | Ubuntu Server LTS, K3s, containerd | Dùng chuẩn Kubernetes trên VPS và tái sử dụng image. Đội phải vá hệ điều hành, quản lý quorum và nâng cấp. Cân nhắc managed Kubernetes nếu chi phí trực vận hành quá cao |
| Ingress | Traefik, cert-manager, Cloudflare WAF | Tách route và quản lý TLS tập trung. Cần bảo vệ origin và kiểm tra gia hạn chứng chỉ, tránh hai bộ điều khiển cùng quản lý một chứng chỉ |
| Web | React, Vite, TypeScript, React Router, TanStack Query | Build tĩnh, phù hợp màn hình quản lý và học. Cân nhắc render trước trang danh mục khi SEO quan trọng |
| Backend | Node.js LTS, NestJS, Fastify, REST | Module có biên rõ và dùng chung mã nghiệp vụ cho API, handler và CronJob. Tách CPU media khỏi tiến trình phục vụ học viên |
| Xác thực | Keycloak, OIDC và phiên phía server | Hỗ trợ quản lý tài khoản tập trung. Tốn RAM và công vận hành. Cân nhắc dịch vụ OIDC quản lý nếu đội chưa đủ năng lực |
| Dữ liệu | PostgreSQL trên VPS riêng, pg, Kysely, SQL migration, pgBackRest | Giao dịch phù hợp phát hành và ghi danh. Tách vòng đời DB khỏi cụm. Cần diễn tập failover. Bổ sung PgBouncer khi đo thấy áp lực kết nối |
| Cache | Cloudflare CDN qua Workers Cache API, chưa dùng Valkey | Tránh thêm bản sao quyền có thể lỗi thời. Chỉ bổ sung Valkey khi đo được truy vấn lặp lớn và có chính sách vô hiệu hóa |
| Lưu trữ và upload | Cloudflare R2, SDK tương thích S3, multipart | Không tự vận hành cụm lưu trữ phân tán. Phải thử CORS, chữ ký, checksum, băng thông VPS và thời gian giữ phiên với tệp thật |
| Sự kiện | Cloudflare Queues cho sự kiện nguồn, RabbitMQ cho lệnh nội bộ | Tách biên Internet khỏi broker. Hai hệ hàng đợi cần đối chiếu, cảnh báo và chính sách lưu riêng. Dùng xác nhận từ API và quét bù khi tiếp nhận sự kiện gián đoạn |
| Chuyển mã | KEDA ScaledJob, Kubernetes Job, FFmpeg và ffprobe trong image Docker | Tách tài nguyên theo lần thử, không giữ Pod chờ khi rảnh. Đổi lại có thời gian tạo Pod và phải lập ngân sách đĩa tạm. Cân nhắc pool Deployment thường trực khi việc rất ngắn và liên tục |
| Phát video | HLS gốc và hls.js, Cloudflare Worker trước cache | Đổi chất lượng theo mạng, bảo vệ cả segment. Mỗi request phát sinh kiểm tra biên. Cần đo độ trễ và chi phí thực |
| Quan sát | Prometheus, Alertmanager, Grafana, Loki, OpenTelemetry, Tempo | Quan sát cả hệ thống và lượt xử lý. Giới hạn retention và tài nguyên. Có thể đưa kho log và trace ra ngoài cụm nếu ảnh hưởng dịch vụ |
| CI/CD và IaC | GitHub Actions, registry OCI, Helm, Argo CD, Terraform, Ansible | Terraform quản lý VPS và mạng, Ansible cấu hình máy và K3s, Argo CD đồng bộ workload đã duyệt. Giảm quyền CI trên cụm, cần quản lý state, quyền Git và quy trình rollback |

### 21.2. Chi phí và công suất

K3s trên VPS là phương án tự quản. Tính theo tháng bao gồm máy ứng dụng, máy DB, node media còn thuê kể cả khi rảnh, ổ đĩa, snapshot, load balancer, IP, lưu lượng vượt gói, R2, Queues, Workers, CDN, email, giám sát, sao lưu và công trực vận hành. Tránh tính hai lần lưu lượng đã nằm trong giá thuê. Tách chi phí nền và chi phí tăng thêm của xử lý video.

Khi đánh giá ở Phase 6, dùng cùng bộ tệp và chuẩn HLS để so VPS với FaaS và container theo việc. Đo số phút CPU, thời gian thực, số phút máy rảnh, tỷ lệ thử lại, dung lượng đầu ra và giờ xem. Mỗi lần tăng VPS là một nấc chi phí. Chưa có dữ liệu để kết luận phương án nào rẻ nhất.

## 22. Vận hành và quan sát

### 22.1. Mở rộng và điểm nghẽn

**Tách ba quyết định** — HPA điều chỉnh replica API theo tải và ngân sách kết nối. KEDA điều chỉnh số Job chuyển mã. Người vận hành quyết định bổ sung VPS khi thiếu chỗ. Pod Pending kéo dài dù có nhiều việc là dấu hiệu cần kiểm tra tài nguyên, ràng buộc lập lịch và khả năng cấp thêm máy.

Với từng node media, lấy phần CPU, RAM, dung lượng đĩa tạm còn phân bổ được sau dự phòng, chia từng đại lượng cho nhu cầu đỉnh đã đo của một Job rồi làm tròn xuống. Số nhỏ nhất là trần sơ bộ cho node. Cộng các trần theo node rồi giảm nếu mạng, IOPS hoặc chính sách phục hồi yêu cầu. Đặt requests, limits, emptyDir.sizeLimit và maxReplicaCount theo kết quả. Không dùng tổng CPU cụm để suy ra số video chạy được.

| Tín hiệu | Phản ứng |
|---|---|
| p95 mở bài và chờ DB tăng | Kiểm tra pool, truy vấn tiến độ, độ lệch thời điểm gia hạn quyền. Tổng kết nối replica API, nền, Keycloak và triển khai song song phải chừa dự phòng cho quản trị |
| Tuổi outbox, queue ready hoặc ca đang chạy tăng | Phân biệt lỗi ingress sự kiện, thiếu quota KEDA, thiếu máy, broker mất quorum và Job bị kẹt sau ACK. Xem cả tuổi công việc trong DB khi RabbitMQ đã trống |
| CPU steal, đĩa đầy hoặc tải R2 chậm | Hạ trần đồng thời, theo dõi dung lượng nguồn, output, vùng tạm, log và image. Giữ chỗ cho kubelet. Chuyển sang CPU chuyên dụng hoặc VPS có mạng tốt hơn khi có số đo |
| Broker báo thiếu bộ nhớ, đĩa hoặc mất thành viên | Giảm tốc độ phát, giữ outbox, kiểm tra quorum và sức khỏe ổ đĩa. Không khởi động lại đồng loạt |
| Tải giờ cao điểm vượt công suất | So số phút thực thi trung bình mỗi video nhân số video đến mỗi phút với số suất khả dụng. Nếu lượng đến vượt tốc độ xử lý duy trì thì thêm node hoặc điều chỉnh cam kết thời gian chờ |
| R2 hoặc Cloudflare gián đoạn | Tạm dừng thử lại ồ ạt, bảo toàn phiên, giữ ca chưa hoàn tất và đối chiếu sau phục hồi. Không mở bucket công khai để khắc phục tạm thời |

### 22.2. Dashboard và phản ứng sự cố

| Nhóm | Chỉ số cần có | Người xử lý và hành động đầu tiên |
|---|---|---|
| API và DB | p95 theo nghiệp vụ, tỷ lệ thành công, thời gian chờ kết nối, số lần từ chối bất thường | Đội ứng dụng phân biệt sự cố đăng nhập, DB và bão hòa API |
| Tiếp nhận, hàng chờ và outbox | Tuổi phần tử lâu nhất, tồn, đã nhận chưa hoàn tất, lệnh gửi lại, số lượt đã ACK nhưng chưa hoàn tất | Vận hành theo dõi điểm ngừng bàn giao và đối chiếu công việc mất dấu |
| Worker và chuyển mã | Pod chờ, đang chạy, CPU, bộ nhớ, đỉnh đĩa tạm, thời gian theo phút nguồn, tỷ lệ thành công theo bản | Đội media xem xét theo loại nguồn, cấu hình và image |
| Lỗi và DLQ | Lỗi nguồn, lỗi hệ thống, tỷ lệ thử lại, ca mới, tuổi ca, DLQ theo từng loại | Vận hành nhận ca, tạm ngừng chạy lại nếu lỗi hàng loạt, chuyển chủ khóa nếu phải thay tệp |
| Lưu trữ và phân phối | Dung lượng theo loại, tệp chờ dọn, byte CDN, cache hit, lỗi phát, độ trễ bắt đầu và gián đoạn | Đội nền tảng đối chiếu chính sách vòng đời, cache, quyền và mạng |
| Chi phí | Chi phí nền, chi phí mỗi phút nguồn thành công và giờ xem, chi phí thử lại, bất thường theo môi trường | Chủ sản phẩm và vận hành xem biến động khối lượng trước khi giới hạn công suất |

Log có cấu trúc nối mã yêu cầu, mã tương quan, mã video, công việc và lần thử. Truyền ngữ cảnh qua outbox và thông điệp, liên kết trace từng bước. Mã duy nhất chỉ dùng trong log hoặc trace để hạn chế số chiều metric. Cảnh báo ngay khi phát hiện cấp quyền sai hoặc ca DLQ mới cần người nhận, gom nhóm lỗi hàng loạt. Ngưỡng độ trễ và chi phí chốt sau đo tải. Không dùng log hạ tầng thay lịch sử quyết định của admin.

### 22.3. Phân phối thay đổi an toàn

1. Tách dev, staging và production về danh tính, dữ liệu, bí mật và Terraform state. Không dùng video riêng tư thật làm dữ liệu kiểm thử khi chưa được phép.
2. Pull request kiểm tra kiểu dữ liệu, unit test, tích hợp giao dịch, hợp đồng sự kiện, khả năng đọc phiên bản trước, quét image và xem Terraform plan. Chạy mẫu video hợp lệ, hỏng và thiếu đầu ra khi đổi worker.
3. GitHub Actions build, quét và đẩy image lên registry OCI. Argo CD triển khai Helm từ Git đã duyệt. Gắn phiên bản image theo digest, ScaledJob, cấu hình chất lượng và migration với bản phát hành. Dùng cùng artifact đã qua staging cho production.
4. Thêm cấu trúc dữ liệu tương thích trước, triển khai bên nhận trước bên phát. Chạy thử một nhóm nhỏ, theo dõi lỗi. Giữ khả năng đọc công việc cũ đến lúc không còn bản cũ đang xử lý rồi mới bỏ trường cũ.
5. Khi có lỗi, ngừng chuyển thêm việc, quay lại image hoặc phiên bản điều phối đã kiểm chứng cho việc mới, để Job đã nhận việc kết thúc an toàn rồi đối chiếu. Không đảo migration phá dữ liệu hoặc chạy lại mọi video mặc định.

### 22.4. Kiểm chứng các quyết định trước khi triển khai rộng

| Câu hỏi kiến trúc | Thử nghiệm và bằng chứng cần có | Truy vết |
|---|---|---|
| Có tiếp tục upload sau khi mất trình duyệt không? | Đóng trước và sau CompleteMultipartUpload, có và không có đủ bằng chứng. Đối chiếu phần đã nhận, không ghép sai tệp | A1, A2 |
| Có tách được tải học khỏi chuyển mã không? | Tăng số nguồn dài, dừng node media và mô phỏng thiếu suất. Đo p95 học, pool DB và số việc còn truy được | A3 |
| Có phát hành nhầm hoặc ghi đè tiến độ không? | Cạnh tranh giữa thay nguồn, duyệt, xuất bản và hai thiết bị lưu mốc. Kiểm tra đúng phiên bản và mốc mới | A4, A5 |
| Cache có làm lộ nội dung không? | Làm nóng cache rồi dùng trình duyệt khác mở thẳng manifest, segment, ảnh và tài liệu. Thử truy cập R2 trực tiếp, cookie sai đường dẫn, cookie hết hạn, gỡ ngay sau gia hạn. Đo cửa sổ còn hiệu lực | A6 |
| Có mất việc ở điểm bàn giao không? | Mô phỏng mất phản hồi khi nhận việc, dừng Pod trước và sau ACK, lỗi DB sau ghi tệp và mất thông báo. Đối chiếu một kết quả, lịch sử và ca đúng loại. Không chuyển mã lại khi chỉ lỗi thông báo | A7, A8 |

### 22.5. Kiểm tra khả năng phục hồi hạ tầng

- Trên staging, mất lần lượt một K3s server, một broker và một node media. Ghi thời gian phát hiện, khả năng tiếp tục học, số lệnh giao lại và số kết quả hợp lệ. Kiểm tra riêng mất quorum để bảo đảm hệ thống dừng ghi an toàn.
- Phục hồi PostgreSQL từ backup và WAL vào máy tách biệt. Đối chiếu bản công khai, ghi danh, mốc học, outbox và đối tượng R2 trước khi cho chạy lại. Thử khôi phục K3s từ snapshot và server token, tái tạo workload từ Git.
- Đặt cảnh báo ngoài cụm cho đường đăng nhập, phát thử và sức khỏe giám sát. Khi mất cả cụm, dashboard nội bộ không thể là kênh báo lỗi duy nhất.

## Tổng kết Phase 3

**Đã thay đổi** — Chuyển nền tảng chạy sang K3s tự quản trên VPS, RabbitMQ và KEDA điều phối tải cho FFmpeg. Cloudflare R2 lưu tệp và Cloudflare CDN phân phối qua Worker kiểm tra quyền. Giữ modular monolith, PostgreSQL, upload trực tiếp, HLS đến 720p, retry, DLQ, đối chiếu và các điều kiện phát hành R1.

| Mã | Quyết định cần xác minh bằng dữ liệu |
|---|---|
| P3-01 | Chọn nhà cung cấp VPS, vị trí, miền lỗi, chất lượng CPU, IOPS, băng thông hai chiều, mạng riêng và chính sách sao lưu |
| P3-02 | Thử cookie 120 giây, gia hạn khi còn 60 giây. Chốt mức trễ thu hồi chấp nhận được và gói Cloudflare phù hợp phân phối video |
| P3-03 | Xác nhận ngân sách thử nghiệm và production, mục tiêu RPO/RTO, người trực ca và mức tự động hóa chuyển DB dự phòng |
| P3-04 | Đo tệp mẫu để chọn cấu hình Job, độ dài heartbeat, thời hạn nhận việc, số lần thử lại, dung lượng tạm và số Job tối đa |
| P3-05 | Xác nhận Keycloak, SMTP, nơi lưu Git và registry, thời gian lưu log, khóa khôi phục và khả năng bảo trì cụm |

**Phạm vi bàn giao** — Tài liệu thiết kế, chưa tạo VPS, cài K3s, cấu hình Cloudflare, triển khai ứng dụng hoặc đo tải. Phase 4 sẽ đặc tả hợp đồng sự kiện, trình tự, trạng thái và FFmpeg sau khi được yêu cầu.
