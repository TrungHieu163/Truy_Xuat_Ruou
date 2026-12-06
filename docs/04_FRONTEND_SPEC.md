# 04 — Đặc tả Frontend

Frontend là dApp React + Vite + TypeScript + React Router + Tailwind CSS + ethers v6. Ngôn ngữ giao diện: **tiếng Việt**.

## 1. Kết nối contract

- Địa chỉ contract, ABI, `chainId` và `deploymentBlock` lấy từ `frontend/public/deployment.json`, **tải lúc chạy** bằng `fetch('/deployment.json')` (không `import` lúc build) để deploy lại contract (địa chỉ đổi) không cần build lại frontend. File này do `scripts/deploy.ts` **sinh tự động**; không sửa tay, không hard-code địa chỉ trong component. Chưa có file hoặc tải lỗi → hiện thông báo "Chưa triển khai contract" thay vì màn hình trắng.
- **Đọc công khai** (trang tra cứu): `JsonRpcProvider(VITE_RPC_URL)`. Không yêu cầu ví.
- **Ghi** (dashboard): `BrowserProvider(window.ethereum)` → `getSigner()`.
- Timeline: `contract.queryFilter(filter, deploymentBlock, "latest")`, sắp xếp theo `blockNumber`, `logIndex`. Với timestamp, dùng trường `at` trong event hoặc `provider.getBlock(blockNumber)`.
- Kiểm tra mạng: nếu `chainId` ví khác `VITE_CHAIN_ID`, hiện banner và nút "Chuyển mạng" (`wallet_switchEthereumChain`).

## 2. Trang & tuyến

| Route | Trang | Cần ví | Mô tả |
|-------|-------|--------|-------|
| `/` | Trang chủ | Không | Giới thiệu ngắn; ô nhập ID chai; nút quét QR bằng camera |
| `/verify/:bottleId` | Tra cứu chai | Không | Kết quả xác thực + thông tin + timeline |
| `/batch/:batchId` | Chi tiết lô | Không | Thông tin lô, chứng nhận, timeline, danh sách sự kiện bảo quản |
| `/dashboard` | Bảng điều khiển | Có | Hiển thị chức năng theo vai trò của ví |

## 3. Trang tra cứu chai `/verify/:bottleId` (quan trọng nhất)

Hiển thị theo thứ tự:

1. **Banner kết quả** (màu + biểu tượng + chữ, không chỉ dựa vào màu):
   - Xanh "Chính hãng" khi `verifyBottle` = `Authentic`.
   - Đỏ "Nghi giả — mã không khớp" khi `CodeMismatch`.
   - Đỏ "Lô đã bị thu hồi" khi `BatchRecalled` (kèm lý do từ event).
   - Xám "Không tìm thấy chai" khi `NotFound`.
   - Khi chưa nhập mã: banner trung tính "Nhập mã bí mật dưới tem để xác thực".
2. **Ô nhập mã bí mật** + nút "Xác thực". Dùng lời gọi `view`, không tạo giao dịch.
3. **Cảnh báo bổ sung** (độc lập với kết quả mã):
   - Chai `Active` (chưa được đại lý ghi nhận bán) → "Chai chưa được ghi nhận bán qua đại lý chính thức, hãy cẩn trọng".
   - Có chứng nhận hết hạn hoặc bị thu hồi → liệt kê.
   - Hash metadata không khớp → "Dữ liệu mô tả đã bị thay đổi".
   - Có sự kiện nhiệt độ ngoài khoảng 5–25 °C → "Từng ghi nhận bảo quản ngoài ngưỡng khuyến nghị" (ngưỡng đặt ở hằng số cấu hình).
4. **Thông tin rượu**: tên, niên vụ, giống nho, vùng, ABV, dung tích, ảnh (từ metadata).
5. **Chứng nhận**: tên, cơ quan cấp (địa chỉ rút gọn), ngày cấp/hết hạn, trạng thái.
6. **Timeline** vòng đời: sự kiện, thời gian, địa chỉ rút gọn kèm vai trò, vị trí, ghi chú; có liên kết sao chép địa chỉ đầy đủ.

## 4. Dashboard theo vai trò

Đọc quyền bằng `hasRole(role, address)` cho 5 vai trò. Một ví có thể có nhiều vai trò; hiển thị các tab tương ứng. Ví không có vai trò nào: hiện thông báo "Ví này chưa được cấp quyền".

| Vai trò | Chức năng trong dashboard |
|---------|---------------------------|
| Admin | Form cấp/thu hồi vai trò (nhập địa chỉ + chọn vai trò); recall lô |
| Producer | Tạo lô (form + tải/nhập metadata, tính hash); danh sách lô của mình; nút "Chuyển giai đoạn tiếp theo"; đăng ký chai (nhập danh sách hash hoặc dán từ script); gửi hàng; hủy gửi; sinh và in QR cho chai; recall |
| Certifier | Chọn lô → cấp chứng nhận (tên, hash tài liệu, hạn); thu hồi chứng nhận |
| Distributor | Lô chờ nhận (`pendingCustodian == ví`) → "Xác nhận nhận hàng"; ghi điều kiện bảo quản; gửi tiếp |
| Retailer | Như Distributor + đánh dấu chai đã bán (nhập ID chai hoặc quét QR) |

Quy tắc UI: nút chỉ bật khi tiền điều kiện thỏa (ví dụ không cho "Chuyển giai đoạn" khi lô đã `Bottled`), nhưng **không dựa vào UI để bảo mật** — contract mới là nơi thực thi.

## 5. Thành phần dùng chung

| Component | Việc |
|-----------|------|
| `WalletConnect` | Kết nối MetaMask, hiện địa chỉ rút gọn, mạng, nút ngắt |
| `RoleBadge` | Nhãn vai trò |
| `StageStepper` | Thanh tiến độ Harvested → Bottled |
| `Timeline` | Danh sách sự kiện theo thời gian |
| `QRCard` | Sinh QR cho `ID chai` và nút tải/in |
| `TxButton` | Nút gửi giao dịch có trạng thái: đang ký → đang xác nhận → thành công/thất bại, hiện hash giao dịch |
| `AddressText` | Địa chỉ rút gọn + sao chép |
| `Toast` | Thông báo kết quả |

## 6. QR & mã bí mật

- **Nội dung QR** = URL tra cứu công khai: `<origin>/verify/<bottleId>`. QR **không chứa mã bí mật**.
- **Mã bí mật** in riêng dưới lớp tem/che (cào), do `scripts/generate-bottle-codes.ts` sinh. Người mua mở tem mới thấy mã.
- Nhãn in thử: `QRCard` hiển thị QR + ID chai (không hiển thị mã bí mật trong frontend).
- Quét QR trên trang chủ: dùng thư viện quét bằng camera; yêu cầu quyền camera; có phương án nhập ID tay khi từ chối. Camera chỉ chạy ở `localhost` hoặc HTTPS (xem `02` mục 8.4).

## 7. Xử lý lỗi & trạng thái

- Mỗi thao tác bất đồng bộ có 3 trạng thái: loading, thành công, lỗi. Không để màn hình trắng.
- Bắt lỗi revert: đọc `error.data`/`revert` → giải mã bằng ABI → ánh xạ qua `lib/errors.ts` sang tiếng Việt (ví dụ `NotBatchProducer` → "Bạn không phải nhà sản xuất của lô này"). Lỗi không nhận ra → "Giao dịch thất bại" + chi tiết kỹ thuật thu gọn.
- Người dùng từ chối ký trong ví (`ACTION_REJECTED`) → thông báo nhẹ, không coi là lỗi hệ thống.
- Không tìm thấy MetaMask → hướng dẫn cài đặt, vẫn cho dùng trang tra cứu.

## 8. Giao diện & trải nghiệm

- Responsive (ưu tiên điện thoại cho trang tra cứu vì người dùng quét QR bằng điện thoại).
- Phong cách: tối giản, tông màu gợi rượu vang (đỏ burgundy, kem); đủ độ tương phản; không dùng màu làm tín hiệu duy nhất. Dùng Tailwind CSS, không dùng thư viện component.
- Định dạng: ngày giờ theo `vi-VN`; nhiệt độ hiển thị °C (chia 10 từ `deciC`).
- Không hiển thị khóa, mã bí mật hay dữ liệu nhạy cảm trong log console.

## 9. Kiểm thử frontend

Xem `06_TESTING_GUIDE.md` mục 5 (checklist thủ công). Component thuần (định dạng, ánh xạ lỗi) nên có unit test nhỏ.
