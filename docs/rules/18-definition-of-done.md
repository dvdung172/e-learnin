# 18 · Definition of Done

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| DOD-001 | MUST | Kiểm tra đúng phạm vi, kiến trúc, coding convention, không có comment mới trong code, secret, code chết hay implementation trùng. |
| DOD-002 | MUST | Kiểm tra các nhánh chính, thay thế, ngoại lệ, validation, authorization và acceptance criteria áp dụng. |
| DOD-003 | MUST | Chạy kiểm tra kiểu, lint, unit, integration, regression và build theo phạm vi. Không bỏ qua lỗi hoặc tuyên bố đạt khi chưa chạy. |
| DOD-004 | MUST | Đồng bộ API, event, DB, cấu hình, hướng dẫn, ADR và runbook theo thay đổi. |
| DOD-005 | MUST | Review diff, staged diff và tệp mới, ghi rủi ro, phần chưa kiểm chứng và kết quả thật trước khi bàn giao. |
| DOD-006 | MUST | Chỉ đánh dấu hoàn thành khi các điều kiện bắt buộc áp dụng đã đạt. Đánh dấu bị chặn khi thiếu bằng chứng bắt buộc. |

## Checklist bàn giao

- [ ] Task và hành vi đã duyệt khớp với thay đổi.
- [ ] Đã kiểm tra biên module, chất lượng, quyền và dữ liệu nhạy cảm.
- [ ] Đã kiểm tra cả kết quả đúng, nhánh lỗi và hồi quy liên quan.
- [ ] Đã ghi lệnh, môi trường, kết quả, bằng chứng và giới hạn kiểm chứng.
- [ ] Đã cập nhật tài liệu và đối chiếu diff cùng tệp mới.
- [ ] Đã nêu dependency mới, ảnh hưởng DB, API, chi phí, rủi ro và cách phục hồi khi có.
- [ ] Đã nêu phần chưa đạt hoặc không áp dụng kèm lý do. Không vượt mốc duyệt.

Với tài liệu thuần túy, kiểm tra đường dẫn, nội dung chéo, mã rule và tính nhất quán thay cho chạy test ứng dụng không liên quan. Với tính năng, ghi kết quả vào bản theo dõi nghiệm thu. Hoàn thành Task khác với duyệt phát hành, xem [G1–G6](../07-implementation-roadmap-testing.md).
