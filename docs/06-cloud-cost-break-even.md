# Phase 6 · Chi phí Cloud và điểm hòa vốn

**Bản phân tích v0.1 · USD trước thuế · Đối chiếu giá 28/12/2026 · Chờ duyệt**  
[Bảng tính tương tác](06-cost-calculator.html) · [CSV bốn mức tải và hai biểu giá R2](06-cost-scenarios.csv) · [Cụm K3s](03-system-architecture.md) · [Thông số FFmpeg](04-event-driven-video-processing.md) · [Dữ liệu và API](05-database-api.md)

## Tóm tắt quyết định

**Giữ kiến trúc K3s đã duyệt.** Thử nghiệm với một node media trước khi thuê thêm. Khi cần dự phòng production theo Phase 3, dự trù tối thiểu hai node. So sánh giá dưới đây dành cho quyết định thuê mới hoặc thay đổi công suất. Nếu đã trả tiền VPS và còn suất trống, ưu tiên dùng suất đó.

- Với bộ giả định cơ sở, hai node media K3s bắt đầu có chi phí thấp hơn hoặc bằng Lambda tại **1.777 video mới/tháng**, và thấp hơn hoặc bằng Fargate tại **2.358 video mới/tháng**. Các ngưỡng so sánh riêng từng cặp trong dải 1–50.000. Fargate có giá thấp hơn Lambda ở cùng thời gian chạy giả định.
- Ở 1.000 video, chi phí hạ tầng mô hình hóa là **929,51 USD/tháng** trên K3s và **730,83 USD** khi thay riêng tầng media bằng Fargate. Chênh lệch 198,68 USD là ngân sách tối đa cho chi phí tăng thêm của phương án AWS trước khi mất lợi thế, nếu các khoản khác bằng nhau.
- Ở 10.000 video, K3s dùng ba node media theo tải trung bình và tiết kiệm **940,80 USD/tháng** so với Fargate trong mô hình. Riêng tiền lưu R2 đã là **2.556,42 USD/tháng**. Kiểm soát thời gian lưu và kích thước đầu ra có ảnh hưởng đáng kể hơn điều chỉnh lẻ từng lời gọi hàm.
- Các kết quả là **kịch bản lập ngân sách**, chưa phải báo giá triển khai hay số đo từ VPS. Mặc định chưa quy ra tiền công vận hành, kênh kết nối AWS, phần mềm bổ sung và hạ tầng mở rộng ngoài tầng media. Các mục này có ô nhập riêng trong bảng tính.

## 15. Serverless, container theo việc và VPS

### 15.1. Phạm vi so sánh

Giữ nguyên ba VPS K3s server chạy ứng dụng, RabbitMQ, Keycloak và điều phối, hai VPS PostgreSQL, R2, Cloudflare Queues, Worker bảo vệ nội dung và mô hình dữ liệu Phase 5. Chỉ thay nơi thực thi FFmpeg. Đây là cách tách hiệu ứng của tầng chuyển mã khỏi chi phí vận hành nền tảng. Một hệ thống chuyển toàn bộ API và DB lên Cloud cần mô hình khác.

| Tiêu chí | A · AWS Lambda x86 theo yêu cầu | B · ECS Fargate Linux x86 | C · K3s và KEDA trên VPS |
|---|---|---|---|
| Đơn vị chạy | Một invocation cho một lần thử khi tệp vừa giới hạn | Một task cho một lần thử | Một Kubernetes Job cho một lần thử |
| Tài nguyên mẫu | 4.096 MB, CPU tỷ lệ theo RAM, xấp xỉ 2,32 vCPU theo mốc 1.769 MB/vCPU | 2 vCPU và 4 GB RAM, đĩa mặc định 20 GiB | Node 8 vCPU chuyên dụng, 16 GiB RAM, 100 GiB SSD. Thử 3 Job × 2 vCPU, 4 GiB |
| Vòng đời và trễ | Có thể khởi động lạnh và tải binary. Khởi chạy nhanh không bảo đảm encode nhanh | Kéo image, cấp mạng, chạy, ghi kết quả rồi dừng. Tính giờ cả lúc kéo image | KEDA poll, tạo Pod, có thể đợi lịch và image. Tận dụng image có sẵn |
| Thời gian và đĩa | Cấu hình mẫu 6 GiB /tmp. Hàm thông thường có timeout tối đa 1.800 giây theo tài liệu tại kỳ tra cứu. Cần kiểm tra tính khả dụng trước triển khai | Không chịu hạn một invocation Lambda. Tự đặt deadline, dừng task treo và kiểm tra phần đĩa bị image chiếm | Hạn Job theo nguồn và cấu hình. emptyDir dùng chung năng lực vật lý của node, theo dõi eviction và IOPS |
| Đồng thời | Theo quota, giới hạn đồng thời và sức tải dịch vụ phụ thuộc | Theo quota vCPU, tốc độ khởi chạy, IP và băng thông | Theo số suất thực trên từng VPS. KEDA không mua hoặc hủy máy |
| Lúc nhàn rỗi | Không có phí compute của invocation khi không chạy theo cấu hình on-demand | Task dừng thì dừng tiền CPU/RAM. Hạ tầng phụ trợ có thể vẫn tính phí | Node thuê cố định vẫn tính tiền dù Job bằng 0 |
| FFmpeg và nguồn dài | Đóng gói binary tương thích, có giới hạn timeout, RAM và đĩa. Phải kiểm tra từng nhóm nguồn | Image FFmpeg gần với K3s, dễ thử nhiều cấu hình và video dài | Chủ động image, codec và lịch chạy. Đội phải quản lý node, bảo trì và khôi phục |
| Rủi ro trực tiếp | Đuôi thời gian vượt timeout khiến mất cả lượt. Không nhận video lớn trong payload | Egress AWS về R2, kết nối riêng tư và chi phí task chờ | Thiếu suất khi tải dồn, máy dự phòng nhàn, CPU steal và lỗi đĩa |

Nguồn kỹ thuật gồm [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html), [Lambda timeout](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html), [cấu hình Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-cpu-memory-error.html) và [đĩa tạm Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-storage.html).

**Đánh đổi khi dùng AWS** — Job ngoài cụm không thể giả danh Pod K3s để gọi API nội bộ. Nếu thử AWS, cần bộ điều phối tin cậy trong K3s xác nhận bàn giao bền vững, định danh thực thi từ xa, kênh xác thực riêng, heartbeat, đối chiếu mất callback và chống nhận trùng bằng generation. Không công khai RabbitMQ, PostgreSQL hay cổng nội bộ. Không để KEDA và bộ điều phối AWS cùng nhận một lệnh thiếu cơ chế phân tuyến. Chi phí xây dựng, giám sát và đường kết nối phải cộng vào phương án AWS. Nếu cần chia nguồn cho Lambda, phải tính thêm ghép HLS, căn keyframe, đồng bộ âm thanh, retry từng đoạn và kiểm tra lại. Bảng cơ sở không giả định đã giải quyết bài toán chia đoạn.

### 15.2. Giá tham chiếu và đơn vị

Chọn Mỹ làm thị trường đối chứng vì có giá công khai cùng đồng tiền. VPS tham chiếu DigitalOcean **NYC3**, AWS **us-east-1, N. Virginia**, Cloudflare tính theo sản phẩm. Đây không phải quyết định nơi đặt dữ liệu. Nếu học viên chủ yếu ở Việt Nam, phải đo độ trễ tới Singapore và định giá lại vùng AWS, mạng cùng cấu hình thực trước khi mua.

| Hạng mục | Đơn giá đưa vào mô hình | Nguồn chính thức |
|---|---|---|
| Máy ứng dụng và DB | Basic Regular 4 vCPU dùng chung, RAM 8 GiB, SSD 160 GiB, 5.000 GiB transfer, 48 USD/tháng | [DigitalOcean Droplets](https://www.digitalocean.com/pricing/droplets), [khả dụng NYC3](https://docs.digitalocean.com/platform/regional-availability/) |
| Máy media | CPU-Optimized Regular 8 vCPU, RAM 16 GiB, SSD 100 GiB, 6.000 GiB transfer, 168 USD/tháng | [Bảng giá CPU-Optimized](https://www.digitalocean.com/pricing/droplets) |
| Mạng Droplet | Inbound miễn phí, gộp allowance outbound theo team, phần vượt 0,01 USD/GiB. Phân bổ theo thời gian tồn tại trên cơ sở 28 ngày | [DigitalOcean bandwidth](https://docs.digitalocean.com/products/billing/bandwidth/) |
| Điểm vào và backup | Regional HTTP LB một đơn vị 12 USD/tháng. Daily backup theo tỷ lệ 30% giá máy cho năm máy nền | [Load Balancers](https://docs.digitalocean.com/products/networking/load-balancers/details/pricing/), [Backups](https://docs.digitalocean.com/products/backups/details/pricing/) |
| R2 Standard | 0,015 USD/GB-tháng theo kỳ cơ sở. Biểu mới 0,0185. Class A 4,50 USD/triệu, Class B 0,36 USD/triệu. Miễn 10 GB-tháng, 1 triệu A, 10 triệu B. Egress từ R2 miễn phí | [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
| Workers Paid Standard | 5 USD/tháng gồm 10 triệu request và 30 triệu ms CPU. Vượt tính 0,30 USD/triệu request và 0,02 USD/triệu ms CPU | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| Cloudflare Queues | Paid gồm 1 triệu operation/tháng, sau đó 0,40 USD/triệu. Một message dưới 64 KB thông thường có ba thao tác | [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/) |
| Lambda x86, bậc đầu | 0,20 USD/triệu request, 0,0000166667 USD/GB-giây, /tmp vượt 512 MB giá 0,0000000309 USD/GB-giây | [AWS Lambda pricing](https://aws.amazon.com/lambda/pricing/) |
| Fargate Linux x86 | 0,000011244 USD/vCPU-giây và 0,000001235 USD/GB-giây, tối thiểu 60 giây, đĩa mặc định 20 GiB | [AWS Fargate pricing](https://aws.amazon.com/fargate/pricing/) |
| IPv4 công cộng | 0,005 USD/địa chỉ-giờ, giả định mỗi task Fargate có một IP suốt thời gian chạy, chặn inbound | [Amazon VPC pricing](https://aws.amazon.com/vpc/pricing/) |
| AWS đưa dữ liệu ra Internet | Dùng 100 GB miễn phí chung còn nguyên, sau đó lần lượt 0,09 / 0,085 / 0,07 / 0,05 USD/GB theo các dải 10 / 40 / 100 TB tiếp theo và phần còn lại | [EC2 và hạn mức gộp](https://aws.amazon.com/ec2/pricing/on-demand/), [ví dụ quy đổi AWS](https://aws.amazon.com/vpn/pricing/), [bảng bậc chuyển dữ liệu gộp](https://aws.amazon.com/swf/pricing/) |

**Mốc giá R2** — Theo [thông báo trên trang giá R2](https://developers.cloudflare.com/r2/pricing/), thuê hoặc đăng ký lại từ 01/01/2027 dùng mức 0,0185. Thuê bao pay-as-you-go bắt đầu trước ngày đó giữ mức 0,015 đến mốc 15/03/2027 rồi chuyển giá. Hợp đồng riêng theo kỳ gia hạn. Bảng giá cũ là kịch bản so sánh tĩnh ở ngày tra cứu, không phải dự báo sẽ được giữ mức cũ trong 12 tháng. Dùng cột giá mới khi lập ngân sách dài hạn.

**Chính sách phân phối** — Không cộng một dòng phí Cloudflare CDN theo GB khi chưa biết hợp đồng. Mô hình giả định R2 và Workers Paid đủ cho đường phân phối video của dự án. Phải xác minh [điều khoản CDN của Cloudflare](https://www.cloudflare.com/service-specific-terms-application-services/), giới hạn và gói WAF trước production. Miễn egress R2 không có nghĩa mọi dịch vụ phân phối đều miễn phí. Không dùng Cloudflare Stream trong bảng này.

## 16. Mô hình chi phí và hòa vốn

### 16.1. Biến đầu vào

| Biến | Giá trị cơ sở | Cơ sở lựa chọn và cách thay |
|---|---|---|
| N | 100, 1.000, 10.000, 50.000 video mới/tháng | Bốn kịch bản yêu cầu, giả định mỗi nguồn cuối cùng có đúng một bộ phát |
| L | 30 phút/video | Mẫu lập ngân sách cho bài giảng, chưa có phân bố người dùng |
| T, TF, TL | 1.200 giây/lượt cho K3s, Fargate, Lambda | Giả định đối chứng cùng thời gian từ chuẩn bị tới hoàn tất. Không ngoại suy mẫu 10 giây Phase 4. Thay từng giá trị theo benchmark |
| C, M | 2 vCPU, 4 GiB RAM/Job K3s. Fargate 2 vCPU và 4 GB. Lambda 4 GB | Để so cấu hình gần nhau. Không giả định các CPU có cùng năng suất |
| S, O | 2 GB nguồn, 1,25 GB đầu ra/video, GB thập phân | S là giả định. O xuất phát từ 5.288 kbit/s × 1.800 giây / 8 ≈ 1,19 GB và dự phòng khoảng 5% cho đóng gói, ảnh và playlist |
| Q | 1,05 × N lượt tương đương | Dự phòng 5% công việc làm lại toàn phần cho CPU, upload staging và invocation. Cần thay bằng tổng giây thực nếu nhiều lượt dừng sớm |
| D | Q × O GB từ worker về R2 | Chỉ gửi một bộ lên staging mỗi lượt, sao chép sang vùng cuối bên trong R2. Tải về để mã hóa là inbound của worker. Không tải HLS qua VPS để sao chép |
| k, u, m | 3 Job/node, 70% công suất mục tiêu, ít nhất 2 node media | Giả định kế hoạch để dành chỗ cho đợt tải dồn và bảo trì. 3 Job dùng 6 vCPU và 12 GiB, còn 2 vCPU và 4 GiB trước chi phí hệ thống. Cần kiểm chứng đĩa, mạng và IOPS |
| Lưu trữ | 1 tháng nguồn, 12 tháng HLS tích lũy, 1 ngày staging | Kịch bản thư viện có 12 lứa nội dung với lượng nhập đều. Không tự xóa HLS đang bán hay nguồn cần giữ để khôi phục. Nếu tiếp tục tích lũy, tăng biến tháng |
| Xem | 5 × N giờ xem toàn thư viện mỗi tháng, hit theo request 85%, 2 ms CPU Worker/request | Các giả định độc lập với số tháng lưu. Dùng tổng giờ xem thực chia N khi thay. Không lấy tỷ lệ hit để giảm số lần kiểm tra quyền |
| Vận hành | Mặc định 0 USD bổ sung | Chưa có chi phí giờ công, quản trị kết nối AWS hay giá hợp đồng. Số 0 nghĩa là chưa tính, không phải không cần nhân sự |

Dung lượng tệp và R2 theo GB thập phân. Quy đổi D sang GiB bằng nhân 10⁹/2³⁰ để áp dụng bảng transfer dùng 1.024 đơn vị/TB trong mô hình AWS và GiB của VPS. Dùng 30 ngày = 720 giờ, giả định thuê máy suốt kỳ. Không cộng credit thử nghiệm hoặc ưu đãi cam kết. Với Lambda không trừ free tier compute và request để so giá gia tăng của tài khoản đã dùng hạn mức đó. Với Cloudflare giả định còn nguyên hạn mức trên một tài khoản riêng cho sản phẩm. Cần sửa nếu dùng chung dịch vụ khác.

### 16.2. Công thức có thể kiểm tra lại

**Nền tảng chung** — 3 máy ứng dụng + 2 máy DB = 5 × 48 = 240. Backup theo tỷ lệ = 72. Điểm vào = 12. Tổng **324 USD/tháng** trước media và Cloudflare. Không mua backup toàn ổ cho node media dùng tạm. Mức giá này giả định Basic dùng CPU chung đủ chạy nền, chưa bảo đảm IOPS DB hay HA thực. Cấu hình thử nghiệm ba VPS ở Phase 3 có giá thuê máy thuần 2 × 48 + 168 = 264 USD/tháng, không tương đương production.

**R2 và biên** — Ký hiệu [x]+ = max(0,x). Bảng tính dùng các biểu thức sau.

```text
H = N × (S × tháng nguồn + O × tháng HLS) + Q × O / 30
R2_storage = [ceil(H) − 10]+ × giá GB-tháng
P = ceil(S × 10^9 / (16 × 2^20))
J = 3 × ceil(60L / 4) + 5
A = N × (P + 3) + Q × (J + 2 + 2 × ceil(J / 1000)) + N × J
W = tổng giờ xem × (900 + 4)
B = 5N + 3Q + W × (1 − hit)
R2_ops = 4,50 × [ceil(A / 10^6) − 1]+ + 0,36 × [ceil(B / 10^6) − 10]+
Workers = 5 + 0,30 × [W / 10^6 − 10]+ + 0,02 × [W × CPU_ms / 10^6 − 30]+
Queues = 0,40 × [3N / 10^6 − 1]+
```

- H xấp xỉ dung lượng ổn định. R2 thực tế lấy trung bình đỉnh từng ngày, làm tròn đơn vị tính phí. Khi tải dồn, nhiều phiên dở, chậm dọn hay giữ bản cũ, cần thay bằng tổng đỉnh đo được. Một lứa HLS đầy đủ không đại diện trung bình tháng đầu nếu tải rải đều.
- P = 120 phần cho 2 GB. Dự toán thêm tạo multipart, một lần ListParts và hoàn tất. J = 1.355 tệp phát gồm 1.350 đoạn ba mức, ba playlist con, master và ảnh. Mỗi lượt có hai tệp báo cáo và inventory, hai lượt liệt kê theo trang giả định 1.000 đối tượng. N × J tính CopyObject sang vùng bất biến theo P5-04. Lượt đọc phụ trội tạm dự toán 5 lần/nguồn và 3 lần/lượt. Nếu kiểm tra HEAD từng segment, phải cộng số request thực tương ứng. Đối chiếu loại thao tác với [bảng Class A/B](https://developers.cloudflare.com/r2/pricing/).
- Người học xem từng mức, nên 1 giờ xấp xỉ 900 segment dài 4 giây, thêm bốn request metadata hoặc playlist. Chỉ cache miss tạo lượt đọc R2 trong mô hình. Worker xác thực cả cache hit. Không tính thêm Worker riêng cho mỗi lệnh RabbitMQ. Queues chỉ nhận thông báo tạo nguồn, chưa cộng retry và DLQ. Một lượt xem 720p liên tục ở 2,896 Mbit/s tương đương khoảng 1,30 GB/giờ trước overhead. Cần kiểm tra năng lực phân phối dù giá R2 egress là 0.

**Công suất và tiền thuê VPS**

```text
capacity = 2.592.000 × k × u / (T × 1,05) = 4.320 video/node/tháng
nodes = max(m, ceil(N / capacity))
utilization = Q × T / (2.592.000 × k × nodes)
transfer_pool = (25.000 + 6.000 × nodes) × 30 / 28 GiB
VPS_network = 0,01 × [D_GiB + lưu lượng VPS khác − transfer_pool]+
K3s = 324 + Cloudflare + nodes × 168 + VPS_network + bổ sung chung + giờ K × giá công
```

Đây là tỷ lệ chiếm suất, không phải CPU utilization đo từ hệ điều hành. Với 50.000 video, 12 node có 36 suất và tổng 17.500 giờ Job trên 25.920 giờ suất. Pool vượt lượng gửi HLS theo giả định, phí vượt mạng VPS bằng 0. Khi so với AWS, năm VPS nền vẫn còn allowance riêng, bảng tính chỉ phân bổ chênh lệch phí vượt vào tầng media.

**Serverless**

```text
FaaS = invocation + compute + storage + network
Lambda_media = Q × (0,20 / 10^6 + TL × (4 × 0,0000166667 + 5,5 × 0,0000000309)) + DTO(D)
Container = compute + runtime + storage + network
Fargate_media = Q × max(60,ceil(TF)) × (2 × 0,000011244 + 4 × 0,000001235 + 0,005 / 3600) + DTO(D)
Tổng AWS = 324 + Cloudflare + mạng vượt của VPS nền + media tương ứng
           + bổ sung chung + cầu nối AWS + giờ vận hành riêng × giá công
```

DTO trừ 100 đơn vị dùng chung rồi tính lũy tiến 10.240, 40.960 và 102.400 đơn vị ở ba bậc đầu, phần dư ở bậc cuối. Không nhân toàn bộ dung lượng với đơn giá bậc cao nhất. Phần runtime Fargate gồm IP, không cộng phí EC2 lần nữa. Lambda dùng 6 GiB tạm, trong đó 5,5 tính phí. Hạ tầng chung đã bao gồm R2, không cộng lần hai. Nếu dùng NAT Gateway, private link, VPN, registry hoặc dịch vụ điều phối AWS riêng phải thay chi phí đường mạng và cộng phí tương ứng. Thay cấu hình khi scratch vượt mức. Bảng tính hiện N/A nếu vượt đĩa mẫu hoặc timeout Lambda. Việc trung bình dưới hạn không đảm bảo mọi tệp đều xử lý được.

### 16.3. Kết quả theo bốn kịch bản

Các bảng tính từ cùng hàm trong [máy tính chi phí](06-cost-calculator.html). Dùng dấu chấm ngăn hàng nghìn, dấu phẩy thập phân, USD/tháng. Tính trước khi làm tròn. CSV dùng dấu chấm thập phân để nhập vào công cụ phân tích.

| Video mới/tháng | Lượt quy đổi | Node media | Tổng VPS | Chiếm suất | GB-tháng R2 | Worker request | GiB từ worker tới R2 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 105 | 2 | 7 | 0,81% | 1.704,38 | 452.000 | 122,24 |
| 1.000 | 1.050 | 2 | 7 | 8,10% | 17.043,75 | 4.520.000 | 1.222,36 |
| 10.000 | 10.500 | 3 | 8 | 54,01% | 170.437,50 | 45.200.000 | 12.223,61 |
| 50.000 | 52.500 | 12 | 17 | 67,52% | 852.187,50 | 226.000.000 | 61.118,04 |

**Phần dùng chung tại 0,015 USD/GB-tháng**

| Video | Nền | R2 lưu | R2 A | R2 B | Workers | Queues | Tổng chung |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 324 | 25,43 | 0 | 0 | 5 | 0 | 354,43 |
| 1.000 | 324 | 255,51 | 9 | 0 | 5 | 0 | 593,51 |
| 10.000 | 324 | 2.556,42 | 130,50 | 0 | 16,77 | 0 | 3.027,69 |
| 50.000 | 324 | 12.782,67 | 652,50 | 9 | 78,24 | 0 | 13.846,41 |

**Phần riêng cho media** — Hai cột compute AWS chưa có DTO. Cộng DTO một lần cho từng phương án. Phí VPS vượt mạng bằng 0 với tham số cơ sở.

| Video | VPS media | Fargate CPU, RAM, IP | Lambda tính toán, gọi, đĩa | AWS DTO | Fargate media | Lambda media |
|---:|---:|---:|---:|---:|---:|---:|
| 100 | 336 | 3,63 | 8,42 | 2,00 | 5,63 | 10,42 |
| 1.000 | 336 | 36,31 | 84,21 | 101,01 | 137,32 | 185,23 |
| 10.000 | 504 | 363,09 | 842,15 | 1.081,71 | 1.444,80 | 1.923,85 |
| 50.000 | 2.016 | 1.815,46 | 4.210,73 | 5.090,46 | 6.905,93 | 9.301,19 |

**Tổng dùng chung + một tầng media**

| Video | K3s | Fargate | Lambda | K3s USD/video mới | K3s USD/phút nguồn | K3s USD/giờ xem |
|---:|---:|---:|---:|---:|---:|---:|
| 100 | 690,43 | 360,06 | 364,85 | 6,904 | 0,2301 | 1,381 |
| 1.000 | 929,51 | 730,83 | 778,74 | 0,930 | 0,0310 | 0,186 |
| 10.000 | 3.531,69 | 4.472,49 | 4.951,54 | 0,353 | 0,0118 | 0,071 |
| 50.000 | 15.862,41 | 20.752,34 | 23.147,60 | 0,317 | 0,0106 | 0,063 |

Ba chỉ số đơn vị cùng chia một hóa đơn theo ba mẫu số khác nhau, không cộng chúng lại. Các số này bao gồm cả thư viện cũ. Ví dụ tại 10.000 video, chi phí thuê máy media riêng cho mỗi video mới chỉ 504/10.000 = 0,0504 USD.

**Ngân sách khi R2 áp dụng 0,0185 USD/GB-tháng**

| Video | K3s | Fargate | Lambda | Tăng chung do R2 |
|---:|---:|---:|---:|---:|
| 100 | 696,36 | 365,99 | 370,78 | 5,93 |
| 1.000 | 989,13 | 790,45 | 838,36 | 59,62 |
| 10.000 | 4.128,19 | 5.068,99 | 5.548,04 | 596,50 |
| 50.000 | 18.845,03 | 23.734,96 | 26.130,22 | 2.982,62 |

Biểu giá R2 thay đổi làm tăng cả ba phương án như nhau nên không tự thay đổi ngưỡng hòa vốn. Ở mức 50.000 video, bảng chỉ quy đổi tài nguyên theo khối lượng. Chưa chứng minh năm máy nền, một LB, một cụm RabbitMQ, các pool DB, gói Worker hay quota VPS đáp ứng tải này.

### 16.4. Điểm hòa vốn

Đặt F là chi phí cố định riêng mỗi phương án trong một khoảng không đổi số VPS, a là biến phí mỗi video. Trong cùng bậc mạng và cùng số node, nếu a_AWS > a_K thì:

```text
N* = (F_K − F_AWS) / (a_AWS − a_K)
```

Lấy số nguyên nhỏ nhất làm K3s không đắt hơn, sau đó kiểm tra lại số node, bậc mạng, hạn mức và ràng buộc kỹ thuật. Khi mẫu số bằng 0, so chi phí cố định. Khi âm, chiều bất đẳng thức đảo. K3s tăng chi phí theo từng máy, nên có thể có nhiều giao điểm. Máy tính quét từng N từ 1 đến 50.000 và liệt kê mọi khoảng. Không dùng riêng đường thẳng ngoại suy tới vô hạn.

**Thay số** — Hai node 336 USD/tháng phục vụ tối đa 8.640 video theo mục tiêu. Tại hai điểm giao, D nằm trong bậc đầu và đã vượt 100 đơn vị miễn phí. Mỗi video tạo 1,222360879 GiB chuyển ra nên chi phí DTO xấp xỉ 0,110012479 × N − 9.

| So sánh | Chi phí riêng trong đoạn chứa điểm giao | N nhỏ nhất K3s không đắt hơn |
|---|---|---:|
| Lambda và K3s | 0,084214515 × N + 0,110012479 × N − 9 so với 336 | 1.777 |
| Fargate và K3s | 0,036309280 × N + 0,110012479 × N − 9 so với 336 | 2.358 |

**Cần phân biệt hai quyết định** — Nếu đã có hai máy media cho cả tháng, chi phí thuê tăng thêm cho một việc còn chỗ bằng 0 trong mô hình. Nếu sắp vượt 8.640 video, phải so tiền máy thứ ba với chi phí cho **phần vượt**. Ví dụ ở 9.000 video, 360 việc vượt × 0,14632 trừ 9 USD allowance còn nguyên xấp xỉ 43,68 USD trên Fargate, so với 168 USD một máy thuê trọn kỳ. Lợi thế chỉ còn nếu chi phí cầu nối, vận hành bổ sung và rủi ro chấp nhận được. Một VPS thuê ngắn hạn cũng đáng thử nếu đội có thể cấp, gia nhập và thu hồi node an toàn. Không giả định KEDA làm việc đó.

### 16.5. Độ nhạy và rủi ro

| Thay đổi riêng so với cơ sở | Ngưỡng K3s so với Fargate | Giải thích |
|---|---:|---|
| Tối thiểu 1 máy media | 1.210 | Tiết kiệm 168 USD khi tải thấp, mất dự phòng media |
| Tất cả cùng chạy 600 giây/lượt | 2.692 | AWS compute giảm, hai VPS tối thiểu vẫn phải thuê |
| K3s và Fargate cùng chạy 2.400 giây | 1.890 | Chi phí Fargate tăng theo thời gian. Lambda một lượt vượt hạn mẫu |
| Đầu ra còn 0,625 GB, giữ T | 3.779 | Giảm DTO và lưu trữ. Phải kiểm tra khả năng đọc chữ trước giảm bitrate |
| Tốn thêm 100 USD/tháng riêng cho K3s | 3.042 | Ví dụ chênh công bảo trì. Đây là biến giả định, không phải đơn giá Cloud |
| Tốn thêm 100 USD/tháng riêng cho AWS | 1.675 | Ví dụ cầu nối, giám sát và quyền truy cập |
| K3s chỉ đạt 2 Job/node và 3.600 giây/lượt, Fargate giữ 1.200 giây | Không có trong 1–50.000 | K3s cần 11 node ở 10.000 video, 1.848 USD so với 1.444,80 USD media Fargate |

**Độ nhạy theo tải thực**

- **Video dài, CPU và RAM** — Tăng thời lượng thường kéo cả T, S, O và số segment lên. Cần thay cùng lúc chứ không chỉ thay số phút. Nếu CPU bị throttling, T có thể tăng khi tăng k. Nếu cần 6 GiB mỗi Job, node 16 GiB không còn chỗ cho ba Job. Ở k = 2, 10.000 video cần bốn máy thay vì ba. Lambda CPU tăng theo memory nên phải so tích RAM × thời gian. Tăng gấp đôi RAM chỉ có lợi về compute nếu thời gian giảm hơn một nửa khi cùng đơn giá bậc.
- **Idle, hàng đợi và autoscaling** — Với 100 video, hai máy dùng 0,81% thời gian suất. Với 10.000 video, nếu hạ mục tiêu từ 70% xuống 40% thì phải thuê năm máy, tăng 336 USD. Đo phân bố lượt đến theo 15 phút. Nếu tốc độ đến λ vượt năng suất thực μ, sau t giờ tồn thêm khoảng (λ − μ) × t việc. Khi λ giảm dưới μ, thời gian xả tồn xấp xỉ backlog/(μ − λ). Kiểm tra riêng p95 thời gian chờ, không suy ra SLA từ số tháng.
- **Dự phòng N+1** — Muốn vẫn đạt 70% mục tiêu sau khi mất một máy, dùng max(2, ceil(N/4.320) + 1). Tại 10.000 và 50.000 cần bốn và 13 node, cộng 168 USD/tháng so với cơ sở. Hai mức tải nhỏ đã có một node dư về công suất trung bình. Chưa bao gồm dự phòng mất cả vùng.
- **Egress quyết định thứ hạng** — Nếu bỏ riêng phí chuyển ra AWS để kiểm tra giả thuyết lưu kết quả cùng Cloud, ở 10.000 video tiền task Fargate chỉ 363,09 USD so với 504 USD VPS. Không thể coi đó là hóa đơn AWS thực tế khi vẫn ghi về R2. Thay kho sẽ thay cả chi phí giao nội dung, quyền biên và quy trình phục hồi.
- **Tăng trưởng thư viện** — Với 10.000 video/tháng, mỗi lứa HLS mới giữ thêm 12.500 GB. Tiền lưu hàng tháng tăng thêm khoảng 187,50 USD ở giá cũ, 231,25 USD ở giá mới, nếu không có nội dung rời kho. Giữ nguồn 12 tháng thay vì 1 tháng cộng 220.000 GB, tương đương thêm 3.300 hoặc 4.070 USD/tháng. Chỉ xóa khi đã chốt quyền lưu giữ, liên kết khóa và khả năng chuyển mã lại. Có thể thử lớp lưu trữ lạnh sau khi tính retrieval và thời gian tối thiểu.
- **Người học và cache** — Với 50.000 video mới, kịch bản giả định 250.000 giờ xem và 226 triệu lượt Worker. Nếu hit giảm từ 85% còn 50% thì có thêm 79,1 triệu lượt đọc R2. Vẫn kiểm tra cookie trước cache. Theo dõi riêng độ trễ khởi phát, tỷ lệ byte hit và CPU thực khi kiểm chữ ký.
- **Vận hành và vốn đầu tư** — TCO = hóa đơn hạ tầng + lương vận hành tăng thêm + công triển khai phân bổ theo kỳ + dịch vụ phụ trợ + chi phí rủi ro có cơ sở. Tại 10.000 video, nếu K3s tốn công hơn AWS h giờ/tháng với giá w USD/giờ, lợi thế còn 940,80 − h × w USD trước các chênh lệch khác. Ngược lại khi thử AWS tại 1.000 video, thời gian thu hồi chi phí tích hợp I là I/(198,68 − phí AWS tăng thêm mỗi tháng) nếu mẫu số dương. Không bỏ công quản trị năm VPS dùng chung khỏi riêng một phương án.

### 16.6. Khuyến nghị và kiểm chứng

| Giai đoạn | Khuyến nghị | Dấu hiệu cần thay đổi |
|---|---|---|
| Pilot, 100–1.000 video mới/tháng | Dùng cụm thử ba VPS để kiểm chứng luồng đã duyệt. Nếu chưa thuê media và chỉ xét tiền chạy, đánh giá Fargate cho tải rời rạc. Lambda chỉ cho nhóm nguồn đã chứng minh đủ thời gian và đĩa | Ngân sách không đủ duy trì máy tối thiểu, thời gian nhàn cao kéo dài, chi phí tích hợp và quyền ngoài cụm nằm trong mức tiết kiệm |
| Ra mắt production | Duy trì tối thiểu hai node nếu cần phục hồi khi mất node. KEDA giới hạn theo tài nguyên đo được, queue có ngân sách thời gian chờ | Sản lượng gần ngưỡng 2.358 hoặc thay đổi T, tỷ lệ thử lại, phí mạng, công vận hành. Tính lại trước mỗi lần thuê |
| 10.000 video/tháng | Lấy ba node làm kịch bản trung bình, bốn nếu yêu cầu N+1. Ưu tiên tối ưu lưu trữ, profile và chính sách bản cũ | Kiểm tra đỉnh tải, quota và tách broker khỏi node ứng dụng khi có tranh chấp I/O |
| 50.000 video/tháng | Đo cả cụm trước khi lập đơn thuê 12–13 node. Lấy báo giá hợp đồng R2, VPS CPU chuyên dụng và mạng. So sánh máy vật lý nếu tải duy trì cao | Đĩa DB, lịch backup, log, API gia hạn quyền, quota account và điều kiện CDN không còn đáp ứng. Không tự mở rộng chỉ dựa trên queue |

**Kế hoạch xác thực giá và năng suất trước khi mua** 

1. Lấy các tệp đại diện ngắn, trung bình và dài, cả bài quay màn hình và có giọng nói. Chạy cùng image, profile và kiểm tra HLS. Đo riêng thời gian tải nguồn, quét, FFmpeg, ghi, xác minh, overhead khởi động và lỗi. Lambda phải qua cả bài kiểm tra dài nhất trong nhóm được định tuyến.
2. Trên mỗi loại VPS, chạy lần lượt 1, 2, 3 Job đồng thời, đo phút nguồn hoàn thành/giờ, RAM, CPU steal, IOPS, đĩa tạm và GiB gửi. Chọn k theo năng suất ổn định. Chạy trường hợp mất node, đợt tải dồn và lỗi ghi báo cáo để đo hệ số thử lại.
3. Đo số PUT, CopyObject, LIST, GET, HEAD, thời gian giữ staging thực tế, lượng byte phục vụ và CPU Worker sau khi bật kiểm quyền. So sánh dự báo với báo cáo sử dụng theo tài khoản, tách môi trường thử và production.
4. Thu thập phí domain, SMTP, WAF, registry, giám sát ngoài cụm, lưu WAL và backup ngoài VPS, chi phí lưu log, nhân công, thuế và mức hỗ trợ. Backup snapshot VPS không thay PITR cho PostgreSQL. Ghi phần chung vào ô bổ sung và phần riêng vào giờ vận hành hoặc cầu nối. Kiểm tra lại giá theo vùng, ngày đặt dịch vụ và quyền lợi tài khoản.

## Tổng kết và điểm dừng

**Kết quả** — Có công thức công suất, chi phí theo ba runtime, bốn mức N, hai biểu giá R2, phân tích hòa vốn, phương án dự phòng và bảng tương tác. Không phát sinh tài nguyên Cloud, không benchmark trên VPS, không thay kiến trúc đã duyệt.

| Mã | Nội dung cần xác nhận |
|---|---|
| P6-01 | Dùng vùng Mỹ để so giá, sau đó lấy báo giá vùng gần học viên và xác minh yêu cầu lưu dữ liệu |
| P6-02 | Lấy T = 1.200 giây, k = 3, u = 70% và 5% tải thử lại làm giả định cho đến khi có benchmark |
| P6-03 | Xác định số tháng giữ nguồn, bản cũ, staging và số giờ xem. Không coi 12 tháng tích lũy là lệnh xóa |
| P6-04 | Chọn mức dự phòng mất node, ngân sách chờ queue và có cho phép thử workload ngoài cụm hay không |
| P6-05 | Xác nhận giá hợp đồng Cloudflare, phí phụ trợ và chi phí nhân sự để chốt TCO |

**Chờ duyệt Phase 6** trước khi lập Phase 7 về roadmap triển khai, chiến lược kiểm thử và quản lý rủi ro.
