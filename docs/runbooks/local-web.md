# Frontend Foundation · Sprint 1

## Chạy web

Chuẩn bị Node.js và pnpm theo [README](../../README.md). Chạy `pnpm install --frozen-lockfile`. Làm theo [hướng dẫn Keycloak](local-authentication.md) đến bước tạo realm để bật xác thực trên môi trường local riêng.

Chạy `pnpm dev` ở gốc repo để khởi động cả API và web. Nếu đã chạy API riêng, dùng `pnpm --filter @elearn/web dev`. Mở [web local](http://127.0.0.1:5173) bằng cùng hostname với callback Keycloak. Dừng bằng Ctrl+C.

- Vite đọc cổng từ `AUTH_WEB_ORIGIN` và chuyển tiếp `/api/` đến API loopback theo `API_PORT`. Ngoài local cần định tuyến cùng hostname cho web, API và `/media/`, cùng fallback SPA cho các đường dẫn giao diện.
- `AUTH_ISSUER` và `WEB_UPLOAD_ORIGIN` là địa chỉ công khai được đưa vào bundle. Build lại khi thay đổi. Web đối chiếu endpoint chuyển hướng với issuer. Không đưa bí mật vào hai biến này. Bản build web không dùng cache Turbo để tránh giữ giá trị từ tệp môi trường cũ.
- Để trống `WEB_UPLOAD_ORIGIN` khi chưa có môi trường R2 được duyệt. Chỉ điền chính xác origin HTTPS dùng ký PUT, không có đường dẫn hoặc dấu gạch chéo cuối. Bucket cần cho phép origin của web, PUT, các header đã ký và expose ETag.
- Nếu web báo mất kết nối, kiểm tra API tại `/health/ready` trên cổng API. Khi đăng nhập lỗi, kiểm tra realm, issuer, callback, origin và `AUTH_ENABLED`. Dùng nút thử lại sau khi dịch vụ phục hồi.

## Màn hình kiểm chứng

| Đường dẫn            | Vai trò                              | Hành vi                                                                                                                                                           |
| -------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/register`          | Khách                                | Hướng dẫn [đăng ký](local-registration.md), mở trang Keycloak để xác minh email.                                                                                  |
| `/register/complete` | Sau callback                         | Đọc phiên từ /me, chỉ hiển thị hồ sơ khi có phiên hợp lệ.                                                                                                         |
| `/login`             | Khách                                | Mở Keycloak, trở về đường dẫn giao diện đã biết sau đăng nhập                                                                                                     |
| `/`                  | Thành viên                           | Hiện vai trò và liên kết theo quyền                                                                                                                               |
| `/profile`           | Thành viên                           | Tên, email và vai trò từ BFF                                                                                                                                      |
| `/upload`            | Giảng viên                           | Nhập UUID bài học, UUID bản nội dung, ETag có ngoặc kép và tệp MP4. Tính SHA-256 theo khối trong worker, ký từng phần, PUT tuần tự trực tiếp rồi yêu cầu hoàn tất |
| `/status`            | Giảng viên, kiểm duyệt hoặc vận hành | Tra UUID video, cập nhật mỗi 5 giây khi còn xử lý. Tách số byte xác nhận khỏi trạng thái xử lý                                                                    |
| `/player`            | Học viên, giảng viên hoặc kiểm duyệt | Nhập UUID bài học và bản nội dung. Học viên mở lượt học, giảng viên và kiểm duyệt xem thử. Phát HLS cùng origin dưới `/media/`                                    |

Quyền giao diện là hợp các vai trò từ `/me`. ADMIN riêng lẻ chỉ có tổng quan và hồ sơ trong phạm vi này. Máy chủ vẫn quyết định quyền trên đối tượng. Khi mất phiên hoặc thay đổi tài khoản, web tháo vùng giao diện riêng và xóa cache tương ứng. Đăng xuất gửi CSRF và quay về trang đăng nhập. Web không lưu token OIDC.

Chưa có API video thực thi trong backend hiện tại. Các màn hình dùng [hợp đồng Phase 5](../05-database-api.md). Khi thiếu dịch vụ, web hiển thị lỗi. Chưa kiểm chứng R2, quyền phát trên Worker biên, gia hạn cookie, khôi phục tải hoặc lưu tiến độ học xuyên suốt.

## Công cụ và dependency

Dùng React 19, React Router, TanStack Query, React Hook Form và Zod. Vite 8 xử lý TSX với Oxc. Tailwind CSS 4 cung cấp token, `components.json` cấu hình shadcn/ui, Button cục bộ dùng CVA, clsx và tailwind-merge. Biểu tượng Lucide và font Be Vietnam Pro được đóng gói tại web. Dùng fetch tích hợp, không thêm HTTP client thứ hai. `@noble/hashes` hỗ trợ băm tăng dần cho tệp lớn. Nạp `hls.js` khi trình duyệt cần phát HLS qua Media Source Extensions. Bản build hiện có cảnh báo kích thước riêng cho chunk HLS khoảng 577 kB trước gzip.

## Theo dõi kiểm thử Task 6

Bản làm việc trên commit `940190e`. Kiểm thử trình duyệt cần Google Chrome. Bộ video cần FFmpeg có libx264 trên PATH để tạo mẫu màu cục bộ 3 giây. FFmpeg chỉ chạy trong test. Các lệnh chạy từ gốc repo.

| Kiểm tra             | Bằng chứng                                                        | Kết quả local                                                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`         | [Vitest](../../apps/web/src/app/navigation.test.ts)               | Đạt 6 ca quyền của năm vai trò và tài khoản nhiều vai trò. Build, kiểm kiểu, lint, comment và biên module đạt                                                                          |
| `pnpm web:test`      | [Playwright](../../apps/web/test/workspace.spec.ts)               | Đạt 6 ca với API mô phỏng. Kiểm tra bàn phím, màn hình 360 px, focus, lỗi mạng, quyền, phiên, upload, trạng thái, từ chối URL ngoài phạm vi và giải phóng HLS sau khi phát bằng Chrome |
| `pnpm web:test:auth` | [Kiểm thử Keycloak](../../apps/web/test/keycloak.integration.mjs) | Đạt với PostgreSQL 17.12 và Keycloak 26.8.4 riêng, dùng tệp môi trường kiểm thử thay cho `.env`. Đăng nhập, quay lại hồ sơ, tải lại, đăng xuất và kiểm tra 401                         |

Trước bài kiểm thử Keycloak, dừng web và API để giải phóng cổng. Giữ PostgreSQL và Keycloak chạy, cấu hình `.env` ở chế độ development với tài khoản `local-student` trên loopback. Bài test tự khởi động và đóng API cùng Vite preview. Chưa kiểm chứng Safari, Firefox, thiết bị thật hay dịch vụ video bên ngoài.

Xem [đăng nhập lại và khôi phục mật khẩu](local-recovery.md) để thử phiên hết hạn và hai trình duyệt độc lập.
