# 11 · Chiến lược kiểm thử

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| TEST-001 | MUST | Mỗi tính năng có test theo tiêu chí nghiệm thu và rủi ro. |
| TEST-002 | MUST | Khi tái hiện được bug, bổ sung regression test chứng minh lỗi trước khi sửa và đạt sau sửa. |
| TEST-003 | MUST | Unit test cho business rule quan trọng và chuyển trạng thái. |
| TEST-004 | MUST | Integration test cho transaction. Dùng PostgreSQL nhiều kết nối để kiểm chứng tranh chấp. |
| TEST-005 | MUST | Kiểm tra API đúng dữ liệu, sai dữ liệu, phản hồi và hiệu ứng phụ. |
| TEST-006 | MUST | Kiểm thử từ chối khi thiếu quyền, sai đối tượng, hết phiên và cache nóng. |
| TEST-007 | MUST | Kiểm thử event trùng, đảo thứ tự, thiếu event, retry và quá hạn. |
| TEST-008 | MUST | Thử Worker timeout, crash trước và sau ACK, mất node, hết lease và phục hồi. |
| TEST-009 | MUST NOT | Dùng dữ liệu production chưa xử lý làm fixture. Ưu tiên dữ liệu tổng hợp và được phép. |
| TEST-010 | MUST NOT | Nới assertion hoặc thay kết quả mong đợi chỉ để che lỗi implementation. |
| TEST-011 | MUST NOT | Tắt, skip, lọc bỏ hoặc cô lập test để làm CI xanh. |
| TEST-012 | MUST | Giữ test độc lập, có thể tái lập, kiểm soát đồng hồ, dữ liệu và cleanup. |
| TEST-013 | MUST NOT | Báo test đạt khi chưa chạy hoặc không có bằng chứng. |
| TEST-014 | MUST | Bổ sung kiểm thử tích hợp thật cho các biên quan trọng. Mock chỉ chứng minh phần được mô phỏng. |

## Mục tiêu cho code mới

| Phạm vi | Dòng | Nhánh |
|---|---:|---:|
| Domain | 90% | 85% |
| Application | 85% | 80% |
| Backend còn lại | 80% | 75% |
| Logic frontend | 80% | 70% |
| Shared còn lại | 85% | 80% |

Ưu tiên nhóm cụ thể nhất khi đường dẫn giao nhau. Mục tiêu này là SHOULD trong giai đoạn đo baseline. Báo phạm vi đo và phần chưa đạt. Không loại file thủ công để nâng tỷ lệ. Test quyền, idempotency và lease luôn bắt buộc khi liên quan. Dùng tên test tiếng Anh nêu hành vi và điều kiện. Xem [kịch bản, bằng chứng và cổng phát hành](../07-implementation-roadmap-testing.md).
