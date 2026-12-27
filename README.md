# Hệ thống Truy xuất Nguồn gốc Rượu vang Cao cấp (Blockchain)

Đồ án môn **Lập trình Blockchain**: theo dõi vòng đời lô rượu vang và từng chai rượu từ sản xuất → kiểm định → vận chuyển hai bước → bán lẻ trên Ethereum (**Solidity + Hardhat 3**), kết hợp **Web dApp (React + Vite + Tailwind CSS + ethers v6)** và tra cứu công khai + xác thực chai chính hãng qua mã QR mà không cần cài ví.

> Bộ tài liệu thiết kế, đặc tả và lộ trình chi tiết nằm trong thư mục `docs/` (bắt đầu từ `docs/AGENTS.md` và `docs/00_COURSE_REQUIREMENTS.md`).

---

## 1. Tính năng chính

- **Phân quyền 5 vai trò on-chain (OpenZeppelin `AccessControl`):** Admin, Producer, Certifier, Distributor, Retailer.
- **Vòng đời lô rượu đơn điệu:** `Harvested → Fermenting → Aging → Bottled`, chặn hạ giai đoạn; hỗ trợ thu hồi lô (`recallBatch`).
- **Chống giả không lộ bí mật:** mỗi chai lưu `keccak256(secret)` on-chain; hàm `verifyBottle` là `view` nên mã bí mật không đi qua mempool/giao dịch.
- **Giao nhận hai bước (`shipBatch` → `receiveBatch` / `cancelShipment`):** tránh chuyển nhầm quyền giữ hàng (`custodian`).
- **Nhật ký bảo quản tối ưu gas:** `recordCondition` chỉ phát event, không ghi storage; frontend dựng timeline bằng `queryFilter` và đối chiếu `keccak256` byte thô của file metadata JSON.
- **Tra cứu công khai qua QR:** trang `/` (nhập ID hoặc quét camera), `/verify/:bottleId`, `/batch/:batchId` đọc qua `JsonRpcProvider`, không cần MetaMask.

---

## 2. Yêu cầu môi trường

- **Node.js:** `24.21.0` (đã ghim trong `.nvmrc`; khuyến nghị dùng `nvm`, `nvm-windows` hoặc `fnm`)
- **npm:** `>= 11.0.0` (đi kèm Node 24)
- **Git**
- **MetaMask** (extension trình duyệt cho các thao tác ghi trên `/dashboard`)

> **Lưu ý trên Windows PowerShell:** nếu máy bật chính sách chặn chạy script `.ps1`, hãy dùng `npm.cmd` và `npx.cmd` (hoặc mở terminal Command Prompt / Git Bash).

---

## 3. Cài đặt từ máy sạch

Luôn dùng `npm ci` ở cả thư mục gốc và `frontend/` để cài đúng phiên bản đã ghim trong `package-lock.json`:

```bash
git clone https://github.com/TrungHieu163/Truy_Xuat_Ruou.git
cd Truy_Xuat_Ruou

# 1. Cài phụ thuộc cho Hardhat / Smart Contract
npm ci

# 2. Cài phụ thuộc cho Frontend dApp
cd frontend
npm ci
cd ..
```

_(Tùy chọn)_ Nếu muốn cấu hình biến môi trường riêng cho frontend (mặc định đã trỏ về `chainId=31337`, `http://127.0.0.1:8545`), sao chép `.env.example` thành `.env` (không commit `.env`).

---

## 4. Hướng dẫn chạy toàn bộ hệ thống local

### Cách nhanh — Chạy bằng 1 lệnh duy nhất (khuyến nghị)

```bash
npm run dev
```

_(Trên Windows PowerShell bị chặn `.ps1`, dùng `npm.cmd run dev`.)_

Lệnh này tự động chạy trọn gói theo đúng thứ tự trong **1 cửa sổ terminal**:

1. Khởi động Hardhat local node (`http://127.0.0.1:8545`, `chainId 31337`).
2. Triển khai contract, cấp 4 vai trò demo và sinh `frontend/public/deployment.json`.
3. Nạp dữ liệu demo (3 lô rượu, 22 chai) và xuất bảng mã bí mật vào `private/demo-bottles.md` & `private/demo-bottles.csv`.
4. Khởi động Frontend Vite (`http://localhost:5173`). Nhấn `Ctrl+C` để dừng cả node lẫn frontend cùng lúc.

- **Tra cứu công khai (không cần ví):** mở `http://localhost:5173/`, `/verify/1`, `/batch/1`.
- **Bảng điều khiển theo vai trò:** mở `http://localhost:5173/dashboard` và kết nối MetaMask.

### Cách thủ công — Tách 3 terminal (khi cần xem riêng log từng tiến trình)

- **Terminal 1:** `npm run node`
- **Terminal 2:** `npm run deploy:localhost` rồi `npm run seed:localhost`
- **Terminal 3:** `cd frontend && npm run dev`

---

## 5. Cấu hình MetaMask & tài khoản demo (Hardhat local)

1. Thêm mạng local trong MetaMask:
   - **RPC URL:** `http://127.0.0.1:8545`
   - **Chain ID:** `31337`
   - **Currency symbol:** `ETH`
2. Nhập khóa test mặc định do `npm run node` in ra ở Terminal 1 (chỉ dùng cho mạng local, **tuyệt đối không dùng trên mạng chính**):

| Account | Vai trò                      | Chức năng chính                                           |
| ------- | ---------------------------- | --------------------------------------------------------- |
| `#0`    | Admin (deployer)             | Cấp/thu hồi vai trò, thu hồi lô (`recallBatch`)           |
| `#1`    | Producer                     | Tạo lô, chuyển giai đoạn, đăng ký chai, sinh QR, gửi hàng |
| `#2`    | Certifier                    | Cấp và thu hồi chứng nhận                                 |
| `#3`    | Distributor                  | Nhận hàng, ghi điều kiện bảo quản, gửi tiếp               |
| `#4`    | Retailer                     | Nhận hàng, ghi điều kiện bảo quản, đánh dấu chai đã bán   |
| `#5`    | Người tiêu dùng (không role) | Quét QR, xem lịch sử, nhập mã bí mật xác thực chai        |

> **Quan trọng:** sau mỗi lần khởi động lại `npm run node`, hãy **xóa dữ liệu hoạt động/nonce** (Clear activity tab data) trong cài đặt nâng cao của MetaMask để tránh lỗi lệch nonce.

---

## 6. Kiểm thử, coverage, lint & script tiện ích

### Smart contract & scripts (tại thư mục gốc)

```bash
npm run compile         # biên dịch Solidity (solc 0.8.28, optimizer runs=200)
npm test                # chạy toàn bộ 37 bài kiểm thử Mocha + Ethers
npm run test:coverage   # chạy test kèm thống kê gas và độ phủ coverage
npm run lint            # kiểm tra mã Solidity bằng solhint
npm run format:check    # kiểm tra định dạng mã bằng prettier
npm run typecheck       # kiểm tra kiểu TypeScript
```

### Script tiện ích off-chain

```bash
# Sinh mã bí mật >= 128 bit (xuất CSV vào private/ và in mảng hash)
node scripts/generate-bottle-codes.ts --count <so_luong> --start-id <id_bat_dau> --batch <id_lo>

# Tính keccak256 trên byte thô cho các tệp JSON trong frontend/public/metadata/
node scripts/hash-metadata.ts [duong_dan_tep]
```

### Frontend (tại `frontend/` hoặc dùng `--prefix frontend`)

```bash
npm --prefix frontend run typecheck   # kiểm tra kiểu TypeScript
npm --prefix frontend run lint        # kiểm tra ESLint
npm --prefix frontend run build       # build bản production (frontend/dist/)
```

---

## 7. Cấu trúc thư mục chính

```text
TruyXuatRuou/
├── contracts/
│   └── WineTraceability.sol         # Smart contract lõi (chia 3 vùng MODULE A/B/C)
├── test/
│   └── WineTraceability.test.ts     # 37 bài test (FR-01 → FR-11, 8 bất biến, E2E)
├── scripts/
│   ├── deploy.ts                    # Triển khai + cấp 4 role demo + ghi deployment.json
│   ├── seed-demo.ts                 # Nạp dữ liệu demo (3 lô, 22 chai, idempotent)
│   ├── generate-bottle-codes.ts     # Sinh mã bí mật >= 128 bit + hash
│   └── hash-metadata.ts             # Tính keccak256 byte thô cho metadata JSON
├── frontend/
│   ├── public/
│   │   ├── deployment.json          # Tự sinh bởi deploy.ts (GITIGNORED)
│   │   └── metadata/                # Tệp JSON mô tả lô rượu tĩnh
│   └── src/
│       ├── pages/                   # Home, Verify, BatchDetail, Dashboard
│       ├── components/              # WalletConnect, Admin/Producer/Certifier/LogisticsPanel, Timeline, QRCard...
│       ├── hooks/                   # useWallet, useContract, useRoles
│       └── lib/                     # chain.ts, errors.ts, format.ts, traceability.ts
├── private/                         # Bảng mã bí mật chai dạng CSV (GITIGNORED)
├── docs/                            # Bộ tài liệu phân tích, đặc tả, kiểm thử, báo cáo
├── hardhat.config.ts
├── .nvmrc                           # Ghim Node 24.21.0
└── .env.example
```

---

## 8. Ghi chú bảo mật

- Không commit `.env`, thư mục `private/`, private key thật hay `frontend/public/deployment.json`.
- Camera quét QR chỉ hoạt động trong ngữ cảnh an toàn (`localhost` hoặc HTTPS). Nếu trình duyệt không cấp quyền camera, người dùng có thể nhập trực tiếp ID chai trên trang chủ.
