# 08 — Lộ trình, phân công & theo dõi tiến độ

> AI cập nhật file này sau mỗi tác vụ: tick `[x]` việc đã xong, thêm dòng vào **Nhật ký** (mục 4). Không đánh dấu xong nếu chưa chạy kiểm tra thật.
>
> Nhóm có **3 thành viên: A, B, C**. Mỗi việc có nhãn người phụ trách và điểm công sức, dạng `A·2` (thành viên A, 2 điểm). Thang điểm ước lượng: nhỏ = 1, vừa = 2, lớn = 3. Chi tiết cách chia ở mục 3.

## 1. Tổng quan các pha

| Pha | Mục tiêu | Kết quả chính |
|-----|----------|---------------|
| 0 | Khởi tạo | Repo chạy được, compile + test rỗng qua, `.gitignore` đúng |
| 1 | Contract lõi | Đủ hàm FR-01 → FR-09 + view, biên dịch sạch |
| 2 | Kiểm thử contract | Toàn bộ test ở `06_TESTING_GUIDE.md` qua, coverage ≥ 90% |
| 3 | Triển khai & dữ liệu demo | `deploy.ts`, `seed-demo.ts`, `generate-bottle-codes.ts`, `deployment.json` |
| 4 | Frontend cốt lõi | Kết nối ví, dashboard theo vai trò, ghi được lên chain |
| 5 | Tra cứu & chống giả | Trang `/verify`, QR, quét camera, timeline, cảnh báo |
| 6 | Hoàn thiện | Xử lý lỗi, responsive, README, rà soát bảo mật, (tùy chọn) Sepolia |
| 7 | Báo cáo & demo (làm sau cùng) | Báo cáo, slide, tập dượt demo |

## 2. Danh sách việc chi tiết

Quy ước ID: `T<pha>.<số>`; việc tách cho nhiều người có hậu tố chữ (`T1.2a`, `T1.2b`). Mỗi việc có tiêu chí chấp nhận (AC) để xác định "xong".

### Pha 0 — Khởi tạo
- [x] **T0.1** `B·1` Khởi tạo dự án Hardhat + TypeScript; ghi phiên bản vào `02_ARCHITECTURE_AND_STACK.md`. *AC:* compile và lệnh test chạy được.
- [x] **T0.2** `C·1` Cài OpenZeppelin; cấu hình solhint, prettier. *AC:* lint chạy được.
- [x] **T0.3** `A·1` Tạo `.gitignore`, `.env.example`, `README.md` khung. *AC:* không file nhạy cảm nào bị theo dõi.
- [ ] **T0.5** `B·1` Chốt môi trường chung: `.nvmrc` + `engines` trong `package.json`, commit `package-lock.json`, ghim phiên bản Hardhat/compiler/OpenZeppelin (xem `02` mục 8). *AC:* cả ba thành viên chạy `npm ci` + compile + test trên máy mình và cho kết quả giống nhau; mỗi người đã cài đủ công cụ ở `02` mục 8.2 và cấu hình MetaMask theo mục 8.3.
- [ ] **T0.4** *(cả nhóm, không tính điểm)* Xác nhận tech stack đã chốt (`AGENTS.md` mục 3, `02` mục 3). *AC:* cả nhóm đồng ý.

### Pha 1 — Contract lõi
> `B` làm **T1.1 trước tiên** và merge vào `main`; `A` và `C` tạo nhánh từ đó để thêm hàm vào vùng module của mình (xem mục 3.3).

- [x] **T1.1** `B·2` Khai báo kiểu dữ liệu, event, error, hằng số, modifier dùng chung theo spec; chia sẵn các vùng `MODULE` trong file. *AC:* biên dịch sạch.
- [x] **T1.2a** `B·1` AccessControl + cấp/thu hồi role (FR-01).
- [x] **T1.2b** `A·2` `registerBatch`, `advanceStage` (FR-02, FR-03).
- [x] **T1.3** `A·2` `registerBottles` (FR-04).
- [x] **T1.4** `B·2` Chứng nhận: `issueCertification`, `revokeCertification` (FR-05).
- [x] **T1.5** `C·3` Giao nhận: `shipBatch`, `cancelShipment`, `receiveBatch` (FR-06).
- [x] **T1.6a** `C·2` `recordCondition`, `markBottleSold` (FR-07, FR-08).
- [x] **T1.6b** `B·1` `recallBatch` (FR-09).
- [x] **T1.7a** `A·2` `getBatch`, `getBottle`, `getBottleReport`, `verifyBottle` (FR-10, FR-11).
- [x] **T1.7b** `B·1` `getCertifications`, `isCertificationValid`, `batchCount`, `bottleCount`.
- [x] **T1.8a** `A·1` Rà soát phần contract của `C` với `05_SECURITY_CHECKLIST.md`.
- [x] **T1.8b** `B·1` Rà soát phần contract của `A` với `05_SECURITY_CHECKLIST.md`.
- [x] **T1.8c** `C·1` Rà soát phần contract của `B` với `05_SECURITY_CHECKLIST.md`.

### Pha 2 — Kiểm thử contract
- [x] **T2.1** `B·1` Fixture dùng chung: `deployFixture`, `batchBottledFixture`, `batchAtRetailerFixture`.
- [x] **T2.2** `B·4` Test FR-01, FR-05, FR-09.
- [x] **T2.3** `A·5` Test FR-02, FR-03, FR-04, FR-10, FR-11.
- [x] **T2.4** `C·5` Test FR-06, FR-07, FR-08.
- [x] **T2.5** `C·2` Test bất biến, đường biên, kịch bản end-to-end.
- [x] **T2.6** `C·1` Báo cáo gas + coverage lưu vào phần báo cáo. *AC:* coverage ≥ 90%.

### Pha 3 — Triển khai & dữ liệu demo
> `B` hoàn thành **T3.1 sớm** (ngay khi contract compile được) để frontend có `deployment.json`.

- [x] **T3.1** `B·2` `deploy.ts`: deploy, cấp role cho 4 tài khoản demo, ghi `deployment.json` (địa chỉ, ABI, `chainId`, `deploymentBlock`) vào `frontend/public/`.
- [x] **T3.2** `A·2` `generate-bottle-codes.ts`: sinh mã ngẫu nhiên ≥ 128 bit, xuất CSV vào `private/`, xuất mảng hash.
- [x] **T3.3** `A·1` JSON metadata mẫu trong `frontend/public/metadata/` + script tính `keccak256` của file.
- [x] **T3.4** `C·2` `seed-demo.ts` theo `06_TESTING_GUIDE.md` mục 7.

### Pha 4 — Frontend cốt lõi
> Thứ tự: `B` làm **T4.1, T4.2** và `A` làm **T4.7** trước; sau đó `A` và `C` làm giao diện phần của mình.

- [x] **T4.1** `B·2` Khung Vite + routing + `WalletConnect` + kiểm tra mạng.
- [x] **T4.2** `B·2` Hook `useContract`, `useRoles`; dashboard theo vai trò (khung).
- [x] **T4.3** `B·1` Admin: cấp/thu hồi role.
- [x] **T4.4** `A·3` Producer: tạo lô, chuyển giai đoạn, đăng ký chai.
- [x] **T4.5** `B·2` Certifier: cấp/thu hồi chứng nhận.
- [x] **T4.6** `C·3` Distributor/Retailer: giao nhận, ghi điều kiện, đánh dấu bán.
- [x] **T4.7** `A·2` `TxButton`, `lib/errors.ts` (ánh xạ lỗi → tiếng Việt).

### Pha 5 — Tra cứu & chống giả
- [x] **T5.1** `A·3` Trang `/verify/:bottleId` đọc qua RPC công khai (không cần ví).
- [x] **T5.2** `A·1` Xác thực mã bí mật bằng `verifyBottle`.
- [x] **T5.3** `C·3` Timeline từ event log + đối chiếu hash metadata.
- [x] **T5.4** `C·2` Cảnh báo bổ sung (recall, chứng nhận hết hạn, chai chưa bán, nhiệt độ).
- [x] **T5.5** `A·2` `QRCard`: sinh/in QR; quét camera ở trang chủ.
- [x] **T5.6** `B·2` Trang `/batch/:id`.

### Pha 6 — Hoàn thiện
- [ ] **T6.1a** `A·1` Chạy checklist thủ công (`06_TESTING_GUIDE.md` mục 5) cho giao diện của `C`.
- [ ] **T6.1b** `B·1` Chạy checklist thủ công cho giao diện của `A`.
- [ ] **T6.1c** `C·1` Chạy checklist thủ công cho giao diện của `B`.
- [x] **T6.2a** `A·1` Responsive cho điện thoại + kiểm tra tương phản: trang của `A`.
- [x] **T6.2b** `B·1` Như trên: trang của `B`.
- [x] **T6.2c** `C·1` Như trên: trang của `C`.
- [x] **T6.3** `B·2` `README.md` đầy đủ; thử dựng lại từ máy sạch theo README.
- [x] **T6.4** `C·1` Rà soát bảo mật cuối (`05`), quét repo tìm secret.
- [ ] **T6.5** *(tùy chọn, không tính điểm)* Triển khai Sepolia, ghi địa chỉ và liên kết explorer — `B` phụ trách.

### Pha 7 — Báo cáo & demo *(làm sau cùng, khi project đã chạy xong)*
- [ ] **T7.1a** `A·1` Sơ đồ use case + luồng xác thực chai.
- [ ] **T7.1b** `B·1` Sơ đồ kiến trúc + sơ đồ dữ liệu.
- [ ] **T7.1c** `C·1` Sơ đồ trình tự + state machine.
- [ ] **T7.2a** `A·2` Báo cáo: chương 1, 2 và mục thiết kế cơ chế chống giả (chương 4).
- [ ] **T7.2b** `B·2` Báo cáo: chương 3, phần còn lại của chương 4, mục cài đặt contract (chương 5).
- [ ] **T7.2c** `C·2` Báo cáo: mục cài đặt frontend/script (chương 5), chương 6, 7, 8, 9, 10.
- [ ] **T7.3a** `A·1` Slide phần của `A`.
- [ ] **T7.3b** `B·1` Slide phần của `B` (và trang bìa, mục lục).
- [ ] **T7.3c** `C·1` Slide phần của `C` (và trang kết luận).
- [ ] **T7.4a** `A·1` Tập dượt demo phần của `A`.
- [ ] **T7.4b** `B·1` Tập dượt demo phần của `B`; chuẩn bị video dự phòng.
- [ ] **T7.4c** `C·1` Tập dượt demo phần của `C`.

## 3. Phân công nhóm

### 3.1 Ba mảng việc

Chia theo **lát dọc**: mỗi người phụ trách một nhóm chức năng từ contract → test → giao diện → báo cáo. Nhờ vậy ai cũng nắm toàn bộ ngăn xếp công nghệ và giải thích được khi bảo vệ.

| | Thành viên | Mảng việc | FR phụ trách | Điểm |
|---|-----------|-----------|--------------|------|
| A | `<Tên TV1>` | **Sản xuất & Chống giả**: lô, chai, mã bí mật, QR, trang tra cứu | FR-02, 03, 04, 10, 11, 13 | 34 |
| B | `<Tên TV2>` | **Nền tảng, Phân quyền & Chứng nhận**: khung dự án, role, chứng nhận, thu hồi, deploy, khung frontend | FR-01, 05, 09 | 35 |
| C | `<Tên TV3>` | **Logistics, Bán lẻ & Lịch sử**: giao nhận, điều kiện bảo quản, bán chai, timeline, dữ liệu demo | FR-06, 07, 08, 12 | 33 |

Điểm công sức là **ước lượng ban đầu** (tổng 102 điểm: A 34, B 35, C 33). Nếu thấy lệch trong thực tế, đổi người phụ trách một vài việc và ghi vào Nhật ký (mục 4).

### 3.2 Việc chéo giữa các thành viên

- **Rà soát code (review) theo vòng:** `B` review code của `A`, `C` review `B`, `A` review `C`. Cùng vòng này dùng cho rà soát bảo mật (T1.8), kiểm thử thủ công (T6.1) và review pull request.
- **Báo cáo và slide:** mỗi người viết/làm phần thuộc mảng của mình, `B` ghép và thống nhất văn phong.
- **Mỗi người phải tự chạy được toàn bộ hệ thống** (node → deploy → seed → frontend) trên máy của mình.

### 3.3 Quy tắc phối hợp

1. **Thứ tự phụ thuộc:** T0.x → `B` làm T1.1 và merge vào `main` → `A`, `C` thêm hàm của mình. `B` làm T3.1 sớm để cả nhóm có `deployment.json`. Frontend: `B` (T4.1, T4.2) và `A` (T4.7) xong trước khi `A`, `C` làm giao diện riêng. Trong lúc chờ, có thể viết test theo spec hoặc viết script.
2. **Contract chỉ có một file nên dễ xung đột khi merge.** Chia file thành các vùng bằng comment:
   ```solidity
   // ===== MODULE: PRODUCTION (A) =====
   // ===== MODULE: ACCESS & CERTIFICATION & RECALL (B) =====
   // ===== MODULE: LOGISTICS & SALE (C) =====
   ```
   Mỗi người chỉ sửa vùng của mình. Phần dùng chung (kiểu dữ liệu, event, error, hằng số, modifier) do `B` giữ: ai cần thêm/đổi thì tạo pull request nhỏ riêng, báo cả nhóm và cập nhật `03_SMART_CONTRACT_SPEC.md` cùng lúc.
3. **Nhánh & pull request:** mỗi người làm trên nhánh riêng (`feat/<tên>-<việc>`), PR nhỏ, có ít nhất một người review theo vòng ở mục 3.2, merge vào `main` khi test qua. Chi tiết trong `07_CODING_CONVENTIONS.md`.
4. **Họp ngắn cuối mỗi pha (khoảng 15 phút):** chốt tích hợp, cập nhật bảng tiến độ, chuyển việc nếu có người quá tải.
5. **Môi trường chung:** cả nhóm cài đúng phiên bản Node theo `.nvmrc`, luôn dùng `npm ci`, không tự nâng phiên bản thư viện. Muốn nâng → báo `B`, cập nhật lockfile và bảng phiên bản trong `02`. Danh sách công cụ cần cài và cách cấu hình MetaMask: `02` mục 8.2–8.3.
6. **Khi làm việc với AI:** mỗi người mở phiên riêng và nói rõ mình là `A`, `B` hay `C` (xem mẫu prompt ở `10_PROMPT_TEMPLATES.md`). AI chỉ làm việc thuộc phần của người đó và không sửa vùng của người khác nếu chưa được yêu cầu.

### 3.4 Phân vai khi demo

Đánh số theo kịch bản trong `09_DEMO_AND_REPORT.md` mục 1.

| Bước demo | Người trình bày |
|-----------|-----------------|
| 1, 12 (mở đầu, tóm tắt) | Cả nhóm luân phiên (đề xuất `B` mở đầu, `C` tóm tắt) |
| 2, 4, 9, 10 (cấp role, chứng nhận, sai quyền, recall) | `B` |
| 3, 7, 8 (tạo lô và chai, người mua quét QR, sai mã) | `A` |
| 5, 6, 11 (giao nhận, bán chai, sửa metadata) | `C` |

## 4. Nhật ký tiến độ

> Mới nhất ở trên cùng. Mỗi dòng: ngày — ai/AI — việc (ID) — kết quả kiểm tra — vấn đề còn tồn. Ghi cả các lần đổi người phụ trách.

| Ngày | Ai | Việc | Kết quả kiểm tra | Tồn đọng |
|------|----|------|------------------|----------|
| 2026-12-27 | B / AI | Sửa 4 lỗi nhỏ (`README.md`, `Verify.tsx`, format) | Sửa lệnh `git clone`/`cd Truy_Xuat_Ruou`, đổi lệnh `generate-bottle-codes.ts` sang tham số có tên (`--count`, `--start-id`, `--batch`), dùng `secretInput.trim().toLowerCase()` khi gọi `verifyBottle`, chạy `npm run format` & `format:check` (đạt; `contracts/WineTraceability.sol`, `hardhat.config.ts`, `scripts/seed-demo.ts`, `test/WineTraceability.test.ts` chỉ đổi CRLF→LF), `npm test` (37 passing), `frontend` `typecheck`/`lint`/`build` (0 lỗi, 0 cảnh báo, build `919ms`) | Chờ xác nhận commit/push; các mục xác nhận thủ công `T0.4`/`T0.5`/`T6.1a–c` |
| 2026-12-12 | B / AI | T1.8a (đổi từ A sang B) | Rà soát bảo mật `MODULE: LOGISTICS & SALE (C)` (`shipBatch`, `cancelShipment`, `receiveBatch`, `recordCondition`, `markBottleSold`) theo `05_SECURITY_CHECKLIST.md`: đạt toàn bộ (phân quyền chặt, giao nhận 2 bước, không mutate storage ở `recordCondition`, kiểm tra `recalled`/`inTransit`/đầu vào đầy đủ); đồng thời thêm `scripts/dev-local.mjs` (`npm run dev`) chạy trọn gói 1 lệnh | Còn test thủ công trên trình duyệt (`T6.1a`, `T6.1b`, `T6.1c`) và chốt `T0.4`/`T0.5` |
| 2026-12-12 | B / AI | T2.1, T6.3 | Hoàn thiện `README.md` đầy đủ (cài đặt `npm ci`, luồng `node → deploy:localhost → seed:localhost → frontend`, MetaMask, tài khoản demo, test/coverage/lint/script), cập nhật `docs/AGENTS.md` mục 7, thêm script `seed:localhost` và `test:coverage` vào `package.json`. Chạy kiểm chứng thật trọn luồng `hardhat node` → `deploy:localhost` → `seed:localhost` (2 lần xác nhận idempotent) → `npm run test:coverage` (**37 passing**, coverage 100%), `npm run format:check`, `npm run typecheck`, `frontend` `typecheck`/`lint`/`build` đều qua; `private/` và `deployment.json` được `.gitignore` bỏ qua đúng | B còn `T6.1b` (kiểm thử thủ công giao diện A trên trình duyệt với MetaMask), xác nhận chốt `T0.4`/`T0.5` cả nhóm, tùy chọn `T6.5` (Sepolia) và Pha 7 (báo cáo & demo) |
| 2026-12-12 | C / AI | T3.4, T4.6, T5.3, T5.4, T6.2c, T6.4 (và kiểm tra code/RPC cho T6.1c) | Hoàn thành `scripts/seed-demo.ts` (3 lô Bottled/Aging/Recalled, 22 chai, idempotent, xuất bảng mã ra `private/`), `LogisticsPanel.tsx` + tích hợp `Dashboard.tsx` & `shipBatch`/`cancelShipment` ở `ProducerPanel.tsx`, tách `AddressText.tsx`, `Timeline.tsx` (kèm vai trò diễn viên), `BatchWarnings.tsx`, `lib/traceability.ts` cho `Verify.tsx` & `BatchDetail.tsx`. Chạy kiểm tra thật trên node local + `deploy.ts` + `seed-demo.ts` (2 lần kiểm idempotent) + `vite preview` + RPC verify (`Authentic=3`, `CodeMismatch=1`, `BatchRecalled=2`, `NotFound=0`, metadata hash khớp); `npm test` (37 passing), `npm run typecheck`, `frontend` `typecheck`/`lint`/`build` (0 lỗi, 0 cảnh báo), quét secret & lịch sử git sạch | `T6.1c` (cần người dùng bấm thử tương tác MetaMask thực tế trên trình duyệt theo `06_TESTING_GUIDE.md` mục 5), các việc còn lại của A/B, và Pha 7 (báo cáo & demo) |
| 2026-12-12 | C / AI | T2.4, T2.5, T2.6 | Bổ sung `batchAtRetailerFixture` và 13 test mới cho FR-06, FR-07, FR-08, 8 bất biến, giới hạn byte UTF-8 (128/129) và kịch bản E2E trong `test/WineTraceability.test.ts`; lưu bảng số liệu gas & coverage thật vào `docs/09_DEMO_AND_REPORT.md` mục 5; `npx hardhat test --gas-stats --coverage` (**37 passing**, Line/Statement coverage **100.00%**, bytecode `22768` bytes), `npm run typecheck`, `npx prettier --check --end-of-line auto .` đều qua sạch | Pha 3 (`T3.4`: `scripts/seed-demo.ts`), Pha 4 (`T4.6`), Pha 5 (`T5.3`, `T5.4`), Pha 6 (`T6.1c`, `T6.2c`, `T6.4`), Pha 7; `T2.1` của B có thể tick xong vì `batchAtRetailerFixture` đã hoàn thiện |
| 2026-12-12 | C / AI | T1.5, T1.6a, T1.8c | Hoàn thành `shipBatch`, `cancelShipment`, `receiveBatch`, `recordCondition`, `markBottleSold` trong `MODULE: LOGISTICS & SALE (C)` và rà soát bảo mật Module B đạt `05_SECURITY_CHECKLIST.md`; bật `optimizer` (`runs: 200`) trong `hardhat.config.ts` do bytecode vượt 24576 bytes khi đủ 3 module; `npm run compile` (solc 0.8.28, 0 cảnh báo), `npm test` (24 passing), `npm run lint` (0 errors, 0 cảnh báo mới), `npm run typecheck` đều qua | Pha 2 (`T2.4`, `T2.5`, `T2.6`): test FR-06/07/08, bất biến, E2E, gas & coverage; Pha 3 (`T3.4`), Pha 4 (`T4.6`), Pha 5 (`T5.3`, `T5.4`), Pha 6 (`T6.1c`, `T6.2c`, `T6.4`), Pha 7 |
| 2026-12-08 | B / AI | T1.8b, T2.1 (một phần), T2.2, T4.3, T4.5, T5.6, T6.2b | Rà soát bảo mật Module A đạt `05_SECURITY_CHECKLIST.md`; `npx hardhat test` (24 passing), `npm run format:check`, `npm run typecheck`, `npm --prefix frontend run typecheck`, `lint` (0 errors, 0 warnings), `build` (`tsc -b && vite build`, 348ms) đều qua sạch | T2.1 còn `batchAtRetailerFixture` chờ C xong T1.5; T6.1b (test thủ công UI của A), T6.3 (README đầy đủ sau khi C xong T3.4), Pha 7 |
| 2026-12-08 | A / AI | T1.2b, T1.3, T1.7a, T2.3, T3.2, T3.3, T4.4, T4.7, T5.1, T5.2, T5.5, T6.2a | `npm run compile` (solc 0.8.28), `npm test` (18 passing), `npm run lint` (0 errors, 0 cảnh báo ở module A), `npm run format:check`, `npm run typecheck`, `node scripts/hash-metadata.ts`, `node scripts/generate-bottle-codes.ts`, `npm --prefix frontend run typecheck`, `lint` (0 errors), `build` (Vite 8.4.1) đều qua; `private/` được `.gitignore` bỏ qua đúng | `T1.8a`, `T6.1a` và nút `shipBatch` trong ProducerPanel chờ `C` xong phần contract/UI (`T1.5`, `T4.6`, `T5.3`, `T5.4`); test `BatchInTransit` trên `advanceStage` chờ `shipBatch` ở `T1.5`; Pha 7 làm sau cùng |
| 2026-12-07 | B / AI | T4.2 | `npm --prefix frontend run typecheck`, `lint`, `build` đều qua sạch (0 lỗi, 0 cảnh báo) | Tiếp theo: T4.3 (Admin panel), T4.5 (Certifier panel), T5.6 (`/batch/:id`) |
| 2026-12-07 | B / AI | T4.1 | `npm --prefix frontend run typecheck`, `lint`, `build` (Vite 8.4.1, React 19.3.1, Tailwind 4.3.5, ethers 6.17.0) đều qua sạch | Tiếp theo: T4.2 (`useContract`, `useRoles`, khung Dashboard theo vai trò) và T4.3 (Admin panel) |
| 2026-12-07 | B / AI | T3.1 | `npx hardhat run scripts/deploy.ts` (deploy + cấp 4 role demo + ghi `frontend/public/deployment.json`), `npx hardhat test` (6 passing), `npm run format:check`, `npm run typecheck` đều qua; `deployment.json` được `.gitignore` bỏ qua đúng | Có thể làm tiếp T4.1–T4.2 (khung frontend + hook) trong lúc chờ A và C xong Pha 1 |
| 2026-12-07 | B / AI | T1.2a, T1.4, T1.6b, T1.7b | `npx hardhat compile` (solc 0.8.28), `npx hardhat test` (6 passing), `npm run lint` (0 errors), `npm run format:check`, `npm run typecheck` đều qua | T1.8b chờ A hoàn thành code contract (T1.2b, T1.3, T1.7a); test đầy đủ cho FR-05 & FR-09 (có lô thật) sẽ làm ở T2.2 sau khi có `registerBatch` |
| 2026-12-07 | B / AI | T1.1 | `npx hardhat compile` (solc 0.8.28), `npx hardhat test` (2 passing), `npm run lint` (0 errors), `npm run format:check`, `npm run typecheck` đều qua | Các hàm ghi/đọc của A, B, C ở Pha 1 |
| 2026-12-07 | B / AI | T0.2, T0.3, T0.5 (cập nhật OpenZeppelin) | `npm run lint` (0 errors, 2 warnings ở contract rỗng), `npm run format:check`, `npm run typecheck`, `npx hardhat compile`, `npx hardhat test` (1 passing) đều qua; `git status` sạch | T0.4 (cả nhóm xác nhận tech stack) & T0.5 (A và C chạy `npm ci` + compile + test + cấu hình MetaMask trên máy họ) |
| 2026-12-06 | B / AI | T0.1, T0.5 (phần B) | `npx hardhat compile` (solc 0.8.28), `npx hardhat test` (1 passing), `npx tsc --noEmit` đều qua | T0.5 còn chờ C cài & ghim OpenZeppelin (T0.2), và cả A & C chạy `npm ci` + compile + test + cấu hình MetaMask trên máy của họ |

## 5. Quyết định đã chốt

- Nhóm 3 người, chia theo ba mảng A/B/C ở mục 3.1.
- Tech stack: xem `02_ARCHITECTURE_AND_STACK.md` mục 3 (Hardhat 3, OpenZeppelin 5.x, React + Vite + ethers v6, Node 24).
- Không dùng Docker, backend, IPFS, ERC-721. Sepolia (T6.5) tùy chọn, chỉ làm cuối.
- Đồng nhất môi trường giữa 3 máy bằng ghim phiên bản + lockfile (T0.5).
- Chưa xét hình thức nộp, hạn nộp, lịch bảo vệ: nhóm tập trung hoàn thành project; Pha 7 làm sau cùng.

**Vấn đề mở:** không còn.
