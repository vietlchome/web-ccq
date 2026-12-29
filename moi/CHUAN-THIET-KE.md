# Chuẩn thiết kế của web

Hai kiểu đã chốt ngày 29/12/2026, chọn từ kho mẫu Open Design (github.com/nexu-io/open-design):
- **A, nền sáng**: nền xám xanh nhạt, thẻ sáng không viền bo 20, nút tròn, xanh dương là màu bấm. Theo tinh thần Coinbase.
- **C, nền tối**: gần đen, không thẻ nổi, ngăn bằng đường mảnh, nút bo 8, nút chính màu trắng. Theo tinh thần Linear.

Màu, bo góc, kiểu thẻ và nút nằm trong `giao-dien.css` (nạp sau cùng). Cỡ chữ và khoảng cách theo thang Radix Themes.
Trước khi thêm hay sửa giao diện, đọc file này. Sửa xong chạy `node test-giao-dien.js`.

## Cỡ chữ (chỉ dùng biến, không ghi số px)
| Biến | Dùng cho |
|---|---|
| `--t12` | Nhãn trạng thái, chú thích rất nhỏ, dấu ? |
| `--t14` | Chữ phụ, nhãn ô nhập, bảng, nút |
| `--t16` | Chữ thường, số trong ô nhập, tên mã, tiêu đề khối |
| `--t18` | Số liệu của một mã, số phụ đi kèm số lớn |
| `--t20` | Tiêu đề phần, tiêu đề hộp thoại |
| `--t24` | Số chính trong ô kết quả |
| `--t28` | Tên mã, tiêu đề trang |
| `--t35` | Tổng giá trị. Mỗi trang nhiều nhất một số cỡ này. Riêng Tổng giá trị ở trang chung là 52 |

Độ đậm: 400 chữ thường, 500 nút, 600 tiêu đề và số chính.

## Khoảng cách
4, 8, 12, 16, 24, 32, 40, 48. Trong thẻ đệm 24, trên điện thoại 16. Giữa hai phần cách 24 trở lên.

## Bo góc
`--r4` nhãn trạng thái, thanh biểu đồ. `--r8` nút và ô nhập. `--r12` ô nhập, khối nhỏ. `--rc` thẻ và hộp thoại (sáng 20, tối 12). `--rb` nút (sáng tròn hẳn, tối 8).

## Chiều cao
Nút và ô nhập 40. Nút nhỏ lọc nhanh 32. Thanh trang 48. Trên màn hình cảm ứng, nút nhỏ thành 40.

## Màu (mỗi màu một nghĩa)
| Màu | Nghĩa |
|---|---|
| Xanh lá | Lãi, giá rẻ, đã đủ, nên mua |
| Đỏ | Lỗ, thiếu tiền, sai |
| Vàng | Nhắc nhở, chưa làm |
| Xanh dương | Bấm được, đang chọn |
| Cam, tím | Chỉ cho đường EMA200 ngày, EMA200 tuần |

Chữ và nền phải tương phản từ 4,5 trở lên, cả nền sáng lẫn tối.

## Thành phần
- **Thẻ** (`.card`): mỗi phần của trang là một thẻ. Không đặt thẻ có viền trong thẻ, khối con dùng nền `--tile`.
- **Trang chung của sổ**: tổng giá trị và biểu đồ, kỳ này cần mua, tiền dự phòng, bảng tài sản. Bấm một mã để vào trang của mã đó.
- **Nút**: mỗi khối nhiều nhất một nút xanh đặc. Việc phụ dùng nút viền. Việc nhỏ dùng chữ gạch chân.
- **Ô số liệu**: nhãn 14, số 24, một dòng giải thích 14. Mỗi ô một ý, không lặp số đã có ở ô khác.
- **Danh sách chọn**: dòng đang chọn có nền xanh dương nhạt và vạch xanh bên trái.
- **Nhãn trạng thái**: chữ 12, bo 4, viết ngắn, ví dụ "Mua x5", "Quên 1 kỳ".
- **Giải thích**: để trong dấu ?, không để đoạn dài trên trang.

## Chữ
Tiếng Việt thường ngày, không viết hoa cả chữ, không dùng từ chuyên môn khi có từ dễ hơn. Số tiền luôn kèm đơn vị. Lãi lỗ ghi thẳng "đang lãi", "đang lỗ".


## Cỡ trên máy tính (từ v45)
Màn hình từ 861px: cả thang hạ một nấc bằng cách đổi giá trị biến ở cuối `giao-dien.css`: 14→13, 16→14, 18→16, 20→18, 24→20, 28→24, 35→28, 52→40; ô và nút 40→36, 48→40, 32→28; đệm thẻ 24→20. Tên biến giữ nguyên. Điện thoại dùng cỡ gốc.
