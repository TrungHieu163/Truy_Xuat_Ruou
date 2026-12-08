# 02 — Kiến trúc & công nghệ

## 1. Kiến trúc tổng thể

```mermaid
flowchart LR
  subgraph Client
    A[Nhân sự các bên + MetaMask]
    B[Người tiêu dùng quét QR]
  end
  A --> FE[Frontend React]
  B --> FE
  FE -->|ethers v6: ghi qua ví| SC[(WineTraceability.sol)]
  FE -->|ethers v6: đọc qua RPC công khai| SC
  FE -->|tải JSON + đối chiếu hash| OFF[Metadata off-chain]
  SC -.->|events| FE
```

Nguyên tắc:

- **Chain là nguồn sự thật** cho: ai làm gì, khi nào, trạng thái hiện tại, hash của dữ liệu off-chain.
- **Lịch sử = event log.** Không lưu mảng lịch sử dài trong storage (tốn gas). Frontend dựng timeline bằng `queryFilter`.
- **Off-chain** chứa dữ liệu lớn/mô tả (ảnh, PDF kiểm nghiệm, JSON). On-chain chỉ giữ `metadataURI` và `metadataHash`.
- **Trang tra cứu công khai** dùng `JsonRpcProvider` (chỉ đọc, không cần ví). Dashboard ghi dữ liệu dùng `BrowserProvider` (MetaMask).

## 2. On-chain hay off-chain?

| Dữ liệu | Nơi lưu | Lý do |
|---------|---------|-------|
| Vai trò, quyền | On-chain | Cần thực thi quyền |
| Trạng thái lô/chai, custody | On-chain | Quyết định logic |
| Hash mã bí mật của chai | On-chain | Xác thực chống giả; không lưu mã rõ |
| Hash metadata + URI | On-chain | Chống sửa dữ liệu mô tả |
| Mô tả dài, ảnh, PDF | Off-chain | Tốn gas, không cần logic |
| Lịch sử sự kiện | Event log | Rẻ hơn storage, đủ để truy vấn |
| Dữ liệu cá nhân | **Không lưu** | Chain công khai và bất biến |

## 3. Tech stack đã chốt

> Đây là **quyết định đã chốt** của nhóm; AI không tự đổi. Phiên bản cụ thể do AI kiểm tra trên nguồn chính thức ở T0.1 rồi ghi vào cột cuối, **không ghi phiên bản từ trí nhớ**. Không nâng phiên bản major của Hardhat, OpenZeppelin, ethers trong suốt dự án.

| Lớp | Chốt | Lý do ngắn | Phiên bản |
|-----|------|-----------|-----------|
| Node.js | 24 (LTS) | Hardhat 3 hỗ trợ; Vite hỗ trợ; còn được Node.js bảo trì đến 2028 | `v24.21.0` (npm `11.19.0`, Git `2.55.0.windows.5`) |
| Ngôn ngữ contract | Solidity, solc ≥ 0.8.24 (bản cụ thể theo Hardhat 3 và OpenZeppelin 5.x) | Chuẩn của hệ sinh thái Ethereum | `solc 0.8.28` (evm target: `cancun`) |
| Framework contract | **Hardhat 3** + TypeScript | Bản major mới nhất, có node local, test, gas report | `hardhat 3.24.0`, `typescript 7.0.2` |
| Test | Mocha + Chai + ethers (plugin của Hardhat 3, theo hướng dẫn "Testing with Ethers and Mocha") | Dùng chung một thư viện (ethers) cho test, script và frontend, ít khái niệm phải học | `@nomicfoundation/hardhat-toolbox-mocha-ethers 4.0.0` (`mocha 12.0.3`, `chai 6.3.0`) |
| Thư viện contract | OpenZeppelin Contracts **5.x** (`AccessControl`) | Đã được kiểm toán, không tự viết lại phân quyền | `@openzeppelin/contracts 5.6.1` |
| Triển khai | Script TypeScript `scripts/deploy.ts` (không dùng Hardhat Ignition) | Cần tự cấp role và sinh `deployment.json` cho frontend | — |
| Frontend | React + Vite + TypeScript (mẫu `react-ts`) + React Router | Phổ biến, nhiều ví dụ | `react 19.3.1`, `vite 8.4.1`, `react-router-dom 7.18.7`, `typescript 6.0.3` |
| Giao diện | Tailwind CSS, không dùng thư viện component | UI đồng nhất giữa 3 người, ít phụ thuộc | `tailwindcss 4.3.5`, `@tailwindcss/vite 4.3.5` |
| Tương tác chain | **ethers v6** (nhánh 6.x) | API gọn, dễ học hơn lựa chọn thay thế | `ethers 6.17.0` |
| Ví | MetaMask | Phổ biến nhất, đủ cho mạng local | — |
| QR | `qrcode.react` để sinh; thư viện quét camera do `A` chọn ở T5.5 sau khi kiểm tra còn được bảo trì (không có thì chỉ nhập ID tay) | Thư viện quét hay bị bỏ rơi | `qrcode.react 4.2.0`, `html5-qrcode 2.3.9` |
| Lint/format | solhint, prettier (+ plugin Solidity), eslint | | `solhint 6.2.5`, `prettier 3.10.2`, `prettier-plugin-solidity 2.5.0`, `eslint 10.16.0` |
| Quản lý gói | npm; hai `package.json` (gốc và `frontend/`) | Đơn giản, đồng nhất | — |
| Dữ liệu off-chain | File JSON tĩnh trong `frontend/public/metadata/` | Không cần backend hay IPFS | — |
| Mạng | Hardhat local (chainId 31337); Sepolia là tùy chọn, làm cuối cùng | | — |
| Môi trường chung | `.nvmrc` + lockfile + `npm ci` (xem mục 8) | Ba máy chạy giống nhau | — |

**Không dùng:** Docker, backend riêng, IPFS, ERC-721, wagmi/viem, Ganache/Truffle/Foundry, Hardhat Ignition.

**Lưu ý cho AI:** phần lớn hướng dẫn trên mạng viết cho Hardhat 2. Hardhat 3 khác (cấu hình khai báo, ESM, kết nối mạng qua network manager). Chỉ theo tài liệu chính thức của Hardhat 3, không dùng cú pháp của Hardhat 2.

Nếu sau này có yêu cầu thay đổi stack (ví dụ giảng viên bổ sung), cập nhật bảng này và các docs liên quan trước khi code.

## 4. Cấu trúc thư mục

```
wine-traceability/
├── AGENTS.md
├── README.md                    # hướng dẫn chạy cho cả nhóm
├── docs/                        # bộ tài liệu này
├── contracts/
│   └── WineTraceability.sol
├── test/
│   └── WineTraceability.test.ts
├── scripts/
│   ├── deploy.ts                # triển khai + ghi deployment.json cho frontend
│   ├── seed-demo.ts             # nạp dữ liệu demo
│   └── generate-bottle-codes.ts # sinh mã bí mật + hash cho chai
├── private/                     # GITIGNORED: mã bí mật rõ của chai (CSV)
├── frontend/
│   ├── public/
│   │   ├── deployment.json      # SINH TỰ ĐỘNG bởi deploy.ts (địa chỉ, ABI, chainId, deploymentBlock)
│   │   └── metadata/            # JSON mẫu của lô (kèm ảnh/PDF nếu có), phục vụ tĩnh
│   └── src/
│       ├── pages/               # Home, Verify, Dashboard, BatchDetail
│       ├── components/          # WalletConnect, Timeline, QRCard, ...
│       ├── hooks/               # useWallet, useContract, useRoles
│       └── lib/                 # errors.ts, format.ts, chain.ts
├── hardhat.config.ts
├── .nvmrc                       # ghim phiên bản Node (xem mục 8)
├── package-lock.json            # BẮT BUỘC commit; cài bằng `npm ci`
├── .env.example
└── .gitignore
```

`.gitignore` phải có: `.env`, `private/`, `node_modules/`, `artifacts/`, `cache/`, `coverage/`, `frontend/public/deployment.json` (file sinh tự động), thư mục build của frontend.

## 5. Mạng & tài khoản demo

Mạng local Hardhat: `chainId = 31337`, RPC `http://127.0.0.1:8545`.

Gán tài khoản Hardhat mặc định (để demo lặp lại được):

| Account | Vai trò |
|---------|---------|
| #0 | Admin (deployer) |
| #1 | Producer |
| #2 | Certifier |
| #3 | Distributor |
| #4 | Retailer |
| #5 | Người tiêu dùng (không role) |

Biến môi trường (`.env.example`, **không** chứa giá trị thật):

```
SEPOLIA_RPC_URL=
DEPLOYER_PRIVATE_KEY=        # ví testnet riêng, không dùng ví chứa tiền thật
VITE_CHAIN_ID=31337
VITE_RPC_URL=http://127.0.0.1:8545
```

## 6. Schema metadata off-chain

Mỗi lô có một file JSON đặt trong `frontend/public/metadata/`; `metadataURI` là đường dẫn tương đối `/metadata/<tên-file>.json`. `metadataHash` trên chain = `keccak256` của **byte thô** của file (không đọc rồi serialize lại JSON, vì thứ tự khóa/khoảng trắng làm đổi hash). Frontend tải file, tính hash và so với `metadataHash`; lệch thì hiển thị cảnh báo "dữ liệu mô tả đã bị thay đổi".

```json
{
  "schemaVersion": 1,
  "name": "Grand Cru Reserve",
  "vintage": 2018,
  "grapeVarieties": ["Cabernet Sauvignon", "Merlot"],
  "appellation": "Pauillac AOC",
  "country": "FR",
  "abvPercent": 13.5,
  "volumeMl": 750,
  "tastingNotes": "Mô tả hương vị...",
  "images": ["images/grand-cru-front.jpg"],
  "labReport": { "file": "docs/lab-2020.pdf", "keccak256": "0x..." },
  "producer": { "name": "Tên nhà sản xuất", "website": "https://example.com" }
}
```

Dữ liệu mẫu phải là **hư cấu**, không dùng tên thương hiệu thật gây hiểu nhầm.

## 7. Luồng dữ liệu chính

```mermaid
sequenceDiagram
  participant P as Producer
  participant SC as Contract
  participant D as Distributor
  participant R as Retailer
  participant C as Người tiêu dùng
  P->>SC: registerBatch / advanceStage / registerBottles
  P->>SC: shipBatch(to = D)
  D->>SC: receiveBatch
  D->>SC: recordCondition
  D->>SC: shipBatch(to = R)
  R->>SC: receiveBatch
  R->>SC: markBottleSold
  C->>SC: getBottleReport + verifyBottle (chỉ đọc)
```

## 8. Môi trường chung & công cụ cần cài

**Mục tiêu:** cả 3 thành viên chạy ra **cùng một kết quả**, không bị lỗi do khác phiên bản Node hay thư viện. Nhóm **không dùng Docker**; thay vào đó ghim môi trường như dưới đây.

### 8.1 Ghim môi trường (bắt buộc, việc T0.5)

- `.nvmrc` + `engines` trong `package.json` để cố định phiên bản Node.
- Commit `package-lock.json`; luôn cài bằng `npm ci` (không `npm install`, trừ khi chủ ý thêm/nâng thư viện).
- Ghim phiên bản compiler Solidity, Hardhat, OpenZeppelin trong config/`package.json`.
- Dùng tài khoản Hardhat mặc định (cố định) trên mọi máy.
- Muốn nâng phiên bản bất kỳ: báo `B`, cập nhật lockfile và bảng ở mục 3, rồi cả nhóm cài lại bằng `npm ci`.

### 8.2 Công cụ cần cài trên mỗi máy

| Công cụ | Dùng để | Ghi chú |
|---------|---------|---------|
| Node.js (bản LTS theo `.nvmrc`) + npm | Chạy Hardhat, script, frontend | Cài qua trình quản lý phiên bản (nvm, nvm-windows hoặc fnm) để đổi bản dễ; kiểm tra phiên bản Node mà Hardhat hỗ trợ trên trang cài đặt chính thức |
| Git (+ tài khoản GitHub hoặc nơi lưu repo chung) | Làm việc nhóm, nhánh, pull request | |
| VS Code | Soạn code | Extension: Solidity/Hardhat của Nomic Foundation, ESLint, Prettier; tùy chọn: xem Mermaid trong Markdown |
| MetaMask (extension trình duyệt) | Ví ký giao dịch | Chrome, Edge, Brave hoặc Firefox |
| Công cụ AI hỗ trợ code, đọc được file trong repo | Làm việc với bộ `AGENTS.md` | Ví dụ Claude Code, Cursor; nếu công cụ chỉ đọc một tên file riêng thì sao chép `AGENTS.md` sang tên đó |

**Không cần cài:** Docker, Ganache/Truffle, Remix (trừ khi sau này giảng viên yêu cầu), node blockchain riêng (Hardhat đã có node local), ETH thật. Hardhat, ethers, OpenZeppelin, React, Vite... cài theo từng dự án bằng `npm ci`, **không cài global**.

**Tùy chọn (chỉ khi cần):** ví + RPC testnet và ETH testnet (nếu làm T6.5 Sepolia); Python và Slither (nếu chạy phân tích tĩnh ở `05` mục 9).

**Kiểm tra sau khi cài:** `node -v`, `npm -v`, `git --version`; ghi phiên bản vào bảng ở mục 3.

### 8.3 Cấu hình MetaMask trên mỗi máy

1. Thêm mạng local: RPC `http://127.0.0.1:8545`, chainId `31337`, ký hiệu ETH.
2. Nhập các tài khoản demo của Hardhat (khóa test, **chỉ dùng cho mạng local**) và đặt tên theo vai trò: Admin, Producer, Certifier, Distributor, Retailer, Consumer.
3. **Sau mỗi lần khởi động lại `npx hardhat node`**, xóa dữ liệu hoạt động/nonce của từng tài khoản trong cài đặt nâng cao của MetaMask (tên mục khác nhau theo phiên bản). Nếu không, MetaMask nhớ nonce cũ và báo lỗi nonce hoặc giao dịch bị treo.
4. Không dùng ví chứa tiền thật cho dự án; không bao giờ dùng khóa Hardhat trên mạng công khai (khóa này ai cũng biết).

### 8.4 Quét QR khi demo

Camera trình duyệt chỉ hoạt động ở ngữ cảnh an toàn: `localhost` được phép, địa chỉ IP trong mạng LAN không có HTTPS thì không. Vì vậy mặc định demo quét QR bằng chức năng quét ở trang chủ ngay trên máy demo (webcam). Quét bằng điện thoại thật cần thêm cấu hình: frontend và node Hardhat phải truy cập được qua IP LAN (node nghe `0.0.0.0`, chỉ làm trên mạng tin cậy vì tài khoản test bị lộ ra mạng) và QR phải chứa URL theo IP đó. Chỉ làm nếu còn thời gian.
