# Sổ quyết định kiến trúc

Dùng [mẫu ADR](../templates/adr.md) và tên NNNN-short-english-title.md. Chọn số tiếp theo chưa dùng. Trạng thái Proposed, Accepted, Rejected hoặc Superseded. Khi thay quyết định đã duyệt, lập ADR mới và liên kết hai chiều, giữ nguyên lý do cũ.

Cơ sở đã duyệt gồm [kiến trúc K3s](../03-system-architecture.md), [xử lý video](../04-event-driven-video-processing.md), [dữ liệu và API](../05-database-api.md), [chi phí](../06-cloud-cost-break-even.md) và [lộ trình](../07-implementation-roadmap-testing.md). Ghi nhận quyết định thiết lập mới tại Task tương ứng. Không ghi nhận công cụ đã cài hay benchmark đã đạt nếu chưa kiểm chứng.

## Danh mục

- [ADR-0001 · Workspace pnpm, Turborepo và công cụ Oxc](0001-pnpm-turborepo.md) — Accepted cho lựa chọn workspace.
- [ADR-0002 · Job media trên k3d, TokenReview và ClamAV sidecar](0002-local-media-jobs.md) — Proposed, ghi nhận triển khai local để review.
