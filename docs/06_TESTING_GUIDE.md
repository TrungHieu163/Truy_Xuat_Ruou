# 06 — Hướng dẫn kiểm thử

## 1. Nguyên tắc

- Mỗi hàm ghi trong contract có tối thiểu: **1 ca thành công + 1 ca từ chối cho mỗi tiền điều kiện**.
- Test kiểm tra cả **event** (đúng tên, đúng tham số) và **trạng thái** sau giao dịch.
- Dùng fixture dựng sẵn (deploy + cấp 4 vai trò) để test chạy nhanh và độc lập.
- Ca từ chối kiểm tra đúng **custom error** (không chỉ "revert chung chung").
- Không xóa/vô hiệu hóa test để làm "xanh". Test đỏ → sửa code hoặc hỏi lại spec.
- Ghi ID yêu cầu (FR-xx) trong tên/mô tả test để truy vết.

Cú pháp test/hỗ trợ (fixture, matcher cho custom error, thao tác thời gian) phụ thuộc phiên bản Hardhat đã cài: **đọc tài liệu chính thức của phiên bản đó**, không giả định.

## 2. Fixture đề xuất

`deployFixture()`:

1. Lấy các signer: `admin`, `producer`, `certifier`, `distributor`, `retailer`, `consumer`, `stranger`.
2. Deploy `WineTraceability(admin)`.
3. Admin cấp role cho 4 vai trò tương ứng.
4. Trả về contract + signer.

Fixture mở rộng (dùng nhiều lần):

- `batchBottledFixture()`: có 1 lô đã tới `Bottled`, đã đăng ký N chai (với bộ mã bí mật biết trước trong test).
- `batchAtRetailerFixture()`: lô đã ship → distributor nhận → ship → retailer nhận.

## 3. Ca kiểm thử theo yêu cầu

### FR-01 Phân quyền
- Admin cấp/thu hồi từng role thành công.
- Địa chỉ không phải admin cấp role → bị từ chối.
- Sau khi thu hồi role, người đó không gọi được hàm tương ứng.

### FR-02 `registerBatch`
- Producer tạo lô: `batchId = 1`, đúng giá trị, `stage = Harvested`, `custodian = producer`, phát `BatchRegistered`.
- Người không có role → từ chối.
- Từ chối: chuỗi rỗng, chuỗi quá dài, vintage ngoài 1900–2100, abv = 0 hoặc quá lớn, volume = 0, totalBottles = 0, `metadataHash = 0`.
- ID tăng dần khi tạo nhiều lô.

### FR-03 `advanceStage`
- Đi đủ Harvested → Fermenting → Aging → Bottled, mỗi bước phát `StageAdvanced`.
- Gọi lần nữa khi đã `Bottled` → `InvalidStage`.
- Producer khác (không phải chủ lô) → `NotBatchProducer`.
- Lô recalled → từ chối. Lô đang vận chuyển → từ chối.

### FR-04 `registerBottles`
- Chỉ khi `Bottled`; tạo ID liên tiếp; `BottlesRegistered` có `firstBottleId`, `count` đúng.
- Đăng ký nhiều lần cộng dồn đúng; vượt `totalBottles` → `BottleCapExceeded`.
- Mảng rỗng hoặc dài hơn `MAX_BOTTLES_PER_CALL` → `TooManyBottles`/`InvalidInput`.
- Hash = 0 → từ chối. Chưa `Bottled` → `InvalidStage`.
- Đo gas cho 100 chai (ghi vào báo cáo).

### FR-05 Chứng nhận
- Certifier cấp thành công; `getCertifications` đúng; `isCertificationValid = true`.
- `expiresAt` trong quá khứ → từ chối; sau khi tăng thời gian qua hạn → `isCertificationValid = false`.
- Thu hồi bởi certifier đã cấp và bởi admin thành công; bởi người khác → `NotAuthorizedToRevoke`; thu hồi lần 2 → `CertificationAlreadyRevoked`.
- Lô recalled không cho cấp mới nhưng vẫn cho thu hồi chứng nhận.

### FR-06 Giao nhận hai bước
- Producer ship cho distributor → `pendingCustodian` đúng, `ShipmentStarted`; `custodian` chưa đổi.
- Distributor `receiveBatch` → `custodian` đổi, `pendingCustodian` xóa, `ShipmentReceived`.
- Từ chối: ship khi chưa `Bottled`; ship tới người không có role; ship cho chính mình; ship khi đang vận chuyển; người lạ gọi `receiveBatch`; `receiveBatch` khi không có lô chờ.
- `cancelShipment` bởi custodian thành công; bởi người khác → từ chối.
- Chuỗi producer → distributor → retailer chạy trọn vẹn.

### FR-07 `recordCondition`
- Custodian ghi thành công, chỉ phát event (không đổi storage; có thể so sánh gas hoặc đọc lại batch).
- Nhiệt độ âm hợp lệ; độ ẩm > 100 → từ chối; người không phải custodian → `NotBatchCustodian`.

### FR-08 `markBottleSold`
- Retailer đang giữ lô đánh dấu bán thành công; `BottleSold`; `soldAt`, `soldBy` đúng.
- Bán lần 2 → `BottleNotActive`.
- Retailer không giữ lô đó, distributor, người lạ → từ chối.
- Lô recalled hoặc đang vận chuyển → từ chối.

### FR-09 `recallBatch`
- Producer của lô và admin recall được; producer khác → từ chối; lý do rỗng → từ chối; recall lần 2 → từ chối.
- Sau recall: `advanceStage`, `registerBottles`, `shipBatch`, `receiveBatch`, `markBottleSold`, `issueCertification` đều bị chặn.

### FR-10, FR-11 Truy vấn & xác thực
- `getBatch`, `getBottle` với ID không tồn tại → revert đúng lỗi.
- `getBottleReport` trả đúng cặp chai/lô.
- `verifyBottle`: mã đúng → `Authentic`; mã sai → `CodeMismatch`; ID lạ → `NotFound`; lô recalled → `BatchRecalled` (ưu tiên hơn kiểm tra mã).

## 4. Bất biến & đường biên

- Kiểm tra từng bất biến ở `03_SMART_CONTRACT_SPEC.md` mục 8 bằng ít nhất một test cố tình vi phạm.
- Test biên: `totalBottles` đúng bằng số đã đăng ký; chuỗi dài đúng `MAX_STRING_BYTES` (hợp lệ) và +1 byte (từ chối); `vintage` = 1900 và 2100.
- Kịch bản end-to-end (một test dài): admin cấp role → tạo lô → qua các giai đoạn → đăng ký chai → chứng nhận → ship/receive hai chặng → ghi điều kiện → bán → xác thực. Kiểm tra toàn bộ chuỗi event theo thứ tự.

## 5. Checklist kiểm thử thủ công cho frontend

Chạy trên mạng local với tài khoản demo trong `02_ARCHITECTURE_AND_STACK.md`.

**Kết nối & mạng**
- [ ] Không có MetaMask: trang tra cứu vẫn dùng được, dashboard hướng dẫn cài.
- [ ] Sai mạng: hiện banner và nút chuyển mạng hoạt động.
- [ ] Đổi tài khoản trong MetaMask: giao diện cập nhật vai trò ngay, không cần tải lại.
- [ ] Sau khi chain khởi động lại: xóa dữ liệu nonce trong MetaMask rồi gửi giao dịch thành công.
- [ ] Dựng từ máy sạch theo README (`npm ci` → node → deploy → seed → frontend) trên máy của một thành viên khác cho cùng kết quả.

**Từng vai trò**
- [ ] Ví không role: thấy thông báo chưa được cấp quyền.
- [ ] Admin cấp role thành công; địa chỉ sai định dạng bị chặn ở form.
- [ ] Producer: tạo lô → chuyển giai đoạn đến Bottled → đăng ký chai → in QR.
- [ ] Certifier: cấp chứng nhận; thu hồi chứng nhận.
- [ ] Distributor/Retailer: nhận hàng, ghi điều kiện, gửi tiếp; retailer đánh dấu bán.

**Trang tra cứu**
- [ ] Quét QR bằng chức năng quét ở trang chủ mở đúng `/verify/<id>` (bằng điện thoại: tùy chọn, nếu đã cấu hình LAN).
- [ ] Mã đúng → "Chính hãng"; mã sai → "Nghi giả"; ID không có → "Không tìm thấy".
- [ ] Lô recalled → cảnh báo đỏ kèm lý do.
- [ ] Chai chưa bán → có cảnh báo "chưa được ghi nhận bán".
- [ ] Sửa file metadata rồi tải lại → cảnh báo hash không khớp.
- [ ] Timeline đúng thứ tự thời gian, đủ sự kiện.

**Lỗi & trải nghiệm**
- [ ] Từ chối ký trong ví: thông báo nhẹ, nút trở lại bình thường.
- [ ] Gọi sai quyền (ví khác): thông báo lỗi tiếng Việt đúng nghĩa.
- [ ] Trạng thái loading/lỗi hiển thị, không có màn hình trắng.
- [ ] Hiển thị tốt trên màn hình điện thoại (chiều rộng ~375 px).
- [ ] Mở console: không có lỗi đỏ, không lộ mã bí mật.

## 6. Lệnh & chỉ tiêu

- Chạy toàn bộ test + báo cáo gas + coverage (lệnh theo phiên bản Hardhat đã cài; ghi lại vào `AGENTS.md` mục 7).
- Mục tiêu: **tất cả test qua**, coverage dòng ≥ 90%, không còn nhánh quan trọng chưa được kiểm thử.
- Đính kèm vào báo cáo: số test, coverage, bảng gas của các hàm chính.

## 7. Dữ liệu demo (`scripts/seed-demo.ts`)

- Tạo 2–3 lô khác trạng thái: một lô còn đang ủ, một lô đã tới retailer, một lô bị recall.
- Mỗi lô đã đóng chai có 10–50 chai, vài chai đã bán.
- In ra bảng: ID chai → mã bí mật (chỉ ghi ra `private/`), để dùng trực tiếp khi demo.
- Seed phải chạy lặp lại được trên mạng local mới (idempotent theo từng lần khởi động node).
