# Hệ thống Truy xuất Nguồn gốc Rượu vang Cao cấp (Blockchain)

Đồ án môn **Lập trình Blockchain**: theo dõi vòng đời lô rượu vang và từng chai rượu từ sản xuất đến bán lẻ trên Ethereum (Hardhat local / Solidity) kết hợp giao diện React + Vite + ethers v6 và tra cứu công khai qua QR.

> Tài liệu chi tiết của dự án nằm trong thư mục `docs/` (bắt đầu từ `docs/AGENTS.md` và `docs/00_COURSE_REQUIREMENTS.md`).

---

## 1. Yêu cầu môi trường

- **Node.js:** `24.21.0` (xem `.nvmrc`, khuyến nghị dùng `nvm` / `nvm-windows` / `fnm`)
- **npm:** `>= 11.0.0` (đi kèm Node 24)
- **Git**
- **MetaMask** (extension trình duyệt cho mạng local `chainId = 31337`, RPC `http://127.0.0.1:8545`)

---

## 2. Cài đặt

```bash
npm ci
```

_(Luôn dùng `npm ci` để cài đúng phiên bản đã ghim trong `package-lock.json`; không tự nâng phiên bản thư viện.)_

---

## 3. Các lệnh thường dùng (Contract & Test)

```bash
npm run compile        # biên dịch smart contract (npx hardhat compile)
npm test               # chạy unit test (npx hardhat test)
npm run lint           # kiểm tra Solidity bằng solhint
npm run format:check   # kiểm tra định dạng code bằng prettier
npm run format         # tự động định dạng code bằng prettier
npm run node           # khởi động Hardhat local node (chainId 31337)
```

_(Các bước deploy, seed dữ liệu demo và chạy frontend sẽ được cập nhật ở Pha 3 và Pha 4.)_

---

## 4. Tài khoản demo (Hardhat local)

| Account | Vai trò                      |
| ------- | ---------------------------- |
| #0      | Admin (deployer)             |
| #1      | Producer                     |
| #2      | Certifier                    |
| #3      | Distributor                  |
| #4      | Retailer                     |
| #5      | Người tiêu dùng (không role) |

_(Chỉ dùng khóa test mặc định của Hardhat cho mạng local; không dùng ví chứa tiền thật.)_
