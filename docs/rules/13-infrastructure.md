# 13 · Docker, K3s và triển khai

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| INFRA-001 | MUST | Quản lý phiên bản cấu hình hạ tầng. Terraform quản lý tài nguyên, Ansible cấu hình máy, Helm và Argo CD triển khai workload. |
| INFRA-002 | MUST NOT | Triển khai image tag latest. |
| INFRA-003 | MUST | Pin image production theo digest đã thử trên staging. Ghi phiên bản release. |
| INFRA-004 | SHOULD | Dùng multi-stage build khi phù hợp để giảm image runtime. |
| INFRA-005 | MUST | Chạy application container non-root với quyền tối thiểu. |
| INFRA-006 | MUST | Đặt requests và limits phù hợp gồm CPU, RAM và vùng tạm theo workload. |
| INFRA-007 | MUST | Đặt probe thích hợp cho dịch vụ dài hạn, readiness độc lập với liveness. |
| INFRA-008 | MUST NOT | Lưu bí mật plaintext trong Git, kể cả manifest, state, plan hoặc values. |
| INFRA-009 | MUST | Tách local, staging và production theo dữ liệu, khóa, tài khoản và quyền. |
| INFRA-010 | MUST | Tách migration thành bước triển khai độc lập, có kiểm tra trước và sau. |
| INFRA-011 | MUST NOT | Chạy migration đồng thời từ nhiều replica. |
| INFRA-012 | MUST NOT | Apply Terraform production khi chưa review plan và có quyền thực hiện. |
| INFRA-013 | MUST NOT | Triển khai production khi chưa đạt cổng phát hành và được phép. |
| INFRA-014 | MUST | Kiểm tra backup và khả năng phục hồi trước thay đổi dữ liệu rủi ro cao. |
| INFRA-015 | MUST | Có rollback tương thích DB, hợp đồng và Job đang chạy. Không mặc định đảo migration phá dữ liệu. |
| INFRA-016 | MUST NOT | Tự mua hoặc xóa VPS. |
| INFRA-017 | MUST | Giới hạn KEDA theo tài nguyên thực của node. Không đánh đồng scale Pod với scale VPS. |
| INFRA-018 | MUST | Đánh giá chi phí Cloud trước khi thay đổi. Xin duyệt trước phát sinh phí. |

Dùng [Phase 7](../07-implementation-roadmap-testing.md) để phân biệt pilot và production. Mất một quorum member, một primary DB hoặc một node media cần kịch bản phục hồi riêng. Đưa hướng dẫn đã diễn tập vào [runbook](../runbooks/README.md).
