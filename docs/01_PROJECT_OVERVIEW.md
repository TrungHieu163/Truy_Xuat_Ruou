# 01 — Tổng quan dự án

## 1. Bài toán

Rượu vang cao cấp có giá trị lớn nên bị làm giả, đổ rượu rẻ vào chai thật, bảo quản sai điều kiện hoặc bán qua kênh không chính hãng. Cơ sở dữ liệu tập trung do một bên quản lý khó thuyết phục người mua vì bên đó có thể sửa dữ liệu.

**Giải pháp:** ghi các mốc quan trọng của vòng đời lô rượu/chai lên blockchain. Dữ liệu đã ghi không thể sửa hoặc xóa âm thầm, nhiều bên cùng tham gia với quyền hạn riêng, và người tiêu dùng tự kiểm chứng được.

## 2. Mục tiêu

1. Ghi nhận minh bạch vòng đời: sản xuất → kiểm định → vận chuyển → bán lẻ.
2. Phân quyền chặt chẽ: mỗi vai trò chỉ làm được việc của mình.
3. Xác thực chai thật/giả bằng mã bí mật gắn trên chai (chỉ lưu hash trên chain).
4. Tra cứu công khai qua QR, không cần ví.
5. Cảnh báo khi lô bị thu hồi hoặc chứng nhận hết hạn/bị thu hồi.

## 3. Vai trò (actors)

| Vai trò | Hằng số role trong contract | Việc chính |
|---------|-----------------------------|-----------|
| Quản trị | `DEFAULT_ADMIN_ROLE` | Cấp/thu hồi vai trò; thu hồi (recall) lô khi cần |
| Nhà sản xuất (vườn nho/hầm rượu) | `PRODUCER_ROLE` | Tạo lô, cập nhật giai đoạn sản xuất, đăng ký chai, recall lô của mình |
| Cơ quan kiểm định | `CERTIFIER_ROLE` | Cấp/thu hồi chứng nhận cho lô |
| Nhà phân phối / vận chuyển | `DISTRIBUTOR_ROLE` | Nhận hàng, ghi điều kiện bảo quản, chuyển tiếp |
| Nhà bán lẻ | `RETAILER_ROLE` | Nhận hàng, ghi điều kiện bảo quản, đánh dấu chai đã bán |
| Người tiêu dùng | (không cần ví/role) | Quét QR, xem lịch sử, xác thực chai |

## 4. Thuật ngữ

| Thuật ngữ | Giải thích |
|-----------|-----------|
| Lô (batch) | Một mẻ rượu cùng niên vụ, giống nho, vùng sản xuất |
| Chai (bottle) | Đơn vị bán lẻ, có ID riêng và mã bí mật riêng |
| Niên vụ (vintage) | Năm thu hoạch nho |
| Appellation (AOC/DOC...) | Vùng sản xuất được bảo hộ tên gọi xuất xứ |
| ABV | Nồng độ cồn theo thể tích (%) |
| Custodian | Bên đang giữ hàng hợp lệ tại thời điểm hiện tại |
| Recall | Thu hồi lô vì lỗi chất lượng/nghi vấn |
| Mã bí mật (secret code) | Chuỗi ngẫu nhiên in giấu trên chai; chain chỉ lưu `keccak256(secret)` |

## 5. Phạm vi

### Trong phạm vi (bắt buộc)

Các yêu cầu chức năng (FR) dưới đây là mã tham chiếu cho code, test và báo cáo. Ghi ID vào comment/test khi triển khai.

| ID | Yêu cầu | Vai trò |
|----|---------|---------|
| FR-01 | Cấp/thu hồi vai trò cho địa chỉ ví | Admin |
| FR-02 | Đăng ký lô rượu (thông tin cơ bản + hash metadata) | Producer |
| FR-03 | Cập nhật giai đoạn sản xuất, chỉ tiến về phía trước: Harvested → Fermenting → Aging → Bottled | Producer |
| FR-04 | Đăng ký chai (danh sách hash mã bí mật) cho lô đã đóng chai | Producer |
| FR-05 | Cấp và thu hồi chứng nhận cho lô | Certifier |
| FR-06 | Chuyển giao hai bước: bên giữ hàng gửi (ship), bên nhận xác nhận (receive); có thể hủy gửi | Producer/Distributor/Retailer |
| FR-07 | Ghi nhận điều kiện bảo quản (nhiệt độ, độ ẩm, vị trí, ghi chú) | Custodian |
| FR-08 | Đánh dấu chai đã bán | Retailer |
| FR-09 | Thu hồi (recall) lô kèm lý do | Producer của lô / Admin |
| FR-10 | Tra cứu công khai chai/lô: thông tin, timeline, chứng nhận, trạng thái | Mọi người |
| FR-11 | Xác thực chai bằng mã bí mật | Mọi người |
| FR-12 | Hiển thị timeline sự kiện từ event log | Frontend |
| FR-13 | Sinh và in QR cho từng chai | Producer (frontend) |

### Ngoài phạm vi (mặc định — chỉ làm khi người dùng yêu cầu)

- Thanh toán, mua bán token/ETH.
- NFT (ERC-721) cho từng chai.
- Backend/server riêng, cơ sở dữ liệu off-chain.
- Tích hợp IoT thật, oracle, đa chuỗi.
- KYC danh tính người dùng.

## 6. Yêu cầu phi chức năng

| ID | Yêu cầu |
|----|---------|
| NFR-01 | Mọi thay đổi trạng thái đều phát event có `indexed` hợp lý để dựng lịch sử |
| NFR-02 | Không vòng lặp không giới hạn trong hàm ghi; giới hạn kích thước mảng và độ dài chuỗi |
| NFR-03 | Test contract đạt coverage dòng ≥ 90% (mục tiêu) |
| NFR-04 | Chạy toàn bộ hệ thống local bằng vài lệnh được ghi trong README |
| NFR-05 | Giao diện tiếng Việt, hiển thị lỗi giao dịch dễ hiểu |
| NFR-06 | Không có secret trong repo |

## 7. Kịch bản sử dụng tiêu biểu

1. Admin cấp vai trò cho 4 ví: producer, certifier, distributor, retailer.
2. Producer tạo lô "Grand Cru 2018", chuyển qua các giai đoạn đến Bottled, đăng ký 50 chai.
3. Certifier cấp chứng nhận cho lô.
4. Producer gửi lô cho distributor; distributor xác nhận nhận hàng, ghi nhiệt độ vận chuyển.
5. Distributor gửi tiếp cho retailer; retailer nhận hàng.
6. Retailer đánh dấu một chai đã bán.
7. Người mua quét QR, thấy toàn bộ lịch sử, nhập mã bí mật và nhận kết quả "Chính hãng".
8. (Ca xấu) Người dùng nhập sai mã → "Nghi giả". Lô bị recall → mọi chai hiển thị cảnh báo.
