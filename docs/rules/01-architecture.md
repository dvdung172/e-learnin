# 01 · Kiến trúc và biên phụ thuộc

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| ARCH-001 | MUST | Duy trì backend modular monolith. API, Processing nội bộ và tiến trình nền dùng chung nghiệp vụ. |
| ARCH-002 | MUST | Domain chỉ dùng TypeScript thuần và các kiểu nghiệp vụ. Không phụ thuộc NestJS, SQL, broker, SDK storage hay HTTP. |
| ARCH-003 | MUST | Gọi module khác qua public interface do module sở hữu công bố. |
| ARCH-004 | MUST NOT | Import repository hoặc đường dẫn nội bộ của module khác. |
| ARCH-005 | MUST NOT | Tạo vòng phụ thuộc. Tách port hoặc chuyển trách nhiệm về đúng module. |
| ARCH-006 | MUST NOT | Import trực tiếp từ application khác. Chia sẻ qua package có public API. |
| ARCH-007 | MUST | Đặt mục đích, entrypoint, runtime và chủ sở hữu rõ ràng cho shared package. |
| ARCH-008 | MUST NOT | Cấp driver, credential, kết nối hoặc quyền DB cho media-job và media-edge. Job giao tiếp với Processing qua hợp đồng nội bộ. |
| ARCH-009 | MUST NOT | Đưa implementation backend, SDK có đặc quyền hoặc bí mật server vào bundle trình duyệt. |
| ARCH-010 | MUST NOT | Tách microservice mới khi chưa có ADR được duyệt. |
| ARCH-011 | MUST NOT | Dùng common hoặc utils làm nơi chứa logic không rõ chủ sở hữu. |
| ARCH-012 | MUST | Định nghĩa mỗi business rule tại một nguồn. Web có thể phản hồi sớm nhưng server phải tự kiểm tra. |

## Hướng phụ thuộc

Presentation gọi Application và dùng Contracts. Application dùng Domain và định nghĩa port. Infrastructure triển khai port. Chỉ composition root ghép implementation vào port, không chứa quyết định nghiệp vụ.

| Package | web | api, processing-api, background | media-job | media-edge |
|---|---|---|---|---|
| domain | Chỉ phần thuần tương thích browser | Có | Không | Không |
| contracts | Có | Có | Có | Có |
| persistence | Không | Qua tầng hạ tầng | Không | Không |
| ui | Có | Không | Không | Không |
| config, observability | Entry browser | Entry Node | Entry Node | Entry Worker |

Kiểm tra cả import tĩnh, dynamic import và re-export qua package trung gian. Quyền phụ thuộc không đồng nghĩa quyền truy cập mọi bảng.
