---
trigger: always_on
description: Viết code xong phải viết test; cách chạy test và đẩy code của InviteMe FrontEnd
---

# Viết code xong phải có test (FrontEnd)

## Quy tắc chính

1. **Viết code xong phải viết test, trong cùng lần làm và cùng commit.** Chưa có test thì chưa được coi là xong.
2. **Sửa lỗi:** viết test tái hiện lỗi trước, thấy nó đỏ, rồi mới sửa cho xanh.
3. **Test phải kiểm nghiệp vụ**, không chỉ kiểm "không báo lỗi". Mỗi thay đổi cần ít nhất:
   - một trường hợp đúng;
   - một trường hợp sai hoặc ở ngưỡng (rỗng, 0, quá hạn mức, không đủ quyền);
   - trường hợp vừa gây lỗi, nếu là sửa lỗi.
4. **Test cũ bị đỏ thì tìm nguyên nhân trước.** Nghiệp vụ đã đổi có chủ đích thì sửa test theo code chính. Code chạy sai thì sửa code. Không rõ thì hỏi người phụ trách.
5. **Không làm test xanh bằng cách** xóa test, bỏ qua test, nới lỏng điều kiện kiểm tra, hay viết code riêng để chiều test.
6. **Chỉ báo "xong" khi đã chạy lệnh và thấy kết quả.** Ghi rõ số test qua, số test lỗi và phần chưa kiểm được.

Không cần test mới khi chỉ sửa tài liệu, chính tả, định dạng hoặc màu sắc. Khi đó ghi lý do trong pull request.

## Đặt test ở đâu

- Test nằm trong `tests/<ten-tinh-nang>.test.ts`, dùng `node:test` và `node:assert/strict` như các file có sẵn. Không thêm thư viện test khác khi chưa thống nhất với nhóm.
- Tách phần tính toán, kiểm tra dữ liệu nhập và chuyển đổi dữ liệu ra `src/features/<tinh-nang>/lib` để test được, không để lẫn trong component.
- Gọi API mới thì test cả dữ liệu gửi đi, dữ liệu nhận về và lúc API báo lỗi.
- Thêm chữ trên giao diện thì thêm đủ cả `src/i18n/locales/vi` và `src/i18n/locales/en`.
- Đổi giao diện thì mở trình duyệt xem ở cỡ máy tính và điện thoại (390px), gồm lúc đang tải, lúc trống và lúc lỗi.

## Lệnh chạy

```bash
npx tsx --test tests/ten-tinh-nang.test.ts   # chạy riêng phần vừa sửa
npm run check                                # eslint, kiểu dữ liệu, toàn bộ test, định dạng
npm run build                                # trước khi mở pull request
```

**Repo này chưa có GitHub tự chạy test**, nên phải tự chạy `npm run check` trên máy và ghi kết quả vào pull request.

## Trước khi đẩy lên Git

- [ ] Có test cho phần vừa viết, và đã chạy qua.
- [ ] `npm run check` và `npm run build` không lỗi.
- [ ] Đã xem `git diff`; chỉ `git add` đúng file của mình, không dùng `git add .`.
- [ ] Không có `.env.local`, mật khẩu, khóa API hay dữ liệu khách thật.
- [ ] Làm trên nhánh riêng rồi mở pull request, không đẩy thẳng lên `main`.
- [ ] Pull request ghi: đã đổi gì, test nào kiểm, kết quả chạy, phần chưa kiểm được. Đổi giao diện thì kèm ảnh.

Trợ lý AI chỉ commit hoặc push khi người dùng yêu cầu.
