# 07 — Quy ước code

> Mục đích: code đồng nhất giữa các thành viên và các phiên làm việc với AI, dễ đọc khi bảo vệ. Có thể chỉnh các lựa chọn mặc định bên dưới nếu nhóm thống nhất khác; ghi thay đổi vào cuối file.

## 1. Ngôn ngữ

| Phần | Ngôn ngữ |
|------|----------|
| Tên biến, hàm, struct, event, file, commit | Tiếng Anh |
| Comment giải thích logic | Tiếng Việt (để cả nhóm dễ đọc và giải thích khi bảo vệ) |
| NatSpec (`@notice`, `@param`) cho hàm `external`/`public` | Tiếng Anh ngắn gọn |
| Giao diện người dùng, thông báo lỗi hiển thị | Tiếng Việt |
| Tài liệu trong `docs/` và README | Tiếng Việt |

Comment trả lời câu hỏi **"vì sao"**, không chép lại điều code đã nói rõ.

## 2. Solidity

- Phiên bản compiler ghim cố định trong config; `pragma` khớp.
- Bố cục file: pragma → import → error → enum/struct → event → hằng số → state → modifier → constructor → hàm ghi → hàm view → hàm nội bộ.
- Vì nhóm 3 người cùng sửa một file contract, chia file thành các vùng `// ===== MODULE: <tên> (<A/B/C>) =====` và chỉ sửa vùng của mình; phần dùng chung xem `08_ROADMAP_TASKS.md` mục 3.3.
- Tên: contract/struct/enum/event `PascalCase`; hàm/biến `camelCase`; hằng số `UPPER_SNAKE_CASE`; tham số trùng tên state thêm hậu tố `_` hoặc đổi tên rõ nghĩa.
- Dùng **custom error** (xem spec), không `require` kèm chuỗi dài.
- Hàm `external` ưu tiên hơn `public` khi không gọi nội bộ; tham số `calldata` cho mảng/chuỗi chỉ đọc.
- Kiểm tra quyền và tiền điều kiện ở **đầu hàm** (checks → effects → interactions).
- Một modifier/hàm nội bộ cho kiểm tra lặp lại (ví dụ `onlyExistingBatch`, `notRecalled`) thay vì chép logic.
- Không tối ưu gas sớm làm code khó đọc; chỉ tối ưu chỗ có số liệu (xem bảng gas).
- Không để code chết, `console.log` của Hardhat hoặc TODO chưa xử lý trong bản nộp.
- Chạy `solhint` và format trước khi báo hoàn thành.

## 3. TypeScript (scripts, test, frontend)

- Bật `strict`. Không dùng `any` khi chưa có lý do ghi chú.
- Tên: biến/hàm `camelCase`; component/type `PascalCase`; file component `PascalCase.tsx`; file tiện ích `camelCase.ts`.
- Giá trị tiền/số lớn: dùng `bigint`; không ép sang `number` khi có thể vượt 2^53.
- Không hard-code địa chỉ contract, chain ID, URL RPC: đọc từ `deployment.json` hoặc biến môi trường.
- Component React: hàm thuần + hook; tách logic gọi chain vào `hooks/` và `lib/`, component chỉ hiển thị.
- Mọi lời gọi chain bọc xử lý lỗi và trạng thái loading (xem `04_FRONTEND_SPEC.md` mục 7).
- Format bằng prettier, lint bằng eslint trước khi báo hoàn thành.

## 4. Git

- Nhánh: `main` (ổn định, luôn chạy được), `feat/<mô-tả-ngắn>`, `fix/<mô-tả-ngắn>`, `docs/<...>`. Mỗi thành viên làm trên nhánh riêng và merge qua pull request.
- Commit theo Conventional Commits, tiếng Anh:
  - `feat(contract): add shipBatch and receiveBatch`
  - `test(contract): cover recall edge cases`
  - `fix(frontend): map NotBatchProducer error`
  - `docs: update roadmap progress`
- Commit nhỏ, một ý một commit. Không commit file build (`artifacts/`, `cache/`, `node_modules/`, `coverage/`).
- Trước mỗi commit: `git status` và `git diff` để chắc không lẫn secret/file `private/`.
- Không viết lại lịch sử (force push) trên `main`.

## 5. Tài liệu

- Hành vi contract thay đổi → cập nhật `03_SMART_CONTRACT_SPEC.md` trong **cùng** commit/PR.
- Thêm trang/luồng UI → cập nhật `04_FRONTEND_SPEC.md`.
- `README.md` phải có: giới thiệu, yêu cầu môi trường, các bước cài đặt và chạy (node local → deploy → seed → frontend), tài khoản demo, cách chạy test.

## 6. Cách AI viết thay đổi

- Ưu tiên sửa file có sẵn hơn tạo file mới trùng chức năng.
- Không refactor ngoài phạm vi tác vụ trong cùng một thay đổi.
- Giữ nguyên định dạng/phong cách của code xung quanh.
- Khi nghi ngờ về API của thư viện: mở tài liệu chính thức hoặc mã nguồn thư viện đã cài, không đoán.

## 7. Nhật ký thay đổi quy ước

| Ngày | Thay đổi | Lý do |
|------|----------|-------|
| | | |
