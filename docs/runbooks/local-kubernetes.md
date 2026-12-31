# Task 9 · Docker, Helm và k3d

## Phạm vi

Docker Compose tiếp tục phục vụ phát triển. Cụm sau chỉ dùng để thử trên máy cá nhân. Không dùng kubeconfig staging hay production. Không mở ingress, không mua máy. Mọi lệnh dưới đây chạy từ gốc repo trong cùng một shell. Dùng Docker Desktop với Buildx, Node và pnpm của workspace, OpenSSL 3, kubectl, Helm 4.3.3 và k3d 5.9.0. Máy thử đã cấp Docker 8 CPU và 7,75 GiB RAM. Cần mạng để lấy image, gói và chữ ký.

Một [Dockerfile](../../infra/docker/Dockerfile) có các target web, api, background, processing-api và media-job. Target scanner phục vụ riêng cho ClamAV, dùng gói Alpine hỗ trợ ARM64. Node 26.10.0 và pnpm 12.25.1 theo workspace. Build dùng Debian, các tầng chạy dùng Alpine đã cập nhật gói hệ thống. Kiểm tra tương thích musl nếu thêm dependency native. npm chỉ cài CLI pnpm toàn cục trong tầng build. pnpm cài workspace theo lockfile cố định và tạo bản chạy với dependency production. Chỉ truyền origin công khai qua PUBLIC_ISSUER và WEB_UPLOAD_ORIGIN khi build Web. Không truyền secret qua build arg. Tag t9 dành riêng local. Nếu build lại cùng tag, tạo cụm thử mới để tránh cache cũ.

## Dựng lại

Trước tiên chạy [bài thử video](local-video.md) với ClamAV mặc định để tạo volume chữ ký `elearn-task8-clamdb`. Kiểm tra Docker chưa có cụm elearn-t9. Chỉ dùng cụm mới, có thể bỏ sau thử nghiệm. Các lệnh cần bash hoặc zsh.

```sh
set -eo pipefail
pnpm install --frozen-lockfile
pnpm video:test
pnpm container:build
pnpm cluster:check
mkdir -p .tools/t9
export KUBECONFIG="$PWD/.tools/t9/kubeconfig"
k3d cluster create elearn-t9 --image rancher/k3s:v1.35.5-k3s1 --agents 1 --api-port 127.0.0.1:26443 --no-lb --kubeconfig-update-default=false --kubeconfig-switch-context=false --k3s-arg '--disable=traefik@server:*' --k3s-arg '--node-taint=elearn.io/media=true:NoSchedule@agent:*' --k3s-arg '--node-label=elearn.io/media=true@agent:*' --timeout 300s
(umask 077; k3d kubeconfig get elearn-t9 > "$KUBECONFIG")
kubectl get nodes -L elearn.io/media
helm install keda keda --repo https://kedacore.github.io/charts --version 2.21.0 -n keda --create-namespace --wait --timeout 600s
kubectl create namespace elearn
k3d image import -c elearn-t9 elearn/web:t9 elearn/api:t9 elearn/processing-api:t9 elearn/background:t9 elearn/media-job:t9 elearn/scanner:t9
helm template t9 infra/helm/elearn -n elearn | kubectl apply --dry-run=server -n elearn -f -
kubectl -n elearn apply -f tests/kubernetes/signatures.yaml
kubectl -n elearn wait --for=condition=Ready pod/signature-loader --timeout=160s
docker run --rm --entrypoint sh -v elearn-task8-clamdb:/data:ro elearn/scanner:t9 -c 'cd /data && tar -cf - *' | kubectl -n elearn exec -i signature-loader -- tar -C /data --no-same-owner --no-same-permissions -xf -
kubectl -n elearn exec signature-loader -- touch /data/ready
kubectl -n elearn wait --for=jsonpath='{.status.phase}'=Succeeded pod/signature-loader --timeout=60s
pnpm cluster:test
```

Nếu KEDA khởi động chậm, kiểm tra `kubectl -n keda get pods` và các event rồi dùng `helm upgrade --install` cùng phiên bản, namespace và timeout. Nếu loader hết thời gian trước khi nạp xong, tạo lại Pod loader trên cùng PVC thử nghiệm. Không đưa khóa cá nhân vào volume. Trên cụm nhiều node, mỗi node media cần đọc được bản chữ ký mới. PVC ReadWriteOnce chỉ phục vụ cụm thử một node media.

## Bài thử và phân quyền

Bài thử dùng Docker network k3d-elearn-t9, PostgreSQL và RabbitMQ tạm. Migration chạy một lần trong fixture trước khi cài chart. Lệnh đã hủy trong DB cho phép kiểm tra nhánh CANCELLED mà không kết nối R2. Relay gửi lệnh qua AMQPS. [RabbitMQ scaler](https://keda.sh/docs/2.21/scalers/rabbitmq-queue/) đọc số lệnh ready qua HTTPS bằng tài khoản riêng. [ScaledJob](https://keda.sh/docs/2.21/reference/scaledjob-spec/) kiểm tra mỗi 15 giây, eager, 0–1 Job, không retry ở Kubernetes, rollout gradual. Không tăng trần khi chưa đo năng lực CPU, RAM, đĩa và I/O. ResourceQuota trong namespace riêng giới hạn Pod có deadline, CPU, RAM và tổng đĩa tạm. Tính lại quota khi thay đổi replica hoặc số ứng dụng.

Mỗi Pod chạy scanner dạng native sidecar trên loopback trước worker. Chỉ worker nhận token chiếu có audience elearn-processing, đọc lại từ volume mỗi lần gọi. Processing API dùng HTTPS và [TokenReview](https://kubernetes.io/docs/reference/access-authn-authz/service-accounts-admin/), đối chiếu namespace, ServiceAccount, Pod UID, image và chuỗi chủ Job → ScaledJob. Chỉ Processing được tạo TokenReview và đọc đối tượng cần đối chiếu. Không cấp quyền đọc Secret cho Job. NetworkPolicy chỉ cho Job kết nối DNS, Processing, broker và dải IP kho đã duyệt. Danh sách media.outputCIDRs mặc định rỗng nên chặn truy cập R2. Không mở toàn bộ Internet để xử lý lỗi.

## Cấu hình ngoài bài thử

Dùng namespace riêng, khóa và tài khoản riêng từng môi trường. Giá trị mặc định chỉ đủ render chart. Chỉ tham chiếu Secret có sẵn, không lưu giá trị trong Git. Thay đổi Secret cần rollout phù hợp. Web phục vụ SPA ở 8080. Định tuyến cùng origin cho /api/ tới API và /media/ tới Media Edge riêng. Không công khai Processing, Background hay Management API.

| Secret mặc định       | Nội dung                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| elearn-api            | API_DB_HOST, API_DB_PASSWORD, cấu hình [Keycloak](local-authentication.md) và khóa ký khi bật video              |
| elearn-background     | PGHOST, PGUSER, PGDATABASE, PGPASSWORD, thông tin publisher RabbitMQ và cấu hình pull nếu dùng                   |
| elearn-processing     | Biến PG và R2 theo [runbook video](local-video.md)                                                               |
| elearn-consumer       | RABBITMQ_HOST, RABBITMQ_PORT, RABBITMQ_VHOST, RABBITMQ_USER, RABBITMQ_PASSWORD. Chỉ quyền đọc video.transcode.v1 |
| elearn-metrics        | host chứa URI Management HTTPS, tls bằng enable, ca chứa CA. Chỉ đọc metric                                      |
| elearn-processing-tls | tls.crt và tls.key. SAN khớp tên service của release                                                             |
| elearn-trust          | ca.crt để kiểm chứng broker và Processing. Chỉ chứa chứng chỉ công khai                                          |

Khi dùng kho thật, cấu hình cả API và Processing với hai bucket riêng tư và quyền tối thiểu. Bật TLS kiểm chứng chứng chỉ DB, broker, endpoint và xác minh NetworkPolicy trên hạ tầng thật trước phát hành. Chỉ dùng digest đã thử trên staging. Chart chặn image thiếu digest cho môi trường ngoài local. Không tự chạy migration trong replica.

## Dọn dẹp và phục hồi

Test gỡ release, Secret đã tạo, broker và PostgreSQL tạm. Khi test bị ngắt, kiểm tra `helm list -n elearn` và `kubectl -n elearn get pods,jobs`. Không in Secret hoặc kubeconfig. Sau khi thu thập bằng chứng, chỉ với cụm thử riêng của mình, dùng `k3d cluster delete elearn-t9` rồi bỏ kubeconfig tạm. Volume chữ ký nguồn vẫn còn.

Khi phát hành có lỗi, ngừng tạo Job mới, để Job đang thực thi hoàn tất hoặc chờ Processing đối chiếu. Đối chiếu schema và event trước khi khôi phục revision tương thích qua GitOps. Kiểm tra probe, số lệnh ready, xác nhận ACK và trạng thái attempt. Không tự rollback DB hoặc xóa Job đang giữ lease. Kịch bản này chưa diễn tập trên VPS.

## Biên bản kiểm chứng Task 9

- Trên macOS ARM64, Docker Buildx tạo đủ năm image ứng dụng và scanner. Cả bốn Deployment đạt Ready. Helm lint và ba bài kiểm tra manifest đạt. Kubernetes chấp nhận 25 tài nguyên khi kiểm tra phía server. ServiceAccount media không có quyền đọc Secret.
- KEDA 2.21.0 trên K3s 1.35.5 nhận tín hiệu từ RabbitMQ, tạo Job trên agent có taint. Bài thử xác nhận ACK đúng correlationId với quyết định CANCELLED và không tạo attempt. Test đóng kết nối DB trước khi dừng container. Một lần chạy trước đó Job thất bại, thiếu log để xác định nguyên nhân. Hai lần tiếp theo đạt. Đã thêm chẩn đoán chỉ ghi tên sự kiện và mã thoát khi thất bại.
- Bài thử riêng tái hiện việc trạng thái Pod ban đầu chưa có imageID. Processing đọc lại trạng thái với tổng thời gian chờ tối đa 1,25 giây ngoài thời gian gọi API. Mỗi lần đều kiểm tra UID, tài khoản và image. Chỉ Pod Running có digest hợp lệ cùng chuỗi chủ đúng mới nhận quyền. Bộ kiểm tra danh tính đạt 12/12. Sau khi build lại Processing API và nhập image vào k3d, bài thử hoàn tất trong 53 giây. Giá trị lớn nhất lấy mẫu từ memory.current của scanner là 1.115.197.440 byte, khoảng 1,04 GiB. Phép đo định kỳ có thể bỏ qua đỉnh thực tế.
- Chạy riêng encoder của image media-job trên Docker, không kết nối mạng, UID 1000, filesystem chỉ đọc, giới hạn 2 CPU và 1,5 GiB RAM. Với mẫu 720p sáu giây, encoder tạo ba mức HLS và JPEG trong lần đo có encodeMs bằng 3320. Cgroup báo đỉnh 200.470.528 byte, CPU cộng dồn 8,65 giây. Scanner chạy trong container riêng. Đây là số đo của một mẫu, chưa đủ để tăng trần Job.
- Hồi quy video 2/2, sự kiện 15/15, DB 8/8, API với DB 3/3. Bài thử video dùng Chrome và RustFS ở local. Việc tải R2, chạy FFmpeg trong cùng Job do KEDA tạo và phát qua Cloudflare thật vẫn cần kiểm tra trên môi trường được duyệt.
- Trivy 0.77.0 quét offline sáu image ARM64 với bộ lọc HIGH và CRITICAL. Sau khi cập nhật Alpine và Nginx, không ghi nhận phát hiện ở hai mức này. Cần quét lại từng digest và kiến trúc đích trước phát hành. `pnpm audit` không báo lỗ hổng. Gitleaks không thấy secret trong các tệp thay đổi. Không phát sinh migration hay thay đổi schema.
