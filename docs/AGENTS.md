# AGENTS.md — Hệ thống Truy xuất Rượu vang Cao cấp (Blockchain)

> **Đây là file điểm vào.** AI PHẢI đọc file này đầu tiên trong mỗi phiên làm việc, rồi đọc các file trong `docs/` theo thứ tự ở mục 2.
> Nếu công cụ của bạn tự đọc một tên file riêng (ví dụ `CLAUDE.md`, `.cursorrules`), hãy sao chép nội dung file này sang tên đó.

---

## 1. Dự án là gì

Đồ án môn **Lập trình Blockchain**: xây dựng **Hệ thống Truy xuất nguồn gốc rượu vang cao cấp**.

Mỗi lô rượu và từng chai được ghi nhận vòng đời trên blockchain: thu hoạch → lên men → ủ → đóng chai → kiểm định → vận chuyển → bán lẻ. Người tiêu dùng quét mã QR trên chai để xem lịch sử và **xác thực chai thật/giả** mà không cần cài ví.

Thành phần chính:

- **Smart contract** (Solidity) — nguồn sự thật, phân quyền theo vai trò, lưu trạng thái tối thiểu và phát event cho lịch sử.
- **Frontend dApp** (React + ethers) — dashboard theo vai trò và trang tra cứu công khai qua QR.
- **Dữ liệu off-chain** (JSON/file) — thông tin mô tả, ảnh, báo cáo kiểm nghiệm; chỉ lưu **hash** lên chain để chống sửa đổi.

## 2. Thứ tự đọc tài liệu

| # | File | Nội dung | Đọc khi |
|---|------|----------|---------|
| 0 | `docs/00_COURSE_REQUIREMENTS.md` | Tên đề tài, điều giảng viên chưa nêu, bổ sung từ giảng viên (nếu có) | Đầu mỗi phiên |
| 1 | `docs/01_PROJECT_OVERVIEW.md` | Bài toán, vai trò, yêu cầu chức năng (FR-xx) | Bắt đầu dự án / khi làm tính năng mới |
| 2 | `docs/02_ARCHITECTURE_AND_STACK.md` | Kiến trúc, công nghệ, cấu trúc thư mục, schema metadata | Trước khi tạo/sửa cấu trúc |
| 3 | `docs/03_SMART_CONTRACT_SPEC.md` | Đặc tả hợp đồng: struct, hàm, event, lỗi, bất biến | Khi viết/sửa contract |
| 4 | `docs/04_FRONTEND_SPEC.md` | Trang, luồng, thành phần UI, QR | Khi làm frontend |
| 5 | `docs/05_SECURITY_CHECKLIST.md` | Checklist bảo mật | Trước khi hoàn thành mỗi tác vụ liên quan contract |
| 6 | `docs/06_TESTING_GUIDE.md` | Kế hoạch & ca kiểm thử | Khi viết test |
| 7 | `docs/07_CODING_CONVENTIONS.md` | Quy ước code, git, đặt tên | Luôn tuân thủ |
| 8 | `docs/08_ROADMAP_TASKS.md` | Phân pha, danh sách việc, nhật ký tiến độ | Đầu & cuối mỗi phiên |
| 9 | `docs/09_DEMO_AND_REPORT.md` | Kịch bản demo, dàn ý báo cáo, câu hỏi bảo vệ | Giai đoạn cuối |
| 10 | `docs/10_PROMPT_TEMPLATES.md` | Mẫu prompt cho người dùng (AI không cần đọc) | — |

## 3. Tech stack đã chốt

Giảng viên chỉ đưa tên đề tài, nên stack dưới đây là **quyết định của nhóm** (bảng đầy đủ và lý do ở `docs/02_ARCHITECTURE_AND_STACK.md` mục 3). AI không tự đổi.

- **Contract:** Solidity + **Hardhat 3** (TypeScript); test bằng Mocha + Chai + ethers; thư viện OpenZeppelin 5.x (`AccessControl`).
- **Frontend:** React + Vite + TypeScript, React Router, Tailwind CSS, **ethers v6**, ví MetaMask.
- **Node.js 24**; quản lý gói bằng npm; hai `package.json` (gốc và `frontend/`).
- **Không** backend, IPFS, Docker, ERC-721: metadata là file JSON tĩnh trong `frontend/public/metadata/`.
- **Mạng:** Hardhat local (chainId 31337); Sepolia chỉ làm nếu còn thời gian.
- Giao diện tiếng Việt; tên biến/hàm/file bằng tiếng Anh.
- Môi trường chung: ghim Node (`.nvmrc`) + commit lockfile + cài bằng `npm ci`. Công cụ cần cài: `docs/02_ARCHITECTURE_AND_STACK.md` mục 8.
- **Hardhat 3 khác Hardhat 2** (cấu hình khai báo, ESM, kết nối mạng qua network manager). Phần lớn hướng dẫn trên mạng viết cho Hardhat 2: chỉ theo tài liệu chính thức của Hardhat 3.

## 4. Quy tắc bắt buộc

### Luôn làm

- Đọc spec liên quan **trước** khi viết code; bám đúng tên hàm, event, lỗi trong `03_SMART_CONTRACT_SPEC.md`.
- Mỗi hàm thay đổi trạng thái phải: kiểm tra quyền, kiểm tra tiền điều kiện, cập nhật trạng thái, **phát event**.
- Viết/cập nhật test cho mọi thay đổi contract (cả ca thành công lẫn ca bị từ chối).
- Kiểm tra tài liệu chính thức của Hardhat, OpenZeppelin, ethers trước khi dùng API — cú pháp thay đổi giữa các phiên bản lớn. Không đoán.
- Giữ thay đổi **nhỏ, đúng phạm vi tác vụ**; mô tả rõ file đã sửa.
- Cập nhật `docs/08_ROADMAP_TASKS.md` (tick việc đã xong, ghi nhật ký) sau mỗi tác vụ.
- Khi spec mơ hồ hoặc thiếu: **hỏi người dùng**, đừng tự quyết các vấn đề ảnh hưởng thiết kế.
- Dự án do **nhóm 3 người (A, B, C)** thực hiện, phân công ở `docs/08_ROADMAP_TASKS.md` mục 3. Đầu mỗi phiên, xác định người dùng là thành viên nào (hỏi nếu chưa rõ); chỉ làm việc thuộc phần của người đó; không sửa vùng `MODULE` của người khác hay phần dùng chung (kiểu dữ liệu, event, error, modifier) khi chưa được yêu cầu, mà báo người dùng để phối hợp.

### Không bao giờ làm

- Không tự đổi stack, kiến trúc hay spec. Muốn đổi → đề xuất lý do, chờ người dùng đồng ý, rồi cập nhật docs.
- Không commit private key, mnemonic, API key, file `.env`, hay danh sách mã bí mật của chai.
- Không dùng khóa/ví có tiền thật. Chỉ dùng tài khoản Hardhat local hoặc ví testnet riêng.
- Không lưu dữ liệu cá nhân hoặc mã bí mật dạng rõ lên chain (mọi thứ trên chain đều công khai và không xóa được).
- Không nới lỏng kiểm tra quyền, không bỏ `require`/custom error, không xóa hoặc vô hiệu hóa test chỉ để test "xanh".
- Không bịa tên thư viện, hàm, phiên bản hay kết quả chạy lệnh. Chưa chạy được thì nói rõ là chưa chạy.
- Không thêm tính năng ngoài phạm vi ("tiện tay làm luôn") khi chưa được yêu cầu.
- Không tự nâng/đổi phiên bản Node, Hardhat, OpenZeppelin hay sửa `package-lock.json` ngoài tác vụ được giao: ba máy phải giống nhau. Không tự thêm Docker/Dockerfile vào dự án.

## 5. Quy trình cho mỗi tác vụ

1. **Đọc**: `AGENTS.md` → `00` → spec liên quan → `08` (xem tiến độ).
2. **Lập kế hoạch ngắn**: liệt kê file sẽ tạo/sửa và cách kiểm tra. Với tác vụ lớn, chờ người dùng xác nhận.
3. **Làm**: code theo `07_CODING_CONVENTIONS.md`.
4. **Kiểm tra**: chạy compile + test (+ lint nếu có); sửa đến khi qua.
5. **Rà soát bảo mật** với `05_SECURITY_CHECKLIST.md` nếu đụng contract.
6. **Báo cáo**: tóm tắt thay đổi, cách chạy thử, giới hạn còn lại.
7. **Cập nhật** `08_ROADMAP_TASKS.md`.

## 6. Định nghĩa "hoàn thành" cho một tác vụ

- [ ] Code biên dịch không lỗi, không cảnh báo nghiêm trọng.
- [ ] Test liên quan có và đang qua; không làm hỏng test cũ.
- [ ] Mọi hàm ghi trạng thái có kiểm tra quyền + event.
- [ ] Không có secret trong repo (`git diff` sạch).
- [ ] Docs liên quan được cập nhật nếu hành vi thay đổi.
- [ ] Đã ghi nhật ký trong `08_ROADMAP_TASKS.md`.

## 7. Lệnh thường dùng

> Đã kiểm chứng thực tế trên Hardhat `3.24.0`, Node `v24.21.0`. Trên Windows PowerShell có chính sách chặn `.ps1`, thay `npm`/`npx` bằng `npm.cmd`/`npx.cmd`.

```bash
npm ci                                  # cài đúng phiên bản theo package-lock.json
npm run dev                             # chạy trọn gói 1 lệnh: node local -> deploy -> seed -> frontend Vite
npm run compile                         # biên dịch contract (solc 0.8.28)
npm test                                # chạy toàn bộ 37 test contract
npm run test:coverage                   # chạy test + báo cáo gas + coverage
npm run lint                            # lint Solidity (solhint)
npm run format:check                    # kiểm tra format (prettier)
npm run typecheck                       # kiểm tra kiểu TypeScript (root)
npm run node                            # khởi động mạng local (chainId 31337)
npm run deploy:localhost                # triển khai + cấp 4 role demo + sinh frontend/public/deployment.json
npm run seed:localhost                  # nạp dữ liệu demo (3 lô, 22 chai, xuất CSV vào private/)
cd frontend && npm ci && npm run dev    # chạy frontend dApp (Vite)
npm --prefix frontend run typecheck     # kiểm tra kiểu frontend
npm --prefix frontend run lint          # lint frontend (ESLint)
npm --prefix frontend run build         # build frontend production
```

## 8. Cách giao tiếp

- Trả lời bằng **tiếng Việt**; giữ nguyên thuật ngữ kỹ thuật tiếng Anh (smart contract, gas, event...).
- Cuối mỗi tác vụ nêu: *đã làm gì → file nào → cách kiểm tra → việc tiếp theo đề xuất*.
- Nếu một lệnh thất bại, trích lỗi thật và nguyên nhân dự đoán; không che giấu hoặc "làm tròn" kết quả.
