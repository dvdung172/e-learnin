# ADR-0001 · Quản lý workspace bằng pnpm và Turborepo

| Thuộc tính             | Nội dung                               |
| ---------------------- | -------------------------------------- |
| Trạng thái             | Accepted                               |
| Ngày ghi nhận          | 2026-12-29                             |
| Chủ trì và người duyệt | Chủ dự án E-Learning                   |
| Phạm vi                | S1-01, Task 1, ARCH, TS, CODE-008, GIT |
| Thay thế               | Không                                  |

## Bối cảnh

Các ứng dụng và package trong [kiến trúc đã duyệt](../03-system-architecture.md) cần dùng chung lockfile, kiểm kiểu và kiểm tra biên import. Task 1 cần chạy được khi chưa có ứng dụng.

## Quyết định

Dùng pnpm Workspace cho `apps/*` và `packages/*`. Turborepo điều phối dev, build, type-check và test. Giữ kiểm tra toàn repo ở root. Dùng Oxlint với tsgolint để phân tích kiểu khi lint và Oxfmt để kiểm định dạng. Package private `@elearn/quality` dùng Oxc Parser cho JS và TS, và parser YAML cho cấu hình YAML. Cả hai đọc token để phân biệt comment với nội dung chuỗi. Tất cả dependency hiện tại phục vụ phát triển.

Build của `@elearn/quality` chạy `tsc --noEmit` trước khi Oxc Transformer xuất JavaScript ES2023. Transformer xóa cú pháp kiểu và đổi đuôi import TypeScript sang JavaScript để Node chạy trực tiếp output trong `dist/`.

Cấu hình ban đầu dùng Node 26.10.0, pnpm 12.25.1 và TypeScript 6.0.3. Giữ strict peer dependencies và khóa phiên bản để tái lập môi trường. Gitleaks cài riêng theo nền tảng.

## Phương án đã so sánh

| Phương án               | Lợi ích                                   | Hạn chế                           | Đánh giá                        |
| ----------------------- | ----------------------------------------- | --------------------------------- | ------------------------------- |
| pnpm và Turbo           | Chạy theo đồ thị phụ thuộc, cache kết quả | Cần khai báo đúng input và output | Chọn để mở rộng nhiều workspace |
| Chỉ dùng pnpm recursive | Ít công cụ                                | Phải tự quản lý cache từng tác vụ | Phù hợp khi chỉ có ít package   |

## Hệ quả và kiểm chứng

Store cục bộ tốn thêm dung lượng giữa các bản clone. Khi thêm workspace, so sánh build sạch với build dùng cache và kiểm tra tác vụ phụ thuộc chạy lại khi đổi input. Nếu sai, kiểm tra lại bằng `pnpm exec turbo run build --force`. Khi nâng công cụ gây lỗi, phục hồi đồng bộ manifest, cấu hình và lockfile từ bản đã kiểm chứng rồi chạy lại [quy trình cài đặt](../../README.md).

Chưa thay đổi API, dữ liệu hoặc hạ tầng. Đánh giá lại phiên bản Node khi chọn runtime triển khai.

## Xác nhận

Ghi nhận ngày 2026-12-29 theo xác nhận S1-01 và lệnh bắt đầu Task 1 của chủ dự án. Phạm vi duyệt là lựa chọn workspace. Bản triển khai đang chờ review.
