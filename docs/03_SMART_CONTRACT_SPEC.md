# 03 — Đặc tả Smart Contract `WineTraceability`

> Đây là **đặc tả**, không phải code hoàn chỉnh. AI triển khai theo đúng tên hàm/event/lỗi dưới đây. Muốn thêm/đổi → hỏi người dùng và cập nhật file này trước.

## 1. Tổng quan

- Một contract chính: `contracts/WineTraceability.sol`.
- Kế thừa OpenZeppelin `AccessControl`.
- Constructor: `constructor(address admin)` → cấp `DEFAULT_ADMIN_ROLE` cho `admin`.
- Roles: `PRODUCER_ROLE`, `CERTIFIER_ROLE`, `DISTRIBUTOR_ROLE`, `RETAILER_ROLE` (= `keccak256("...")`). Admin cấp/thu hồi qua `grantRole`/`revokeRole` có sẵn.
- Dùng **custom errors** thay cho `require` chuỗi. Không dùng `tx.origin`.
- ID lô và ID chai tăng dần từ **1** (0 nghĩa là không tồn tại).

## 2. Kiểu dữ liệu

```solidity
enum Stage { Harvested, Fermenting, Aging, Bottled }
enum BottleStatus { Active, Sold }
enum VerifyResult { NotFound, CodeMismatch, BatchRecalled, Authentic }

struct BatchInput {
    string  name;
    string  grapeVariety;
    string  appellation;
    uint16  vintage;          // hợp lệ: 1900..2100
    uint16  abvDeciPercent;   // 135 = 13.5%; hợp lệ: 1..250
    uint16  volumeMl;         // > 0
    uint32  totalBottles;     // > 0
    string  metadataURI;
    bytes32 metadataHash;
}

struct Batch {
    uint256 id;
    address producer;          // người tạo lô
    address custodian;         // bên đang giữ hàng (ban đầu = producer)
    address pendingCustodian;  // != address(0) khi đang vận chuyển
    Stage   stage;
    bool    recalled;
    uint16  vintage;
    uint16  abvDeciPercent;
    uint16  volumeMl;
    uint32  totalBottles;
    uint32  registeredBottles;
    uint64  createdAt;
    string  name;
    string  grapeVariety;
    string  appellation;
    string  metadataURI;
    bytes32 metadataHash;
}

struct Certification {
    address certifier;
    string  name;       // ví dụ "Organic", "Appellation Verified"
    bytes32 docHash;    // hash tài liệu chứng nhận
    uint64  issuedAt;
    uint64  expiresAt;  // 0 = không hết hạn
    bool    revoked;
}

struct Bottle {
    uint256      batchId;
    bytes32      codeHash;   // keccak256(abi.encodePacked(secret)); secret KHÔNG lưu on-chain
    BottleStatus status;
    uint64       soldAt;
    address      soldBy;
}
```

Gợi ý tối ưu (tùy chọn, không bắt buộc cho đồ án): sắp xếp trường để gói storage slot.

### Giới hạn

| Hằng số | Giá trị đề xuất | Mục đích |
|---------|-----------------|----------|
| `MAX_STRING_BYTES` | 128 | Giới hạn độ dài `string` đầu vào |
| `MAX_BOTTLES_PER_CALL` | 100 | Tránh hết gas khi đăng ký chai |

## 3. State machine

```mermaid
stateDiagram-v2
  [*] --> Harvested: registerBatch
  Harvested --> Fermenting: advanceStage
  Fermenting --> Aging: advanceStage
  Aging --> Bottled: advanceStage
  Bottled --> Bottled: registerBottles / ship / receive / sell
  Bottled --> Recalled: recallBatch
  Harvested --> Recalled: recallBatch
  Fermenting --> Recalled: recallBatch
  Aging --> Recalled: recallBatch
```

`Recalled` là cờ `recalled = true`, không phải một giá trị `Stage`. Khi `recalled`, chặn mọi hàm chuyển trạng thái (trừ `revokeCertification` và các hàm view).

## 4. Hàm ghi

| Hàm | Ai gọi | Tiền điều kiện | Tác dụng | Event |
|-----|--------|----------------|----------|-------|
| `registerBatch(BatchInput in) returns (uint256 batchId)` | `PRODUCER_ROLE` | chuỗi không rỗng và ≤ `MAX_STRING_BYTES`; vintage/abv/volume/totalBottles hợp lệ; `metadataHash != 0` | Tạo lô, `stage = Harvested`, `custodian = msg.sender` | `BatchRegistered` |
| `advanceStage(uint256 batchId)` | `batch.producer` | lô tồn tại; không recalled; không đang vận chuyển; `stage != Bottled` | `stage += 1` | `StageAdvanced` |
| `registerBottles(uint256 batchId, bytes32[] codeHashes)` | `batch.producer` | `stage == Bottled`; không recalled; `1 ≤ len ≤ MAX_BOTTLES_PER_CALL`; `registeredBottles + len ≤ totalBottles`; mỗi hash ≠ 0 | Tạo chai với ID liên tiếp, `status = Active` | `BottlesRegistered` |
| `issueCertification(uint256 batchId, string name, bytes32 docHash, uint64 expiresAt)` | `CERTIFIER_ROLE` | lô tồn tại; không recalled; `name` hợp lệ; `docHash ≠ 0`; `expiresAt == 0` hoặc `> block.timestamp` | Thêm vào `certifications[batchId]` | `CertificationIssued` |
| `revokeCertification(uint256 batchId, uint256 index, string reason)` | certifier đã cấp hoặc admin | `index` hợp lệ; chưa revoked | `revoked = true` | `CertificationRevoked` |
| `shipBatch(uint256 batchId, address to, string location, string note)` | `batch.custodian` | `stage == Bottled`; không recalled; không đang vận chuyển; `to != msg.sender`; `to` có `DISTRIBUTOR_ROLE` hoặc `RETAILER_ROLE` | `pendingCustodian = to` | `ShipmentStarted` |
| `cancelShipment(uint256 batchId)` | `batch.custodian` | đang vận chuyển | `pendingCustodian = address(0)` | `ShipmentCancelled` |
| `receiveBatch(uint256 batchId, string location)` | `batch.pendingCustodian` | đang vận chuyển; không recalled | `custodian = msg.sender`, xóa `pendingCustodian` | `ShipmentReceived` |
| `recordCondition(uint256 batchId, int16 temperatureDeciC, uint16 humidityPercent, string location, string note)` | `batch.custodian` | lô tồn tại; không recalled; `humidityPercent ≤ 100` | **Không ghi storage**, chỉ phát event | `ConditionRecorded` |
| `markBottleSold(uint256 bottleId)` | `RETAILER_ROLE` đồng thời là `batch.custodian` của lô chứa chai | chai tồn tại và `Active`; không recalled; không đang vận chuyển | `status = Sold`, ghi `soldAt`, `soldBy` | `BottleSold` |
| `recallBatch(uint256 batchId, string reason)` | `batch.producer` hoặc `DEFAULT_ADMIN_ROLE` | lô tồn tại; chưa recalled; `reason` hợp lệ | `recalled = true` | `BatchRecalled` |

Ghi chú: `temperatureDeciC` tính theo 0.1 °C (ví dụ 125 = 12.5 °C), có thể âm.

## 5. Hàm view

| Hàm | Trả về |
|-----|--------|
| `getBatch(uint256 batchId)` | `Batch` (revert `BatchNotFound` nếu không có) |
| `getCertifications(uint256 batchId)` | `Certification[]` |
| `getBottle(uint256 bottleId)` | `Bottle` (revert `BottleNotFound`) |
| `getBottleReport(uint256 bottleId)` | `(Bottle bottle, Batch batch)` — một lần gọi RPC cho trang tra cứu |
| `verifyBottle(uint256 bottleId, string secret)` | `VerifyResult` |
| `batchCount()` / `bottleCount()` | `uint256` |
| `isCertificationValid(uint256 batchId, uint256 index)` | `bool` (chưa revoked và chưa hết hạn) |

Thứ tự kiểm tra của `verifyBottle`: chai không tồn tại → `NotFound`; lô recalled → `BatchRecalled`; `keccak256(abi.encodePacked(secret)) != codeHash` → `CodeMismatch`; còn lại → `Authentic`.

## 6. Event

Dùng `indexed` cho `batchId`, `bottleId` và địa chỉ chính để lọc được.

```solidity
event BatchRegistered(uint256 indexed batchId, address indexed producer, string name, uint16 vintage, bytes32 metadataHash, string metadataURI);
event StageAdvanced(uint256 indexed batchId, Stage newStage, address indexed by, uint64 at);
event BottlesRegistered(uint256 indexed batchId, uint256 firstBottleId, uint256 count, address indexed by);
event CertificationIssued(uint256 indexed batchId, uint256 index, address indexed certifier, string name, bytes32 docHash, uint64 expiresAt);
event CertificationRevoked(uint256 indexed batchId, uint256 index, address indexed by, string reason);
event ShipmentStarted(uint256 indexed batchId, address indexed from, address indexed to, string location, string note, uint64 at);
event ShipmentCancelled(uint256 indexed batchId, address indexed by, uint64 at);
event ShipmentReceived(uint256 indexed batchId, address indexed from, address indexed to, string location, uint64 at);
event ConditionRecorded(uint256 indexed batchId, address indexed by, int16 temperatureDeciC, uint16 humidityPercent, string location, string note, uint64 at);
event BottleSold(uint256 indexed batchId, uint256 indexed bottleId, address indexed retailer, uint64 at);
event BatchRecalled(uint256 indexed batchId, address indexed by, string reason, uint64 at);
```

## 7. Custom errors

```
BatchNotFound(uint256 batchId)      BottleNotFound(uint256 bottleId)
NotBatchProducer()                  NotBatchCustodian()
NotPendingCustodian()               InvalidInput(string field)
InvalidStage()                      BatchRecalledError()
BatchInTransit()                    NotInTransit()
InvalidRecipient()                  TooManyBottles()
BottleCapExceeded()                 BottleNotActive()
CertificationNotFound()             CertificationAlreadyRevoked()
NotAuthorizedToRevoke()
```

Đặt tên lỗi nhất quán; nếu đổi tên, cập nhật `frontend/src/lib/errors.ts` (bản đồ lỗi → thông báo tiếng Việt) và test.

## 8. Bất biến (phải luôn đúng, kiểm tra bằng test)

1. `stage` của lô chỉ tăng, không giảm.
2. `registeredBottles ≤ totalBottles`.
3. Chai chỉ được tạo khi lô đã `Bottled`.
4. Quyền giữ hàng (`custodian`) chỉ đổi qua cặp `shipBatch` → `receiveBatch`.
5. Lô `recalled` không thể chuyển trạng thái nữa.
6. Chai `Sold` không thể bán lại.
7. Không có hàm nào xóa lịch sử; event không thể bị sửa.
8. Không lưu mã bí mật dạng rõ trong storage, event hay tham số của hàm ghi.

## 9. Lưu ý thiết kế (để dùng trong báo cáo)

- **Lý do giao nhận hai bước:** tránh gửi nhầm địa chỉ; bên nhận phải chủ động xác nhận.
- **`verifyBottle` là hàm `view`:** không tạo giao dịch nên mã bí mật không xuất hiện trong mempool/block. Đổi lại, hợp đồng không đếm được số lần quét (xem giới hạn ở `09_DEMO_AND_REPORT.md`).
- **Mã bí mật phải đủ ngẫu nhiên** (≥ 128 bit, sinh bằng CSPRNG ở script off-chain). Mã ngắn/đoán được thì hash có thể bị dò ngược.
- **Vấn đề "oracle":** blockchain chỉ đảm bảo dữ liệu *đã ghi* không bị sửa, không đảm bảo dữ liệu nhập vào đúng. Giảm thiểu bằng phân quyền, cơ quan kiểm định độc lập, và (mở rộng) ký số số liệu IoT.

## 10. Mở rộng tùy chọn (chỉ làm khi người dùng yêu cầu)

- ERC-721 cho từng chai (quyền sở hữu của người mua).
- `Pausable` cho tình huống khẩn cấp.
- Hàm `claimBottle` (có giao dịch) để đếm số lần xác thực và phát hiện mã bị sao chép — lưu ý tấn công front-running khi lộ mã trong giao dịch; cân nhắc commit–reveal.
- Merkle root cho đăng ký hàng nghìn chai.
- Ký EIP-712 cho số liệu cảm biến.
