# Rap Spin & Judge

Web tĩnh quay ngẫu nhiên đề bài Rap (Kiểu Rap, Flow, Lyrics, Beat), cho phép tải file audio lên và chấm điểm theo 2 chế độ:
- **Offline Audio Analyzer:** Phân tích sóng âm thực tế (RMS, Peak, Clipping, độ phủ âm thanh) + kiểm tra vần lyrics ngay trên trình duyệt, không cần API Key.
- **Gemini AI Judge (tùy chọn):** Dán Gemini API Key cá nhân trực tiếp trên giao diện để AI nghe audio và nhận xét theo đề bài.

## Tự động lưu bản nháp
- Đề bài đang quay, trạng thái khóa từng ô, lời bài rap và kết quả chấm gần nhất tự động lưu bằng `localStorage`.
- File audio đã tải lên tự động lưu bằng `IndexedDB` nên vẫn còn nguyên sau khi tải lại trang hoặc thoát đa nhiệm.
- Gemini API Key **không** được tự lưu để đảm bảo an toàn.

## Chạy trên GitHub Pages
Upload đúng cấu trúc thư mục (`index.html`, `css/style.css`, `js/app.js`, `README.md`), sau đó bật **Settings → Pages → Branch `main` / root**.
