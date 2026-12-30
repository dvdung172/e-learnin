# ADR-0002 · Kiểm chứng Job media trên K3s cục bộ

| Thuộc tính                      | Nội dung                                                        |
| ------------------------------- | --------------------------------------------------------------- |
| Trạng thái                      | Proposed                                                        |
| Ngày                            | 2026-12-30                                                      |
| Chủ trì và người duyệt          | Đề xuất SRE và Media chủ trì, chờ chủ dự án duyệt               |
| Yêu cầu, Task và rule liên quan | Sprint 1, Task 8–10, VIDEO-005, VIDEO-006, VIDEO-013, INFRA-017 |
| Thay thế hoặc được thay thế bởi | Không                                                           |

## Bối cảnh

[Bài thử video](../runbooks/local-video.md) dùng tiến trình Node với danh tính tạm. Để kiểm tra cách [K3s](../03-system-architecture.md) cấp quyền nhận việc theo [hợp đồng xử lý](../04-event-driven-video-processing.md), cần quan sát Pod, ServiceAccount và Job thật trong cụm riêng.

## Quyết định

Task 9 dùng k3d chạy K3s trên Docker. KEDA tạo tối đa một Job trên agent dành cho media. Mỗi Pod khởi động ClamAV dạng native sidecar trên loopback. Chỉ worker nhận token có audience `elearn-processing` và đọc lại token trước mỗi lần gọi HTTPS.

Processing API xác minh TokenReview, namespace, ServiceAccount, Pod UID, trạng thái Running, image và quan hệ Pod → Job → ScaledJob. Nếu imageID chưa có, API có thể đọc lại với tổng thời gian chờ tối đa 1,25 giây ngoài thời gian gọi API. Vẫn phải đủ bằng chứng danh tính trước khi cấp quyền. Worker không nhận quyền đọc Secret Kubernetes hoặc truy cập DB.

## Phương án đã so sánh

| Phương án                                      | Lợi ích                                                                 | Hạn chế, chi phí và rủi ro                   | Lý do chọn hoặc loại                   |
| ---------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------- |
| Node và clamd cục bộ ở Task 8                  | Theo dõi được tệp từ Chrome tới HLS                                     | Danh tính tạm, thiếu điều phối Pod           | Giữ để kiểm thử nội dung và quyền phát |
| k3d, TokenReview và scanner trong Pod ở Task 9 | Thử được danh tính, ACK và phân bố Job, giới hạn kết nối quét trong Pod | Mỗi Pod tốn thêm RAM và thời gian nạp chữ ký | Chọn cho kiểm thử cụm cục bộ           |

## Hệ quả và kiểm chứng

Theo [biên bản Task 9](../runbooks/local-kubernetes.md), lệnh CANCELLED được ACK đúng correlationId, không tạo attempt. Đánh giá lại quota trước khi tăng số Job bằng cách đo cả scanner, encoder, CPU và đĩa tạm khi xử lý nguồn thật. Chưa chứng minh được luồng R2 trên cụm. Quyết định này giữ nguyên hợp đồng API công khai và schema.

Nếu xác minh thất bại, kiểm tra trạng thái Pod và quyền Processing. Giữ chặn truy cập, dừng tạo Job mới và đối chiếu lease trước khi khôi phục revision tương thích theo runbook.

## Xác nhận

Ngày 2026-12-30 ghi lại triển khai cục bộ tại `47ee740` để review trong Task 10. Chưa có xác nhận riêng cho ADR này.
