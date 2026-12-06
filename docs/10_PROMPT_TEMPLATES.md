# 10 — Mẫu prompt (dành cho người dùng)

> File này dành cho **bạn**, không phải cho AI. Sao chép mẫu, thay phần trong `<...>`. Mẹo chung: mỗi lần chỉ giao **một tác vụ nhỏ** có tiêu chí xong rõ ràng (dùng ID trong `08_ROADMAP_TASKS.md`).

## 1. Khởi động phiên làm việc

```
Hãy đọc AGENTS.md, rồi docs/00_COURSE_REQUIREMENTS.md và docs/08_ROADMAP_TASKS.md.
Tôi là thành viên <A/B/C> của nhóm (xem mục 3 của docs/08).
Tóm tắt lại trong 5–7 dòng: dự án làm gì, đang ở pha nào, các việc còn lại của riêng tôi
và việc nào nên làm tiếp theo (kể cả việc đang chờ người khác).
Chưa viết code. Nếu thấy thiếu thông tin hoặc mâu thuẫn giữa các file, hãy hỏi tôi.
```

## 2. Giao một tác vụ

```
Làm tác vụ <T1.5> trong docs/08_ROADMAP_TASKS.md.
Đọc docs/03_SMART_CONTRACT_SPEC.md và docs/05_SECURITY_CHECKLIST.md trước.
Trước khi code, nêu kế hoạch ngắn: file sẽ tạo/sửa và cách kiểm tra. Chờ tôi đồng ý.
Sau khi xong: chạy compile + test, báo kết quả thật, cập nhật nhật ký ở 08.
```

## 3. Viết contract theo spec

```
Triển khai hàm <shipBatch> trong contracts/WineTraceability.sol đúng theo mục 4 của
docs/03_SMART_CONTRACT_SPEC.md (tiền điều kiện, tác dụng, event, custom error).
Không thêm hàm hoặc đổi tên ngoài spec. Nếu spec thiếu/mơ hồ, hỏi tôi trước.
```

## 4. Viết test

```
Viết test cho <FR-06> theo docs/06_TESTING_GUIDE.md mục 3, dùng fixture đã có.
Kiểm tra cả event, trạng thái và đúng custom error ở các ca bị từ chối.
Chạy test và báo số ca qua/lỗi. Không sửa contract để test qua; nếu nghi contract sai, báo tôi.
```

## 5. Rà soát bảo mật

```
Rà soát contracts/WineTraceability.sol theo docs/05_SECURITY_CHECKLIST.md.
Trả bảng: mục checklist → đạt / không đạt / không áp dụng → bằng chứng (dòng code/test).
Chỉ liệt kê vấn đề thật, kèm mức độ và đề xuất sửa. Chưa sửa gì cho đến khi tôi duyệt.
```

## 6. Sửa lỗi

```
Lệnh <npx hardhat test> báo lỗi sau (dán nguyên văn, không rút gọn):
<log lỗi>
Hãy tìm nguyên nhân gốc trước, giải thích ngắn gọn, rồi mới đề xuất sửa.
Không sửa bằng cách bỏ kiểm tra quyền hoặc xóa/vô hiệu hóa test.
```

## 7. Làm frontend

```
Làm <T5.1> theo docs/04_FRONTEND_SPEC.md mục 3 (trang /verify/:bottleId).
Đọc địa chỉ và ABI từ /deployment.json (tải lúc chạy, file nằm ở frontend/public/), không hard-code.
Cần đủ trạng thái loading/lỗi, tiếng Việt, hiển thị tốt trên điện thoại.
Xong thì liệt kê các mục trong checklist thủ công (06, mục 5) tôi cần tự thử.
```

## 8. Cập nhật tài liệu khi đổi thiết kế

```
Tôi muốn đổi: <mô tả thay đổi, ví dụ: thêm ERC-721 cho từng chai>.
Hãy phân tích ảnh hưởng tới các docs 01–06 và đề xuất chỉnh sửa cụ thể.
Chưa sửa code. Sau khi tôi đồng ý mới cập nhật docs, rồi code.
```

## 9. Viết báo cáo

```
Viết mục <4.3 Thiết kế phân quyền> của báo cáo theo dàn ý trong docs/09_DEMO_AND_REPORT.md.
Dựa trên spec và code thật của dự án; không bịa số liệu hay tính năng chưa có.
Văn phong học thuật, tiếng Việt. Đề xuất sơ đồ Mermaid nếu cần.
```

## 10. Kiểm tra trước khi nộp

```
Rà soát toàn dự án trước khi nộp:
1) quét secret (private key, mnemonic, .env, thư mục private/) trong repo và lịch sử git;
2) chạy toàn bộ test và nêu kết quả thật;
3) đối chiếu từng FR trong docs/01 với code/test — mục nào chưa có;
4) đối chiếu README: làm theo từng bước trên máy sạch có chạy được không;
5) liệt kê TODO/console.log còn sót.
Trả báo cáo ngắn, chưa sửa gì.
```

## 11. Khi AI làm sai hướng

Dán câu này để kéo AI về đúng quy trình:

```
Dừng lại. Hãy đọc lại AGENTS.md mục 4 và 5, sau đó nói rõ bạn vừa làm gì lệch quy tắc nào,
rồi đề xuất cách quay lại đúng phạm vi tác vụ. Chưa chạy thêm lệnh nào.
```
