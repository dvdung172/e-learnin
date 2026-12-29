# 05 · Frontend React

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| FE-001 | MUST | Dùng function component và hook theo feature. |
| FE-002 | MUST NOT | Gọi API nghiệp vụ như hiệu ứng phụ lúc render. |
| FE-003 | MUST | Dùng API client tập trung với hợp đồng đã xác thực. Tách lỗi mạng, phiên và lỗi nghiệp vụ. |
| FE-004 | MUST NOT | Sao chép server state sang state cục bộ bằng useEffect nếu có thể suy trực tiếp. |
| FE-005 | MUST | Hiển thị trạng thái chờ, rỗng, lỗi và cách phục hồi tương ứng thao tác. |
| FE-006 | MUST NOT | Lưu access token hoặc refresh token trong localStorage. |
| FE-007 | MUST NOT | Coi việc ẩn nút hoặc route guard là xác nhận quyền. API kiểm tra lại. |
| FE-008 | MUST | Dùng design token thống nhất, component chung có thể truy cập bằng bàn phím. |
| FE-009 | MUST NOT | Hardcode địa chỉ API theo môi trường. |
| FE-010 | MUST | Xác thực form và chỉ rõ trường sai. Hiển thị lỗi server cho đúng thao tác. |
| FE-011 | MUST | Kiểm tra responsive, focus, nhãn và điều khiển bàn phím. |
| FE-012 | MUST NOT | Đưa nghiệp vụ riêng của feature vào UI dùng chung. |
| FE-013 | MUST | Dọn listener, timer, yêu cầu có thể hủy và player khi unmount hoặc đổi nguồn. |
| FE-014 | MUST NOT | Đồng nhất truyền đủ byte với video sẵn sàng. Tách tải, chờ, xử lý và có thể xem. |
| FE-015 | MUST NOT | Render HTML chưa xử lý từ dữ liệu bên ngoài. |

Tổ chức web theo app, features, shared, layouts và routes khi cần. TanStack Query quản lý dữ liệu server, React Hook Form và Zod cho form, useState hoặc useReducer cho UI, React Router cho URL. Phiên do BFF quản lý. Khi đăng xuất hoặc đổi tài khoản phải xóa cache dữ liệu riêng. Chỉ thêm thư viện state khác sau đánh giá nhu cầu.
