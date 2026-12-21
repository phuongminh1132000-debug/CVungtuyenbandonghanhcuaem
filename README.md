# CVungtuyenbandonghanhcuaem

Website hồ sơ cá nhân mở bằng mật khẩu. Trang đầu chỉ hiển thị lá thư.
Hồ sơ, ảnh và nhạc được máy chủ cung cấp sau khi đăng nhập.

## Thử trên máy tính

Cài Node.js 20 trở lên. Mở thư mục này trong Terminal rồi chạy `node server.cjs`.
Mở http://127.0.0.1:4175. Lần đầu, tạo mật khẩu ít nhất 12 ký tự.
Máy chủ lưu bản băm có muối trong `.private-state/credential.json`.
Giữ thư mục này riêng tư và không tải lên GitHub.

Để đổi mật khẩu khi thử trên máy, dừng máy chủ, sao lưu nếu cần rồi xóa
thư mục `.private-state` và khởi động lại để thiết lập mật khẩu mới.
Việc khởi động lại máy chủ cũng kết thúc các phiên đăng nhập.

## Đưa lên mạng

GitHub Pages chỉ phục vụ tệp tĩnh và không bảo vệ được nội dung này.
Dùng một dịch vụ chạy Node.js với HTTPS và kho mã riêng tư.
Đặt `NODE_ENV=production`, `PUBLIC_ORIGIN=https://ten-mien-cua-ban` và
`CV_PASSWORD` trong phần quản lý bí mật của dịch vụ. Mật khẩu cần ít nhất
12 ký tự. Dịch vụ có thể cấp biến `PORT` tự động. Chạy `node server.cjs`.
Máy chủ cần nhận đúng Host của PUBLIC_ORIGIN qua lớp HTTPS.
Kho mã này phải ở chế độ riêng tư vì profile.js, index.html, portrait.jpg và
music.mp3 chứa hồ sơ. Không đưa mật khẩu hoặc thư mục .private-state lên GitHub.
Không dùng bản HTML V7 độc lập làm trang được bảo vệ.

Phiên đăng nhập lưu trong bộ nhớ và hết hạn sau 8 giờ. Khởi động lại sẽ
đăng xuất mọi người. Chỉ dùng một tiến trình máy chủ với cấu hình này.
Đổi CV_PASSWORD và khởi động lại để đổi mật khẩu trên máy chủ.
Hãy chia sẻ mật khẩu qua kênh riêng và chỉ cho người được phép xem.
