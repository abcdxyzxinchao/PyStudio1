# PyStudio 2.0 – bản nâng cấp

## Nội dung
- Giao diện IDE tối màu, tối ưu màn hình điện thoại.
- Logo Python dùng SVG cục bộ, không phụ thuộc tải ảnh từ website ngoài.
- Khu vực thông báo hệ thống tách khỏi Terminal.
- Terminal chỉ nhận kết quả chạy Python; có Clear, thu gọn, phóng to/thu nhỏ chữ và kéo thay đổi chiều cao.
- Editor có zoom chữ độc lập và vùng cuộn riêng.
- Explorer dạng cây, hỗ trợ tạo file/thư mục, đổi tên, xóa file, xóa thư mục.
- Quản lý nhiều file qua nút Manage; xóa project có xác nhận.
- Giữ các module Firebase, Cloud Sync, tài khoản và backend `main.py` từ project gốc.
- Extensions lưu trạng thái bật/tắt trong LocalStorage.

## Cài đặt
1. Sao lưu thư mục PyStudio hiện tại.
2. Giải nén ZIP.
3. Dùng các thư mục `src`, `styles`, `assets` và `index.html` trong bản này để thay thế bản cũ.
4. Giữ nguyên cấu hình Firebase và backend tài khoản của project.
5. Mở `index.html` bằng cùng môi trường chạy web đang dùng.

## Ghi chú
- Python Runtime dùng Pyodide 0.27.7, tải từ CDN khi khởi động.
- Jedi được cài khi khởi tạo Intelligence.
- Nút Stop hiện vẫn thông báo chưa hỗ trợ hủy tác vụ đang chạy; Pyodide không cung cấp cách dừng an toàn tức thời cho đoạn Python đang chạy trong cùng luồng.
- Ba Extensions hiện có phần cài đặt bật/tắt và lưu trạng thái; hiệu ứng thực tế chưa được tích hợp.
- Các file JavaScript đã được kiểm tra cú pháp bằng Node.js. Chưa thể xác minh đăng nhập Firebase/Cloud hoặc chạy Pyodide trong môi trường Safari của thiết bị từ đây.
