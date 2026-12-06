# 05 — Checklist bảo mật

AI chạy checklist này **trước khi báo hoàn thành** mọi tác vụ đụng tới contract, script triển khai hoặc xử lý khóa/mã bí mật. Ghi kết quả (đạt/không đạt/không áp dụng) trong phần báo cáo tác vụ.

## 1. Kiểm soát truy cập

- [ ] Mọi hàm ghi trạng thái đều kiểm tra quyền (role hoặc quan hệ `producer`/`custodian`/`pendingCustodian`).
- [ ] Không có hàm ghi nào `external` mà không có kiểm tra quyền, trừ hàm cố ý công khai (hiện không có).
- [ ] `DEFAULT_ADMIN_ROLE` chỉ cấp cho địa chỉ được chỉ định khi deploy; không cấp tự động cho người gọi tùy ý.
- [ ] Không dùng `tx.origin` để xác thực.
- [ ] `shipBatch` chỉ cho gửi tới địa chỉ có role phù hợp; `receiveBatch` chỉ cho `pendingCustodian`.
- [ ] Thu hồi vai trò của một địa chỉ không làm kẹt lô đang giữ: ghi chú xử lý (ví dụ admin có thể recall) hoặc chấp nhận và nêu trong báo cáo.

## 2. Tính đúng đắn của trạng thái

- [ ] Các bất biến ở `03_SMART_CONTRACT_SPEC.md` mục 8 đều có test.
- [ ] Không có đường đi nào hạ `stage` hoặc đổi `custodian` ngoài ship → receive.
- [ ] Lô `recalled` bị chặn ở mọi hàm chuyển trạng thái.
- [ ] Không thể đăng ký chai vượt `totalBottles`; không đăng ký khi chưa `Bottled`.

## 3. Kiểm tra đầu vào

- [ ] Giới hạn độ dài `string` (`MAX_STRING_BYTES`) và kích thước mảng (`MAX_BOTTLES_PER_CALL`).
- [ ] Từ chối địa chỉ `address(0)`, hash `bytes32(0)`, chuỗi rỗng ở trường bắt buộc.
- [ ] Phạm vi hợp lệ: `vintage`, `abvDeciPercent`, `humidityPercent`, `expiresAt`.
- [ ] Không có vòng lặp theo dữ liệu người dùng mà không có giới hạn trên.

## 4. Tính toán & chuẩn Solidity

- [ ] Dùng Solidity ≥ 0.8 (kiểm tra overflow mặc định). Nếu dùng `unchecked`, có lý do ghi trong comment.
- [ ] Ghim phiên bản compiler trong config; không dùng `^` lỏng cho bản phát hành.
- [ ] Dùng thư viện OpenZeppelin cho phân quyền, không tự viết lại.
- [ ] Không có `selfdestruct`, `delegatecall` tới địa chỉ do người dùng cung cấp.
- [ ] Hàm không nhận hoặc gửi ETH thì không có `payable`, `receive`, `fallback`. (Nếu sau này thêm thanh toán: áp dụng checks-effects-interactions và `ReentrancyGuard`.)

## 5. Quyền riêng tư & dữ liệu

- [ ] Không có dữ liệu cá nhân (tên, SĐT, email, địa chỉ nhà) trên chain hay trong event.
- [ ] Chỉ lưu **hash** mã bí mật; mã rõ không xuất hiện trong storage, event, tham số hàm ghi, log, hay repo.
- [ ] `verifyBottle` là `view`; frontend không ghi mã người dùng nhập vào `localStorage`, analytics hay log.
- [ ] Mã bí mật sinh bằng CSPRNG, ≥ 128 bit; file chứa mã nằm trong `private/` và được `.gitignore`.

## 6. Khóa & cấu hình

- [ ] Không có private key, mnemonic, API key trong mã nguồn, lịch sử git, `README`, ảnh chụp.
- [ ] `.env` nằm trong `.gitignore`; chỉ commit `.env.example` với giá trị trống.
- [ ] Triển khai testnet dùng ví riêng chỉ chứa ETH testnet.
- [ ] Không dùng tài khoản Hardhat mặc định trên mạng công khai (khóa của chúng được cả thế giới biết).

## 7. Event & kiểm toán

- [ ] Mỗi thay đổi trạng thái phát đúng event theo spec, có `indexed` cho `batchId`/`bottleId`/địa chỉ chính.
- [ ] Event chứa đủ thông tin để dựng lại lịch sử mà không cần đọc storage cũ.

## 8. Rủi ro hệ thống cần nêu trong báo cáo (không phải lỗi code)

- **Dữ liệu vào sai (oracle problem):** chain không biết thông tin nhập là thật. Giảm thiểu bằng phân quyền và cơ quan kiểm định độc lập.
- **Sao chép QR + mã:** kẻ gian lấy cả QR lẫn mã từ chai thật đã mở rồi dán lên chai giả. `view` không phát hiện được. Hướng khắc phục: `claimBottle` có giao dịch và bộ đếm; giới hạn còn lại: lộ mã trong mempool.
- **Tập trung quyền:** admin/producer có quyền lớn. Mở rộng: multisig cho admin.
- **Mất khóa của một bên:** cần quy trình thu hồi/cấp lại vai trò.

## 9. Công cụ rà soát (nếu cài được)

- `solhint` (lint Solidity) — chạy bắt buộc.
- `npx hardhat coverage` — xem độ phủ.
- Slither hoặc công cụ phân tích tĩnh tương đương — tùy chọn; nếu chạy, ghi lại cảnh báo và cách xử lý. Không "sửa cho xong" bằng cách tắt cảnh báo khi chưa hiểu.

## 10. Quy tắc khi sửa lỗi bảo mật

- Viết **test tái hiện lỗi trước**, rồi mới sửa; test phải đỏ trước và xanh sau.
- Không sửa bằng cách làm yếu kiểm tra quyền hoặc ràng buộc đầu vào.
- Ghi nguyên nhân và cách khắc phục vào nhật ký trong `08_ROADMAP_TASKS.md`.
