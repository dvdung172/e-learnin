# RabbitMQ và giao lệnh chuyển mã

Backend phụ trách relay và dữ liệu Processing. Media phụ trách nhận lệnh. Người vận hành local cần quyền Docker và PostgreSQL thử nghiệm. Khi báo lỗi qua kênh riêng, chỉ gửi mã tương quan và thông tin đã lọc theo [SECURITY](../../SECURITY.md).

## Khởi tạo local

Dùng cấu hình `.env` phát triển trong [hướng dẫn hạ tầng](local-infrastructure.md). Từ gốc repo chạy lần lượt

```sh
pnpm install --frozen-lockfile
pnpm infra:up
pnpm db:migrate
pnpm events:setup
pnpm events:relay
```

Setup áp dụng [policy](../../infra/rabbitmq/dispatch-policy.json) bằng rabbitmqctl trong container Compose, rồi khai báo exchange trực tiếp và queue durable trong vhost `/elearn`. Chạy lại giữ nguyên hàng đợi tương thích. Relay dùng DB local `elearn` và AMQP loopback, nhận SIGINT hoặc SIGTERM để dừng sau lượt hiện tại. Không khởi động relay cùng web mặc định. Chỉ bật sau khi chuẩn bị broker và reader tương thích.

| Exchange   | Routing key  | Quorum queue         | Nội dung                                                       |
| ---------- | ------------ | -------------------- | -------------------------------------------------------------- |
| video.work | transcode.v1 | video.transcode.v1   | Lệnh chuyển mã v1                                              |
| video.dead | dispatch     | video.dispatch.dlq   | Lỗi giao trước ACK, gồm sai schema hoặc vượt giới hạn giao lại |
| video.dead | processing   | video.processing.dlq | Thông báo ca đã hết lượt xử lý sau ACK                         |

Queue đầu tiên là nguồn công việc duy nhất dành cho Job. Chính sách áp dụng riêng cho queue này. Giới hạn giao lại là 5, thời gian chờ tăng từ 1 đến tối đa 10 giây. DLX dùng at-least-once và reject-publish theo [hướng dẫn quorum queue của RabbitMQ](https://www.rabbitmq.com/docs/quorum-queues). Theo dõi dung lượng cả hai DLQ.

## Hợp đồng và trách nhiệm

- [Contracts](../../packages/contracts/src/index.ts) do Backend quản lý, dùng Zod tại biên. Theo [Phase 4](../04-event-driven-video-processing.md), sự kiện nội bộ `video.source.verified` v1 chỉ nhận sau bước HEAD tin cậy. ID lưu DB là UUID theo [Phase 5](../05-database-api.md). Không gửi event nguồn vào RabbitMQ. Khi thêm version, cập nhật reader và kiểm tra bản cũ trong DLQ trước.
- [Background](../../apps/background/src/index.ts) đối chiếu nguồn, phiên, chủ và bài. Ghi inbox, VERIFIED, UPLOADED, lịch sử, job, command và outbox cùng transaction. Cặp video và profile xác định job. Mỗi generation có một commandId. Sự kiện đến đồng thời với eventId khác vẫn trả cùng lệnh gốc. Các transaction xử lý claim nhận danh tính workload đã được xác minh từ phía máy chủ.
- [Messaging](../../packages/messaging/src/index.ts) dùng Node.js và amqplib 2.4.5, license MIT, có sẵn kiểu TypeScript. Workspace chưa có AMQP client. Tái sử dụng Zod, Pino, Kysely và persistence. Mỗi lần publish dùng một confirm channel riêng trên kết nối dùng lại, message persistent, mandatory, content type JSON, messageId và correlationId. Kết nối mới được tạo khi cần sau khi mất kết nối.
- Relay chỉ lấy hai topic video. Khóa outbox 30 giây bằng token và SKIP LOCKED. Gửi ngoài transaction. Chờ confirm 5 giây. Chỉ xác nhận khi có ACK dương, không bị return và còn giữ khóa. Nếu mất phản hồi, thử lại cùng commandId. Mặc định local tối đa 8 lượt, chờ tăng theo cấp số nhân từ 3 giây, cộng jitter đến 100%, phần cơ sở tối đa 300 giây. Payload sai bị dừng ngay. Lỗi vận chuyển không trừ lượt FFmpeg.
- [Media Job](../../apps/media-job/src/index.ts) nhận tối đa một delivery, prefetch 1, hủy consumer rồi gọi cổng claim. Không có quyền DB. Mỗi lần hỏi tối đa 10 giây, hỏi lại một lần với cùng danh tính nếu chưa rõ. Chỉ ACK trên channel nhận sau ACCEPTED, DUPLICATE, OBSOLETE hoặc CANCELLED. Chỉ ACCEPTED cho phép tiếp tục. Nếu chưa rõ, đóng channel để giao lại. Lệnh sai schema bị reject qua DLX.
- Claim cấp lease 90 giây. Chủ cũ hỏi lại nhận cùng attempt còn hạn. Pod khác nhận DUPLICATE. Claim có thể đến trước confirm, khi đó lịch sử QUEUED được ghi trước PROCESSING. Lease hết hạn cần đối chiếu. Khi đã có 3 lượt FAILED hoặc EXPIRED trong cùng chu kỳ, `quarantineExhausted` ghi ca OPEN, DEAD_LETTER, lịch sử và outbox `video.processing.dead-letter` v1 cùng giao dịch. Message chỉ mang tham chiếu và mã tương quan.

## Xử lý khi lệnh bị chậm hoặc vào DLQ

1. Đối chiếu log Pino theo correlationId và commandId. Kiểm tra `outbox.dispatch`, `claim.uncertain`, `delivery.ack`, `delivery.invalid` và `broker.error`. Đọc số ready, unacked và policy bằng lệnh sau.

```sh
docker compose exec -T rabbitmq rabbitmqctl list_queues --vhost /elearn name type durable policy messages_ready messages_unacknowledged
```

2. Đối chiếu tuổi bản ghi chờ, last_error và tries. Giới hạn truy vấn và không xuất payload.

```sql
SELECT id, topic, correlation_id, tries, last_error, available_at, locked_until
FROM elearn.outbox
WHERE sent_at IS NULL AND topic IN ('video.transcode.requested','video.processing.dead-letter')
ORDER BY available_at, id
LIMIT 25;
```

3. Khi RETURNED, kiểm tra binding và chạy lại setup local nếu đúng môi trường. Khi NACK hoặc UNKNOWN, kiểm tra quorum, dung lượng và kết nối. Nếu lỗi lan rộng, dừng relay, giữ nguyên DB và volume. Sau khi khôi phục, chạy relay và kiểm tra sent_at, confirmed_at và lịch sử video. Không đánh dấu gửi thủ công.
4. Khi hết lượt hoặc có DLQ, đối chiếu command, generation, lease, báo cáo và ca đang mở. Không xóa queue, tự tăng generation hay phát lại tự động. Replay cần quyền, lý do, audit và xác minh chưa có lượt mới. Nếu chưa phục hồi được, giữ nguyên bằng chứng, dừng nguồn phát lỗi và chuyển cho Backend cùng người phụ trách vận hành.

## Kết quả kiểm chứng Task 7

Bản làm việc trên commit `6efca35`, Docker local, PostgreSQL 17.12 và RabbitMQ 4.4.2 một node. Đã chạy setup hai lần trên Compose riêng và kiểm tra ba queue quorum durable. Relay dừng sạch bằng SIGTERM. Dữ liệu tổng hợp được tạo trong container tạm.

| Lệnh               | Kết quả                                                                                                                                                                                                                                                                                         |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`       | 34 test, gồm [6 kiểm thử AMQP](../../packages/messaging/test/confirm.test.mjs) với channel mô phỏng. Kiểm kiểu, Oxc, biên module và build đạt                                                                                                                                                   |
| `pnpm events:test` | [15 kiểm thử tích hợp tính cả suite cha](../../tests/integration/events.integration.mjs) đạt. Kiểm tra rollback, giao trùng, return thật, giả lập mất phản hồi, claim đến trước confirm, lease, hủy, reconnect và hai DLQ. Broker chuyển lệnh vượt giới hạn vào dispatch DLQ sau khoảng 15 giây |
| `pnpm db:test`     | 8 kiểm thử hồi quy PostgreSQL đạt                                                                                                                                                                                                                                                               |

Các bài test kết nối hàm claim qua cổng trong tiến trình kiểm thử, dùng Pod UID tổng hợp. Chưa có HTTP Processing nội bộ hoặc xác minh workload K3s. Chưa chạy Cloudflare, FFmpeg, KEDA, phục hồi lease sau ACK hay thử mất quorum nhiều node. Đây là kiểm tra bàn giao local, chưa xác lập RTO hay RPO production.

Thư viện broker dùng AMQPS ngoài development và test, cần `RABBITMQ_HOST`, `RABBITMQ_PORT`, `RABBITMQ_VHOST`, `RABBITMQ_USER` và `RABBITMQ_PASSWORD` riêng theo workload. CLI setup và relay hiện chỉ dành cho local. Trước khi triển khai cần xác minh TLS, quyền tối thiểu, topology nhiều node, cảnh báo và đường xử lý nội bộ.
