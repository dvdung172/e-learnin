# 03 · An toàn kiểu TypeScript

[Chỉ mục và mức áp dụng](README.md) · [Kiểm soát](enforcement.md)

| ID | Mức | Hành động |
|---|---|---|
| TS-001 | MUST NOT | Dùng explicit any hoặc để suy luận implicit any trong source ứng dụng, package và test. |
| TS-002 | MUST | Dùng unknown cho dữ liệu chưa xác minh, thu hẹp kiểu trước khi sử dụng. |
| TS-003 | MUST NOT | Dùng @ts-ignore hoặc @ts-nocheck. |
| TS-004 | MUST NOT | Dùng @ts-expect-error, kể cả trong test. Dùng kiểm tra kiểu không cần comment hoặc fixture biên dịch riêng với chẩn đoán dự kiến. |
| TS-005 | SHOULD | Tránh type assertion và non-null assertion. Dùng guard, schema hoặc kiểm tra null. |
| TS-006 | MUST | Khai báo return type rõ ràng cho public function. |
| TS-007 | MUST | Xác thực dữ liệu tại mỗi biên tin cậy bằng schema runtime, gồm HTTP, message, env, storage và báo cáo Job. |
| TS-008 | SHOULD | Biểu diễn trạng thái loại trừ nhau bằng discriminated union và xử lý đủ các nhánh. |
| TS-009 | MUST NOT | Để promise không có chủ xử lý lỗi. Await, return hoặc chuyển cho cơ chế giám sát có xử lý lỗi. |
| TS-010 | MUST | Dùng import type cho phụ thuộc chỉ là kiểu. Giữ runtime import khi framework cần token thực. |
| TS-011 | MUST NOT | Khai báo lại hợp đồng đã có trong contracts. Suy type từ schema khi phù hợp. |
| TS-012 | SHOULD | Ưu tiên kiểu bất biến cho domain model. |

## Cấu hình nền bắt buộc khi khởi tạo

Bật strict, noImplicitAny, strictNullChecks, noUncheckedIndexedAccess, exactOptionalPropertyTypes, noImplicitReturns, noImplicitOverride, noFallthroughCasesInSwitch, useUnknownInCatchVariables, noPropertyAccessFromIndexSignature, forceConsistentCasingInFileNames và verbatimModuleSyntax.

Tách thiết lập module, lib, decorator và runtime theo NestJS, Vite và Workers. Kiểm tra cấu hình hiệu lực cho từng workspace. Không tắt strict để giải quyết lỗi tương thích.
