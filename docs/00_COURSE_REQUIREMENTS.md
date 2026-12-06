# 00 — Yêu cầu của môn học

> **Tình trạng:** giảng viên **chỉ đưa tên đề tài**, không nêu yêu cầu kỹ thuật, barem hay sản phẩm phải nộp. Vì vậy mọi lựa chọn kỹ thuật trong `docs/` là **quyết định của nhóm**, không phải yêu cầu của giảng viên.
>
> **Hướng dẫn cho AI:** không viện dẫn "yêu cầu của giảng viên" để biện minh cho một lựa chọn nào. Nếu người dùng bổ sung yêu cầu của giảng viên ở mục 3 về sau, mục đó được ưu tiên hơn các docs còn lại; nêu rõ chỗ mâu thuẫn và đề xuất cập nhật docs.

## 1. Thông tin

- Môn: Lập trình Blockchain
- Đề tài: **Hệ thống Truy xuất rượu vang cao cấp**
- Nhóm: 3 thành viên (A, B, C)

## 2. Những điều giảng viên chưa nêu (nhóm tự quyết)

| Nội dung | Quyết định của nhóm |
|----------|--------------------|
| Nền tảng, ngôn ngữ, công cụ | Đã chốt: xem `02_ARCHITECTURE_AND_STACK.md` mục 3 |
| Giao diện | Web dApp React + MetaMask |
| Docker | Không dùng |
| Triển khai testnet (Sepolia) | Tùy chọn, làm cuối (T6.5) |
| Hình thức nộp, hạn nộp, lịch bảo vệ | Chưa xét: nhóm tập trung hoàn thành project; Pha 7 (báo cáo & demo) làm sau cùng |

## 3. Bổ sung từ giảng viên (nếu có về sau)

> Dán nguyên văn tại đây kèm ngày nhận.

```
<chưa có>
```

## 4. Nội dung môn học (tham chiếu, do nhóm cung cấp)

Tóm tắt đề cương môn Lập trình Blockchain:

| Chương | Nội dung chính |
|--------|----------------|
| 1. Tổng quan | Blockchain là gì; hệ thống tập trung và phi tập trung; các lớp (mạng, đồng thuận, ứng dụng; Layer 1 và Layer 2); ứng dụng (tiền điện tử, chuỗi cung ứng, DeFi, NFT) |
| 2. Cơ chế hoạt động | SHA-256, ECDSA, Merkle tree; node, block, transaction, nonce; cơ chế thêm block; PoW và PoS |
| 3. Bitcoin | Whitepaper; cấu trúc block và giao dịch; mining; mạng P2P; ví |
| 4. Ethereum | Mô hình tài khoản và hợp đồng; smart contract (Solidity, trạng thái bất biến); EVM, gas, opcode |
| 5. Lập trình Blockchain | DApp (smart contract + Web3 + frontend); môi trường: Truffle, Hardhat, Remix IDE, Ganache; viết, deploy, tương tác contract; ví và token |

**Ý nghĩa với dự án:**

- Đề tài thuộc hướng **Ethereum + Solidity + DApp** (chương 4 và 5), không phải tự viết blockchain bằng Python. Stack đã chốt (Hardhat 3, ethers, React) khớp chương 5.
- Hardhat nằm trong danh sách công cụ của môn. Node local của Hardhat thay cho Ganache.
- Báo cáo nên dùng thuật ngữ và khái niệm theo các chương trên (xem `09_DEMO_AND_REPORT.md` mục 2).
- Điểm cần giải thích khi báo cáo: Ethereum dùng **keccak256**, không phải SHA-256 như ví dụ ở chương 2. Chữ ký giao dịch của MetaMask dùng ECDSA.
