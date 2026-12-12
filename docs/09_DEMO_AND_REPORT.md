# 09 — Demo, báo cáo & bảo vệ

> Làm **sau cùng**, khi project đã chạy được. Hình thức nộp, hạn nộp và lịch bảo vệ hiện chưa được xét.

## 1. Kịch bản demo (7–10 phút)

**Chuẩn bị trước (không làm trước mặt hội đồng):**
- Khởi động node local, deploy, seed dữ liệu. Nếu chain vừa khởi động lại, xóa dữ liệu nonce của tài khoản trong MetaMask để tránh lỗi giao dịch. Mở sẵn MetaMask với 6 tài khoản demo đã đặt tên (Admin, Producer, Certifier, Distributor, Retailer, Consumer).
- Mở sẵn bảng ID chai → mã bí mật (từ `private/`) để dùng nhanh.
- Chuẩn bị video quay sẵn toàn bộ luồng làm phương án dự phòng.

**Diễn biến:**

| Bước | Hành động | Điều cần nhấn mạnh |
|------|-----------|--------------------|
| 1 | Giới thiệu bài toán (rượu giả, mất tin cậy dữ liệu tập trung) — 30 giây | Vì sao cần blockchain |
| 2 | Admin cấp vai trò cho các ví | Phân quyền, mỗi bên chỉ làm việc của mình |
| 3 | Producer tạo lô, chuyển giai đoạn đến Bottled, đăng ký chai, in QR | Hash metadata và hash mã bí mật |
| 4 | Certifier cấp chứng nhận | Bên thứ ba độc lập |
| 5 | Producer gửi → Distributor nhận (hai bước) → ghi nhiệt độ → gửi → Retailer nhận | Giao nhận hai bước tránh gửi nhầm |
| 6 | Retailer đánh dấu bán một chai | Trạng thái chai |
| 7 | **Người mua** quét QR bằng chức năng quét ở trang chủ (webcam máy demo; quét bằng điện thoại cần cấu hình LAN, xem `02` mục 8.4) → trang tra cứu, nhập mã bí mật → "Chính hãng"; xem timeline | Không cần ví, tự kiểm chứng |
| 8 | **Ca xấu 1:** nhập sai mã → "Nghi giả" | Chống giả |
| 9 | **Ca xấu 2:** ví không có quyền gọi hàm của Producer → thông báo lỗi | Quyền thực thi trong contract |
| 10 | **Ca xấu 3:** recall lô → trang tra cứu chuyển đỏ, mọi thao tác tiếp theo bị chặn | Thu hồi sản phẩm |
| 11 | Sửa file metadata → cảnh báo hash không khớp | Toàn vẹn dữ liệu off-chain |
| 12 | Tóm tắt: test, coverage, gas, giới hạn đã biết | Trung thực về hạn chế |

**Mẹo:** mỗi bước nói rõ "ai đang thao tác – vai trò gì – contract kiểm tra điều gì". Khi giao dịch chạy, chỉ vào event/timeline để cho thấy dữ liệu thật sự lên chain.

## 2. Dàn ý báo cáo

> Giảng viên chưa đưa mẫu báo cáo nên nhóm tự quyết dàn ý này; nếu sau này có mẫu thì theo mẫu (xem `00_COURSE_REQUIREMENTS.md`).

1. **Mở đầu**: lý do chọn đề tài, mục tiêu, phạm vi, bố cục báo cáo.
2. **Cơ sở lý thuyết** (bám các chương của môn, xem `00_COURSE_REQUIREMENTS.md` mục 4): blockchain, tính bất biến, hệ thống tập trung và phi tập trung, ứng dụng chuỗi cung ứng (chương 1); băm, chữ ký số ECDSA, Merkle tree, block và giao dịch, PoW và PoS (chương 2); mô hình tài khoản và hợp đồng, smart contract, EVM và gas (chương 4); kiến trúc DApp và công cụ Hardhat (chương 5); lưu ý Ethereum dùng keccak256 chứ không phải SHA-256; thư viện OpenZeppelin (AccessControl); các hệ thống tương tự (tìm tài liệu thật, trích dẫn đúng nguồn).
3. **Phân tích yêu cầu**: tác nhân, use case, yêu cầu chức năng FR-01 → FR-13, phi chức năng.
4. **Thiết kế hệ thống**: kiến trúc tổng thể; phân chia on-chain/off-chain; mô hình dữ liệu; máy trạng thái; thiết kế phân quyền; thiết kế cơ chế chống giả bằng hash mã bí mật; thiết kế event và dựng timeline.
5. **Cài đặt**: công nghệ và phiên bản; cấu trúc thư mục; trích đoạn code chính (hàm giao nhận, `verifyBottle`); frontend; script triển khai và seed.
6. **Kiểm thử & đánh giá**: chiến lược test; kết quả (số test, coverage); bảng gas; kiểm thử thủ công frontend; phân tích bảo mật theo `05_SECURITY_CHECKLIST.md`.
7. **Kết quả demo**: ảnh chụp màn hình các luồng chính, kịch bản ca xấu.
8. **Hạn chế & hướng phát triển** (xem mục 4 bên dưới).
9. **Kết luận**.
10. **Tài liệu tham khảo; phụ lục** (đặc tả contract, hướng dẫn cài đặt).

### Sơ đồ cần có (AI có thể sinh bằng Mermaid, rồi xuất ảnh)

- Use case theo vai trò.
- Kiến trúc tổng thể (đã có trong `02`).
- Sơ đồ trình tự luồng chính (đã có trong `02`).
- State machine của lô (đã có trong `03`).
- Sơ đồ dữ liệu (struct `Batch`, `Certification`, `Bottle` và quan hệ).
- Sơ đồ luồng xác thực chai.

## 3. Câu hỏi hội đồng thường gặp & hướng trả lời

| Câu hỏi | Ý chính để trả lời |
|---------|--------------------|
| Tại sao dùng blockchain mà không dùng cơ sở dữ liệu thường? | Nhiều bên không tin nhau hoàn toàn; không bên nào sửa/xóa âm thầm được lịch sử; người tiêu dùng tự kiểm chứng. Thừa nhận: nếu chỉ một bên kiểm soát thì database đủ dùng |
| Nếu người nhập dữ liệu nhập sai/gian lận thì sao? (oracle problem) | Chain chỉ đảm bảo dữ liệu đã ghi không bị sửa. Giảm thiểu bằng phân quyền, cơ quan kiểm định độc lập, hash tài liệu, mở rộng ký số/IoT |
| Làm sao chống giả? | Mã bí mật ngẫu nhiên trên chai, chỉ lưu hash; kết hợp trạng thái bán, chứng nhận, recall. Nêu rõ giới hạn sao chép mã (mục 4) |
| Vì sao không lưu mọi thứ lên chain? | Gas đắt, dữ liệu công khai; on-chain chỉ giữ trạng thái và hash, lịch sử qua event |
| Vì sao giao nhận hai bước? | Tránh gửi nhầm địa chỉ; bên nhận xác nhận trách nhiệm |
| Chi phí gas ra sao? | Dẫn bảng gas đo được; `recordCondition` chỉ phát event nên rẻ hơn ghi storage |
| Quyền riêng tư? | Không lưu dữ liệu cá nhân; mọi dữ liệu trên chain là công khai nên chỉ ghi thông tin cần minh bạch |
| Nếu mất khóa của một bên? | Admin thu hồi và cấp lại role; lô đang giữ cần quy trình xử lý (admin recall). Mở rộng: multisig |
| Mở rộng được không? | ERC-721 cho từng chai, IoT, IPFS, Layer 2, multisig admin |
| Vì sao chọn Ethereum/Solidity? | Hệ sinh thái công cụ, OpenZeppelin audited; phù hợp phạm vi môn học; giảng viên không ràng buộc công cụ nên nhóm tự chọn |

## 4. Hạn chế đã biết (trình bày trung thực)

1. **Sao chép QR + mã bí mật.** Mã chỉ được kiểm tra bằng hàm `view`, nên hợp đồng không biết một mã đã bị dùng bao nhiêu lần. Kẻ gian có thể chép cả QR và mã từ chai thật đã mở. Hướng khắc phục: `claimBottle` có giao dịch và bộ đếm, nhưng phải xử lý rủi ro lộ mã trong mempool (commit–reveal).
2. **Độ tin cậy dữ liệu đầu vào** phụ thuộc vào các bên được cấp quyền.
3. **Tập trung quyền ở admin** (nên dùng multisig khi triển khai thật).
4. **Dữ liệu off-chain** (JSON/ảnh) có thể bị mất nếu máy chủ lưu trữ ngừng; hash chỉ giúp *phát hiện* thay đổi, không *khôi phục*. Mở rộng: IPFS.
5. **Chưa tích hợp IoT thật**: số liệu bảo quản do custodian nhập tay.
6. **Chưa kiểm toán độc lập**: chỉ tự rà soát và công cụ phân tích tĩnh (nếu có chạy).
7. **Mạng local/testnet**: chưa đánh giá chi phí và hiệu năng trên mạng chính.

## 5. Mẫu mô tả kết quả kiểm thử (điền số thật)

Đo bằng lệnh `npx hardhat test --gas-stats --coverage` (với `solc 0.8.28`, `optimizer.enabled = true`, `runs = 200`):

| Chỉ tiêu | Kết quả |
|----------|---------|
| Số test contract | `37 passing` (Mocha) |
| Coverage dòng / câu lệnh | `100.00%` Line / `100.00%` Statement (0 dòng chưa phủ; Hardhat 3 `--coverage` xuất Line % và Statement %) |
| Kích thước bytecode & Deploy | `22,768` bytes • Deploy: `5,013,446` gas |
| Gas `registerBatch` | Min `272,539` • Avg `289,126` • Median `289,639` • Max `380,938` |
| Gas `registerBottles` (100 chai) | Max `4,948,866` (Min `113,920` • Avg `621,386` • Median `211,588`) |
| Gas `shipBatch` + `receiveBatch` | `shipBatch` Avg `47,857` (`46,269`–`52,023`) + `receiveBatch` Avg `44,870` (`44,557`–`47,227`) ≈ `92,727` gas |
| Gas `recordCondition` / `cancelShipment` | `recordCondition` Avg `40,893` (`39,965`–`45,624`) • `cancelShipment` `37,968` |
| Gas `markBottleSold` | `61,028` gas |

> Chỉ ghi số đo được từ lần chạy thật. Không ước lượng hay bịa số.
